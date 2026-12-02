import {escape as e} from './catalog.mjs'

export function input(name,label,value='',type='text',more=''){
 if(type==='date'||type==='datetime-local'){
  const [day='',time='']=String(value??'').split('T')
  const dateText=day.split('-').reverse().join('.')
  const date=`<label>${type==='date'?label:'Дата'}<input type="text" data-date value="${e(dateText)}" placeholder="дд.мм.гггг" maxlength="10" pattern="[0-9]{2}[.][0-9]{2}[.][0-9]{4}" aria-haspopup="dialog" autocomplete="off" ${more}></label>`
  const parts=hidden(name,value)+date
  return type==='date'?`<div data-date-group>${parts}</div>`:`<fieldset data-date-group><legend>${label}</legend><div class="admin-fields">${parts}<label>Время<input data-clock value="${e(time)}" placeholder="чч:мм" maxlength="5" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" ${more}></label></div></fieldset>`
 }
 return `<label>${label}<input name="${name}" type="${type}" value="${e(value)}" ${more}></label>`
}
export const area=(name,label,value='')=>`<label>${label}<textarea name="${name}">${e(value)}</textarea></label>`
export const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${e(value)}">`
export const checkbox=(name,label,checked)=>`<label class="choice"><input type="checkbox" name="${name}"${checked?' checked':''}>${label}</label>`
export const section=(title,body,open=false)=>`<details class="studio-section"${open?' open':''}><summary>${e(title)}</summary><div class="section-body">${body}</div></details>`
export const select=(name,label,entries,current)=>`<label>${e(label)}<select name="${name}">${entries.map(([key,title])=>`<option value="${e(key)}"${key===current?' selected':''}>${e(title)}</option>`).join('')}</select></label>`
export const media=(name,label,value)=>`<div class="media-field" data-media>${hidden(name,value)}<label>${e(label)}<input type="file" accept="image/jpeg,image/png,image/webp"></label><img alt="Предпросмотр" ${value?'src="'+e(value)+'"':'hidden'}><button class="subtle" type="button" data-clear-media ${value?'':'hidden'}>Убрать фото</button><small role="status"></small></div>`

// Rows are ordinary labelled controls. Only the hidden field carries their structured value.
export function collection(key,title,values,render,empty,action){
 const row=value=>`<div class="editor-row" data-row>${render(value)}<button type="button" class="subtle remove-row" data-remove>Убрать</button></div>`
 return `<fieldset class="collection" data-collection="${key}"><legend>${e(title)}</legend>${hidden(key,JSON.stringify(values))}<div data-rows>${values.map(row).join('')}</div><small data-empty${values.length?' hidden':''}>${e(empty)}</small><template>${row(undefined)}</template><button type="button" class="subtle" data-add>${e(action)}</button></fieldset>`
}
const timeField=(name,label,value)=>input(name,label,value,'text','data-clock required placeholder="чч:мм" maxlength="5" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" autocomplete="off"')
const interval=pair=>timeField('start','С',pair?.[0])+timeField('end','До',pair?.[1])
export function scheduleFields(studio,services){
 const names=['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье']
 const week=names.map((name,i)=>{
  const times=studio.weekly[i+1]||[]
  return `<details class="week-day"><summary><strong>${name}</strong><small data-hours>${e(times.map(pair=>pair.join('–')).join(' · ')||'Выходной')}</small></summary>${collection('day'+(i+1),'Часы работы',times,interval,'Выходной','Добавить интервал')}</details>`
 }).join('')
 const exceptions=collection('exceptions','Особые даты',Object.entries(studio.exceptions),entry=>input('date','Дата',entry?.[0],'date','required')+collection('times','Часы работы',entry?.[1]||[],interval,'Весь день закрыт для записи','Добавить интервал'),'Действует обычное расписание','Добавить дату')
 const options=[['','Выберите услугу'],...services.map(s=>[s.slug,s.title])]
 const pairs=collection('incompatible','Несовместимые услуги',studio.incompatible,pair=>select('first','Услуга',options,pair?.[0])+select('second','Не сочетается с',options,pair?.[1]),'Любые услуги можно совместить','Добавить пару')
 const reminders=collection('reminders','Напоминания клиенту',studio.reminders,min=>input('minutes','Минут до визита',min,'number','required min="1" max="10080"'),'Напоминания выключены','Добавить напоминание')
 const rules=[['step','Шаг начала записи, мин',5,120],['horizon','Запись вперёд, дней',1,180],['buffer','Перерыв после визита, мин',0,180],['lead_min','Минимум до начала визита, мин',0,10080],['pending_min','Ожидание подтверждения, мин',1,10080],['cancel_min','Крайний срок отмены до визита, мин',0,10080]]
 return section('Рабочая неделя','<div class="week-edit" data-interval-editor-native>'+week+'</div>',true)+section('Выходные, отпуск и особые часы',exceptions)+section('Правила записи','<div class="admin-fields">'+rules.map(([key,label,min,max])=>input(key,label,studio[key],'number',`required min="${min}" max="${max}"`)).join('')+'</div>'+pairs)+section('Уведомления',reminders)
}
export function settingsFields(d){
 const certificates=d.certificates??(d.certificate_path?[{title:d.certificate_title,path:d.certificate_path}]:[])
 return section('О мастере',input('name','Имя',d.name)+area('bio','Биография',d.bio),true)+section('Контакты',input('contact','Контакт для клиентов',d.contact)+input('social','Ссылка на соцсеть',d.social,'url')+input('address','Адрес студии',d.address)+input('hours','Часы работы',d.hours))+
 section('Сертификаты',checkbox('original_certificate','Показывать оригинал сертификата курса',d.original_certificate??!d.certificate_path)+collection('certificates','Дополнительные сертификаты',certificates,c=>input('title','Название курса',c?.title,'text','required')+media('path','Фотография сертификата',c?.path),'Дополнительных сертификатов пока нет','Добавить сертификат'))+
 section('Вопросы и ответы',collection('faq','Вопросы клиентов',d.faq||[],v=>input('q','Вопрос',v?.q,'text','required')+area('a','Ответ',v?.a),'Раздел скрыт, пока нет вопросов','Добавить вопрос'))+
 section('Описание для поиска',area('seo_description','Описание сайта',d.seo_description))+
 section('Политика и согласие',area('privacy','Политика обработки данных',d.privacy)+area('consent','Согласие клиента',d.consent)+input('policy_version','Версия согласия',d.policy_version))
}



