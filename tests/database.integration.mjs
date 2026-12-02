import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {env,rest,rpc} from '../lib/db.mjs'
import {book,localDate} from '../lib/domain.mjs'
const target=new URL(env.NEXT_PUBLIC_SUPABASE_URL||'http://invalid.local')
const loopback=target.protocol==='http:'&&['localhost','127.0.0.1'].includes(target.hostname)
const dedicated=target.origin==='https://nnypccwpvnaryosekvgp.supabase.co'
if(env.ALLOW_DB_TESTS!=='true'||(!loopback&&!dedicated))throw Error('Use the dedicated KSENY BROWSS test project or a disposable local Supabase with the dev seed.')
const studio=(await rest('studio?id=eq.1'))[0]
const services=await rest('services?active=eq.true&order=sort_order')
const get=slug=>services.find(s=>s.slug===slug)
await assert.rejects(rpc('quote',{p_ids:[get('dye').id,get('henna').id]}))
const ids=[get('correction').id,get('lamination').id]
const day=localDate(new Date(Date.now()+86400000))
const slots=await rpc('availability',{p_day:day,p_ids:ids})
assert.ok(slots.length>2)
const slot=slots[0]
const base={ids,start:slot.start_at,total:slot.total,minutes:slot.minutes,name:'Тестовый клиент',phone:'+70000000000',comment:'Синтетические данные',consent:true,policy:studio.public_data.policy_version}
await assert.rejects(book({...base,total:base.total+1,key:randomUUID()},studio),error=>error.status===409)
const requests=[{...base,key:randomUUID()},{...base,key:randomUUID()}]
const races=await Promise.allSettled(requests.map(request=>book(request,studio)))
assert.equal(races.filter(r=>r.status==='fulfilled').length,1)
const index=races.findIndex(r=>r.status==='fulfilled')
const a=races[index].value.row
assert.equal((await book(requests[index],studio)).row.id,a.id)
await assert.rejects(rpc('transition_booking',{p_id:a.id,p_status:'completed',p_actor:'test'}),error=>error.status===409)
await rpc('transition_booking',{p_id:a.id,p_status:'confirmed',p_actor:'test'})
assert.ok(!(await rpc('availability',{p_day:day,p_ids:ids})).some(x=>x.start_at===a.start_at))
await assert.rejects(rpc('edit_studio',{p_data:{exceptions:{...studio.exceptions,[day]:[]}}}),error=>error.status===409)
await rpc('transition_booking',{p_id:a.id,p_status:'cancelled',p_actor:'test'})
assert.ok((await rpc('availability',{p_day:day,p_ids:ids})).some(x=>x.start_at===a.start_at))
for(const [key,jwt] of [[env.NEXT_PUBLIC_SUPABASE_ANON_KEY,env.NEXT_PUBLIC_SUPABASE_ANON_KEY],[env.NEXT_PUBLIC_SUPABASE_ANON_KEY,env.TEST_USER_JWT]]){
 if(!key||!jwt)throw Error('Provide anon and ordinary authenticated JWTs to verify both roles.')
 for(const table of ['clients','appointments','booking_tokens','notification_queue','studio']){
  const response=await fetch(env.NEXT_PUBLIC_SUPABASE_URL+'/rest/v1/'+table,{headers:{apikey:key,Authorization:'Bearer '+jwt}})
  assert.ok([401,403].includes(response.status),table+': '+response.status)
 }
 const response=await fetch(env.NEXT_PUBLIC_SUPABASE_URL+'/rest/v1/services',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+jwt,'Content-Type':'application/json'},body:JSON.stringify({slug:'forbidden',title:'Test'})})
 assert.ok([401,403].includes(response.status))
}
console.log('PostgreSQL concurrency, idempotency, transitions, schedule conflicts and RLS checks passed.')

