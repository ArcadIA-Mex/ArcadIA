const MAX_AGENT_PROMPT_CHARS = 2000

/** Keep the current question first because agent sanitizers truncate at 2,000 characters. */
export function withConversationContext(
  prompt: string,
  conversation: Array<{ role: 'user' | 'assistant'; text: string }>,
): string {
  const question = prompt.slice(0, MAX_AGENT_PROMPT_CHARS)
  const historyBudget = MAX_AGENT_PROMPT_CHARS - question.length - 40
  if (historyBudget <= 0 || conversation.length === 0) return question

  const history = conversation
    .slice(-6)
    .map((message) => `${message.role}: ${message.text}`)
    .join('\n')
    .slice(-historyBudget)
  return history ? `${question}\n\nPrior context (truncated):\n${history}` : question
}
