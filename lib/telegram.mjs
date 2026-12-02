import {env,Failure,rest,rpc,first,patch,add} from './db.mjs'
import {uuid,hash,tokenPattern,appointment,localDate,tokenFor} from './domain.mjs'
import {statuses,visitTime,money} from './catalog.mjs'
const admins=()=> (env.TELEGRAM_ADMIN_IDS||'').split(',').map(v=>v.trim()).filter(v=>/^\d+$/.test(v))
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const proposal=a=>a.status==='pending'&&a.move_reason
const format=a=>[
 '<b>Визит № '+a.public_number+'</b>',
 proposal(a)?'Мастер предлагает перенос':'Статус · '+esc(statuses[a.status]),
 '',
 ...(proposal(a)?['Было · '+visitTime(a.move_from),'Причина · '+esc(a.move_reason),'Предложено · <b>'+visitTime(a.start_at)+'</b>']:['<b>'+visitTime(a.start_at)+'</b>']),
 esc(a.appointment_services?.map(s=>s.title).join(', ')),
 a.duration_min+' мин · '+money(a.total_minor)
].join('\n')
const menu=chat=>({keyboard:(admins().includes(String(chat))?[['Сегодня','Ожидают подтверждения'],['Ближайшие визиты'],['Мои визиты']]:[['Мои визиты']]).map(row=>row.map(text=>({text}))),resize_keyboard:true,is_persistent:true})
function masterButtons(a,expanded=false){
 const btn=(text,action)=>({text,callback_data:[action,a.id,a.version].join(':')})
 const keys=[]
 if(a.status==='pending'&&!proposal(a))keys.push([btn('Подтвердить','confirmed'),btn('Отклонить','rejected')])
 if(['confirmed','pending'].includes(a.status)){
  if(expanded){
   keys.push([btn('Перенести визит','move')])
   if(a.status==='confirmed'||proposal(a))keys.push([btn('Отменить визит','askmastercancel')])
   if(a.status==='confirmed'&&Date.parse(a.start_at)<=Date.now())keys.push([btn('Завершить визит','completed')])
  }else keys.push([btn('Изменить статус','edit')])
 }
 keys.push([{text:'Админ-панель',url:new URL('/admin?tab=calendar&date='+localDate(new Date(a.start_at))+'#visit-'+a.id,webOrigin(a)).href}])
 return keys
}
async function refreshMaster(chat,message,a,expanded=false){
 const client=await first('clients?id=eq.'+a.client_id+'&select=name,phone')
 await telegram('editMessageText',{chat_id:chat,message_id:message,text:format(a)+(client?'\n'+esc(client.name)+' · '+esc(client.phone):''),parse_mode:'HTML',reply_markup:{inline_keyboard:masterButtons(a,expanded)}})
}
async function proposalButtons(a){
 return [[{text:'Мне подходит',callback_data:'accept:'+a.id+':'+a.version}],
 [{text:'Выбрать другой день',callback_data:'days:'+a.id+':'+a.version+':0'}],
 [{text:'Отменить визит',callback_data:'askmove:'+a.id+':'+a.version}]]
}
export async function telegram(method,body) {
 const response=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)})
 const result=await response.json()
 if(response.ok&&result.ok)return result.result
 if(method==='editMessageText'&&result.description?.includes('message is not modified'))return
 const error=new Error('telegram_'+response.status)
 error.retry=response.status===429||response.status>=500
 error.wait=result.parameters?.retry_after
 throw error
}
const send=(chat_id,text,keyboard)=>telegram('sendMessage',{chat_id,text,parse_mode:'HTML',reply_markup:keyboard?{inline_keyboard:keyboard}:menu(chat_id)})
const webOrigin=a=>a.web_origin||env.APP_URL
async function manageLink(a){
 const token=tokenFor('telegram-manage',a.id)
 await rest('booking_tokens?on_conflict=hash',{method:'POST',data:{hash:hash(token),appointment_id:a.id,purpose:'manage',expires_at:new Date(Date.parse(a.start_at)+90*86400000).toISOString()},preference:'resolution=ignore-duplicates'})
 return new URL('/booking/manage#'+token,webOrigin(a)).href
}
const reviewLink=async a=>{
 if(!await first('reviews?appointment_id=eq.'+a.id)) {
  const token=tokenFor('review',a.id)
  await rest('booking_tokens?on_conflict=hash',{method:'POST',data:{hash:hash(token),appointment_id:a.id,purpose:'review',expires_at:new Date(Date.parse(a.start_at)+90*86400000).toISOString()},preference:'resolution=ignore-duplicates'})
  return new URL('/review#'+token,webOrigin(a)).href
 }
}
async function rememberCard(chat,message,id,kind){
 await rest('telegram_master_cards?on_conflict=chat_id,message_id',{method:'POST',data:{chat_id:chat,message_id:message,appointment_id:id,kind},preference:'resolution=ignore-duplicates'})
}
async function syncCards(){
 const cards=await rest('telegram_master_cards?dirty=eq.true&order=revision,message_id&limit=35')
 for(const card of cards){
  const key='telegram_master_cards?chat_id=eq.'+card.chat_id+'&message_id=eq.'+card.message_id+'&revision=eq.'+card.revision
  try{
   if(!admins().includes(String(card.chat_id))){await rest(key,{method:'DELETE'});continue}
   if(card.kind==='visit')await refreshMaster(card.chat_id,card.message_id,await appointment(card.appointment_id))
   else{
    const r=await first('reviews?appointment_id=eq.'+card.appointment_id)
    if(!r||r.published||r.dismissed)await telegram('editMessageText',{chat_id:card.chat_id,message_id:card.message_id,text:!r?'Отзыв удалён':(r.published?'Отзыв опубликован':'Отзыв скрыт')+'\n'+r.display_name+' · '+'★'.repeat(r.rating)+'\n'+r.body,reply_markup:{inline_keyboard:[]}})
   }
   await patch(key,{dirty:false})
  }catch(error){if(error.message==='telegram_400'||error.message==='telegram_403')await rest(key,{method:'DELETE'});else throw error}
 }
}
export async function runNotifications() {
 await rpc('expire_pending')
 if(!env.TELEGRAM_BOT_TOKEN||!env.APP_URL)throw new Failure(503,'Telegram не настроен.')
 const jobs=await rpc('claim_jobs')
 for(const job of jobs){
  const where='notification_queue?id=eq.'+job.id+'&attempts=eq.'+job.attempts
  try {
   const a=await appointment(job.appointment_id)
   const reminder=job.event.startsWith('reminder_')
   if(!a||a.version!==job.version||(reminder&&(a.status!=='confirmed'||Date.parse(a.start_at)<=Date.now()))){
    await patch(where,{status:'obsolete'});continue
   }
   if(job.event==='review_pending'){
    const r=await first('reviews?appointment_id=eq.'+a.id)
    if(r&&!r.published&&!r.dismissed){
     const keys=[[{text:'Опубликовать',callback_data:'publishreview:'+a.id},{text:'Отклонить',callback_data:'rejectreview:'+a.id}]]
     for(const chat of admins()){const sent=await send(chat,'<b>Отзыв ожидает модерации</b>\n'+esc(r.display_name)+' · '+'★'.repeat(r.rating)+'\nВизит · '+localDate(new Date(r.visited_at))+(r.service_title?' · '+esc(r.service_title):'')+'\n\n'+esc(r.body),keys);await rememberCard(chat,sent.message_id,a.id,'review')}
    }
    await patch(where,{status:'sent',last_error:null});continue
   }
   const binding=job.recipient==='client'?await first('appointment_telegram?appointment_id=eq.'+a.id):null
   const recipients=job.recipient==='admin'?admins():binding?[binding.chat_id]:[]
   let keyboard
   if(binding&&proposal(a))keyboard=await proposalButtons(a)
   if(job.recipient==='admin')keyboard=masterButtons(a)
   const review=job.event==='completed'&&binding?await reviewLink(a):null
   if(review)keyboard=[[{text:'Оставить отзыв',url:review}]]
   const note=reminder?'Напоминание о визите\n':({move_accept:'Клиент подтвердил перенос.\n',move_cancel:'Клиент отменил визит.\n',move_alternative:'Клиент выбрал другое время.\n',moved:proposal(a)?'':'Время визита изменилось.\n'})[job.event]||''
   const client=job.recipient==='admin'&&a.status==='pending'?await first('clients?id=eq.'+a.client_id+'&select=name,phone'):null
   const contact=client?'\n'+esc(client.name)+' · '+esc(client.phone):''
   for(const chat of recipients){const sent=await send(chat,note+format(a)+contact,keyboard);if(job.recipient==='admin')await rememberCard(chat,sent.message_id,a.id,'visit')}
   await patch(where,{status:recipients.length?'sent':'skipped',last_error:null})
  }catch(error){
   const retry=job.attempts<5&&error.retry!==false
   const seconds=Math.max(error.wait||0,30*2**job.attempts)
   await patch(where,{status:retry?'queued':'failed',due_at:new Date(Date.now()+seconds*1000).toISOString(),last_error:retry?'temporary_error':'delivery_failed'})
  }
 }
 await syncCards()
 return {processed:jobs.length}
}
async function showClient(chat,user) {
 const links=await rest('appointment_telegram?user_id=eq.'+user+'&chat_id=eq.'+chat+'&limit=20')
 if(!links.length){await send(chat,'Откройте ссылку подключения Telegram на странице вашей заявки.');return}
 for(const link of links){
  const a=await appointment(link.appointment_id)
  if(!a)continue
  const keyboard=proposal(a)?await proposalButtons(a):[[{text:'Управление записью',url:await manageLink(a)}]]
  if(!proposal(a)&&['pending','confirmed'].includes(a.status))keyboard.push([{text:'Отменить',callback_data:'ask:'+a.id}])
  const review=a.status==='completed'?await reviewLink(a):null
  if(review)keyboard.push([{text:'Оставить отзыв',url:review}])
  await send(chat,format(a),keyboard)
 }
}
export async function handleUpdate(update) {
 if(!env.TELEGRAM_BOT_TOKEN)throw new Failure(503,'Telegram не настроен.')
 if(!Number.isSafeInteger(update.update_id))throw new Failure(400,'Некорректное обновление.')
 try{await add('telegram_updates',{id:update.update_id})}catch(error){if(error.status===409)return;throw error}
 const callback=update.callback_query
 const message=callback?.message||update.message
 const user=callback?.from?.id||message?.from?.id
 const chat=message?.chat?.id
 if(message?.chat?.type!=='private'||!Number.isSafeInteger(user)||!Number.isSafeInteger(chat)||chat!==user){
  if(callback?.id)await telegram('answerCallbackQuery',{callback_query_id:callback.id}).catch(()=>{})
  return
 }
 try {
  if(callback){
   let outcome='Действие недоступно'
   try{
    let [action,id,version,arg]=String(callback.data).split(':')
    if(uuid.test(id)&&admins().includes(String(user))&&['publishreview','rejectreview'].includes(action)){
     await rememberCard(chat,message.message_id,id,'review')
     const publish=action==='publishreview'
     await patch('reviews?appointment_id=eq.'+id+'&published=eq.false&dismissed=eq.false',{published:publish,dismissed:!publish})
     const r=await first('reviews?appointment_id=eq.'+id)
     outcome=r?(r.published?'Отзыв опубликован':'Отзыв отклонён'):'Отзыв удалён'
     await telegram('editMessageText',{chat_id:chat,message_id:message.message_id,text:outcome+(r?'\n'+r.display_name+' · '+'★'.repeat(r.rating)+'\n'+r.body:''),reply_markup:{inline_keyboard:[]}})
    }
    const master=admins().includes(String(user))&&['move','md','mt','mp','mr0','mr1','mr2'].includes(action)
    if(master&&action==='move'){await rememberCard(chat,message.message_id,id,'visit');action='md';arg='0'}
    if(uuid.test(id)&&((master&&/^\d{1,12}$/.test(arg))||(['days','times','pick'].includes(action)&&/^\d{1,12}$/.test(arg)&&await first('appointment_telegram?appointment_id=eq.'+id+'&user_id=eq.'+user+'&chat_id=eq.'+chat)))){
     const a=await appointment(id)
     if(!a||(master?!['confirmed','pending'].includes(a.status):!proposal(a))||a.version!==Number(version))throw new Failure(409,'Предложение изменилось. Нажмите «Мои визиты».')
     const button=(text,key,value)=>({text,callback_data:[master?({days:'md',times:'mt',pick:'mp'}[key]||key):key,id,version,value].join(':')})
     const midnight=Date.parse(localDate()+'T00:00:00+03:00')
     const offset=Number(arg)
     const reasons=['Изменение графика мастера','По техническим причинам','По личным обстоятельствам мастера']
     if(master&&action.startsWith('mr')){
      await rpc('master_visit_action',{p_id:id,p_version:a.version,p_action:'move',p_start:new Date(offset*1000).toISOString(),p_reason:reasons[Number(action.slice(2))]})
      await refreshMaster(chat,message.message_id,await appointment(id))
      await rememberCard(chat,message.message_id,id,'visit')
     }else if(action==='mp'){
      await send(chat,'Предложить '+visitTime(new Date(offset*1000))+' • выберите причину',reasons.map((r,i)=>[button(r,'mr'+i,offset)]))
     }else if(action==='pick'){
      const row=await rpc('answer_move',{p_id:id,p_version:a.version,p_action:'alternative',p_start:new Date(offset*1000).toISOString()})
      await send(chat,'Вы отправили мастеру новое время.\n\n'+format(await appointment(row.id)))
     }else if(action==='days'||action==='md'){
      const horizon=(await first('studio?select=horizon')).horizon
      const keys=[]
      for(let d=offset;d<Math.min(offset+7,horizon);d++){
       const date=new Date(midnight+d*86400000)
       keys.push([button(date.toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow',weekday:'short',day:'numeric',month:'long'}),'times',Math.floor(date.getTime()/1000))])
      }
      if(offset+7<horizon)keys.push([button('Следующая неделя →','days',offset+7)])
      if(offset>=7)keys.push([button('← Предыдущая неделя','days',offset-7)])
      await send(chat,'На какой день перенести визит?',keys)
     }else{
      const day=localDate(new Date(offset*1000))
      const slots=await rpc(master?'master_slots':'alternative_slots',{p_id:id,p_day:day})
      const keys=[]
      for(let i=0;i<slots.length;i+=4)keys.push(slots.slice(i,i+4).map(s=>button(new Date(s.slot).toLocaleTimeString('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit'}),'pick',Math.floor(Date.parse(s.slot)/1000))))
      // Telegram limits an inline keyboard to 100 buttons.
      for(let i=0;i<keys.length;i+=20)await send(chat,'Свободное время · '+day,keys.slice(i,i+20))
      await send(chat,keys.length?'Можно также выбрать другую дату.':'В этот день свободного времени нет.',[[button('К датам','days',0)]])
     }
     outcome=action.startsWith('mr')?'Перенос предложен':action==='pick'?'Отправлено мастеру':'Выберите вариант ниже'
    }
    if(uuid.test(id)&&['accept','askmove','cancelmove'].includes(action)&&await first('appointment_telegram?appointment_id=eq.'+id+'&user_id=eq.'+user+'&chat_id=eq.'+chat)){
     if(action==='askmove'){
      await send(chat,'Подтвердить отмену визита?',[ [{text:'Да, отменить',callback_data:'cancelmove:'+id+':'+version}] ])
      outcome='Подтвердите отмену'
     }else{
      const row=await rpc('answer_move',{p_id:id,p_version:Number(version),p_action:action==='accept'?'accept':'cancel'})
      outcome=statuses[row.status]
      await send(chat,format(await appointment(id)))
     }
    }
    if(uuid.test(id)&&admins().includes(String(user))&&['confirmed','rejected','edit','askmastercancel','cancelmaster','completed'].includes(action)){
     await rememberCard(chat,message.message_id,id,'visit')
     let a=await appointment(id)
     if(!a)throw new Failure(404,'Заявка не найдена')
     if(a.version!==Number(version)){
      await refreshMaster(chat,message.message_id,a)
      if(!version)await send(chat,'Меню мастера')
      outcome='Карточка обновлена. Проверьте актуальные время и статус.'
     }else if(action==='edit'){
      await refreshMaster(chat,message.message_id,a,true)
      outcome='Выберите действие'
     }else if(action==='askmastercancel'){
      await telegram('editMessageReplyMarkup',{chat_id:chat,message_id:message.message_id,reply_markup:{inline_keyboard:[[{text:'Да, отменить визит',callback_data:'cancelmaster:'+id+':'+version},{text:'Назад',callback_data:'edit:'+id+':'+version}]]}})
      outcome='Подтвердите отмену'
     }else{
      await rpc('master_visit_action',{p_id:id,p_version:a.version,p_action:action==='cancelmaster'?'cancelled':action})
      a=await appointment(id)
      await refreshMaster(chat,message.message_id,a)
      await send(chat,'Визит № '+a.public_number+' · '+statuses[a.status])
      outcome=statuses[a.status]
     }
    }
    if(uuid.test(id)&&['ask','cancel'].includes(action)&&await first('appointment_telegram?appointment_id=eq.'+id+'&user_id=eq.'+user+'&chat_id=eq.'+chat)){
     if(action==='ask'){
      await send(chat,'Отменить эту заявку?',[ [{text:'Да, отменить',callback_data:'cancel:'+id}] ])
      outcome='Подтвердите отмену'
     } else {
      const row=await rpc('transition_booking',{p_id:id,p_status:'cancelled',p_actor:'client'})
      outcome=statuses[row.status]
     }
    }
   } catch(error){if(error.status&&error.status<500)outcome=error.message;else throw error}
   await telegram('answerCallbackQuery',{callback_query_id:callback.id,text:outcome.slice(0,180)})
   return
  }
  const [command,token]=({'Мои визиты':'/visits','Ожидают подтверждения':'/pending','Сегодня':'/today','Ближайшие визиты':'/next'}[message.text]||String(message.text||'')).trim().split(/\s+/,2)
  if(command==='/start'&&tokenPattern.test(token)){
   const linked=await rpc('link_chat',{p_hash:hash(token),p_user:user,p_chat:chat})
   await send(chat,linked?'Telegram подключён. Ваши записи доступны по кнопке «Мои визиты».':'Ссылка уже использована или истекла.')
   if(linked)await showClient(chat,user)
  } else if(command==='/start'&&admins().includes(String(user))){
   await send(chat,'Панель мастера KSENY BROWSS. Выберите период в меню ниже.')
  } else if(['/today','/next','/pending'].includes(command)&&admins().includes(String(user))){
   await rpc('expire_pending')
   const today=localDate()
   const next=new Date(Date.parse(today)+86400000).toISOString().slice(0,10)
   const filter=command==='/pending'?'&status=eq.pending&move_reason=is.null':command==='/today'?'&start_at=gte.'+encodeURIComponent(today+'T00:00:00+03:00')+'&start_at=lt.'+encodeURIComponent(next+'T00:00:00+03:00'):'&start_at=gte.'+new Date().toISOString()
   const rows=await rest('appointments?status=in.(pending,confirmed)&select=*,appointment_services(title)&order=start_at&limit=8'+filter)
   await send(chat,rows.length?'Ближайшие записи · до 8 визитов':'Записей нет.')
   for(const a of rows){const sent=await send(chat,format(a),masterButtons(a));await rememberCard(chat,sent.message_id,a.id,'visit')}
  } else if(['/start','/visits','/status'].includes(command)){await send(chat,'Ваши визиты');await showClient(chat,user)}
 } catch(error){
  await rest('telegram_updates?id=eq.'+update.update_id,{method:'DELETE'}).catch(()=>{})
  throw error
 }
}
