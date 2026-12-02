import { test } from 'node:test'
import assert from 'node:assert/strict'

const origin = 'https://6b0de0057165ff52426d28cd--kseny-test.netlify.app'
const adminId = 'a0e72910-409d-42b8-8cf9-c4338d9f82db'
const serviceId = '437ed70b-a99c-4442-9dd4-b67daafb1040'
process.env.APP_URL = 'https://kseny-test.netlify.app'
delete process.env.DEPLOY_URL
delete process.env.DEPLOY_PRIME_URL
process.env.NETLIFY = 'true'
process.env.ADMIN_USER_ID = adminId
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://supabase.invalid'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'synthetic-public'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-server'
const {default:site} = await import('../netlify/functions/site.mjs')

test('Netlify admin login, permission check, and service and schedule edits', async t => {
  const service = {id:serviceId,slug:'correction',title:'Коррекция',description:'Оформление формы',price_minor:10000,duration_min:30,sort_order:1,active:true,archived:false}
  const studio = {weekly:{},exceptions:{},public_data:{},step:15,horizon:30,buffer:0,lead_min:60,pending_min:1440,cancel_min:120,reminders:[1440],incompatible:[]}
  const mutations = []
  t.mock.method(globalThis,'fetch',async (path,options) => {
    const url = new URL(path)
    if(url.pathname.endsWith('/tick_limit')) return Response.json(true)
    if(url.pathname==='/auth/v1/token'){
      const {email} = JSON.parse(options.body)
      const owner = email==='admin@example.test'
      return Response.json({user:{id:owner?adminId:'another-user'},access_token:'test-session',expires_in:3600})
    }
    if(url.pathname==='/auth/v1/user') {
      return Response.json({id:options.headers.Authorization==='Bearer test-session'?adminId:'another-user'})
    }
    if(url.pathname.endsWith('/portfolio')) return Response.json([{id:serviceId,description:'Работа с отзывом',review_id:adminId}])
    if(url.pathname.endsWith('/reviews')) return Response.json([{appointment_id:adminId,visited_at:'2026-12-01',rating:5,display_name:'Клиент',body:'Отлично'}])
    if(url.pathname.endsWith('/studio')) return Response.json([studio])
    if(url.pathname.endsWith('/services')) return Response.json([service])
    if(url.pathname.endsWith('/edit_service') || url.pathname.endsWith('/edit_studio')){
      mutations.push(JSON.parse(options.body).p_data)
      return Response.json(null)
    }
    throw Error('Unexpected mocked Supabase route '+url.pathname)
  })
  const send = (path, fields, cookie, requestOrigin=origin, target=origin, fetchSite) => site(new Request(target+path,{
    ...(fields?{method:'POST',body:new URLSearchParams(fields),headers:{origin:requestOrigin,...(fetchSite?{'sec-fetch-site':fetchSite}:{}),...(cookie?{cookie}:{})}}:{headers:cookie?{cookie}:{}})
  }),{ip:'192.0.2.10'})
  const auth = {action:'login',email:'admin@example.test',password:'synthetic password'}
  const serviceForm = {action:'services',id:serviceId,slug:'correction',title:'Коррекция',description:'Оформление формы',price_rub:'475.50',duration_min:'45',sort_order:'1',active:'on'}
  assert.equal((await send('/admin',auth,null,'https://foreign.example')).status,403)
  assert.equal((await send('/admin',auth,null,process.env.APP_URL)).status,403)
  const unrelated='https://6b0de0057165ff52426d28cd--another-test.netlify.app'
  assert.equal((await send('/admin',auth,null,unrelated,unrelated)).status,403)
  assert.equal((await send('/admin',auth,null,'null',origin,'cross-site')).status,403)
  assert.equal((await send('/admin',auth,null,'null',origin)).status,403)
  assert.equal((await send('/admin',{...auth,email:'other@example.test'})).status,403)
  assert.equal((await send('/admin',serviceForm,'admin=foreign')).status,401)
  assert.equal(mutations.length,0)
  const loggedIn = await send('/admin',auth,null,'null',origin,'same-origin')
  assert.equal(loggedIn.status,303)
  assert.match(loggedIn.headers.get('set-cookie'),/HttpOnly.*Secure/)
  const cookie = loggedIn.headers.get('set-cookie').split(';')[0]
  const portfolio = await send('/admin?tab=portfolio&saved=1',null,cookie)
  assert.equal(portfolio.status,200)
  assert.ok((await portfolio.text()).includes('value="'+adminId+'" selected'))
  const list = await send('/admin?tab=services',null,cookie)
  assert.equal(list.status,200)
  assert.match(await list.text(),/Цена, ₽/)
  const save = await send('/admin',serviceForm,cookie)
  assert.equal(save.status,303)
  assert.equal(mutations[0].price_minor,47550)
  assert.equal(mutations[0].duration_min,45)
  const schedule = await send('/admin?tab=schedule',null,cookie)
  assert.equal(schedule.status,200)
  assert.match(await schedule.text(),/data-interval-editor/)
  const scheduleForm={action:'schedule',day1:'10:00-13:00, 14:00-19:00',step:'15',horizon:'30',buffer:'0',lead_min:'60',pending_min:'1440',cancel_min:'120',reminders:'1440',incompatible:'[]',exceptions:'{}'}
  assert.equal((await send('/admin',{...scheduleForm,day1:'10:00-13:00, 12:00-19:00'},cookie)).status,400)
  assert.equal((await send('/admin',scheduleForm,cookie)).status,303)
  assert.deepEqual(mutations[1].weekly[1],[['10:00','13:00'],['14:00','19:00']])
})

