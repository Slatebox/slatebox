// What the invitation page says (pages/TeamInvitation.jsx), from the server's teams.invitation answer
// (server/teams/teams-core.mjs view) or from what was just pressed (joined, declined). Pure
// (scripts/team-invitation-page.test.mjs).

const sentence = (who, teamName) => `${who || 'A teammate'} invited you to ${teamName || 'a team'}.`

/** several: people may be in more than one team here. → { state, title, lines: [...], fine } ; state 'loading' until the server has answered. */
export function invitationWords(answer, { several = true } = {}) {
  const state = answer?.state
  if (!state) return { state: 'loading', title: 'Team invitation', lines: ['Loading…'], fine: '' }
  if (state === 'yours') {
    return {
      state, title: sentence(answer.who, answer.teamName), lines: [`Join to work on its slates together.${several ? ' Your other teams stay as they are.' : ''}`],
      fine: 'Not expecting this? Decline it, and nothing changes.',
    }
  }
  if (state === 'sign-in') {
    return {
      state, title: sentence(answer.who, answer.teamName), lines: ['Sign in with the account this email was sent to. You come back here to join or decline.'],
      fine: '',
    }
  }
  if (state === 'other') {
    return {
      state, title: sentence(answer.who, answer.teamName),
      lines: [`This invitation is for another address${answer.address ? ` (${answer.address})` : ''}. You are signed in with a different account.`],
      fine: 'Sign out and sign in with the account it was sent to, or ask the person who invited you to send it to this one.',
    }
  }
  if (state === 'joined') return { state, title: `You are in ${answer?.teamName || 'the team'}`, lines: several ? ['Switch to it from your account menu, under Teams.'] : ['Its slates are in your list.'], fine: '' }
  if (state === 'declined') return { state, title: 'Invitation declined', lines: ['You did not join the team. Nothing else changed.'], fine: '' }
  if (state === 'unread') return { state, title: 'Team invitation', lines: ['We could not open this invitation. Check your connection and reload the page.'], fine: '' }
  return { state: 'gone', title: 'This invitation is no longer open', lines: ['It was answered, taken back or has expired. Ask the person who invited you to send it again.'], fine: '' }
}
