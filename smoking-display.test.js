import test from 'node:test'
import assert from 'node:assert/strict'
import {canSmoke} from './smoking.js'

test('legacy hand-item display is restricted to plaques 101 and 111',()=>{
  assert.equal(canSmoke(101),true)
  assert.equal(canSmoke(111),true)
  for(const actor of [0,1,100,102,110,112,999])assert.equal(canSmoke(actor),false)
})
