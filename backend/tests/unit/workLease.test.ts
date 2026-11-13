import {expect,test} from 'bun:test'
import {withLease,workSignal} from '../../src/services/workLease'
import {callAI,setAIHandler} from '../../src/services/openai'
test('leases renew while awaiting work and prevent AI calls after ownership is lost',async()=>{
 let renewals=0,calls=0
 setAIHandler(async()=>{calls++;return {text:'unused',tokensUsed:0,fromCache:false}})
 try {
 await withLease(async()=>++renewals<2,async()=>{
   await Bun.sleep(35)
   expect(workSignal()?.aborted).toBe(true)
   await expect(callAI({systemPrompt:'test',userMessage:'test'})).rejects.toThrow()
 },10)
 expect(renewals).toBeGreaterThanOrEqual(2);expect(calls).toBe(0)
 }finally{setAIHandler(null)}
})
