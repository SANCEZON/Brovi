import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {timingSafeEqual,randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {catalog,escape as e,statuses,money,visitTime} from './lib/catalog.mjs'
import {configured,env,Failure,rest,rpc,first,db,apiKeyHeaders} from './lib/db.mjs'
import {book,resolveToken,appointment,hash,ids,validDay,tokenPattern,text,tokenFor} from './lib/domain.mjs'
import {layout,page,managePage,reviewPage,link} from './lib/views.mjs'
import {cleanupMedia} from './lib/admin-media.mjs'
import {adminUser,loginPage,login,adminPage,adminMutation} from './lib/admin.mjs'
import {handleUpdate,runNotifications} from './lib/telegram.mjs'
const appUrl=env.APP_URL||env.DEPLOY_PRIME_URL||env.URL||'http://localhost:'+ (env.PORT||3000)
const external=Boolean(env.NETLIFY||env.AWS_LAMBDA_FUNCTION_NAME)||!['localhost','127.0.0.1'].includes(new URL(appUrl).hostname)
const origin=new URL(appUrl).origin
const trustedOrigins=new Set([origin])
for(const candidate of [env.DEPLOY_URL,env.DEPLOY_PRIME_URL]){
 if(candidate && (env.NETLIFY||env.AWS_LAMBDA_FUNCTION_NAME)){
  const providerUrl=new URL(candidate)
  if(providerUrl.protocol==='https:')trustedOrigins.add(providerUrl.origin)
 }
}
const privateContent={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}
const safeHeaders={
 'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'",
 'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
}
const cookie=(name,value,age)=>name+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(origin.startsWith('https:')?'; Secure':'')
const headers=(res,status,type,extra={})=>res.writeHead(status,{...safeHeaders,...privateContent,'Content-Type':type,...extra})
const json=(res,status,data)=>{headers(res,status,'application/json; charset=utf-8');res.end(JSON.stringify(data))}
const html=(res,status,title,body,c={},path='/',priv=false)=>{
 headers(res,status,'text/html; charset=utf-8',priv?{}:{'X-Robots-Tag':'index, follow','Cache-Control':'public, max-age=0, must-revalidate'})
 res.end(layout(title,body,c,path,priv))
}
const redirect=(res,path,extra={})=>{headers(res,303,'text/plain',{Location:path,...extra});res.end()}
const plain=(res,status,message,type='text/plain; charset=utf-8')=>{headers(res,status,type);res.end(message)}
const matchSecret=(expected,received)=>{
 if(!expected||typeof received!=='string')return false
 const a=Buffer.from(expected),b=Buffer.from(received)
 return a.length===b.length&&timingSafeEqual(a,b)
}
const getCookie=(req,name)=>req.headers.cookie?.split(';').map(c=>c.trim()).find(c=>c.startsWith(name+'='))?.slice(name.length+1)
function ensureOrigin(req, netlifyRequestUrl){
 const source=req.headers.origin
 const target=netlifyRequestUrl?.origin||origin
 const matches=source===target ||
  ((!source||source==='null')&&req.headers['sec-fetch-site']==='same-origin')
 if(matches){
  if(trustedOrigins.has(target))return
  if(!netlifyRequestUrl)throw new Failure(403,'Запрос с другого сайта отклонён.')
  const projectHost=new URL(appUrl).hostname
  const suffix='--'+projectHost
  const host=netlifyRequestUrl.hostname
  if(netlifyRequestUrl.protocol==='https:' && !netlifyRequestUrl.port &&
    /^[a-z0-9-]+\.netlify\.app$/.test(projectHost) && host.endsWith(suffix) &&
    /^[a-f0-9]{24}$/.test(host.slice(0,-suffix.length)))return
 }
 throw new Failure(403,'Запрос с другого сайта отклонён.')
}
async function readBody(req,limit=64*1024){
 const chunks=[]
 let size=0
 for await(const part of req){size+=part.length;if(size>limit)throw new Failure(413,'Слишком большой запрос.');chunks.push(part)}
 return Buffer.concat(chunks)
}
async function payload(req){
 const body=(await readBody(req)).toString('utf8')
 if(req.headers['content-type']?.startsWith('application/json')){
  try{const input=JSON.parse(body);if(!input||Array.isArray(input)||typeof input!=='object')throw Error();return input}catch{throw new Failure(400,'Неверный формат запроса.')}
 }
 const raw=new URLSearchParams(body)
 const result=Object.fromEntries(raw)
 for(const key of ['ids','related'])if(raw.has(key))result[key]=raw.getAll(key)
 return result
}
const studio=()=>first('studio?id=eq.1')
const accepting=s=>env.BOOKING_ENABLED==='true'&&!!s?.public_data?.privacy&&!!s.public_data.consent&&!!s.public_data.policy_version
async function rate(req,kind,max){
 if(!configured)return
 const forwarded=env.TRUST_PROXY==='true'?req.headers['x-forwarded-for']?.split(',').at(-1)?.trim():null
 const bucket=hash(kind+':'+(forwarded||req.socket.remoteAddress)+':'+env.SUPABASE_SERVICE_ROLE_KEY)
 if(!await rpc('tick_limit',{p_bucket:bucket,p_max:max}))throw new Failure(429,'Слишком много запросов. Попробуйте через минуту.')
}
async function context(includeArchive=false){
 const base={services:catalog,publicData:{},works:[],reviews:[],promotions:[],booking:false,horizon:30,certificate:env.CERTIFICATE_PUBLIC==='true'||!external}
 if(!configured)return base
 const now=new Date().toISOString()
 const [s,services,works,reviews,promotions,pastPromotions]=await Promise.all([
  studio(),rest('services?archived=eq.false&order=sort_order'),rest('portfolio?published=eq.true&order=sort_order'),
  rest('reviews?published=eq.true&order=created_at.desc'),rest('promotions?active=eq.true&starts_at=lte.'+now+'&ends_at=gt.'+now+'&order=sort_order'),
  includeArchive?rest('promotions?active=eq.true&ends_at=lte.'+now+'&order=ends_at.desc'):[]
 ])
 return {...base,services,works:works.map(w=>({...w,review:reviews.find(r=>r.appointment_id===w.review_id)})),reviews,promotions,pastPromotions,publicData:s.public_data,booking:accepting(s),horizon:s.horizon}
}
const protectedPage=(res,title,body,path,status=200,c={})=>html(res,status,title,`<section class="wrap"><h1>${e(title)}</h1>${body}</section>`,c,path,true)
const exchangeForm=path=>`<form id="token-exchange" class="panel" method="post" action="${path}"><label>Код из защищённой ссылки<input name="token" required maxlength="48" autocomplete="off"></label><button>Открыть</button></form>`
async function reviewToken(a){
 if(a.status!=='completed'||await first('reviews?appointment_id=eq.'+a.id))return null
 const token=tokenFor('review',a.id)
 await rest('booking_tokens?on_conflict=hash',{method:'POST',data:{
  hash:hash(token),appointment_id:a.id,purpose:'review',expires_at:new Date(Date.parse(a.start_at)+90*86400000).toISOString()
 },preference:'resolution=ignore-duplicates'})
 return token
}
const files={
 '/admin.js':['public/admin.js','text/javascript; charset=utf-8'],'/admin.css':['public/admin.css','text/css; charset=utf-8'],
 '/site.css':['public/site.css','text/css; charset=utf-8'],'/site.js':['public/site.js','text/javascript; charset=utf-8'],
 '/editorial.css':['public/editorial.css','text/css; charset=utf-8'],
 '/brow-studio.jpg':['public/images/brow-studio.jpg','image/jpeg'],
 '/favicon.svg':['public/favicon.svg','image/svg+xml'],
 '/media/portrait.jpg':['assets/photos/portrait.jpg','image/jpeg'],
 '/media/certificate.jpg':['assets/photos/certificate.jpg','image/jpeg']
}
async function asset(req,res,path) {
 if(Object.hasOwn(files,path)){
  if(path==='/media/certificate.jpg'&&env.CERTIFICATE_PUBLIC!=='true'&&external)return plain(res,404,'Не найдено')
  const [file,type]=files[path]
  const data=await readFile(resolve(process.cwd(),file)).catch(error=>{
   if(error.code!=='ENOENT'||!import.meta.url)throw error
   return readFile(new URL(file,import.meta.url))
  })
  headers(res,200,type,{'Cache-Control':'public, max-age=3600'})
  return res.end(data)
 }
 const match=path.match(/^\/media\/(published|drafts)\/([a-f0-9-]+\.(jpg|png|webp))$/)
 if(!match)return plain(res,404,'Не найдено')
 const [,bucket,filename,extension]=match
 if(bucket==='drafts'&&!await adminUser(getCookie(req,'admin')))throw new Failure(403,'Войдите как мастер.')
 if(!configured)throw new Failure(503,'Хранилище не настроено.')
 const response=await fetch(env.NEXT_PUBLIC_SUPABASE_URL+'/storage/v1/object/'+(bucket==='published'?'public/':'authenticated/')+bucket+'/'+filename,{
  headers:bucket==='drafts'?apiKeyHeaders(env.SUPABASE_SERVICE_ROLE_KEY):{},signal:AbortSignal.timeout(8000)
 })
 if(!response.ok)return plain(res,404,'Фотография не найдена')
 headers(res,200,extension==='jpg'?'image/jpeg':'image/'+extension,bucket==='published'?{'Cache-Control':'public,max-age=3600'}:{})
 res.end(Buffer.from(await response.arrayBuffer()))
}
async function upload(req,res){
 const type=req.headers['content-type']||''
 if(!type.startsWith('multipart/form-data;'))throw new Failure(400,'Выберите изображение.')
 const data=await readBody(req,5*1024*1024+8192)
 let form
 try{form=await new Response(data,{headers:{'content-type':type}}).formData()}catch{throw new Failure(400,'Файл не удалось прочитать.')}
 const file=form.get('image')
 if(!(file instanceof File)||!file.size||file.size>5*1024*1024)throw new Failure(400,'Допустимый размер файла — до 5 МБ.')
 const content=Buffer.from(await file.arrayBuffer())
 const jpg=content.subarray(0,3).equals(Buffer.from([255,216,255]))&&content.subarray(-2).equals(Buffer.from([255,217]))
 const png=content.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&content.subarray(-8,-4).toString()==='IEND'
 const webp=content.length>=12&&content.subarray(0,4).toString()==='RIFF'&&content.subarray(8,12).toString()==='WEBP'&&content.readUInt32LE(4)+8===content.length
 if(!(jpg||png||webp))throw new Failure(400,'Допустимы изображения JPEG, PNG и WebP.')
 const ext=jpg?'jpg':png?'png':'webp'
 const filename=randomUUID()+'.'+ext
 await db('/storage/v1/object/drafts/'+filename,{method:'POST',data:content,binary:jpg?'image/jpeg':'image/'+ext})
 const target='/media/drafts/'+filename
 return json(res,201,{path:target})
}
export async function handleRequest(req,res,netlifyRequestUrl){
 const url=new URL(req.url,origin)
 const path=url.pathname
 const isPost=req.method==='POST'
 const api=path.startsWith('/api/')
 try {
  if(!['GET','POST'].includes(req.method))throw new Failure(405,'Метод не поддерживается.')
  if(!isPost&&(Object.hasOwn(files,path)||path.startsWith('/media/')))return await asset(req,res,path)
  if(isPost&&!['/api/telegram/webhook','/api/internal/notifications/run'].includes(path))ensureOrigin(req,netlifyRequestUrl)
  if(path==='/api/telegram/webhook'&&isPost){
   if(!matchSecret(env.TELEGRAM_WEBHOOK_SECRET,req.headers['x-telegram-bot-api-secret-token']))throw new Failure(403,'Запрос отклонён.')
   await rate(req,'telegram',120)
   await handleUpdate(await payload(req))
   return json(res,200,{ok:true})
  }
  if(path==='/api/internal/notifications/run'&&isPost){
   if(!matchSecret(env.CRON_SECRET,req.headers.authorization?.replace(/^Bearer /,'')))throw new Failure(403,'Запрос отклонён.')
   const [notifications]=await Promise.all([runNotifications(),cleanupMedia()])
   return json(res,200,notifications)
  }
  if(['/admin','/admin/media','/admin/slots'].includes(path)){
   if(!configured)throw new Failure(503,'Для входа настройте Supabase.')
   const form=isPost&&path==='/admin'?await payload(req):null
   if(form?.action==='login'){
    await rate(req,'login',8)
    const session=await login(form)
    return redirect(res,'/admin',{'Set-Cookie':cookie('admin',session.access_token,session.expires_in)})
   }
   if(!await adminUser(getCookie(req,'admin'))){
    if(isPost||path==='/admin/slots')throw new Failure(401,'Войдите как мастер.')
    return html(res,200,'Вход для мастера',loginPage(),{},path,true)
   }
   if(path==='/admin/slots'&&!isPost){
    const date=url.searchParams.get('date')
    if(!validDay(date))throw new Failure(400,'Выберите дату.')
    return json(res,200,await rpc('availability',{p_day:date,p_ids:ids(url.searchParams.get('services')?.split(','))}))
   }
   if(path==='/admin/media'&&isPost)return await upload(req,res)
   if(form?.action==='logout')return redirect(res,'/admin',{'Set-Cookie':cookie('admin','',0)})
   const s=await studio()
   if(form){
    const tab=await adminMutation(form,s,'admin:'+env.ADMIN_USER_ID)
    if(['services','settings','portfolio','promotions'].includes(tab))await cleanupMedia().catch(()=>console.warn('Очистка медиа отложена до запуска планировщика.'))
    if(req.headers.accept==='application/json')return json(res,200,{tab})
    return redirect(res,'/admin?tab='+tab)
   }
   return html(res,200,'Админ-панель',await adminPage(url.searchParams,s),{},path,true)
  }
  if(path==='/api/services'&&!isPost){
   const c=await context()
   return json(res,200,c.services)
  }
  if(path==='/api/availability'&&!isPost){
   await rate(req,'availability',90)
   const s=await studio()
   if(!accepting(s))throw new Failure(503,'Онлайн-запись пока закрыта.')
   const date=url.searchParams.get('date')
   if(!validDay(date))throw new Failure(400,'Выберите дату.')
   return json(res,200,await rpc('availability',{p_day:date,p_ids:ids(url.searchParams.get('serviceIds')?.split(','))}))
  }
  if(path==='/api/bookings'&&isPost){
   await rate(req,'book',12)
   const s=await studio()
   if(!accepting(s))throw new Failure(503,'Онлайн-запись пока закрыта.')
   const {row,manage,link:bot}=await book(await payload(req),s)
   let username=env.TELEGRAM_BOT_TOKEN&&env.TELEGRAM_BOT_USERNAME
   try{
    await rest('appointments?id=eq.'+row.id+'&web_origin=is.null',{method:'PATCH',data:{web_origin:netlifyRequestUrl?.origin||origin}})
    if(!username)username=(await first('telegram_bot_config?id=eq.true&select=username'))?.username
   }catch{console.warn('Настройки Telegram для заявки временно недоступны.')}
   return json(res,201,{number:row.public_number,status:statuses[row.status],details:visitTime(row.start_at)+' · '+row.duration_min+' мин · '+money(row.total_minor),
    manage:'/booking/manage#'+manage,telegram:/^[A-Za-z0-9_]+$/.test(username||'')?'https://t.me/'+username+'?start='+bot:null})
  }
  if(['/booking/manage','/review'].includes(path)){
   const manage=path==='/booking/manage',purpose=manage?'manage':'review',name=manage?'visit':'review'
   if(isPost){
    await rate(req,'exchange',20)
    const {token}=await payload(req)
    const entry=await resolveToken(token,purpose)
    const visit=entry.appointment_id
    return redirect(res,path+'?visit='+visit,{'Set-Cookie':cookie(name+'_'+visit,token,1800)})
   }
   const visit=url.searchParams.get('visit')
   const token=/^[0-9a-f-]{36}$/.test(visit||'')?getCookie(req,name+'_'+visit):null
   if(!token)return protectedPage(res,manage?'Управление записью':'Отзыв о визите',exchangeForm(path),path)
   try{
    const row=await resolveToken(token,purpose)
    if(row.appointment_id!==visit)throw new Failure(404,'Откройте личную ссылку заново.')
    if(!manage)return html(res,200,'Отзыв о визите',reviewPage(token,await rest('appointment_services?appointment_id=eq.'+visit+'&select=service_id,title')),{},path,true)
    await rpc('expire_pending')
    const a=await appointment(row.appointment_id)
    const s=await studio()
    const day=url.searchParams.get('day')
    const slots=a.move_reason&&/^\d{4}-\d{2}-\d{2}$/.test(day||'')?await rpc('alternative_slots',{p_id:a.id,p_day:day}):[]
    return html(res,200,'Ваша заявка',managePage(a,token,await reviewToken(a),s.public_data,day,slots),{},path,true)
   }catch(error){if(error.status!==404)throw error;return protectedPage(res,'Откройте защищённую ссылку',exchangeForm(path),path,404)}
  }
  if(['/api/bookings/cancel','/api/bookings/answer'].includes(path)&&isPost){
   await rate(req,'cancel',12)
   const f=await payload(req)
   if(path.endsWith('/cancel')&&f.confirm!=='on')throw new Failure(403,'Подтвердите отмену по защищённой ссылке.')
   const row=await resolveToken(f.token,'manage')
   if(!matchSecret(getCookie(req,'visit_'+row.appointment_id),f.token))throw new Failure(403,'Откройте личную ссылку заново.')
   if(path.endsWith('/answer'))await rpc('answer_move',{p_id:row.appointment_id,p_version:Number(f.version),p_action:f.action,p_start:f.start||null})
   else await rpc('transition_booking',{p_id:row.appointment_id,p_status:'cancelled',p_actor:'client'})
   return redirect(res,'/booking/manage?visit='+row.appointment_id)
  }
  if(path==='/api/reviews'&&isPost){
   await rate(req,'review',10)
   const f=await payload(req),rating=Number(f.rating)
   if(f.consent!=='on'||!Number.isInteger(rating)||rating<1||rating>5||!tokenPattern.test(f.token))
   throw new Failure(400,'Проверьте оценку, согласие и ссылку.')
   const entry=await resolveToken(f.token,'review')
   if(!matchSecret(getCookie(req,'review_'+entry.appointment_id),f.token))throw new Failure(403,'Откройте ссылку на отзыв заново.')
   await rpc('submit_service_review',{p_service:f.service||null,p_hash:hash(f.token),p_rating:rating,p_body:text(f.body||'',0,2000),p_name:text(f.name,1,60)})
   return protectedPage(res,'Спасибо за отзыв','<p>Отзыв отправлен мастеру на модерацию.</p>','/review')
  }
  if(path==='/robots.txt'&&!isPost)return plain(res,200,'User-agent: *\nDisallow: /admin\nDisallow: /api\nDisallow: /booking/manage\nDisallow: /review$\nSitemap: '+origin+'/sitemap.xml\n')
  if(path==='/sitemap.xml'&&!isPost){
   const c=await context()
   const urls=['/','/about','/services','/portfolio','/reviews','/promotions','/booking','/privacy','/consent',...c.services.map(s=>'/services/'+s.slug)]
   return plain(res,200,'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(p=>'<url><loc>'+e(origin+p)+'</loc></url>').join('')+'</urlset>','application/xml; charset=utf-8')
  }
  if(api||isPost)throw new Failure(404,'Маршрут не найден.')
  const c=await context(path==='/promotions')
  const result=page(path,c,url.searchParams)
  if(!result)return html(res,404,'Страница не найдена','<section class="wrap"><h1>Страница не найдена</h1><p><a href="/">На главную</a></p></section>',c,path,true)
  return html(res,200,result[0],result[1],c,path)
 }catch(error){
  const status=error.status||500
  const description=error instanceof Failure?error.message:'Не удалось выполнить запрос. Попробуйте позже.'
  const formApi=['/api/bookings/answer','/api/bookings/cancel','/api/reviews'].includes(path)
  if((path.startsWith('/admin')&&req.headers.accept==='application/json')||api&&!formApi)return json(res,status,{error:description})
  const back=path.startsWith('/admin')?link('/admin','Вернуться в админку'):path.endsWith('/cancel')?link('/booking/manage','Открыть заявку'):link('/','На главную')
  return protectedPage(res,status===503?'Сервис пока недоступен':'Не удалось выполнить действие',`<p role="alert">${e(description)}</p><p>${back}</p>`,path,status)
 }
}
export const server=createServer(handleRequest)
if(!env.NETLIFY&&process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 server.listen(Number(env.PORT||3000),env.HOST||'127.0.0.1',()=>console.log('KSENY BROWSS: '+appUrl))
}



