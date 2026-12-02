import {createHash,createHmac,randomBytes} from 'node:crypto'
import {Failure,env,first,rpc} from './db.mjs'
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const tokenPattern = /^[a-f0-9]{48}$/
export const hash = value => createHash('sha256').update(value).digest('hex')
export const randomToken = () => randomBytes(24).toString('hex')
export const tokenFor = (purpose,key) => createHmac('sha256',env.SUPABASE_SERVICE_ROLE_KEY).update(purpose+':'+key).digest('hex').slice(0,48)
export const dayPattern = /^\d{4}-\d{2}-\d{2}$/
export const localDate = (date=new Date()) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(date)
export const instant = value => typeof value==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value))
export const validDay = value => dayPattern.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value
export function ids(values) {
 if(!Array.isArray(values)||!values.length||values.length>4||values.some(v=>!uuid.test(v))||new Set(values).size!==values.length)
  throw new Failure(400,'Выберите от одной до четырёх разных услуг.')
 return [...values].sort()
}
export function phone(input) {
 const digits=String(input??'').replace(/[\s()+-]/g,'')
 if(!/^\d{10,15}$/.test(digits))throw new Failure(400,'Проверьте номер телефона.')
 if(digits.length===10)return '+7'+digits
 if(digits.length===11 && digits.startsWith('8'))return '+7'+digits.slice(1)
 return '+'+digits
}
export function text(value,min,max) {
 if(typeof value!=='string'||value.trim().length<min||value.trim().length>max)throw new Failure(400,'Проверьте длину текстовых полей.')
 return value.trim()
}
export const appointment = id => first('appointments?id=eq.'+id+'&select=*,appointment_services(title,price_minor,duration_min)')
export async function resolveToken(token,purpose) {
 if(!tokenPattern.test(token))throw new Failure(404,'Ссылка недействительна.')
 const row=await first('booking_tokens?hash=eq.'+hash(token)+'&purpose=eq.'+purpose+'&revoked_at=is.null&expires_at=gt.'+new Date().toISOString())
 if(!row || (purpose!=='manage'&&row.used_at))throw new Failure(404,'Ссылка недействительна или срок её действия истёк.')
 return row
}
export async function book(input,studio,actor='client') {
 const p_ids=ids(input.ids)
 const p_name=text(input.name,2,80), p_phone=phone(input.phone), p_comment=text(input.comment||'',0,500)
 const p_total=Number(input.total), p_minutes=Number(input.minutes)
 if(!instant(input.start)||!uuid.test(input.key)||!Number.isSafeInteger(p_total)||p_total<0||!Number.isInteger(p_minutes)||p_minutes<1)
 throw new Failure(400,'Проверьте время и условия визита.')
 if(!input.consent||!studio.public_data.policy_version||input.policy!==studio.public_data.policy_version)
 throw new Failure(400,'Подтвердите действующую версию согласия.')
 const p_start=new Date(input.start).toISOString()
 const manage=tokenFor('manage',input.key), link=tokenFor('link',input.key)
 const data={p_ids,p_start,p_total,p_minutes,p_name,p_phone,p_comment,p_policy:input.policy,p_actor:actor}
 const row=await rpc('create_booking',{...data,p_key:input.key,p_fingerprint:hash(JSON.stringify(data)),p_manage:hash(manage),p_link:hash(link)})
 return {row,manage,link}
}
export function intervals(value) {
 if(!Array.isArray(value)||value.length>12)throw new Failure(400,'Укажите до 12 интервалов в день.')
 const valid=/^(?:[01]\d|2[0-3]):[0-5]\d$/
 if(value.some(pair=>!Array.isArray(pair)||pair.length!==2||pair.some(at=>!valid.test(at))||pair[0]>=pair[1]))
 throw new Failure(400,'Введите интервалы в формате ЧЧ:ММ, например 10:00–13:00.')
 const sorted=[...value].sort((a,b)=>a[0].localeCompare(b[0]))
 if(sorted.some((pair,i)=>i>0&&pair[0]<sorted[i-1][1]))throw new Failure(400,'Рабочие интервалы пересекаются.')
 return sorted
}

