import { afterEach, expect, test } from 'bun:test'
import { setAIHandler } from '../../src/services/openai'
import { interpretRubric, validateRubricPlan } from '../../src/services/rubricPipeline'

const source = 'Nash Equilibrium Essay - Grading Rubric Points Expectations Assignment Write approximately 500 words explaining Nash equilibrium, unilateral deviations, a strategic example, and why equilibrium need not maximize collective welfare. Definition and accuracy 25 Correctly defines Nash equilibrium as mutual best responses, without major conceptual mistakes. Strategic reasoning 25 Explains payoffs, best responses, and why no one player can profitably deviate while others hold their strategies fixed. Examples and application 20 Presents an internally consistent scenario and correctly applies equilibrium reasoning to it. Critical understanding 15 Recognizes that equilibrium may be inefficient or unfair, and distinguishes it from cooperation or agreement. Writing and organization 15 Develops a coherent essay with readable structure, clear terminology, and sufficient elaboration. Total 100 Sum all five criterion scores. Score Performance Description 90-100 Excellent Accurate, detailed, insightful reasoning and application. 80-89 Proficient Strong understanding with only minor omissions. 70-79 Satisfactory Generally correct, though analysis lacks depth. 60-69 Developing Partial understanding with notable gaps or misconceptions. 0-59 Needs improvement Major conceptual errors or missing essential elements.'
const interpretation = {
  mode: 'points',
  criteria: [['Definition and accuracy',25],['Strategic reasoning',25],['Examples and application',20],['Critical understanding',15],['Writing and organization',15]].map(([label,maxPoints],index) => ({id:`c${index}`,label,source:`${label} ${maxPoints}`,maxPoints,levels:[]})),
  rules: [], questions: [],
}
afterEach(() => setAIHandler(null))

test('uses server-owned metadata for the supplied Nash rubric instead of requiring an AI echo', async () => {
  setAIHandler(async () => ({text: JSON.stringify({...interpretation, source:'A shortened summary',maxScore:'100',version:'1'}),tokensUsed:1,fromCache:false}))
  const plan = await interpretRubric(source,100)
  expect(plan.source).toBe(source)
  expect(plan.maxScore).toBe(100)
  expect(plan.version).toBe(1)
  expect(plan.criteria.map(c=>c.maxPoints)).toEqual([25,25,20,15,15])
  expect(validateRubricPlan(plan,source,100)).toEqual(plan)
  // Saved/client plans still cannot change the original rubric or assignment scale.
  expect(() => validateRubricPlan({...plan,source:'changed'},source,100)).toThrow('source does not match')
})

test('accepts an interpretation that omits server metadata and is wrapped in prose', async () => {
  setAIHandler(async () => ({text: `Here is the interpretation:\n${JSON.stringify(interpretation)}\nDone.`,tokensUsed:1,fromCache:false}))
  expect((await interpretRubric(source,100)).criteria).toHaveLength(5)
})

test('tells the repair attempt which semantic field failed instead of silently filling it', async () => {
  let calls=0
  setAIHandler(async opts => {
    calls++
    if(calls===2) expect(opts.systemPrompt).toContain('rules must be an array')
    return {text:JSON.stringify({...interpretation,rules:calls===1?null:[]}),tokensUsed:1,fromCache:false}
  })
  expect((await interpretRubric(source,100)).rules).toEqual([])
  expect(calls).toBe(2)
})
