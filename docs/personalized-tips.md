# Personalized Slatebox tips

## The first email

A new Cloud signup queues one personal welcome independently of marketing preferences. After three minutes the worker checks for the original verified address and reads the latest onboarding answers. A specific goal takes priority over a role. Without answers Tim asks what the member hopes to make first. Replies go to tips@slatebox.com. The note contains no offers, links, images or tracking. It neither subscribes the member nor changes the control group.

The worker skips probes, students, staff, guests, disabled accounts, changed addresses and accounts without a tracked signup. Only a first identity can queue a note. There is no historical import. Each worker claims before sending and leaves ambiguous deliveries for review in Admin → Email. The first subscribed tip and control observation wait until at least 24 hours after the welcome was accepted. The 14-day tip window still applies.

Choose Campaign in Admin → Email to preview each question. In Send history, select Welcome to check delivery. Campaign rows and details show the first estimated image open, first tracked click and destination, signed-in return and goal, when available. Image blocking and automated requests make opens and clicks uncertain. Viewing the archived message never loads an engagement link.

## Tip enrollment

Cloud collects preferences while sending is paused. A default preference is distinct from permission to deliver. The first eligible tab presents the email choice. U.S. signups may have a default preference. December 2026 members can confirm from any location, without waiting for a country lookup. Profile offers the same choice. Guests, students, staff, probes, prior stops and privacy signals remain excluded.

The scheduler selects only explicit confirmations, rechecks before sending and waits for the same verified address. A request records the consent version, time and source. Unconfirmed defaults have no due time. The 14-day delivery window starts with confirmation. Profile and the footer unsubscribe work while paused. Mailgun requires express permission for promotional mail under its [acceptable use policy](https://www.mailgun.com/legal/aup/).
Campaign mail comes from Tim at Slatebox (tips@slatebox.com). Members can leave in Profile or from the email. Account, security and invitation emails are separate.

## Review

Run `node scripts/personalized-tips-preview.mjs /tmp/slatebox-tips.html` to render the current emails offline.
To include Studio, supply a private folder with the three approved GIFs as the second argument. Add `--visuals` to see five examples covering a first 3D plan, an existing slate, a presentation, a poster and a social post. The preview tool never sends mail.
The offline previews use illustrated examples with fictional data. Each has three sections with live text, descriptive alt text and an animated demonstration. The three demos use stable HTTPS URLs. Each sent message includes a separate first-party image request to estimate opens. Previews and archived copies omit active tracking URLs. Check the first frames, text-only version and links as well as the animation. Image loading and playback depend on the recipient’s client and settings.

## Admin → Email → Feature library

Search across the product inventory, integrations, evidence destinations, agent actions, and email demonstrations. These categories overlap. The Cloud server caches one catalog snapshot in tipFeatureCatalog and refreshes it on access after a day or on request. The feature families are curated. Action and integration lists come from the running registry. Refresh after a rollout or a change in vendor setup.

Select any column heading to sort the entire filtered table on the server. The browser receives one page of 15 rows. Select anywhere in a row to view it. Priority ranges from 1 to 100, with higher scores favored before activity adjustments. Rows without campaign scores stay last when sorting by priority. Sorting does not save or change scores.

Choose Unique demos to remove repeated examples. Select a feature to read the copy and play its animation. The linked name opens the shared demo. A check marks a campaign-ready demo. Inventory entries have separate illustrations generated from feature scenarios, gallery descriptions or the method signature. They link to the broader email topic separately. The 33 workflow examples are eligible companions with their own destinations or the lead’s owned slate link. The held concepts use admin-only media documents and have no public assets. Setup means the service is unavailable. Future entries without a mapping show as Unlinked until reviewed. Only held concepts lack a public GIF and send path. Priority changes apply to the shared demonstration across topics and begin a new comparison revision. Agent handoffs have fixed precedence.

## Recipes in team emails

Choose Recipes in Admin → Email → Feature library. This includes Library automations, the SharePoint project recipe, public recipe guides, courses, group exercise templates, curated presentations, infographics and security templates. Search for SOC2, web security or tabletop. Select an entry to see its audience, animation and matching email topics. Open in Library previews a published example. Builder links fill in a topic and leave submission to the member.

A recipe can take one companion slot in an already eligible message. It never initiates an extra send. The scheduler checks team membership and an activity match. It uses connected service IDs, account roles, existing activity flags and known built-in origin IDs from up to 20 recent populated slates. It skips those previously copied examples. It never uses private templates, notes, channel contents or course answers. Multi-service workflows need both connections. The server checks publication and rollout flags again before sending.

Among qualified recipes, exact matches to a stated interest form the pool when present. Within the pool, the chance to compete is proportional to squared priority, tripled for direct matches. A selected example gets a 105-point relevance boost for a matching interest and 70 points otherwise when competing against the other companions. Selection precedes the regular third-slot experiment. Review outcomes by ordered trio, including the recipe name, in Growth.

New published built-in recipes and courses appear on catalog refresh. An unmapped item stays Unlinked. Add its entry in `web/app/server/tips/recipes.mjs` and a matching `workflow-kit-<slug>.gif` in `web/app/public/tips`. Keep held illustrations private. The coverage tests in `scripts/personalized-tips.test.mjs` compare the registries, check each GIF and prove every active entry can be selected.

## Optional onboarding answers

The Cloud signup prompt and Profile offer a role and a first goal. Either or both can be omitted. Only the signed-in account can change the two fixed choices on its growth record. Clearing answers unsets the field. Skipping the prompt creates no answers. The email checkbox is separate, initially unchecked. Saving a profile never changes an email preference. Growth shows totals for the signup cohort and the current distribution of saved answers.

At send time an explicit goal wins over the role fallback. The optional signup and Profile sample loads a single illustration only on request. It does not record a click or change permission. The 3D and Studio choices follow the corresponding product switches. Without a usable slate, the first message can lead with a 3D model, a poster, a map, diagram, timeline, workshop, agent setup, security example, lesson, presentation or infographic. Within the feature series an unopened agent handoff still comes first. Course builds and infographic creation retain availability checks. The server scores matching companions up to 66 points higher for a goal, 34 for a role alone and 16 for a secondary role match. A solo account can receive a matching public Library example. Role choices never grant educator privileges, team access or connector access.

Growth labels an interest-based mix as “stated goal” or “role” without putting the actual answers in the experiment key. Existing accepted mail keeps its original links. The updated ranking uses a new trial edition.

## Preview a mix

In **Admin → Email → Campaign**, choose a role, first goal and recent activity under **Which tips would they get?** The example assumes a member who can receive tips, four days after signup, with no earlier tips, course reminder, connected tools or builder restrictions. It uses the same selection code and feature gates as the worker. The experiment and recipe choices are fixed for comparison. No customer data is read. The preview creates no message, experiment entry, tracking event or schedule.

For example, choose presentations and an edited slate to see how a 3D slide fits into a deck email. Choose an unopened slate from an agent to see that handoff take priority. A related demo can accompany it when a member has shown interest in a visual format. Sharing a project alone will not override a specific goal with a course offer. The individual cards below the selector also include private previews of Studio artwork while it is held.

## Audience and timing

Recheck the current account, verified address and slate ownership before sending. Exclude guests, students, disabled accounts, staff, probes, test domains and accounts with no tracked signup. A changed address stops the series. Honor the growth privacy controls. Each user gets at most one of each tip, at most three emails total over 14 days, at least 48 hours apart. An inactive branch sends nothing.

| Eligible trigger | Button | Success within a week |
| --- | --- | --- |
| A course reminder is due | Resume that course | Complete that course |
| An agent created an unopened slate | Open that slate | Owner edits that slate |
| Requested or explored courses with an eligible slate, or shared or presented work after three days without another interest | Open the course builder with the owned slate attached | A playable course draft is saved |
| Requested or browsed infographics, or edited work after five days without another interest, with no infographic yet | Open a new slate with the infographic prompt ready to finish | First save of an infographic on a slate |
| Exploring Slatebox or interested in modeling, diagrams or presentations, with no saved 3D work | Open an owned slate in 3D, or review a prefilled stage plan | Save a 3D change or a new 3D presentation step on the target slate, or on a new slate for an unbound prompt |
| Interested in posters, social graphics or design, with no design page | Open the poster builder | Create a design page |
| No populated slate and no higher priority match when the first tip is due | Open the presentation prompt | Owner saves a presentation |
| Has edited but has yet to share, day two onward | Reopen a slate | Shares a slate |
| Has shared or opened an agent slate and has no saved presentation, after three days | Open the presenter on a slate | Owner saves a presentation for that slate |

The single course reminder gets the first available slot when due. Otherwise the agent handoff comes first, followed by stated goals, demonstrated interests and likely matches based on role. A request for an infographic still leads to an infographic. Designers and marketers without a stated task can start with Studio. The presentation introduction can feature a 3D reveal. An exposure to a visual family suppresses another pitch for that family in this series. Course suggestions require available builder and resource allowances and no current draft. Infographics respect the production switch. Neither link starts an AI request.

An app link expires after 30 days, survives sign-in, and resolves to the current share ID only for the recipient who owns the slate. It grants no permission. No link shares, publishes or purchases anything. A single click on Unsubscribe from tips opens the success page without sign-in. The server accepts an activated browser navigation or a one-click POST. A plain scanner GET cannot unsubscribe on its own. A client without navigation metadata finishes with a form POST when the page becomes visible. An automated browser that actually follows links as a user can also unsubscribe.

## Choosing and evaluating combinations

Initial priorities are editorial hypotheses. After checking eligibility, the server picks one lead and two distinct, compatible companions. Connections, calls, sharing, creation and interest signals influence the order. The selector skips prior companions, suppresses known unavailable connections and defers if it cannot fill both slots. It never reads a vendor’s content. The archive records the actual message while campaign history records the ordered IDs, context, assignment mode and ranking revision.

Admin → Growth groups accepted messages by week, send number, context, mode, revision and ordered trio. Use signed-in returns, seven-day goals and unsubscribes. The first eligible email can test two alternatives in the final slot at equal odds. Before assignment, 10% of first emails with enough eligible options include a lower-ranked challenger in the pair. Educator, call, connected tool and developer signals constrain special-purpose examples. The primary outcome for this experiment is completion of the first lead’s goal within seven days, including users who return on their own.

While sending is enabled, a weekly review compares randomized first assignments from the past 90 days with a full seven days of follow-up. It holds the lead, second feature, candidate pair, revision and context constant. A candidate needs at least 60 observations per alternative, a three percentage point advantage, separated 99% Wilson intervals, no higher unsubscribe rate than its peer and at most 2% unsubscribes and 3% send errors. These are screening rules for prioritization. They provide no guarantee of uplift. A qualifying option gets 75% of traffic plus half the remaining randomized quarter. Optimized traffic is excluded from subsequent comparisons. Without current evidence the preference expires at the next review. The loop cannot generate new copy, change consent, increase frequency or start the campaign.

## Measurement in Admin → Growth

The enrollment strip separates accounts still awaiting permission, confirmed accounts in the series, ended series and stopped enrollments. Feature clicks and demo clicks use the first tracked click per email. The main button and directory link are excluded from these two counts. “Included” counts accepted emails containing that demo, even when the person blocked images.

3D and Studio are measured from each account’s first qualifying combination that contains the feature, including companion placements. Give both arms the same full seven days. Compare saves per eligible account with a full window. A new page, a saved change to physical dimensions or a solid, or a newly lifted presentation step qualifies. Visits, unchanged autosaves, reordering a slide and opening the viewer do not qualify. A lead linked to an owned slate also requires the matching slate for the individual email goal. Other tips can influence later actions. These reports describe adoption and are separate from the randomized third-slot review.

Use the difference in seven-day owner edit rates as the primary measure. Also compare shares, playable course drafts and saved infographics. Learning a course does not count as creating one.
Assignment is random per enrollment, with 20% receiving no tips. Each arm starts its clock when the first tip becomes eligible.
Count people with a full seven days in both arms, including failures in the email arm.
Differences are in percentage points. At low volume, read the counts before the percentages. A difference alone does not establish a reliable effect.

The app measures first image load and first click within seven days per message via /tip-events. The random event identifier is separate from the sign-in return and unsubscribe links. Clicks resolve only to destinations selected by the server. Unsubscribes stay direct. Requests with privacy or prefetch signals do not count. Mail proxies and scanners can inflate estimates. The SMTP header disables duplicate provider tracking and HTTP redirects. The app reports first-party counts in Growth for each tip and combination. Count signed-in returns separately from completed actions. Each eligible action is credited only to the latest tip within seven days. An action may happen without a click. A provider accepting mail does not confirm delivery. No open pixel or third-party click tracker is needed. The report carries counts only. Account-linked records expire after 90 days or are removed by the growth forget path.

## Admin → Email

Send history covers mail submitted through the production Cloud app's Meteor email transport from archive activation onward. It excludes mail sent separately by the marketing site, Stripe or another service. Filter by exact address, category or status. Open a message for its sender, recipient, message ID, timestamps, desktop and phone layouts and plain text. Select **All mail for this account** to follow the account across address changes. An invite to a person without an account can be found by address.

Only active Cloud instance administrators can read messages. The archive encrypts recipient details and snapshots with the existing server vault and keeps a keyed address index. It removes actionable URLs and excludes attachments and transport headers. The viewer disables scripts and forms. Opening a message records the admin, message ID and time. Messages and view records expire after 90 days. Account removal deletes messages linked to that account.

**Accepted** means the SMTP server accepted the recipient. It does not indicate inbox placement. **Suppressed** means the send hook skipped the address. A pending or unconfirmed send must be reconciled with the provider before any manual retry. Archive failures do not prevent account recovery. Campaign sends require a stored record.

For delivery, temporary and permanent failure and complaint events, provision Mailgun's HTTP webhook signing key as `MAILGUN_WEBHOOK_SIGNING_KEY` in the app's secret environment and configure those domain webhooks for `https://app.slatebox.com/_mailgun/events`. The endpoint is disabled without the key. It checks signatures, timestamp and replay tokens and matches message ID plus recipient. Verify a signed delivery against the archive before relying on delivery counts.

## Release boundary

In Admin → Email → Campaign, preview the messages, save an approved public sender mailing address, then select Start campaign and confirm. The shared switch defaults off. Activation also needs the Cloud growth feature, a configured mail server, the encrypted archive and the production Cloud origin. The scheduler checks every 15 minutes. Unknown send results are never retried automatically. Turning off the switch stops new sends. Existing unsubscribe links keep working.

Before starting the campaign, verify the address and sender, check an authorized seed email in actual inboxes with images enabled and disabled, exercise sign-in, One-Click and the footer opt-out, and compare the aggregate counts with the mail provider. No external mail is sent by the tests or previews.

The 3D campaign follows the deployed solids switch. Its versioned public GIFs are `duet-depth-v2.gif`, `duet-branch-v2.gif` and `duet-space-v2.gif`. The separate Wrapped recipe stays on hold until it has a published destination.

The native Design Studio campaign requires the design switch and all three verified images in the same Cloud database. The immutable records `held-art-v2-studio`, `held-art-v2-palette` and `held-art-v2-sizes` in `tipFeatureCatalog` contain base64 GIF and PNG fields (`gif` and `still`). The server checks the GIF digests in `studio-art.mjs` before exposing any of them. Keep prerelease files outside the public repository. The admin preview can inline verified artwork while the switch is off. The sender checks eligibility again after claiming a tip. A temporarily missing feature releases the claim for reconsideration without unsubscribing the member. No change to feature priority grants permission to send.
