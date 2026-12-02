import {filterGroup} from './filters.mjs'
import {escape as e, money, statuses, visitTime} from './catalog.mjs'
const portrait = '/media/portrait.jpg'
const certificate = '/media/certificate.jpg'
export const link = (url, label, style = '') => `<a class="${style}" href="${e(url)}">${e(label)}</a>`
const primary = (url='/booking', label='Записаться') => link(url,label,'button')
const image = (path, alt) => path?.startsWith('/media/') ? `<img src="${e(path)}" alt="${e(alt)}" loading="lazy">` : ''
const block = (title, body) => `<section class="wrap"><h1>${e(title)}</h1>${body}</section>`
const promoCard=(p,archived=false)=>`<article class="promo">${image(p.image_path,p.title)}<h3>${e(p.title)}</h3>${p.body?`<p>${e(p.body)}</p>`:''}${archived?`<p class="muted">Завершилась ${e(visitTime(p.ends_at))}</p>`:''}${!archived&&p.cta?primary('/booking',p.cta):''}</article>`
const priced = s => s.active && s.price_minor != null && s.duration_min != null
const terms = s => priced(s) ? `${money(s.price_minor)} · ${s.duration_min} мин` : 'Запись пока закрыта'
const cards = services => services.map(s => `<article class="card service-card">${image(s.image_path,s.title)}<h2>${link('/services/'+s.slug,s.title)}</h2><p>${e(s.description)}</p><div class="service-card-footer"><span>${terms(s)}</span>${link('/services/'+s.slug,'Подробнее','service-more')}</div></article>`).join('')
const catalogScene = `<figure class="catalog-scene"><span>Иллюстрация к каталогу</span></figure>`
function works(items,services) {
  return items.map(w => `<article class="card work" data-tags="${e(JSON.stringify(w.tags||[]))}" data-services="${e(JSON.stringify(w.service_slugs||[]))}">
  ${w.before_path && w.after_path ? `<div class="compare" style="aspect-ratio:${e(w.aspect)};--split:50%;--before:${e(w.before_position)};--after:${e(w.after_position)}">
    ${image(w.after_path,'После')}${image(w.before_path,'До')}<span>До</span><span>После</span><i></i>
    <input type="range" min="0" max="100" value="50" aria-label="Доля фотографии до процедуры">
  </div>` : `<a href="${e(w.image_path)}" aria-label="Открыть фотографию">${image(w.image_path,w.description)}</a>`}
  ${w.title?`<h3>${e(w.title)}</h3>`:''}${w.description?`<p>${e(w.description)}</p>`:''}<div class="inline">${services.filter(s=>(w.service_slugs||[]).includes(s.slug)).map(s=>link('/services/'+s.slug,s.title)).join(' ')}</div>${w.review?reviews([w.review]):''}</article>`).join('')
}
function reviews(items) {
 return items.map(r=>`<article class="card"><p aria-label="Оценка ${r.rating} из 5">${'★'.repeat(r.rating)}</p><blockquote>${e(r.body)}</blockquote><p class="muted">${e(r.display_name)} · Визит ${new Date(r.visited_at||r.created_at).toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'})}${r.service_title?' · '+e(r.service_title):''}</p></article>`).join('')
}
export function layout(title, body, context={}, path='/', privatePage=false) {
 const d=context.publicData??{}
 const description=d.seo_description || 'Оформление бровей в Минеральных Водах. Услуги мастера Ксении и онлайн-запись.'
 const canonical=process.env.APP_URL ? new URL(path,process.env.APP_URL).href : ''
 const service=context.services?.find(s=>path==='/services/'+s.slug)
 const schema=path==='/'?{'@type':'BeautySalon',name:'KSENY BROWSS',address:{'@type':'PostalAddress',addressLocality:'Минеральные Воды',...(d.address?{streetAddress:d.address}:{})}}:service?{'@type':'Service',name:service.title,description:service.description,provider:{'@type':'BeautySalon',name:'KSENY BROWSS'}}:null
 return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${e(title)} · KSENY BROWSS</title><meta name="description" content="${e(description)}"><meta property="og:title" content="${e(title)} · KSENY BROWSS">
 <meta property="og:description" content="${e(description)}">${privatePage ? '<meta name="robots" content="noindex,nofollow">' : canonical ? `<link rel="canonical" href="${e(canonical)}"><meta property="og:url" content="${e(canonical)}">` : ''}
 ${schema&&!privatePage?`<script type="application/ld+json">${JSON.stringify({'@context':'https://schema.org',...schema,...(canonical?{url:canonical}:{})}).replace(/</g,'\\u003c')}</script>`:''}
 <link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/editorial.css">${path==='/admin'?'<link rel="stylesheet" href="/admin.css"><script defer src="/admin.js"></script>':''}<link rel="icon" href="/favicon.svg"><script src="/site.js" defer></script></head>
 <body class="${path==='/admin'?'admin-body':path==='/'?'home-body':path==='/services'||path.startsWith('/services/')?'services-body':''}"><a class="skip" href="#main">К содержанию</a><header class="header"><div class="header-inner">
 <a class="brand" href="/">KSENY BROWSS<span>BROW ARTIST</span></a>
 <button type="button" class="menu" aria-expanded="false" aria-controls="navigation"><span class="menu-icon" aria-hidden="true"></span><span class="menu-label">Меню</span></button>
 <nav id="navigation" aria-label="Основная навигация">${[['/','Главная'],['/services','Услуги'],['/promotions','Акции'],['/about','О мастере'],...(context.works?.length?[['/portfolio','Работы']]:[]),...(context.reviews?.length?[['/reviews','Отзывы']]:[])].map(([url,label])=>`<a href="${url}"${path===url?' aria-current="page"':''}>${label}</a>`).join('')}</nav>
 <div class="header-book">${primary()}</div></div></header><main id="main">${body}</main>
 <footer><div class="wrap footer"><a class="brand" href="/">KSENY BROWSS</a><span>Минеральные Воды</span>${link('/privacy','Политика конфиденциальности')}${link('/consent','Согласие')}</div></footer>
 ${path.startsWith('/booking')||path.startsWith('/admin')||privatePage?'':'<div class="mobile-book">'+primary()+'</div>'}</body></html>`
}
export function page(path, c, params) {
 const d=c.publicData
 const contact = `<p>Минеральные Воды${d.address?', '+e(d.address):''}</p>${d.address?link('https://yandex.ru/maps/?text='+encodeURIComponent('Минеральные Воды, '+d.address),'Показать на карте'):''}
 ${d.contact?'<p>'+e(d.contact)+'</p>':''}${d.social?.startsWith('https://')?link(d.social,'Социальные сети'):''}${d.hours?'<p>'+e(d.hours)+'</p>':''}`
 const portraitHtml = `<img src="${portrait}" alt="Ксения, мастер-бровист" width="960" height="1280" loading="lazy">`
 const about = `<p class="eyebrow">О мастере</p><h2>${e(d.name||'Ксения')}</h2><p>${e(d.bio||'Мастер-бровист в Минеральных Водах.')}</p>`
 const certificates=d.certificates??(d.certificate_path?[{path:d.certificate_path,title:d.certificate_title}]:[])
 const originals=(d.original_certificate??!d.certificate_path)?[{path:certificate,title:'Расширенный базовый курс мастер-бровиста'}]:[]
 const cert=c.certificate?[...originals,...certificates].filter(c=>c.path?.startsWith('/media/')&&!c.path.includes('/drafts/')).map(c=>`<figure><a href="${e(c.path)}" aria-label="Увеличить сертификат: ${e(c.title)}"><img src="${e(c.path)}" alt="${e(c.title)}" width="960" height="1280" loading="lazy"></a><figcaption>${e(c.title)}</figcaption></figure>`).join(''):''
 switch(path) {
 case '/': return ['Красота в деталях',`<section class="hero"><div class="hero-copy"><p class="eyebrow">Минеральные Воды</p><h1>Красота<br>в <em>деталях</em></h1><p>Оформление бровей, которое подчёркивает вашу естественность.</p><div class="hero-actions">${primary()}${link('/about','О мастере','text-link')}</div></div><div class="hero-image">${portraitHtml.replace('loading="lazy"','fetchpriority="high"')}</div><div class="hero-intro" aria-hidden="true"><div class="intro-seam"></div><svg viewBox="0 0 170 50" fill="none"><path d="M7 34C22 23 43 14 67 19c7 2 11 5 15 9M163 34c-15-11-36-20-60-15-7 2-11 5-15 9M18 29c19-7 34-7 48-5m86 5c-19-7-34-7-48-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></div></section>
 ${c.promotions.length?`<section class="wrap active-promos" aria-labelledby="promo-heading"><h2 id="promo-heading">Активные акции</h2><div class="grid">${c.promotions.map(p=>promoCard(p)).join('')}</div><p>${link('/promotions','Все акции')}</p></section>`:''}
 <section class="wrap catalog-section"><div class="section-head"><h2>Услуги</h2>${link('/services','Все услуги','text-link')}</div><div class="catalog-layout">${catalogScene}<div class="grid catalog-cards">${cards(c.services)}</div></div></section>
 <section class="feature"><div>${about}${link('/about','Подробнее о мастере','button subtle')}</div>${cert||portraitHtml}</section>
 ${c.works.some(w=>w.featured)?`<section class="wrap"><h2>Избранные работы</h2><div class="grid">${works(c.works.filter(w=>w.featured),c.services)}</div></section>`:''}
 ${c.reviews.length?`<section class="wrap"><h2>Отзывы</h2><div class="grid">${reviews(c.reviews.slice(0,3))}</div></section>`:''}
 <section class="wrap"><h2>Контакты</h2>${contact}</section>
 <section class="wrap"><h2>Частые вопросы</h2>${(d.faq||[{q:'Когда визит будет подтверждён?',a:'После отправки заявки мастер проверит время. Статус можно посмотреть по ссылке, которую вы получите при записи.'},{q:'Можно ли выбрать несколько услуг?',a:'Да. При записи можно выбрать совместимые услуги и увидеть общую стоимость и длительность.'}]).map(f=>`<details><summary>${e(f.q)}</summary><p>${e(f.a)}</p></details>`).join('')}</section>`]
 case '/promotions': return ['Акции',block('Акции',`<div class="active-promos"><h2>Активные акции</h2>${c.promotions.length?`<div class="grid">${c.promotions.map(p=>promoCard(p)).join('')}</div>`:'<p>Сейчас активных акций нет.</p>'}</div><section class="active-promos"><h2>Завершённые акции</h2>${c.pastPromotions?.length?`<div class="grid">${c.pastPromotions.map(p=>promoCard(p,true)).join('')}</div>`:'<p>Архив пока пуст.</p>'}</section>`)]
 case '/services': return ['Услуги',block('Услуги',`<div class="catalog-layout">${catalogScene}<div class="grid catalog-cards">${cards(c.services)}</div></div>`)]
 case '/about': return ['О мастере',block('О мастере',`<div class="bio">${portraitHtml}<div><h2>${e(d.name||'Ксения')}</h2><p>${e(d.bio||'Мастер-бровист в Минеральных Водах.')}</p>${contact}${primary()}</div></div>${cert?`<div class="credential"><h2>Обучение и сертификаты</h2>${cert}</div>`:''}`)]
 case '/portfolio': {
  const available=c.services.filter(s=>c.works.some(w=>w.service_slugs?.includes(s.slug)))
  const tags=[...new Set(c.works.flatMap(w=>w.tags||[]))]
  const filters=available.length||tags.length?`<div id="work-filters">${available.length?`${filterGroup('Услуги в работе','work-service',available.map(s=>[s.slug,s.title]),null,true)}`:''}${tags.length?`${filterGroup('Тег работы','work-tag',[['','Все теги'],...tags.map(t=>[t,t])],'')}`:''}<button type="button" class="subtle" data-reset hidden>Сбросить фильтры</button><p role="status" data-count></p></div>`:''
  return ['Работы',block('Работы',c.works.length?filters+'<div class="grid">'+works(c.works,c.services)+'</div>':'<p>Здесь появятся фотографии работ.</p>')]
 }
 case '/reviews': return ['Отзывы',block('Отзывы',c.reviews.length?`<p>Средняя оценка: ${(c.reviews.reduce((sum,r)=>sum+r.rating,0)/c.reviews.length).toLocaleString('ru-RU',{maximumFractionDigits:1})} из 5</p><div class="grid">${reviews(c.reviews)}</div>`:'<p>Опубликованных отзывов пока нет.</p>')]
 case '/privacy': return ['Политика конфиденциальности',block('Политика конфиденциальности',`<p class="prose">${e(d.privacy||'Текст политики появится после утверждения владельцем.')}</p>`)]
 case '/consent': return ['Согласие',block('Согласие на обработку данных',`<p class="prose">${e(d.consent||'Текст согласия появится после утверждения владельцем.')}</p>`)]
 case '/booking': return ['Онлайн-запись',block('Онлайн-запись',c.booking && c.services.some(priced)?
 `<form id="booking" class="panel" data-horizon="${c.horizon}" data-policy="${e(d.policy_version)}">
 <ol class="steps"><li aria-current="step">Услуги</li><li>Дата и время</li><li>Контакты</li></ol>
 <fieldset><legend>Выберите услуги</legend>${c.services.filter(priced).map(s=>`<label class="choice"><input type="checkbox" name="services" value="${s.id}" data-price="${s.price_minor}" data-minutes="${s.duration_min}" ${params.get('service')===s.slug?'checked':''}><span>${e(s.title)}<small>${terms(s)}</small></span></label>`).join('')}<p id="quote" aria-live="polite"></p><button type="button" data-next>Выбрать время</button></fieldset>
 <fieldset hidden><legend>Дата и время визита</legend><div class="calendar-head"><button type="button" id="prev-month" aria-label="Предыдущий месяц">‹</button><strong id="month"></strong><button type="button" id="next-month" aria-label="Следующий месяц">›</button></div><div id="calendar" class="calendar"></div><div id="slots" class="inline"></div><p class="muted">Время Минеральных Вод</p><div class="inline"><button type="button" class="subtle" data-back>Назад</button><button type="button" data-next>Указать контакты</button></div></fieldset>
 <fieldset hidden><legend>Контакты</legend><p id="summary"></p><label>Имя<input required name="name" autocomplete="given-name" maxlength="80"></label><label>Телефон<input required name="phone" type="tel" autocomplete="tel" maxlength="24"></label><label>Комментарий<textarea name="comment" maxlength="500"></textarea></label><p><a href="/privacy" target="_blank">Как обрабатываются мои данные</a></p><label class="choice"><input type="checkbox" name="consent" required><span>Даю <a href="/consent" target="_blank">согласие на обработку данных для записи</a></span></label><div class="inline"><button type="button" class="subtle" data-back>Назад</button><button>Отправить заявку</button></div></fieldset>
 <p id="booking-message" role="status" tabindex="-1"></p></form>`:'<p>Онлайн-запись пока закрыта. Здесь появится расписание, когда мастер откроет запись.</p>'+link('/services','Посмотреть услуги'))]
 default: {
  const s=c.services.find(s=>path==='/services/'+s.slug)
  if(!s) return null
  return [s.title,block(s.title,`<p>${link('/services','Все услуги')}</p><div class="service-feature"><div class="service-photo">${image(s.image_path,s.title)}</div><div class="service-copy"><p>${e(s.description)}</p><p>${terms(s)}</p>${s.result?'<h2>Результат</h2><p>'+e(s.result)+'</p>':''}${s.recommendations?'<h2>Рекомендации</h2><p>'+e(s.recommendations)+'</p>':''}${priced(s)?primary('/booking?service='+s.slug):''}</div></div><div class="grid">${works(c.works.filter(w=>(w.service_slugs||[]).includes(s.slug)),c.services)}</div>`)]
 }
 }
}
export function managePage(a, token, reviewToken, publicData, day, slots=[]) {
 const proposal=a.status==='pending'&&a.move_reason
 const credentials=`<input type="hidden" name="token" value="${e(token)}"><input type="hidden" name="version" value="${a.version}">`
 const answer=(action,body,label)=>`<form action="/api/bookings/answer" method="post">${credentials}<input type="hidden" name="action" value="${action}">${body}<button>${label}</button></form>`
 return block('Ваша заявка',`<div class="panel"><h2>Заявка № ${a.public_number}</h2><p>${proposal?'Мастер предложил перенести визит':statuses[a.status]}</p>${proposal?`<p>Прежнее время · ${visitTime(a.move_from)}</p><p>Причина · ${e(a.move_reason)}</p><strong>Предложенное время</strong>`:''}<p>${visitTime(a.start_at)} · ${a.duration_min} мин · ${money(a.total_minor)}</p>
 <ul>${a.appointment_services.map(s=>`<li>${e(s.title)}</li>`).join('')}</ul>
 ${proposal?`${answer('accept','','Мне подходит')}<details open><summary>Выбрать другой день</summary><form action="/booking/manage"><input type="hidden" name="visit" value="${a.id}"><label>Дата<input type="date" name="day" required value="${e(day||'')}"></label><button>Показать время</button></form>${day?(slots.length?answer('alternative','<label>Свободное время<select name="start">'+slots.map(s=>`<option value="${e(s.slot)}">${visitTime(s.slot)}</option>`).join('')+'</select></label>','Отправить мастеру'):'<p>В этот день свободного времени нет.</p>'):''}</details>${answer('cancel','<label class="choice"><input type="checkbox" required>Подтверждаю отмену</label>','Отменить визит')}`:
 ['pending','confirmed'].includes(a.status)?`<form action="/api/bookings/cancel" method="post"><input type="hidden" name="token" value="${e(token)}"><label class="choice"><input type="checkbox" name="confirm" required>Подтверждаю отмену визита</label><button>Отменить заявку</button></form>`:''}
 ${publicData.contact?'<p>Связаться с мастером: '+e(publicData.contact)+'</p>':''}
 ${reviewToken?primary('/review#'+reviewToken,'Оставить отзыв'):''}</div>`)
}
export function reviewPage(token,services=[]) {
 return block('Отзыв о визите',`<form class="panel" method="post" action="/api/reviews"><input type="hidden" name="token" value="${e(token)}">
 <fieldset class="review-stars"><legend>Оценка</legend><div>${[1,2,3,4,5].map(n=>`<label><input type="radio" name="rating" value="${n}" aria-label="${n} из 5" required><span aria-hidden="true">★</span></label>`).join('')}</div></fieldset>${services.length?`<label>Услуга<select name="service"><option value="">Визит в целом</option>${services.map(s=>`<option value="${e(s.service_id)}">${e(s.title)}</option>`).join('')}</select></label>`:''}<label>Имя для публикации<input name="name" maxlength="60" required></label><label>Ваш отзыв<textarea name="body" maxlength="2000"></textarea></label><label class="choice"><input type="checkbox" name="consent" required>Согласен(на) на публикацию имени, отзыва, даты визита и выбранной услуги</label><button>Отправить на модерацию</button></form>`)
}
