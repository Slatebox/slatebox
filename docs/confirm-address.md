# Confirming an email address

How an account's address gets confirmed, and what happens to what the account already had. The rules are in
`web/app/server/confirm-address/core.mjs`; `meteor.js` beside it wires them, and `server/account-review` is the one look
at what was there.

## The rule

An emailed link shows that the person reads that mailbox. It does not show who made the account. Opening a link changes
nothing. Then:

| Who opens it | What happens |
| --- | --- |
| The browser that is signed in to the account | The address is confirmed. Everything stays. |
| Someone who proves the account is theirs: its password, or a passkey or provider that is already on it | The address is confirmed. Everything stays. An email lists what can sign in. |
| Someone who didn't create it, or can't prove it | Every way in ends, then the address is confirmed and they choose a new password. Slates and projects stay. |

A session made by an emailed link to that same address is not proof. The server's methods apply the rule, so Meteor's own
`verifyEmail` and `resetPassword` answer the same way as the page.

## Every way an address is confirmed

| Route | What it does |
| --- | --- |
| Confirmation email, emailed sign-in link, Pro purchase link | The rule above. A sign-in link to a confirmed address signs in with no extra page. |
| Password reset, an invitation's first password | Every other way in ends first when the address was not confirmed. |
| Google, GitHub, Microsoft, single sign-on | When the provider vouches for an address nobody confirmed, every earlier way in ends before it is linked. |
| Directory sync (SCIM) | The same, when it adds or confirms someone whose address nobody confirmed. |

## What ends, waits and stays

- **Ends:** password, sessions, passkeys, connected providers, single sign-on and LMS links, API tokens, connected agents
  and phones, emailed links, API links, Zoom pairings, and a school portal row for another address.
- **Waits until the person has looked:** recipes, webhooks, integrations, own agent connections. Webhook deliveries stay in
  the queue.
- **Stays, and is listed to keep or remove:** teams, the people who run them, invitations, shared projects and slates.
- **Stays:** every slate and project.

`accountHold` on the account marks the wait. `addressClearing` marks a clearing under way: nobody signs in and no proof is
accepted until it is finished, and opening the link again finishes it.

## Changing an address

The current address stays in use until the new one is confirmed (`pendingEmail`). The person confirms it's them first, and
a confirmed current address gets a notice. When the current address was confirmed, the new mailbox alone gives no access:
the page takes proof, or cancels the change, and says nothing about the account. After a refusal the person is told on their
profile (`addressNotice`) and at their confirmed address, and can ask again. A waiting change ends by itself after three
days; sending the email again starts them again. A server that sends no mail changes the address at once and leaves it
unconfirmed.

A team's admin may change only the address of someone who has not confirmed theirs, and never the owner's. Directory sync
may change the address of someone who is not the owner, from one of the team's verified domains to another that has single
sign-on connected.

## A second address

An account may have more than one address, and an emailed sign-in link works for each. Beside an address its person
confirmed, the link to an unconfirmed one gives no access by itself: the page takes proof, or takes the address off the
account. A provider or a password reset for such an address is refused. When nobody confirmed any address, clearing the
account leaves only the one that was confirmed.

## Limits

Ten tries of a proof per link in 15 minutes, and 20 per account in an hour. A wrong try uses up nothing.
