// Why an email could not be handed over, in the mail server's own codes: 'EAUTH 535 AUTH PLAIN', 'ECONNREFUSED'. Never the
// error's message: a mail server's answer often names the address, and this goes into the log and the mail history.
const word = (value, shape) => (shape.test(String(value ?? '')) ? String(value) : '')

export const sendFailure = (error) => [
  word(error?.code, /^[A-Z][A-Z0-9_]{1,30}$/),
  word(error?.responseCode, /^[2-5]\d\d$/),
  word(error?.command, /^[A-Z][A-Z ]{1,20}$/),
].filter(Boolean).join(' ') || word(error?.name, /^[A-Za-z]{1,40}$/) || 'unknown'
