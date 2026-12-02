import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {handleRequest} from '../server.mjs'
import {intervals,ids,phone,validDay,localDate} from '../lib/domain.mjs'
import {escape,money} from '../lib/catalog.mjs'
const base='http://localhost:3000'
async function fetch(url,{method='GET',headers:requestHeaders={}}={}){
 let status,headers,body
 const {pathname,search}=new URL(url)
 const req=Object.assign(Readable.from([]),{url:pathname+search,method,headers:requestHeaders,socket:{remoteAddress:'127.0.0.1'}})
 await handleRequest(req,{
  writeHead(code,values){status=code;headers=new Headers(values)},
  end(value){body=value}
 })
 return {status,headers,text:async()=>String(body),arrayBuffer:async()=>body}
}
test('Public pages, original photographs, and unpublished service state',async()=>{
 for(const path of ['/','/services','/services/correction','/about','/booking','/portfolio','/reviews','/privacy','/consent']){
  const response=await fetch(base+path)
  assert.equal(response.status,200,path)
  assert.match(await response.text(),/<h1>/)
 }
 const home=await (await fetch(base)).text()
 assert.match(home,/Красота/)
 assert.match(home,/portrait\.jpg/)
 assert.match(home,/certificate\.jpg/)
 for(const path of ['/media/portrait.jpg','/media/certificate.jpg']){
  const response=await fetch(base+path)
  assert.equal(response.headers.get('content-type'),'image/jpeg')
  assert.equal(Buffer.from(await response.arrayBuffer()).readUInt16BE(),0xffd8)
 }
 const booking=await (await fetch(base+'/booking')).text()
 assert.match(booking,/Онлайн-запись пока закрыта/)
 assert.doesNotMatch(booking,/name="phone"/)
 assert.equal((await fetch(base+'/absent')).status,404)
})
test('Private pages, fragment exchange, and POST origin enforcement',async()=>{
 const response=await fetch(base+'/booking/manage')
 assert.equal(response.headers.get('referrer-policy'),'no-referrer')
 assert.equal(response.headers.get('x-robots-tag'),'noindex, nofollow')
 assert.match(await response.text(),/token-exchange/)
 assert.equal((await fetch(base+'/api/bookings/cancel')).status,404)
 assert.equal((await fetch(base+'/api/bookings',{method:'POST',headers:{origin:'https://untrusted.invalid'}})).status,403)
 assert.equal((await fetch(base+'/api/telegram/webhook',{method:'POST'})).status,403)
 assert.equal((await fetch(base+'/api/internal/notifications/run',{method:'POST'})).status,403)
 const sitemap=await (await fetch(base+'/sitemap.xml')).text()
 assert.doesNotMatch(sitemap,/\/admin|\/booking\/manage/)
})
test('Moscow boundary and schedule validation',()=>{
 assert.equal(localDate(new Date('2026-11-29T21:00:00Z')),'2026-11-30')
 assert.equal(validDay('2026-02-30'),false)
 assert.equal(validDay('2028-02-29'),true)
 assert.throws(()=>intervals([['09:00','11:00'],['10:00','12:00']]),/пересекаются/)
 assert.deepEqual(intervals([['11:00','12:00'],['09:00','11:00']]),[['09:00','11:00'],['11:00','12:00']])
})
test('Input validation and safe output',()=>{
 assert.equal(phone('8 (900) 000-00-00'),'+79000000000')
 assert.throws(()=>phone('900xyz0000000'))
 const one='fc8026e8-0e07-47c2-9e1a-977fb940bb08'
 assert.throws(()=>ids([one,one]))
 assert.equal(escape('<script>"x"</script>'),'&lt;script&gt;&quot;x&quot;&lt;/script&gt;')
 assert.match(money(10050),/100,50/)
})

