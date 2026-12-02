import {createHash,timingSafeEqual} from 'node:crypto'
const base=Deno.env.get('SUPABASE_URL')
const {handleUpdate,runNotifications,telegram}=await import('../../../lib/telegram.mjs')
const {rest,rpc}=await import('../../../lib/db.mjs')
const digest=value=>createHash('sha256').update(value).digest()
let registeredAt=0
Deno.serve(async req=>{
 if(req.method!=='POST')return new Response(null,{status:405})
 const token=Deno.env.get('TELEGRAM_BOT_TOKEN')
 const admins=Deno.env.get('TELEGRAM_ADMIN_IDS')
 if(!token||!admins?.match(/^\d+(,\s*\d+)*$/))return new Response(null,{status:503})
 const secret=digest('booking-webhook:'+token).toString('hex')
 try{
  if(new URL(req.url).pathname.endsWith('/tick')){
   const candidate=req.headers.get('x-worker-secret')
   if(!candidate||!await rpc('telegram_worker_allowed',{candidate}))return new Response(null,{status:403})
   if(Date.now()-registeredAt>3600000){
    const me=await telegram('getMe',{})
    await telegram('setWebhook',{url:base+'/functions/v1/booking-telegram',secret_token:secret,allowed_updates:['message','callback_query']})
    await rest('telegram_bot_config?on_conflict=id',{method:'POST',data:{id:true,username:me.username},preference:'resolution=merge-duplicates'})
    registeredAt=Date.now()
   }
   await runNotifications()
  }else{
   if(!timingSafeEqual(digest(req.headers.get('x-telegram-bot-api-secret-token')||''),digest(secret)))return new Response(null,{status:403})
   await handleUpdate(await req.json())
  }
  return new Response(null,{status:204})
 }catch{return new Response(null,{status:503})}
})
