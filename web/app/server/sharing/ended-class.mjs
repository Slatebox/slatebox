// A slate that goes with a class its teacher ended (roster/service.mjs) is opened to nobody new, and what opened it to
// anybody has stopped. Two things say so: from the moment the end begins, the class's own row (goesWithEndedClass there),
// and then the slate's own mark, which only the server sees and nothing takes off: it stays in the trash and out of it, and
// in whatever project the slate comes to lie. A copy does not carry it (actions/slate-copy.mjs).
// Every door that opens a slate to people outside asks goesWithEndedClass (scripts/class-end-doors.test.mjs lists them).
export const WENT_WITH_CLASS = 'wentWithClass'
export const ENDED_CLASS_SHARING = 'This class has ended, so its slates can\'t be shared anymore.'
export const ENDED_CLASS_FULL = 'This class has ended, so no slate can be moved into it.'
