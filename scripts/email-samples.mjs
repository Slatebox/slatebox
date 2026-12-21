// Sample data for every email Slatebox sends (web/app/server/email/templates.mjs), for the preview
// script (scripts/email-preview.mjs) and the snapshot tests. Dev only: kept out of the server bundle.
import {
  addressChanging, addressConfirmed, addressDeclined, enrollAccount, feedbackReply, libraryDecision, loginLink, meterAlert, passkeyAdded, proMergeLink, recipePaused, schoolOpens, resetPassword, teamAddressReleased, verifyEmail,
} from '../web/app/server/email/templates.mjs'

export const SAMPLES = Object.freeze({
  'verify-email': () => verifyEmail({ firstName: null, url: 'https://app.slatebox.com/verify-email/sample-token' }),
  'verify-email-named': () => verifyEmail({ firstName: 'Ada', url: 'https://app.slatebox.com/verify-email/sample-token' }),
  'reset-password': () => resetPassword({ firstName: 'Ada', url: 'https://app.slatebox.com/reset-password/sample-token' }),
  'enroll-account': () => enrollAccount({ firstName: 'Grace', teamName: 'Acme Design', url: 'https://app.slatebox.com/enroll-account/sample-token' }),
  'enroll-account-long-team': () => enrollAccount({ firstName: 'Grace', teamName: 'The Northwest Regional Product Design and Research Collaborative', url: 'https://app.slatebox.com/enroll-account/sample-token' }),
  'enroll-account-no-team': () => enrollAccount({ firstName: null, teamName: '', url: 'https://app.slatebox.com/enroll-account/sample-token' }),
  'login-link': () => loginLink({ firstName: 'Ada', url: 'https://app.slatebox.com/login-link/sample-link' }),
  'passkey-added': () => passkeyAdded({ firstName: 'Ada', passkeyName: 'iCloud Keychain', url: 'https://app.slatebox.com/profile?tab=sign-in' }),
  'address-confirmed': () => addressConfirmed({ firstName: 'Ada', ways: ['A password', '1 passkey', '2 browsers already signed in'], base: 'https://app.slatebox.com' }),
  'address-confirmed-school': () => addressConfirmed({ firstName: 'Ada', ways: ['Lincoln High Canvas (your school)', '1 browser already signed in'], base: 'https://app.slatebox.com', help: 'write to info@slatebox.com' }),
  'school-opens': () => schoolOpens({ firstName: 'Ada', school: 'Lincoln High Canvas', url: 'https://app.slatebox.com/profile?tab=sign-in', help: 'write to info@slatebox.com' }),
  'address-changing': () => addressChanging({ firstName: 'Ada', address: 'ada@new.example', url: 'https://app.slatebox.com/profile?tab=sign-in' }),
  'address-declined': () => addressDeclined({ firstName: 'Ada', address: 'ada@new.example', url: 'https://app.slatebox.com/profile?tab=sign-in' }),
  'pro-merge-link': () => proMergeLink({ firstName: 'Ada', url: 'https://app.slatebox.com/login-link/sample-link', days: 7 }),
  'library-approved': () => libraryDecision({
    firstName: 'Ada', subject: 'Slatebox: your slate "Kickoff notes" is published', headline: 'Your slate "Kickoff notes" was published',
    message: 'Thanks, this is a great starter.', publicUrl: 'https://app.slatebox.com/library/kickoff-notes-i1',
    libraryUrl: 'https://app.slatebox.com/library/mine',
  }),
  'library-changes-requested': () => libraryDecision({
    firstName: 'Ada', subject: 'Slatebox: your smart component "Retro board" needs changes', headline: 'Your smart component "Retro board" needs changes',
    message: 'Add a "Try" column.\nThen submit it again.', nextLine: 'Change it, then submit it again from My library.',
    libraryUrl: 'https://app.slatebox.com/library/mine',
  }),
  'recipe-paused': () => recipePaused({
    firstName: 'Ada', recipeName: 'Living architecture', projectName: 'Platform', why: 'Its last 3 runs failed in a row.',
    resume: 'Open its Runs on the project\'s Recipes tab to see what went wrong. Fix that (often a setting, or its access to GitHub), then choose Resume.',
    url: 'https://app.slatebox.com/projects/p1?tab=recipes',
  }),
  'feedback-reply': () => feedbackReply({
    firstName: null, excerpt: 'I wish it could export a slate as a PDF with one page per frame.',
    reply: 'Thanks for writing. One page per frame is planned.\n\nWe will tell you when it ships.',
  }),
  'team-address-released': () => teamAddressReleased({ firstName: 'Ada', host: 'acme.slatebox.team', days: 120, url: 'https://docs.slatebox.com/installation/self-hosting/' }),
  'meter-alert': () => meterAlert({ text: "Today's free spend reached the daily ceiling. Free calls pause until midnight UTC.", adminUrl: 'https://app.slatebox.com/admin' }),
})
