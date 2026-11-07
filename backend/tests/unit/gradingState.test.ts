import {expect,test} from 'bun:test'
import {gradingState, type GradingRow} from '@shared/grading/gradingState'

test('teacher grading capabilities follow file eligibility, draft version and release state',()=>{
  const assignment={assignment_type:'upload',rubric:'Accuracy',rubric_version:1}
  const row:GradingRow={released:0,status:'pending',ai_score:null,score:null,grading_method:null,grading_token:null,grading_attempts:0,draft_version:1,filename:'paper.pdf'}
  const state=(extra:Partial<Parameters<typeof gradingState>[1]>)=>gradingState(assignment,{...row,...extra})
  expect(state({}).state).toBe('queued')
  expect(state({grading_token:'claim'}).state).toBe('grading')
  expect(state({grading_attempts:3}).state).toBe('failed')
  expect(state({filename:null}).state).toBe('pending')
  expect(gradingState({...assignment,rubric:null},row).state).toBe('pending')
  expect(state({status:'graded',ai_score:0})).toMatchObject({canRelease:true,canRegrade:true})
  expect(state({status:'graded',ai_score:50,draft_version:0}).canRelease).toBe(false)
  expect(state({status:'graded',score:70,grading_method:'manual',draft_version:0}).canRelease).toBe(true)
  expect(state({status:'graded',ai_score:70,released:1})).toMatchObject({state:'returned',canRelease:false,canRegrade:false})
})
