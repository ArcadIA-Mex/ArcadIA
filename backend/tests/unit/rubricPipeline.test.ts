import { expect, test } from 'bun:test'
import { setAIHandler } from '../../src/services/openai'
import { gradeWithPlan, scoreRubricResponse, validateRubricPlan, type RubricPlan } from '../../src/services/rubricPipeline'
const plan: RubricPlan = { version: 1, source: 'Accuracy 75. Writing 25.', maxScore: 100, mode: 'points', criteria: [
  { id: 'accuracy', label: 'Accuracy', source: 'Accuracy 75.', maxPoints: 75, levels: [] },
  { id: 'writing', label: 'Writing', source: 'Writing 25.', maxPoints: 25, levels: [] },
], rules: [], questions: [] }
const result = { score: 100, feedback: 'Review', criteria: [
  { id: 'accuracy', score: 10, explanation: 'Incorrect definition', evidence: ['equilibrium means fairness'] },
  { id: 'writing', score: 20, explanation: 'Clear sentence', evidence: ['equilibrium means fairness'] },
], rules: [] }
test('calculates totals from criteria, ignoring a model-supplied overall score', () => {
  expect(scoreRubricResponse(validateRubricPlan(plan, plan.source, 100), result, 'equilibrium means fairness').score).toBe(30)
})
test('rejects ambiguous totals, changed source, unresolved questions and missing level mappings', () => {
  expect(() => validateRubricPlan(plan, 'different', 100)).toThrow()
  expect(() => validateRubricPlan({ ...plan, maxScore: 90 }, plan.source, 90)).toThrow()
  expect(() => validateRubricPlan({ ...plan, questions: ['How should levels map to points?'] }, plan.source, 100)).toThrow()
  expect(() => validateRubricPlan({ ...plan, mode: 'levels' }, plan.source, 100)).toThrow()
})
test('rejects duplicate, missing, excessive, and fabricated evidence scores', () => {
  for (const criteria of [[], [result.criteria[0], result.criteria[0]], [{...result.criteria[0], score: 76}, result.criteria[1]], [{...result.criteria[0], evidence: ['invented quote']}, result.criteria[1]]]) {
    expect(() => scoreRubricResponse(plan, {...result, criteria}, 'equilibrium means fairness')).toThrow()
  }
})
test('preserves weighted maxima and calculates against the assignment scale', () => {
  const weighted = validateRubricPlan({...plan, mode: 'weighted', maxScore: 20}, plan.source, 20)
  expect(scoreRubricResponse(weighted, result, 'equilibrium means fairness').score).toBe(6)
})
test('holistic grading does not require invented categories', () => {
  const holistic = validateRubricPlan({...plan, mode: 'holistic', criteria: []}, plan.source, 100)
  expect(scoreRubricResponse(holistic, {...result, criteria: [], score: 30, evidence: ['fairness']}, 'fairness').score).toBe(30)
})
test('enforces confirmed level mappings', () => {
  const levels = validateRubricPlan({...plan, mode: 'levels', criteria: plan.criteria.map(c => ({...c, levels: [{ label: 'Beginning', description: 'Partial', points: 0 }, { label: 'Complete', description: 'Complete', points: c.maxPoints }]}))}, plan.source, 100)
  expect(() => scoreRubricResponse(levels, result, 'equilibrium means fairness')).toThrow()
})

test('applies explicit penalties before caps and bounds the calculated total', () => {
  const withRules = { ...plan, source: plan.source + ' Deduct 5. Maximum 20.', rules: [
    { id: 'deduct', source: 'Deduct 5.', condition: 'Deduction', kind: 'penalty' as const, points: 5 },
    { id: 'cap', source: 'Maximum 20.', condition: 'Cap', kind: 'cap' as const, points: 20 },
  ] }
  const rules = withRules.rules.map(rule => ({ id: rule.id, applies: true, explanation: 'Missing requirement', evidence: [] }))
  expect(scoreRubricResponse(validateRubricPlan(withRules, withRules.source, 100), {...result, rules}, 'equilibrium means fairness').score).toBe(20)
})


test('repairs an excessive criterion score and stores the cited passage in the audit', async () => {
  const corrections: Array<string | undefined> = []
  setAIHandler(async options => {
    const request = JSON.parse(options.userMessage)
    corrections.push(request.teacher_context.correction)
    const criteria = result.criteria.map(row => ({...row, evidence:[1]}))
    if (corrections.length === 1) criteria[0].score = 100
    return {text:JSON.stringify({...result, criteria}),tokensUsed:1,fromCache:false}
  })
  try {
    const grade = await gradeWithPlan(plan, 'equilibrium means fairness', 'Evaluate the definition')
    expect(corrections).toEqual([undefined,'Criterion accuracy needs a numeric score from 0 to 75'])
    expect(grade.score).toBe(30)
    expect(JSON.parse(grade.rubricAudit).response.criteria[0].evidence).toEqual(['equilibrium means fairness'])
  } finally { setAIHandler(null) }
})

test('long unpunctuated submissions use bounded, valid evidence passages',async()=>{
 setAIHandler(async options=>{
   const data=JSON.parse(options.userMessage).student_data
   expect(data.length).toBeGreaterThan(1)
   expect(data.every((p:any)=>p.text.length<=4000)).toBe(true)
   return {tokensUsed:1,fromCache:false,text:JSON.stringify({...result,criteria:result.criteria.map(row=>({...row,evidence:[1]}))})}
 })
 try {expect((await gradeWithPlan(plan,'a'.repeat(35001),'Review')).score).toBe(30)}
 finally {setAIHandler(null)}
})

test('successful audits snapshot the exact teacher context across regrades',async()=>{
 const contexts:unknown[]=[]
 setAIHandler(async options=>{
   contexts.push(JSON.parse(options.userMessage).teacher_context)
   return {tokensUsed:1,fromCache:false,text:JSON.stringify({...result,criteria:result.criteria.map(row=>({...row,evidence:[1]}))})}
 })
 try {
   const first=await gradeWithPlan(plan,'equilibrium means fairness',JSON.stringify({instructions:'Explain equilibrium',regradeGuidance:'Check the definition'}))
   const second=await gradeWithPlan(plan,'equilibrium means fairness',JSON.stringify({instructions:'Explain equilibrium',regradeGuidance:'Check the example'}))
   expect(JSON.parse(first.rubricAudit).teacherContext).toEqual(contexts[0])
   expect(JSON.parse(second.rubricAudit).teacherContext).toEqual(contexts[1])
   expect(first.rubricAudit).toContain('Check the definition')
   expect(first.rubricAudit).not.toContain('Check the example')
 } finally {setAIHandler(null)}
})
