import test from 'node:test'
import assert from 'node:assert/strict'
import {managePage} from '../lib/views.mjs'

test('Личная ссылка показывает причину, оба времени и версию предложения во всех ответах',()=>{
 const visit={id:'a',public_number:7,status:'pending',move_reason:'Задержка <15 минут',move_from:'2026-12-10T10:00:00Z',start_at:'2026-12-11T10:00:00Z',version:3,duration_min:30,total_minor:10000,appointment_services:[]}
 const html=managePage(visit,'test-token',null,{},'2026-12-12',[{slot:'2026-12-12T10:00:00Z'}])
 assert.match(html,/Задержка &lt;15 минут/)
 for(const action of ['accept','alternative','cancel'])assert.ok(html.includes('name="action" value="'+action+'"'))
 assert.equal(html.match(/name="version" value="3"/g).length,3)
 assert.match(html,/2026-12-12T10:00:00Z/)
 assert.doesNotMatch(managePage({...visit,status:'confirmed',move_reason:null},'token',null,{}),/bookings\/answer/)
})
