import {filterGroup} from './filters.mjs'
import {escape as e,money,statuses,visitTime} from './catalog.mjs'
import {env,Failure,rest,rpc,patch,add,first,db} from './db.mjs'
import {instant,uuid,validDay,localDate,intervals,ids,text,book} from './domain.mjs'
import {mediaPath as withMedia} from './admin-media.mjs'
import {input,area,checkbox,hidden,media,section,select,scheduleFields,settingsFields} from './admin-fields.mjs'
const form=(action,content,label='Сохранить')=>`<form method="post" action="/admin">${hidden('action',action)}${content}<button>${label}</button></form>`
const item=(action,id,content,label)=>form(action,hidden('id',id)+content,label)

function finishVisit(a,status){
 const completed=status==='completed'
 const label=completed?'Завершить визит':'Неявка'
 const message=completed?'Визит состоялся. Клиент сможет оставить отзыв.':'Клиент не пришёл. Приглашение оставить отзыв отправлено не будет.'
 return `<details><summary>${label}</summary>${item('finish',a.id,hidden('version',a.version)+hidden('status',status)+`<p>Визит № ${a.public_number} · ${visitTime(a.start_at)}</p><label class="choice"><input type="checkbox" name="confirm" required>${message}</label>`,completed?'Подтвердить завершение':'Подтвердить неявку')}</details>`
}

const moscow=value=>value?new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',dateStyle:'short',timeStyle:'short'}).format(new Date(value)).replace(' ','T'):''
const tabs={calendar:'Календарь',schedule:'Расписание',services:'Услуги',clients:'Клиенты',portfolio:'Работы',reviews:'Отзывы',promotions:'Акции',settings:'Настройки'}
const json=(value,fallback)=>{try{return value?JSON.parse(value):fallback}catch{throw new Failure(400,'Не удалось прочитать изменения. Обновите страницу.')}}
export async function adminUser(token) {
 if(!token||!env.ADMIN_USER_ID||!env.NEXT_PUBLIC_SUPABASE_ANON_KEY)return false
 const response=await fetch(env.NEXT_PUBLIC_SUPABASE_URL+'/auth/v1/user',{headers:{apikey:env.NEXT_PUBLIC_SUPABASE_ANON_KEY,Authorization:'Bearer '+token},signal:AbortSignal.timeout(8000)})
 return response.ok&&(await response.json()).id===env.ADMIN_USER_ID
}
export const loginPage=()=>`<section class="wrap"><h1>Вход для мастера</h1><div class="panel">${form('login',input('email','Email','','email','required autocomplete="username"')+input('password','Пароль','','password','required autocomplete="current-password"'),'Войти')}</div></section>`
export async function login(f) {
 const session=await db('/auth/v1/token?grant_type=password',{method:'POST',auth:true,data:{email:text(f.email,3,200),password:text(f.password,1,500)}})
 if(session.user?.id!==env.ADMIN_USER_ID)throw new Failure(403,'Аккаунт не разрешён.')
 return session
}
async function allRows(route){
 const rows=[]
 for(let offset=0;;offset+=500){
  const page=await rest(route+'&limit=500&offset='+offset)
  rows.push(...page)
  if(page.length<500)return rows
 }
}
const list=(rows,render)=>rows.length?`<div class="admin-list">${rows.map(row=>`<article>${render(row)}</article>`).join('')}</div>`:''
const displayOrder=row=>section('Положение в списке',input('sort_order','Очередность показа · меньшие числа выше',row.sort_order??0,'number','min="0" max="10000"'))
const serviceEditor=s=>item('services',s.id,input('title','Название',s.title)+hidden('slug',s.slug)+area('description','Описание',s.description)+area('result','Результат',s.result)+area('recommendations','Рекомендации',s.recommendations)+media('image_path','Фото услуги',s.image_path)+
 `<div class="admin-fields">${input('price_rub','Цена, ₽',s.price_minor==null?'':(s.price_minor/100).toFixed(2),'number','min="0" max="1000000" step="0.01"')}${input('duration_min','Длительность, мин',s.duration_min,'number','min="1" max="720"')}${input('sort_order','Порядок',s.sort_order??0,'number')}</div>`+checkbox('active','Доступна для записи',s.active)+checkbox('archived','В архиве',s.archived)+section('Предпросмотр услуги','<article class="card" data-card-preview></article>'))+(s.id?section('Удаление услуги',item('delete_service',s.id,checkbox('confirm','Удалить услугу без истории визитов',false),'Удалить услугу')):'')
function portfolioEditor(w,services,reviews){
 const positions=(field,label)=>{
  const [x,y]=(w[field]||'50% 50%').split(' ').map(parseFloat)
  return '<fieldset><legend>'+label+'</legend>'+input(field+'_x','По горизонтали',x,'range','min="0" max="100"')+input(field+'_y','По вертикали',y,'range','min="0" max="100"')+'</fieldset>'
 }
 const pictures=select('format','Формат работы',[['single','Одна фотография'],['pair','До и после']],w.before_path?'pair':'single')+
 '<div data-format="single">'+media('image_path','Фотография работы',w.image_path)+'</div><div data-format="pair">'+media('before_path','До процедуры',w.before_path)+media('after_path','После процедуры',w.after_path)+select('aspect','Формат кадра',[...new Set([w.aspect||'4/3','4/3','3/4','1/1','16/9'])].map(a=>[a,a.replace('/', ' × ')]),w.aspect||'4/3')+positions('before_position','Кадрирование «До»')+positions('after_position','Кадрирование «После»')+'</div>'
 const related=services.map(s=>`<label class="choice"><input name="related" value="${e(s.slug)}" type="checkbox"${w.service_slugs?.includes(s.slug)?' checked':''}>${e(s.title)}</label>`).join('')
 return item('portfolio',w.id,input('title','Название работы',w.title||w.description||'','text','required')+pictures+area('description','Описание (по желанию)',w.title?w.description:'')+input('tags','Теги через запятую',w.tags?.join(', '))+section('Связанные услуги',related)+select('review_id','Отзыв клиента',[['','Без отзыва'],...reviews.map(r=>[r.appointment_id,r.display_name+' · '+r.rating+'/5 · '+localDate(new Date(r.visited_at))+' · '+r.body.slice(0,60)])],w.review_id)+displayOrder(w)+checkbox('featured','На главную страницу',w.featured)+checkbox('published','Опубликовать',w.published)+section('Предпросмотр карточки','<div data-preview></div>'))+(w.id?item('delete_work',w.id,checkbox('confirm','Подтверждаю удаление работы',false),'Удалить работу'):'')
}
const promoEditor=p=>item('promotions',p.id,input('title','Заголовок',p.title)+area('body','Текст',p.body)+media('image_path','Изображение баннера',p.image_path)+input('cta','Текст кнопки записи',p.cta)+input('starts_at','Начало (Москва)',moscow(p.starts_at),'datetime-local','required')+input('ends_at','Окончание (Москва)',moscow(p.ends_at),'datetime-local','required')+displayOrder(p)+checkbox('active','Активна',p.active)+section('Предпросмотр баннера','<article class="promo" data-card-preview></article>'))+
 (p.id?item('delete_promotion',p.id,checkbox('confirm','Подтверждаю удаление акции',false),'Удалить акцию'):'')
export async function adminPage(params,studio) {
 const tab=Object.hasOwn(tabs,params.get('tab'))?params.get('tab'):'calendar'
 let content='',revision=''
 if(tab==='services') {
   const services=await rest('services?order=sort_order')
   content=`<div class="admin-actions"><details><summary>Новая услуга</summary>${serviceEditor({})}</details></div>`+
    list(services,s=>`<details class="admin-record"><summary><span><strong>${e(s.title)}</strong><small>${s.price_minor==null?'Без цены':money(s.price_minor)}${s.duration_min?' · '+s.duration_min+' мин':''}</small></span><span class="status-chip">${s.archived?'В архиве':s.active?'Доступна':'Черновик'}</span></summary>${serviceEditor(s)}</details>`)
 }
 if(tab==='portfolio'){
  const [works,services,reviews]=await Promise.all([rest('portfolio?order=sort_order'),rest('services?order=sort_order'),rest('reviews?published=eq.true&order=created_at.desc')])
  content=section('Добавить работу',portfolioEditor({},services,reviews))+list(works,w=>section(w.title||w.description,portfolioEditor(w,services,reviews))) 
 }
 if(tab==='promotions') content=section('Добавить акцию',promoEditor({}))+list(await rest('promotions?order=sort_order'),p=>section(p.title,promoEditor(p)))
 if(tab==='reviews'){
 const filter=params.get('state')||'all'
 const clause=filter==='pending'?'&published=eq.false&dismissed=eq.false':filter==='published'?'&published=eq.true':''
 const reviewRows=await rest('reviews?order=created_at.desc'+clause)
 revision=reviewRows.map(r=>[r.appointment_id,r.published,r.dismissed].join(':')).join(',')
 content='<nav class="filter-options" aria-label="Фильтр отзывов">'+[['all','Все'],['pending','На модерации'],['published','Опубликованные']].map(([key,title])=>`<a href="/admin?tab=reviews&amp;state=${key}"${filter===key?' aria-current="page"':''}>${title}</a>`).join('')+'</nav>'+(list(reviewRows,r=>`<p><span class="status-chip">${r.published?'Опубликован':r.dismissed?'Отклонён':'На модерации'}</span> ${r.rating}/5 · ${e(r.display_name)} · Визит ${e(localDate(new Date(r.visited_at)))} ${e(r.service_title||'')}</p><blockquote>${e(r.body)}</blockquote>`+item('reviews',r.appointment_id,hidden('published',String(!r.published)),r.published?'Скрыть':'Опубликовать')+item('delete_review',r.appointment_id,checkbox('confirm','Подтверждаю удаление по запросу',false),'Удалить'))||'<p>В этом разделе пока нет отзывов.</p>')
 }
 if(tab==='clients') {
   const search=params.get('search')?.trim().toLowerCase()||''
   const clients=await allRows('clients?select=*,appointments(public_number,status,start_at)&order=created_at.desc,id')
   const matches=clients.filter(c=>!search||[c.name,c.phone].some(v=>v.toLowerCase().includes(search)))
   content=`<form method="get"><input type="hidden" name="tab" value="clients">${input('search','Имя или телефон',search)}<button>Найти</button></form>`+
   (list(matches,c=>section(c.name+' · '+c.phone,`<ul>${c.appointments.map(a=>`<li>№ ${a.public_number} · ${visitTime(a.start_at)} · ${a.status==='pending'&&a.move_reason?'Ожидает ответа клиента':statuses[a.status]}</li>`).join('')}</ul>`+item('clients',c.id,area('note','Заметка',c.note))))||'<p>Клиенты не найдены.</p>')
 }
 if(tab==='settings') {
  content=form(tab,settingsFields(studio.public_data))
 }
 if(tab==='schedule') {
   const services=await rest('services?select=slug,title&order=sort_order')
   content=form(tab,scheduleFields(studio,services))+section('Закрыть даты на отпуск',form('vacation',input('from','Первый выходной',localDate(),'date','required')+input('to','Последний выходной',localDate(),'date','required'),'Закрыть даты'))+section('Скопировать расписание',
    form('copy_schedule',input('from','Первый день копируемого периода',localDate(),'date','required')+input('to','Первый день нового периода',localDate(),'date','required')+input('days','Количество дней',7,'number','min="1" max="31" required'),'Скопировать график'))
 }
 if(tab==='calendar') {
   await rpc('expire_pending')
   const day=validDay(params.get('date'))?params.get('date'):localDate()
   const mode=['day','week','month'].includes(params.get('mode'))?params.get('mode'):'day'
   const status=Object.hasOwn(statuses,params.get('status'))?params.get('status'):''
   const from=new Date(day+'T00:00:00+03:00')
   if(mode==='week')from.setUTCDate(from.getUTCDate()-(new Date(day).getUTCDay()+6)%7)
   if(mode==='month')from.setTime(Date.parse(day.slice(0,7)+'-01T00:00:00+03:00'))
   const to=new Date(from)
   if(mode==='month')to.setUTCDate(to.getUTCDate()+new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),0)).getUTCDate())
   else to.setUTCDate(to.getUTCDate()+(mode==='week'?7:1))
   const [rows,summary,services]=await Promise.all([
    rest('appointments?select=*,clients(name,phone),appointment_services(title),appointment_events(from_status,to_status,actor,reason,created_at)&start_at=gte.'+from.toISOString()+'&start_at=lt.'+to.toISOString()+(status?'&status=eq.'+status:'')+'&order=start_at'),
    allRows('appointments?select=id,public_number,status,move_reason,total_minor,start_at&or=(status.eq.pending,status.eq.completed,and(status.eq.confirmed,start_at.gte.'+new Date().toISOString()+'))&order=start_at,id'),
    rest('services?active=eq.true&archived=eq.false&price_minor=not.is.null&duration_min=not.is.null&order=sort_order')
   ])
   revision=[...rows,...summary].map(a=>[a.id,a.status,a.start_at,a.version].join(':')).join(',')
   const completed=summary.filter(a=>a.status==='completed')
   content=`<div class="admin-metrics"><div><span>Ожидают подтверждения</span><strong>${summary.filter(a=>a.status==='pending'&&!a.move_reason).length}</strong></div><div><span>Завершённые визиты</span><strong>${completed.length}</strong></div><div><span>Расчётная выручка</span><strong>${money(completed.reduce((n,a)=>n+a.total_minor,0))}</strong></div></div>
   <section class="pending-visits"><h2>Ожидают решения</h2>${summary.filter(a=>a.status==='pending'&&!a.move_reason).map(a=>`<p><a href="/admin?tab=calendar&amp;date=${localDate(new Date(a.start_at))}#visit-${a.id}">Заявка № ${a.public_number} · ${visitTime(a.start_at)}</a></p>`).join('')||'<p>Новых заявок нет.</p>'}</section>
   <details><summary>Ближайшие визиты и заявки</summary><ul>${summary.filter(a=>a.status!=='completed').slice(0,12).map(a=>`<li><a href="/admin?tab=calendar&amp;date=${localDate(new Date(a.start_at))}#visit-${a.id}">№ ${a.public_number} · ${visitTime(a.start_at)}</a> · ${statuses[a.status]}</li>`).join('')||'<li>Ближайших визитов пока нет.</li>'}</ul></details>
   <form class="panel" method="get">${hidden('tab','calendar')}${input('date','Дата',day,'date')}${filterGroup('Период','mode',Object.entries({day:'День',week:'Неделя',month:'Месяц'}),mode)}${filterGroup('Статус','status',[['','Все статусы'],...Object.entries(statuses)],status||'')}<button>Показать</button></form>
   <details><summary>Создать запись вручную</summary>${form('manual',services.map(s=>`<label class="choice"><input type="checkbox" name="ids" value="${s.id}">${e(s.title)} · ${money(s.price_minor)} · ${s.duration_min} мин</label>`).join('')+input('visit_day','Дата визита',day,'date','required')+'<label>Свободное время по Москве<select name="start" required><option value="">Сначала выберите услуги</option></select></label><small data-slots-note role="status"></small>'+hidden('request_key',crypto.randomUUID())+input('name','Имя клиента','','text','required')+input('phone','Телефон','','tel','required')+area('comment','Комментарий')+checkbox('consent','Согласие клиента получено',false),'Создать заявку')}</details>`+
   (rows.length?list(rows,a=>{
    const proposal=a.status==='pending'&&a.move_reason
    const actions=proposal?['cancelled']:a.status==='pending'?['confirmed','rejected','cancelled']:a.status==='confirmed'?['cancelled']:[]
    return `<h3 id="visit-${a.id}">№ ${a.public_number} · ${proposal?'Ожидает ответа клиента':statuses[a.status]}</h3>${proposal?`<p>Предложение мастера · ${e(a.move_reason)}</p>`:''}<p>${visitTime(a.start_at)} · ${money(a.total_minor)}</p><p>${e(a.clients.name)} · ${e(a.clients.phone)}</p><p>${e(a.appointment_services.map(s=>s.title).join(', '))}</p><p>${e(a.comment)}</p>`+
     (actions.length?`<details><summary>Изменить статус или время</summary><div class="visit-actions">${a.status==='confirmed'?finishVisit(a,'completed')+(Date.parse(a.start_at)<=Date.now()?finishVisit(a,'no_show'):''):''}<details><summary>Изменить статус</summary>${item('transition',a.id,`<label>Действие<select name="status">${actions.map(status=>`<option value="${status}">${statuses[status]}</option>`).join('')}</select></label>`+input('reason','Причина'),'Применить')}</details><details><summary>Предложить перенос</summary>${item('move',a.id,input('start','Новое время (Москва)',moscow(a.start_at),'datetime-local','required')+input('reason','Причина переноса для клиента','','text','required maxlength="500"'),'Предложить перенос')}</details></div></details>`:'')+
     `<details><summary>История</summary><ul>${a.appointment_events.map(h=>`<li>${visitTime(h.created_at)} · ${statuses[h.to_status]} ${e(h.reason)}</li>`).join('')}</ul></details>`
   }):'<p>За выбранный период записей нет.</p>')
   if(mode!=='day'){
    const days=[]
    const firstDay=localDate(from)
    const count=Math.round((to-from)/86400000)
    for(let i=0;i<count;i++){
     const date=new Date(Date.parse(firstDay)+i*86400000).toISOString().slice(0,10)
     const matching=rows.filter(row=>localDate(new Date(row.start_at))===date)
     days.push(`<div class="admin-day"><a href="/admin?tab=calendar&amp;mode=day&amp;date=${date}" aria-label="Открыть ${date}">${Number(date.slice(-2))}</a>${matching.map(row=>`<a href="#visit-${row.id}" title="${statuses[row.status]}">${moscow(row.start_at).slice(-5)} · № ${row.public_number}</a>`).join('')}</div>`)
    }
    const blanks=(new Date(firstDay).getUTCDay()+6)%7
    content=`<div class="admin-calendar" aria-label="Календарь ${mode==='month'?'на месяц':'на неделю'}">${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(day=>`<strong>${day}</strong>`).join('')}${'<div aria-hidden="true"></div>'.repeat(blanks)}${days.join('')}</div>`+content
   }
 }
 return `<section class="wrap admin-shell"><aside class="admin-sidebar"><p class="eyebrow">Панель мастера</p><button type="button" class="admin-menu-toggle" hidden aria-controls="admin-sections" aria-expanded="false">Разделы · ${tabs[tab]} <span aria-hidden="true">⌄</span></button><div id="admin-sections" class="admin-nav" role="navigation" aria-label="Разделы админки">${Object.entries(tabs).map(([key,title])=>`<a href="/admin?tab=${key}"${key===tab?' aria-current="page"':''}>${title}</a>`).join('')}</div>${form('logout','','Выйти')}</aside><div class="admin-main" ${['calendar','reviews'].includes(tab)?`data-revision="${e(revision)}"`:''}><h1>${tabs[tab]}</h1>${params.get('saved')==='1'?'<p class="saved-note" role="status">Изменения сохранены</p>':''}${content}</div></section>`
}
const comma=value=>String(value||'').split(',').map(x=>x.trim()).filter(Boolean)
const integer=(value,min,max)=>{
 if(!/^\d+$/.test(value)||Number(value)<min||Number(value)>max)throw new Failure(400,'Число вне допустимого диапазона.')
 return Number(value)
}
function serviceSlug(value,title){
 const letters='абвгдеёжзийклмнопрстуфхцчшщъыьэюя'
 const latin='a b v g d e yo zh z i y k l m n o p r s t u f h ts ch sh sch _ y _ e yu ya'.split(' ')
 const generated=Array.from(String(title||'').toLowerCase(),ch=>letters.includes(ch)?latin[letters.indexOf(ch)].replace('_',''):ch).join('').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
 const slug=value||generated
 if(slug.length>80||!/^([a-z0-9]+-)*[a-z0-9]+$/.test(slug))throw new Failure(400,'Проверьте короткий адрес страницы. Подойдут латинские буквы, цифры и дефис.')
 return slug
}
function servicePrice(value){
 if(value==='')return null
 if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(value))throw new Failure(400,'Укажите цену в рублях с точностью до копейки.')
 const [rubles,kopecks='']=value.split('.')
 return integer(String(Number(rubles)*100+Number(kopecks.padEnd(2,'0'))),0,100000000)
}
const timeInput=value=>{
 const date=value?.length===16?value+':00+03:00':value
 if(!instant(date))throw new Failure(400,'Введите дату и время.')
 return new Date(date).toISOString()
}
export async function adminMutation(f,studio,actor) {
 const id=f.id
 if(id&&!uuid.test(id))throw new Failure(400,'Некорректный идентификатор.')
 switch(f.action) {
 case 'services':
   await rpc('edit_service',{p_data:{id:id||null,title:text(f.title,2,120),slug:serviceSlug(f.slug,f.title),description:text(f.description||'',0,2000),result:text(f.result||'',0,2000),recommendations:text(f.recommendations||'',0,3000),image_path:await withMedia(f.image_path,f.archived!=='on'),price_minor:f.price_rub===undefined?(f.price_minor===''?null:integer(f.price_minor,0,100000000)):servicePrice(f.price_rub),duration_min:f.duration_min===''?null:integer(f.duration_min,1,720),active:f.active==='on',archived:f.archived==='on',sort_order:integer(f.sort_order,0,10000)}})
   return 'services'
 case 'settings': {
   const public_data={...studio.public_data}
   for(const key of ['name','address','contact','social','hours','policy_version','seo_description','bio','privacy','consent'])
   public_data[key]=text(f[key]||'',0,['privacy','consent'].includes(key)?16000:3000)
   const certificates=json(f.certificates,[])
   if(!Array.isArray(certificates)||certificates.length>30)throw new Failure(400,'Допустимо до 30 сертификатов.')
   public_data.original_certificate=f.original_certificate==='on'
   public_data.certificates=await Promise.all(certificates.map(async c=>{
    if(!c?.path)throw new Failure(400,'Выберите фотографию сертификата.')
    return {title:text(c.title,1,160),path:await withMedia(c.path,env.CERTIFICATE_PUBLIC==='true')}
   }))
   delete public_data.certificate_title
   delete public_data.certificate_path
   public_data.faq=json(f.faq,[])
   if(!Array.isArray(public_data.faq)||public_data.faq.length>30)throw new Failure(400,'Допустимо до 30 вопросов.')
   public_data.faq=public_data.faq.map(row=>({q:text(row?.q,1,300),a:text(row?.a,1,3000)}))
   await rpc('edit_studio',{p_data:{public_data}})
   return 'settings'
 }
 case 'schedule': {
   const weekly={},exceptions=json(f.exceptions,{})
   if(!exceptions||Array.isArray(exceptions)||typeof exceptions!=='object'||Object.keys(exceptions).length>1000)throw new Failure(400,'Проверьте исключения.')
   for(let i=1;i<=7;i++)weekly[i]=intervals(comma(f['day'+i]).map(x=>x.split('-')))
   for(const [day,values] of Object.entries(exceptions)){
    if(!validDay(day))throw new Failure(400,'Формат даты: ГГГГ-ММ-ДД.')
    exceptions[day]=intervals(values)
   }
   const incompatible=json(f.incompatible,[])
   if(!Array.isArray(incompatible)||incompatible.some(p=>!Array.isArray(p)||p.length!==2||p[0]===p[1]||p.some(x=>!/^[-a-z0-9]+$/.test(x))))throw new Failure(400,'Выберите две разные услуги для каждой пары.')
   const p_data={weekly,exceptions,incompatible,reminders:comma(f.reminders).map(x=>integer(x,1,10080))}
   for(const [key,min,max] of [['step',5,120],['horizon',1,180],['buffer',0,180],['lead_min',0,10080],['pending_min',1,10080],['cancel_min',0,10080]])p_data[key]=integer(f[key],min,max)
   await rpc('edit_studio',{p_data})
   return 'schedule'
 }
 case 'vacation': {
   if(!validDay(f.from)||!validDay(f.to)||f.from>f.to)throw new Failure(400,'Проверьте начало и окончание отпуска.')
   const days=(Date.parse(f.to)-Date.parse(f.from))/86400000+1
   if(days>366)throw new Failure(400,'Выберите период не длиннее года.')
   const exceptions={...studio.exceptions}
   for(let i=0;i<days;i++)exceptions[new Date(Date.parse(f.from)+i*86400000).toISOString().slice(0,10)]=[]
   await rpc('edit_studio',{p_data:{exceptions}})
   return 'schedule'
 }
 case 'copy_schedule': {
   if(!validDay(f.from)||!validDay(f.to))throw new Failure(400,'Проверьте даты.')
   const exceptions={...studio.exceptions}
   const days=integer(f.days,1,31)
   for(let i=0;i<days;i++){
     const day=new Date(Date.parse(f.from)+i*86400000)
     const source=day.toISOString().slice(0,10),target=new Date(Date.parse(f.to)+i*86400000).toISOString().slice(0,10)
     exceptions[target]=studio.exceptions[source]??studio.weekly[day.getUTCDay()||7]??[]
   }
   await rpc('edit_studio',{p_data:{exceptions}})
   return 'schedule'
 }
 case 'portfolio': {
   const published=f.published==='on'
   if(f.format==='single'){f.before_path='';f.after_path=''}
   if(f.format==='pair')f.image_path=''
   if(!f.image_path&&!(f.before_path&&f.after_path))throw new Failure(400,'Загрузите фотографию работы или оба снимка «До» и «После».')
   for(const key of ['before_position','after_position']){
    if(f[key+'_x']!=null)f[key]=integer(f[key+'_x'],0,100)+'% '+integer(f[key+'_y'],0,100)+'%'
    f[key]||='50% 50%'
   }
   f.aspect||='4/3'
   const data={title:text(f.title??f.description,1,1000),description:text(f.description||'',0,1000),image_path:await withMedia(f.image_path,published),before_path:await withMedia(f.before_path,published),after_path:await withMedia(f.after_path,published),tags:comma(f.tags),service_slugs:f.related??comma(f.service_slugs),aspect:f.aspect,before_position:f.before_position,after_position:f.after_position,published,featured:f.featured==='on',sort_order:integer(f.sort_order,0,10000)}
   if(!/^\d{1,2}\s*\/\s*[1-9]\d?$/.test(data.aspect)||[data.before_position,data.after_position].some(x=>!/^\d{1,3}% \d{1,3}%$/.test(x)))throw new Failure(400,'Укажите пропорции и позиции, например 4/3 и 50% 50%.')
   if(f.review_id!==undefined)data.review_id=f.review_id||null
   await (id?patch('portfolio?id=eq.'+id,data):add('portfolio',data))
   return 'portfolio'
 }
 case 'promotions': {
   if(timeInput(f.ends_at)<=timeInput(f.starts_at))throw new Failure(400,'Окончание акции должно быть позже начала.')
   const data={title:text(f.title,2,120),body:text(f.body||'',0,2000),image_path:await withMedia(f.image_path,f.active==='on'),cta:text(f.cta||'',0,80),starts_at:timeInput(f.starts_at),ends_at:timeInput(f.ends_at),active:f.active==='on',sort_order:integer(f.sort_order,0,10000)}
   await (id?patch('promotions?id=eq.'+id,data):add('promotions',data))
   return 'promotions'
 }
 case 'reviews': await patch('reviews?appointment_id=eq.'+id,{published:f.published==='true',dismissed:f.published!=='true'});return 'reviews'
 case 'delete_review':
   if(f.confirm!=='on')throw new Failure(400,'Подтвердите удаление.')
   await rest('reviews?appointment_id=eq.'+id,{method:'DELETE'});return 'reviews'
 case 'delete_work': if(f.confirm!=='on')throw new Failure(400,'Подтвердите удаление работы.'); await rest('portfolio?id=eq.'+id,{method:'DELETE'});return 'portfolio'
 case 'delete_promotion': if(f.confirm!=='on')throw new Failure(400,'Подтвердите удаление акции.'); await rest('promotions?id=eq.'+id,{method:'DELETE'});return 'promotions'
 case 'delete_service': {
   if(f.confirm!=='on')throw new Failure(400,'Подтвердите удаление услуги.')
   if(await first('appointment_services?select=service_id&service_id=eq.'+id+'&limit=1'))throw new Failure(409,'По этой услуге есть визиты. Включите «В архиве», чтобы сохранить историю.')
   await rest('services?id=eq.'+id,{method:'DELETE'})
   return 'services'
 }
 case 'clients': await patch('clients?id=eq.'+id,{note:text(f.note||'',0,500)});return 'clients'
 case 'finish':
   if(f.confirm!=='on'||!['completed','no_show'].includes(f.status))throw new Failure(400,'Подтвердите выбранный итог визита.')
   await rpc('finalize_admin_visit',{p_id:id,p_version:integer(f.version,1,2147483647),p_status:f.status,p_actor:actor})
   return 'calendar'
 case 'transition':
   if(['completed','no_show'].includes(f.status))throw new Failure(400,'Откройте карточку визита и подтвердите его итог.')
   await rpc('transition_booking',{p_id:id,p_status:f.status,p_actor:actor,p_reason:text(f.reason||'',0,500)});return 'calendar'
 case 'move': await rpc('propose_move',{p_id:id,p_start:timeInput(f.start),p_reason:f.reason});return 'calendar'
 case 'manual': {
   const selected=ids(Array.isArray(f.ids)?f.ids:[f.ids])
   const [q]=await rpc('quote',{p_ids:selected})
   await book({ids:selected,start:timeInput(f.start),total:q.total,minutes:q.minutes,name:f.name,phone:f.phone,comment:f.comment,consent:f.consent==='on',policy:studio.public_data.policy_version,key:f.request_key||crypto.randomUUID()},studio,actor)
   return 'calendar'
 }
 default: throw new Failure(400,'Неизвестное действие.')
 }
}
