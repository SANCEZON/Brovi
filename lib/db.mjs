import process from 'node:process'
const edge=globalThis.Deno?.env
export const env = edge ? {
 NEXT_PUBLIC_SUPABASE_URL:edge.get('SUPABASE_URL'),
 SUPABASE_SERVICE_ROLE_KEY:edge.get('SUPABASE_SERVICE_ROLE_KEY'),
 APP_URL:edge.get('APP_URL')||'https://calm-blancmange-cb28c6.netlify.app',
 TELEGRAM_BOT_TOKEN:edge.get('TELEGRAM_BOT_TOKEN'),
 TELEGRAM_ADMIN_IDS:edge.get('TELEGRAM_ADMIN_IDS')
} : process.env
export const configured = !!(env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY)
export const apiKeyHeaders = key => ({apikey:key,...(key.startsWith('ey')?{Authorization:'Bearer '+key}:{})})
export class Failure extends Error {
 constructor(status,message) { super(message);this.status=status }
}
export async function db(path, {method='GET',data, preference, auth, binary}={}) {
 if(!configured) throw new Failure(503,'Подключение к Supabase не настроено.')
 const key=auth ? env.NEXT_PUBLIC_SUPABASE_ANON_KEY : env.SUPABASE_SERVICE_ROLE_KEY
 const response=await fetch(env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/,'')+path,{
   method, headers:{...apiKeyHeaders(key),
    ...(preference?{Prefer:preference}:{}), ...(data?{'Content-Type':binary||'application/json'}:{})},
   body:data?(binary?data:JSON.stringify(data)):undefined,signal:AbortSignal.timeout(10000)
 })
 const result=await response.json().catch(()=>null)
 if(response.ok)return result
 if(auth)throw new Failure(401,'Не удалось войти. Проверьте данные аккаунта.')
 const problems={proposal_changed:[409,"Предложение уже изменилось. Откройте актуальную карточку визита."],invalid_proposal:[400,"Выберите новое время и укажите причину переноса (до 500 символов)."],invalid_services:[400,'Проверьте выбор услуг. Окрашивание краской и хной может быть несовместимо.'],
 slot_conflict:[409,'Это время уже недоступно. Выберите другое.'],quote_changed:[409,'Условия изменились. Выберите время и подтвердите новую стоимость и длительность.'],
 idempotency_conflict:[409,'Заявка с этим номером отправки уже существует.'],cancel_closed:[409,'Срок самостоятельной отмены истёк. Свяжитесь с мастером.'],
 invalid_transition:[409,'Действие недоступно для текущего статуса.'],schedule_conflict:[409,'В новом графике есть конфликт с действующей записью. Сначала перенесите или отмените её.'],
 not_found:[404,'Ссылка недействительна или срок её действия истёк.']}
 const known=problems[result?.message]
 if(known)throw new Failure(...known)
 if(['23P01','23505'].includes(result?.code))throw new Failure(409,'Обнаружен конфликт. Обновите страницу и попробуйте снова.')
 if(result?.code?.startsWith('22')||result?.code==='23514')throw new Failure(400,'Проверьте введённые значения.')
 throw new Failure(502,'База данных временно недоступна.')
}
export const rest = (route,options) => db('/rest/v1/'+route,options)
export const rpc = (name,data={}) => rest('rpc/'+name,{method:'POST',data})
export const patch = (route,data) => rest(route,{method:'PATCH',data})
export const add = (route,data) => rest(route,{method:'POST',data,preference:'return=representation'})
export const first = async route => (await rest(route))[0]
