// One plain line beside a count of free agent requests: one message can be several requests (an infographic is planned,
// drawn and pictured), so the count can fall by more than one. Said while there are some left to use. Pure.
export const AGENT_COUNT_NOTE = 'A big request, like an infographic, can use several.'
export const agentCountNote = (summary) => (summary?.left > 0 ? AGENT_COUNT_NOTE : '')
