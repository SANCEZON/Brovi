import {test} from 'node:test'
import assert from 'node:assert/strict'
import site from '../netlify/functions/site.mjs'

test('Netlify function serves pages, files and API responses',async()=>{
  const get=path=>site(new Request('https://preview.netlify.app'+path),{ip:'192.0.2.1'})
  const home=await get('/')
  assert.equal(home.status,200)
  assert.match(await home.text(),/Красота/)
  const photo=await get('/media/portrait.jpg')
  assert.equal(photo.headers.get('content-type'),'image/jpeg')
  const services=await get('/api/services')
  assert.equal((await services.json()).length,4)
})
