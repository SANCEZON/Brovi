const panel=document.querySelector('.admin-main')
if(panel){
 const ownRows=group=>[...group.querySelector(':scope > [data-rows]').children]
 function serialize(group){
  const key=group.dataset.collection
  const values=ownRows(group).map(row=>{
   const value=name=>row.querySelector('[name="'+name+'"]').value.trim()
   if(key==='times'||key.startsWith('day'))return [value('start'),value('end')]
   if(key==='faq')return {q:value('q'),a:value('a')}
   if(key==='certificates')return {title:value('title'),path:value('path')}
   if(key==='exceptions')return [value('date'),serialize(row.querySelector('[data-collection="times"]'))]
   if(key==='incompatible')return [value('first'),value('second')]
   if(key==='reminders')return value('minutes')
  })
  let result
  if(key==='exceptions'){
   if(new Set(values.map(v=>v[0])).size!==values.length)throw Error('Для каждой даты оставьте одну карточку с нужными часами.')
   result=JSON.stringify(Object.fromEntries(values))
  }else if(key.startsWith('day'))result=values.map(pair=>pair.join('-')).join(', ')
  else if(key==='reminders')result=values.join(',')
  else result=JSON.stringify(values)
  group.querySelector(':scope > input[type="hidden"]').value=result
  return values
 }
 function refresh(form){
  const mode=form.elements.format?.value
  const card=form.querySelector('[data-card-preview]')
  if(card){
   const el=form.elements
   const title=document.createElement('h2');title.textContent=el.title.value
   const copy=document.createElement('p');copy.textContent=(el.body||el.description).value
   const terms=document.createElement('span')
   if(el.price_rub)terms.textContent=el.active.checked&&el.price_rub.value&&el.duration_min.value?new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(el.price_rub.value)+' · '+el.duration_min.value+' мин':'Запись пока закрыта'
   else terms.textContent=el.cta.value
   card.replaceChildren(title,copy,terms)
   if(el.image_path.value){
    const photo=document.createElement('img');photo.src=el.image_path.value;photo.alt='';card.prepend(photo)
   }
  }
  if(!mode)return
  for(const block of form.querySelectorAll('[data-format]')){
   block.hidden=block.dataset.format!==mode
   for(const input of block.querySelectorAll('input,select,button'))input.disabled=block.hidden
  }
  const preview=form.querySelector('[data-preview]')
  const field=name=>form.elements.namedItem(name)?.value
  const single=mode==='single'
  const img=(path,alt)=>{
   const image=document.createElement('img')
   image.src=path;image.alt=alt
   return image
  }
  const split=preview.querySelector('[type=range]')?.value||'50'
  preview.replaceChildren()
  if(single&&field('image_path'))preview.append(img(field('image_path'),'Работа'))
  else if(!single&&field('before_path')&&field('after_path')){
   const pair=document.createElement('div')
   pair.className='compare'
   pair.style.aspectRatio=field('aspect')
   for(const key of ['before','after'])pair.style.setProperty('--'+key,field(key+'_position_x')+'% '+field(key+'_position_y')+'%')
   const slider=document.createElement('input')
   slider.type='range';slider.value=split
   slider.setAttribute('aria-label','Сравнение до и после')
   pair.style.setProperty('--split',split+'%')
   slider.addEventListener('input',()=>pair.style.setProperty('--split',slider.value+'%'))
   const labels=['До','После'].map(text=>{const label=document.createElement('span');label.textContent=text;return label})
   pair.append(img(field('after_path'),'После'),img(field('before_path'),'До'),...labels,document.createElement('i'),slider)
   preview.append(pair)
  }else preview.textContent='Выберите фотографии для предпросмотра.'
  const caption=document.createElement('p');caption.textContent=field('description')
  preview.append(caption)
 }
 panel.querySelectorAll('form').forEach(refresh)
 panel.addEventListener('input',event=>{
  if(event.target.form&&!event.target.closest('[data-preview]'))refresh(event.target.form)
 })
 panel.addEventListener('click',event=>{
  const button=event.target.closest('button')
  if(!button)return
  if(button.matches('[data-clear-media]')){
   const field=button.closest('[data-media]')
   field.querySelector('[type=hidden]').value=''
   field.querySelector('[type=file]').value=''
   field.querySelector('img').hidden=true
   field.querySelector('small').textContent=''
   button.hidden=true;refresh(button.form)
   return
  }
  if(!button.matches('[data-add],[data-remove]'))return
  const group=button.closest('[data-collection]')
  const rows=group.querySelector(':scope > [data-rows]')
  if(button.matches('[data-add]')){
   rows.append(group.querySelector(':scope > template').content.cloneNode(true))
   rows.lastElementChild.querySelector('input:not([type=hidden]),select,textarea')?.focus()
  }else{
   button.closest('[data-row]').remove()
   group.querySelector(':scope > [data-add]').focus()
  }
  group.querySelector(':scope > [data-empty]').hidden=Boolean(rows.children.length)
 })
 panel.addEventListener('change',async event=>{
  const picker=event.target
  if(!picker.matches('[data-media] input[type=file]')||!picker.files.length)return
  const field=picker.closest('[data-media]'), form=picker.form
  const note=field.querySelector('small')
  const remove=field.querySelector('[data-clear-media]')
  picker.disabled=true;remove.disabled=true
  field.setAttribute('aria-busy','true');note.textContent='Загружаем фотографию…'
  try{
   if(picker.files[0].size>4*1024*1024)throw Error('Выберите файл до 4 МБ.')
   const body=new FormData();body.set('image',picker.files[0])
   const response=await fetch('/admin/media',{method:'POST',headers:{Accept:'application/json'},body})
   const data=await response.json()
   if(!response.ok)throw Error(data.error)
   field.querySelector('[type=hidden]').value=data.path
   const image=field.querySelector('img');image.src=data.path;image.hidden=false
   remove.hidden=false;note.textContent='Фото загружено. Сохраните изменения.'
  }catch(error){note.textContent=error.message;picker.value=''}
  finally{picker.disabled=false;remove.disabled=false;field.removeAttribute('aria-busy');refresh(form)}
 })
 panel.addEventListener('invalid',event=>{
  for(let parent=event.target.parentElement;parent;parent=parent.parentElement)if(parent.matches('details'))parent.open=true
 },true)
 panel.addEventListener('submit',async event=>{
  const form=event.target
  if(form.method.toLowerCase()!=='post')return
  event.preventDefault()
  let note=form.querySelector(':scope > [role=status]')
  if(!note){note=document.createElement('p');note.setAttribute('role','status');form.append(note)}
  if(form.querySelector('[aria-busy=true]')){note.textContent='Дождитесь загрузки фотографии.';return}
  if(form.dataset.saving)return
  const button=event.submitter
  try{
   for(const group of form.querySelectorAll('[data-collection]'))serialize(group)
   const body=new URLSearchParams(new FormData(form))
   form.dataset.saving='true';if(button)button.disabled=true
   note.textContent='Сохраняем…'
   const response=await fetch('/admin',{method:'POST',headers:{Accept:'application/json'},body})
   const data=await response.json()
   if(!response.ok)throw Error(data.error)
   const target=new URL(location.href)
   if(target.searchParams.get('tab')!==data.tab&&data.tab!=='calendar')target.search=''
   target.searchParams.set('tab',data.tab);target.searchParams.set('saved','1')
   location.assign(target)
  }catch(error){note.textContent=error.message||'Не удалось сохранить изменения.';delete form.dataset.saving;if(button)button.disabled=false}
 })
}
const manual=document.querySelector('input[value="manual"]')?.form
if(manual){
 let version=0
 const start=manual.elements.start
 const note=manual.querySelector('[data-slots-note]')
 const time=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'})
 manual.addEventListener('change',async event=>{
  if(!['ids','visit_day'].includes(event.target.name))return
  const current=++version
  const services=[...manual.querySelectorAll('[name=ids]:checked')].map(el=>el.value)
  start.replaceChildren(new Option('Выберите время',''))
  if(!services.length||!manual.elements.visit_day.value){note.textContent='Выберите услуги и дату.';return}
  note.textContent='Ищем свободное время…'
  try{
   const query=new URLSearchParams({services:services.join(','),date:manual.elements.visit_day.value})
   const response=await fetch('/admin/slots?'+query,{headers:{Accept:'application/json'}})
   const slots=await response.json()
   if(current!==version)return
   if(!response.ok)throw Error(slots.error)
   for(const slot of slots)start.add(new Option(time.format(new Date(slot.start_at)),slot.start_at))
   note.textContent=slots.length?'':'Свободного времени на эту дату нет.'
  }catch(error){if(current===version)note.textContent=error.message}
 })
}
if(panel){
 function updateHours(day){
  const pairs=[...day.querySelectorAll('[data-rows] > [data-row]')].map(row=>[...row.querySelectorAll('[data-clock]')].map(input=>input.value||'…').join('–'))
  day.querySelector('[data-hours]').textContent=pairs.join(' · ')||'Выходной'
 }
 for(const day of panel.querySelectorAll('.week-day')){
  day.addEventListener('input',()=>updateHours(day))
  day.addEventListener('click',()=>queueMicrotask(()=>updateHours(day)))
 }
}


if(panel){
 const clock=document.createElement('div')
 clock.className='studio-clock'
 clock.setAttribute('popover','manual')
 clock.setAttribute('role','dialog')
 clock.setAttribute('aria-label','Выбор времени')
 clock.id='interval-clock'
 document.body.append(clock)
 let field, hour, minute
 const digits=n=>String(n).padStart(2,'0')
 function closeClock(focus=false){
  if(!field)return
  const previous=field
  field=null
  clock.hidePopover()
  previous.setAttribute('aria-expanded','false')
  if(focus)previous.focus()
 }
 function paint(){
  for(const button of clock.querySelectorAll('button[data-unit]')){
   const current=button.dataset.unit==='hour'?hour:minute
   button.setAttribute('aria-pressed',String(current===button.textContent))
  }
 }
 for(const [unit,label,count] of [['hour','Часы',24],['minute','Минуты',60]]){
  const column=document.createElement('div')
  const heading=document.createElement('strong')
  heading.textContent=label
  const list=document.createElement('div')
  list.className='clock-values'
  list.setAttribute('role','group');list.setAttribute('aria-label',label)
  for(let n=0;n<count;n++){
   const button=document.createElement('button')
   button.type='button';button.textContent=digits(n);button.dataset.unit=unit
   button.setAttribute('aria-label',label+' '+digits(n))
   button.onclick=()=>{
    if(unit==='hour')hour=digits(n);else minute=digits(n)
    field.value=hour+':'+minute
    field.dispatchEvent(new Event('input',{bubbles:true}))
    field.dispatchEvent(new Event('change',{bubbles:true}))
    paint()
    if(unit==='minute')closeClock(true)
   }
   list.append(button)
  }
  column.append(heading,list);clock.append(column)
 }
 function openClock(input){
  if(!clock.showPopover)return
  closeClock()
  field=input
  ;[hour,minute]=/^\d\d:\d\d$/.test(input.value)?input.value.split(':'):['00','00']
  input.setAttribute('aria-controls',clock.id);input.setAttribute('aria-expanded','true')
  clock.showPopover()
  const b=input.getBoundingClientRect()
  clock.style.left=Math.max(6,Math.min(innerWidth-clock.offsetWidth-6,b.left))+'px'
  clock.style.top=Math.max(4,b.bottom+clock.offsetHeight+6<innerHeight?b.bottom+4:b.top-clock.offsetHeight-4)+'px'
  paint()
  for(const chosen of clock.querySelectorAll('[aria-pressed=true]'))chosen.parentElement.scrollTop=chosen.offsetTop-chosen.parentElement.clientHeight/2+22
 }
 panel.addEventListener('click',event=>{if(event.target.matches('[data-clock]'))openClock(event.target)})
 document.addEventListener('pointerdown',event=>{if(field&&event.target!==field&&!clock.contains(event.target))closeClock()})
 document.addEventListener('focusin',event=>{if(field&&event.target!==field&&!clock.contains(event.target))closeClock()})
 document.addEventListener('keydown',event=>{
  if(event.target.matches('[data-clock]')&&event.key==='ArrowDown'){
   event.preventDefault();openClock(event.target);clock.querySelector('[aria-pressed=true]')?.focus()
  }else if(field&&event.key==='Escape'){event.preventDefault();closeClock(true)}
  else if(clock.contains(event.target)&&['ArrowDown','ArrowUp'].includes(event.key)){
   event.preventDefault()
   const next=event.key==='ArrowDown'?event.target.nextElementSibling:event.target.previousElementSibling
   next?.focus()
  }
 })
 window.addEventListener('resize',()=>closeClock())
 document.addEventListener('scroll',event=>{if(field&&!clock.contains(event.target))closeClock()},true)
}

if(panel){
 const calendar=document.createElement('div')
 calendar.className='studio-date'
 calendar.setAttribute('popover','manual')
 calendar.setAttribute('role','dialog')
 calendar.setAttribute('aria-label','Выбор даты')
 document.body.append(calendar)
 let owner,month
 const iso=date=>date.toISOString().slice(0,10)
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format()
 const parse=value=>{
  const day=value.split('.').reverse().join('-')
  const dt=new Date(day+'T00:00:00Z')
  return /^\d{4}-\d\d-\d\d$/.test(day)&&Number.isFinite(+dt)&&iso(dt)===day?day:''
 }
 function sync(event){
  const group=event.target.closest('[data-date-group]')
  if(!group||!event.target.matches('[data-clock],[data-date]'))return
  const date=group.querySelector('[data-date]'),time=group.querySelector('[data-clock]')
  const day=parse(date.value)
  date.setCustomValidity(date.value&&!day?'Введите существующую дату в формате дд.мм.гггг.':'')
  const source=group.querySelector('input[type=hidden]')
  source.value=day&&(!time||time.value)?day+(time?'T'+time.value:''):''
  source.dispatchEvent(new Event(event.type,{bubbles:true}))
 }
 panel.addEventListener('input',sync)
 panel.addEventListener('change',sync)
 function closeDate(){
  if(!owner)return
  owner.setAttribute('aria-expanded','false')
  owner=null;calendar.hidePopover()
 }
 function choose(day){
  owner.value=day.split('-').reverse().join('.')
  for(const type of ['input','change'])owner.dispatchEvent(new Event(type,{bubbles:true}))
  owner.focus();closeDate()
 }
 function button(label,action,title){
  const el=document.createElement('button')
  el.type='button';el.textContent=label;el.onclick=action
  if(title)el.setAttribute('aria-label',title)
  return el
 }
 function draw(){
  calendar.replaceChildren()
  const header=document.createElement('header'),caption=document.createElement('strong')
  caption.textContent=month.toLocaleDateString('ru-RU',{year:'numeric',month:'long',timeZone:'UTC'})
  const turn=offset=>{month.setUTCMonth(month.getUTCMonth()+offset);draw();calendar.querySelector(offset<0?'header button:first-child':'header button:last-child').focus()}
  header.append(button('‹',()=>turn(-1),'Предыдущий месяц'),caption,button('›',()=>turn(1),'Следующий месяц'))
  const grid=document.createElement('div');grid.className='date-days'
  for(const name of ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']){
   const item=document.createElement('small');item.textContent=name;grid.append(item)
  }
  for(let i=0;i<(month.getUTCDay()+6)%7;i++)grid.append(document.createElement('span'))
  const current=today(),selected=parse(owner.value)
  for(const d=new Date(month);d.getUTCMonth()===month.getUTCMonth();d.setUTCDate(d.getUTCDate()+1)){
   const value=iso(d),item=button(String(d.getUTCDate()),()=>choose(value),d.toLocaleDateString('ru-RU',{dateStyle:'long',timeZone:'UTC'}))
   item.setAttribute('aria-pressed',String(value===selected))
   if(value===current)item.setAttribute('aria-current','date')
   grid.append(item)
  }
  calendar.append(header,grid,button('Сегодня',()=>choose(today())))
 }
 function openDate(input){
  if(!calendar.showPopover)return
  closeDate();owner=input
  month=new Date((parse(input.value)||today()).slice(0,7)+'-01T00:00:00Z')
  draw();calendar.showPopover();input.setAttribute('aria-expanded','true')
  const box=input.getBoundingClientRect()
  calendar.style.left=Math.max(4,Math.min(innerWidth-calendar.offsetWidth-4,box.left))+'px'
  calendar.style.top=Math.max(4,box.bottom+calendar.offsetHeight+6<innerHeight?box.bottom+4:Math.min(innerHeight-calendar.offsetHeight-4,box.top-calendar.offsetHeight-4))+'px'
 }
 panel.addEventListener('click',event=>{if(event.target.matches('[data-date]'))openDate(event.target)})
 document.addEventListener('keydown',event=>{
  if(event.target.matches('[data-date]')&&event.key==='ArrowDown'){
   event.preventDefault();openDate(event.target);calendar.querySelector('[aria-pressed=true],[aria-current=date],.date-days button')?.focus()
  }else if(owner&&event.key==='Escape'){owner.focus();closeDate()}
 })
 for(const type of ['pointerdown','focusin'])document.addEventListener(type,event=>{if(owner&&event.target!==owner&&!calendar.contains(event.target))closeDate()})
 window.addEventListener('resize',closeDate)
 document.addEventListener('scroll',event=>{if(owner&&!calendar.contains(event.target))closeDate()},true)
}
const sectionsButton=document.querySelector('.admin-menu-toggle')
if(sectionsButton){
 const sidebar=sectionsButton.closest('aside')
 const compact=matchMedia('(max-width:760px)')
 function setSections(open){
  sectionsButton.hidden=!compact.matches
  sectionsButton.setAttribute('aria-expanded',String(open))
  sidebar.classList.toggle('compact-menu',compact.matches)
  sidebar.classList.toggle('sections-open',open)
 }
 sectionsButton.onclick=()=>setSections(sectionsButton.getAttribute('aria-expanded')!=='true')
 compact.addEventListener('change',()=>setSections(false))
 sidebar.addEventListener('keydown',event=>{if(compact.matches&&event.key==='Escape'){setSections(false);sectionsButton.focus()}})
 setSections(false)
}

if(panel){
 const touchField=event=>{
  if(matchMedia('(pointer:coarse)').matches&&event.target.matches('input[data-clock],input[data-date]')){
   event.target.readOnly=true
   event.target.inputMode='none'
  }
 }
 for(const type of ['pointerdown','touchstart','focusin'])panel.addEventListener(type,touchField,true)
}
if(panel?.hasAttribute('data-revision')){
 let editing=false,checking=false
 panel.addEventListener('input',()=>{editing=true})
 const check=async()=>{
  if(document.hidden||checking||editing)return
  checking=true
  try{
   const response=await fetch(location.href,{cache:'no-store'})
   if(!response.ok)return
   const next=new DOMParser().parseFromString(await response.text(),'text/html').querySelector('.admin-main[data-revision]')
   if(next&&next.dataset.revision!==panel.dataset.revision&&!editing)location.reload()
  }catch{}finally{checking=false}
 }
 setInterval(check,30000)
 document.addEventListener('visibilitychange',check)
}
