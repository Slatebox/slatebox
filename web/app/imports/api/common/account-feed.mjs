// The account of the person signed in, for as long as the page is open. The team is not in what a sign-in sends; it comes with
// users.me, which every page asks for. When one page's ends before the next one's is there, the server takes the fields away for
// a moment: after a sign-in the team was there, was gone for about a tenth of a second and came back. One that no page owns
// holds them through that. Nothing is remembered here: it ends with the sign-out, and another person's is sent by the server.

/** wanted(): somebody is signed in, or is signing in (so it is asked for with the sign-in, not after it). ask(): subscribes, in a tracker. */
export const holdAccount = ({ Tracker, wanted, ask }) => Tracker.autorun(() => { if (wanted()) ask() })
