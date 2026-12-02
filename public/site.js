const menu = document.querySelector('.menu')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const nav = document.querySelector('#navigation')
function setMenu(open) {
 nav.classList.toggle('open', open)
 menu.setAttribute('aria-expanded', open)
 menu.querySelector('.menu-label').textContent = open ? 'Закрыть' : 'Меню'
}
menu?.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'))
document.addEventListener('keydown', event => {
 if (event.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') {
  setMenu(false)
  menu.focus()
 }
})
document.addEventListener('pointerdown', event => {
 if (menu?.getAttribute('aria-expanded') === 'true' && !nav.contains(event.target) && !menu.contains(event.target)) setMenu(false)
})
if (document.querySelector('.hero-intro') && !reducedMotion.matches && performance.now() < 1200) {
 try {
  if (!sessionStorage.getItem('kb-intro-seen')) {
   document.body.classList.add('motion-intro')
   sessionStorage.setItem('kb-intro-seen', '1')
   setTimeout(() => document.body.classList.remove('motion-intro'), 875)
  }
 } catch { /* The portrait is visible when storage is unavailable. */ }
}
document.querySelectorAll('details > summary').forEach(summary => {
 const details = summary.parentElement
 let transition
 let targetOpen = details.open
 summary.addEventListener('click', event => {
  if (reducedMotion.matches || typeof details.animate !== 'function') return
  event.preventDefault()
  const start = details.getBoundingClientRect().height
  if (!transition) targetOpen = details.open
  transition?.cancel()
  targetOpen = !targetOpen
  details.style.overflow = 'clip'
  if (targetOpen) details.open = true
  const end = targetOpen ? details.getBoundingClientRect().height : summary.getBoundingClientRect().height + 1
  transition = details.animate([{height: start+'px'},{height: end+'px'}], {
   duration: 230, easing: 'cubic-bezier(.25,.65,.25,1)'
  })
  transition.onfinish = () => {
   details.open = targetOpen
   details.style.removeProperty('overflow')
   transition = undefined
  }
 })
})
document.querySelectorAll('[data-interval-editor]').forEach(editor => {
 const source = editor.querySelector('input')
 const label = editor.dataset.dayLabel
 const rows = document.createElement('div')
 const group = document.createElement('fieldset')
 const heading = document.createElement('legend')
 const add = document.createElement('button')
 const empty = document.createElement('p')
 const sync = () => {
  const intervals = [...rows.children].map(row => [...row.querySelectorAll('input')].map(input => input.value).join('-'))
  source.value = intervals.join(', ')
  empty.hidden = intervals.length > 0
  add.disabled = intervals.length >= 12
 }
 function addInterval(start = '', end = '') {
  const row = document.createElement('div')
  row.className = 'schedule-interval'
  for (const [title,value] of [['Начало',start],['Конец',end]]) {
   const wrapper = document.createElement('label')
   const field = document.createElement('input')
   wrapper.textContent = title
   field.type = 'time'
   field.value = value
   field.required = true
   field.setAttribute('aria-label', label + ' — ' + title.toLowerCase() + ' интервала')
   field.addEventListener('change', sync)
   wrapper.append(field)
   row.append(wrapper)
  }
  const remove = document.createElement('button')
  remove.type = 'button'
  remove.className = 'subtle'
  remove.textContent = 'Удалить'
  remove.addEventListener('click', () => { row.remove(); sync(); add.focus() })
  row.append(remove)
  rows.append(row)
  return row.querySelector('input')
 }
 heading.textContent = label
 empty.textContent = 'Выходной'
 add.type = 'button'
 add.className = 'subtle'
 add.textContent = 'Добавить интервал'
 add.addEventListener('click', () => { addInterval().focus(); sync() })
 for (const interval of source.value.split(',').map(value=>value.trim()).filter(Boolean)) addInterval(...interval.split('-'))
 source.closest('label').hidden = true
 group.append(heading,rows,empty,add)
 editor.append(group)
 sync()
})
document.querySelectorAll('.compare input').forEach(input => {
 const update = () => input.parentElement.style.setProperty('--split', input.value + '%')
 input.addEventListener('input', update)
 let pointer
 const move = event => {
   const box = input.getBoundingClientRect()
   input.value = Math.round((event.clientX - box.left) / box.width * 100)
   update()
 }
 input.addEventListener('pointerdown', event => {
   event.preventDefault()
   input.focus()
   pointer = event.pointerId
   input.setPointerCapture(pointer)
   move(event)
 })
 input.addEventListener('pointermove', event => { if (pointer === event.pointerId) move(event) })
 for (const type of ['pointerup','pointercancel','lostpointercapture']) input.addEventListener(type, () => {pointer = undefined})
})
const workFilters=document.querySelector('#work-filters')
if(workFilters){
 const choices=[...workFilters.querySelectorAll('input[type=checkbox]')]
 const allTags=workFilters.querySelector('[name="work-tag"]')
 const reset=workFilters.querySelector('[data-reset]')
 const cards=[...document.querySelectorAll('.work')]
 function filterWorks(){
  const tag=workFilters.querySelector('[name="work-tag"]:checked')
  const selected=choices.filter(input=>input.checked).map(input=>input.value)
  let count=0
  for(const card of cards){
   const services=JSON.parse(card.dataset.services)
   card.hidden=!selected.every(slug=>services.includes(slug))||Boolean(tag?.value&&!JSON.parse(card.dataset.tags).includes(tag.value))
   if(!card.hidden)count++
  }
  reset.hidden=!selected.length&&!tag?.value
  workFilters.querySelector('[data-count]').textContent=reset.hidden?'':count?'Подходящих работ: '+count:'Работ с таким сочетанием пока нет.'
 }
 workFilters.addEventListener('change',filterWorks)
 reset.onclick=()=>{
  choices.forEach(input=>input.checked=false)
  if(allTags)allTags.checked=true
  filterWorks()
  ;(choices[0]||allTags)?.focus()
 }
 filterWorks()
}
const tokenFragment = location.hash.slice(1)
if (['/booking/manage','/review'].includes(location.pathname) && /^[a-f0-9]{48}$/.test(tokenFragment)) {
 history.replaceState(null,'',location.pathname)
 const exchange = document.querySelector('#token-exchange')
 if (exchange) {
   exchange.elements.token.value = tokenFragment
   exchange.submit()
 }
}
const booking = document.querySelector('#booking')
if (booking) {
 const fields = [...booking.querySelectorAll('fieldset')]
 const steps = [...booking.querySelectorAll('.steps li')]
 const message = document.querySelector('#booking-message')
 const quote = document.querySelector('#quote')
 const slots = document.querySelector('#slots')
 const calendar = document.querySelector('#calendar')
 const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format()
 const dayNumber = value => Date.parse(value + 'T00:00:00Z') / 86400000
 const fmt = new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'})
 const time = new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit'})
 const selected = () => [...booking.querySelectorAll('[name=services]:checked')]
 const note = value => {message.textContent = value; if(value) message.focus()}
 let step = 0, day, start, currentQuote, request, key
 let month = new Date(today.slice(0,7)+'-01T00:00:00Z')
 const cost = () => ({
   total: selected().reduce((sum,x)=>sum+Number(x.dataset.price),0),
   minutes: selected().reduce((sum,x)=>sum+Number(x.dataset.minutes),0)
 })
 function show(index) {
   step = index
   fields.forEach((field,i)=>field.hidden=i!==index)
   steps.forEach((item,i)=>i===index?item.setAttribute('aria-current','step'):item.removeAttribute('aria-current'))
   fields[index].querySelector('input,button')?.focus()
 }
 function updateQuote() {
   const {total,minutes}=cost()
   quote.textContent = minutes ? fmt.format(total/100)+' · '+minutes+' мин' : ''
   start=undefined
   day=undefined
   key=undefined
   currentQuote=undefined
 }
 function draw() {
   const year=month.getUTCFullYear(), m=month.getUTCMonth()
   document.querySelector('#month').textContent = month.toLocaleDateString('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'})
   calendar.replaceChildren()
   for(const label of ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']) {
     const item=document.createElement('span'); item.textContent=label; calendar.append(item)
   }
   for(let i=0;i<(month.getUTCDay()+6)%7;i++) calendar.append(document.createElement('span'))
   for(let i=1;i<=new Date(Date.UTC(year,m+1,0)).getUTCDate();i++) {
     const value=new Date(Date.UTC(year,m,i)).toISOString().slice(0,10)
     const button=document.createElement('button')
     button.type='button';button.textContent=i;button.setAttribute('aria-label',value)
     button.setAttribute('aria-pressed',value===day)
     button.disabled=dayNumber(value)<dayNumber(today)||dayNumber(value)>=dayNumber(today)+Number(booking.dataset.horizon)
     button.addEventListener('click',()=>load(value))
     calendar.append(button)
   }
   document.querySelector('#prev-month').disabled=month.toISOString().slice(0,7)<=today.slice(0,7)
   const last=new Date((dayNumber(today)+Number(booking.dataset.horizon)-1)*86400000).toISOString().slice(0,7)
   document.querySelector('#next-month').disabled=month.toISOString().slice(0,7)>=last
 }
 async function load(value) {
   request?.abort()
   request=new AbortController()
   day=value; start=undefined; currentQuote=undefined;key=undefined
   draw()
   slots.textContent='Проверяем время…'
   try {
     const query=new URLSearchParams({date:value,serviceIds:selected().map(x=>x.value).join(',')})
     const result=await fetch('/api/availability?'+query,{signal:request.signal})
     const data=await result.json()
     if(!result.ok) throw new Error(data.error)
     slots.textContent=data.length?'':'На эту дату свободного времени нет.'
     for(const slot of data) {
       const button=document.createElement('button')
       button.type='button';button.textContent=time.format(new Date(slot.start_at));button.setAttribute('aria-pressed','false')
       button.addEventListener('click',()=>{
         start=slot.start_at;currentQuote=slot;key=undefined
         slots.querySelectorAll('button').forEach(item=>item.setAttribute('aria-pressed',item===button))
         note('')
       })
       slots.append(button)
     }
   } catch(error) {if(error.name!=='AbortError') slots.textContent=error.message}
 }
 booking.addEventListener('change',event=>{if(event.target.name==='services')updateQuote();else if(step===2)key=undefined})
 booking.addEventListener('click',event=>{
   if(event.target.matches('[data-back]')) {note('');show(step-1)}
   if(!event.target.matches('[data-next]'))return
   if(step===0 && !selected().length) {note('Выберите хотя бы одну услугу.');return}
   if(step===1 && !start) {note('Выберите время визита.');return}
   note('')
   show(step+1)
   if(step===1) draw()
   if(step===2) document.querySelector('#summary').textContent=day+' · '+time.format(new Date(start))+' · '+fmt.format(currentQuote.total/100)+' · '+currentQuote.minutes+' мин'
 })
 for(const [id,offset] of [['prev-month',-1],['next-month',1]]) document.querySelector('#'+id).addEventListener('click',()=>{month.setUTCMonth(month.getUTCMonth()+offset);draw()})
 booking.addEventListener('submit',async event=>{
   event.preventDefault()
   if(step!==2||!start)return
   const button=event.submitter
   button.disabled=true
   const form=new FormData(booking)
   key ||= crypto.randomUUID()
   try {
     const payload={ids:form.getAll('services'),start,total:currentQuote.total,minutes:currentQuote.minutes,name:form.get('name'),phone:form.get('phone'),comment:form.get('comment'),consent:form.has('consent'),policy:booking.dataset.policy,key}
     const response=await fetch('/api/bookings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)})
     const data=await response.json()
     if(!response.ok) {
       if(response.status===409){show(1);await load(day)}
       throw new Error(data.error)
     }
     booking.replaceChildren()
     const title=document.createElement('h2');title.textContent='Заявка № '+data.number
     const status=document.createElement('p');status.textContent=data.status
     const details=document.createElement('p');details.textContent=data.details
     const manage=document.createElement('a');manage.href=data.manage;manage.className='button';manage.textContent='Проверить статус'
     const reminder=document.createElement('section')
     reminder.className='booking-link-note'
     const heading=document.createElement('h3')
     heading.textContent='Сохраните личную ссылку'
     const hint=document.createElement('p')
     hint.textContent='Сохраните её в заметках до закрытия страницы. По ссылке вы сможете узнать, подтвердил ли мастер визит, или отменить заявку. Оставьте ссылку у себя: она даёт доступ к вашей записи.'
     const linkField=document.createElement('input')
     linkField.type='text';linkField.readOnly=true;linkField.value=manage.href
     linkField.setAttribute('aria-label','Личная ссылка на вашу заявку')
     const copy=document.createElement('button')
     copy.type='button';copy.textContent='Скопировать ссылку'
     const feedback=document.createElement('p')
     feedback.setAttribute('role','status')
     copy.addEventListener('click',async ()=>{
       try{
         await navigator.clipboard.writeText(linkField.value)
         feedback.textContent='Ссылка скопирована. Теперь её можно вставить в заметки.'
       }catch{
         linkField.focus();linkField.select()
         feedback.textContent='Ссылка выделена. Выберите «Копировать» в меню устройства.'
       }
     })
     reminder.append(heading,hint,linkField,copy,feedback)
     booking.append(title,status,details,reminder,manage)
     if(data.telegram){const bot=document.createElement('a');bot.className='button subtle';bot.href=data.telegram;bot.textContent='Подключить Telegram';booking.append(' ',bot)}
     title.tabIndex=-1;title.focus()
   }catch(error){note(error.message)}finally{button.disabled=false}
 })
 updateQuote()
}


// Keep the select as the form value, including for fields inserted by the schedule editor.
{
 const popup=document.createElement('div')
 popup.className='kb-options'
 popup.id='kb-options'
 popup.setAttribute('role','listbox')
 popup.hidden=true
 document.body.append(popup)
 const controls=new WeakMap()
 let active=null
 let cursor=0
 function close(){
  if(!active)return
  controls.get(active).setAttribute('aria-expanded','false')
  controls.get(active).removeAttribute('aria-activedescendant')
  active=null
  popup.hidden=true
 }
 function highlight(index){
  const options=[...popup.children]
  cursor=Math.min(Math.max(0,index),options.length-1)
  options.forEach((item,i)=>item.classList.toggle('highlight',i===cursor))
  if(options[cursor]){
   controls.get(active).setAttribute('aria-activedescendant',options[cursor].id)
   options[cursor].scrollIntoView({block:'nearest'})
  }
 }
 function position(){
  if(!active)return
  const box=controls.get(active).getBoundingClientRect()
  const above=box.top-8,below=innerHeight-box.bottom-8
  const up=below<190&&above>below
  Object.assign(popup.style,{left:box.left+'px',width:box.width+'px',maxHeight:Math.max(44,Math.min(280,up?above:below))+'px',top:up?'auto':box.bottom+4+'px',bottom:up?innerHeight-box.top+4+'px':'auto'})
 }
 function open(select){
  close()
  active=select
  popup.setAttribute('aria-label',select.labels[0].firstChild.textContent.trim()||'Варианты')
  popup.replaceChildren(...[...select.options].map((option,i)=>{
   const item=document.createElement('div')
   item.setAttribute('role','option');item.id='kb-option-'+i
   item.setAttribute('aria-selected',String(option.selected))
   item.textContent=option.text
   item.onpointerdown=event=>event.preventDefault()
   item.onclick=()=>choose(i)
   return item
  }))
  popup.hidden=false
  controls.get(select).setAttribute('aria-expanded','true')
  position();highlight(select.selectedIndex)
 }
 function choose(i){
  if(!active||!active.options[i]||active.options[i].disabled)return
  const select=active
  close()
  select.selectedIndex=i
  controls.get(select).textContent=select.options[i].text
  for(const type of ['input','change'])select.dispatchEvent(new Event(type,{bubbles:true}))
 }
 function enhance(select){
  if(controls.has(select)||!select.labels?.length)return
  const label=select.labels[0],caption=label.firstChild.textContent.trim()
  const button=document.createElement('button')
  button.type='button';button.className='kb-select';button.setAttribute('role','combobox')
  button.setAttribute('aria-controls',popup.id);button.setAttribute('aria-expanded','false')
  controls.set(select,button)
  function sync(){
   button.textContent=select.selectedOptions[0]?.text||'Выберите вариант'
   button.setAttribute('aria-label',caption+' · '+button.textContent)
   button.disabled=select.disabled
   if(active===select){if(button.disabled)close();else open(select)}
  }
  select.hidden=true
  const field=document.createElement('div')
  label.before(field);field.append(label,button)
  button.onclick=()=>active===select?close():open(select)
  button.onblur=close
  button.onkeydown=event=>{
   if(event.key==='Escape'){close();return}
   if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
    event.preventDefault()
    if(active!==select)open(select)
    highlight(event.key==='Home'?0:event.key==='End'?select.length-1:cursor+(event.key==='ArrowDown'?1:-1))
   }else if(active===select&&['Enter',' '].includes(event.key)){event.preventDefault();choose(cursor)}
  }
  label.addEventListener('click',event=>{event.preventDefault();button.focus();button.click()})
  select.addEventListener('change',sync)
  select.addEventListener('invalid',event=>{event.preventDefault();queueMicrotask(()=>{button.focus();open(select)})})
  new MutationObserver(sync).observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','selected']})
  sync()
 }
 document.querySelectorAll('select').forEach(enhance)
 new MutationObserver(records=>{
  for(const record of records)for(const el of record.addedNodes){
   if(el.nodeType!==1)continue
   if(el.matches('select'))enhance(el)
   el.querySelectorAll('select').forEach(enhance)
  }
  if(active&&!active.isConnected)close()
 }).observe(document.body,{subtree:true,childList:true})
 document.addEventListener('pointerdown',event=>{if(active&&!popup.contains(event.target)&&event.target!==controls.get(active))close()})
 window.addEventListener('resize',position)
 document.addEventListener('scroll',position,true)
}
