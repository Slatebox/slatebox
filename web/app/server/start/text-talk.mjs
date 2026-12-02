// The switch for the start conversation: typed words on /new open a slate and a talk with the agent (on:
// settings.start.textTalk, or SLATEBOX_START_TEXT_TALK=1 on the deployment). The server enforces it, not only
// the page: off, firstSlate.open and a talk's turns are refused, so turning it off is one config change.
export function textTalkOn(env, settings) {
  return ['1', 'true', 'on'].includes(String(env?.SLATEBOX_START_TEXT_TALK || '').toLowerCase()) || settings?.start?.textTalk === true
}
