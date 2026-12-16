import { useEffect } from 'react'
import { Meteor } from 'meteor/meteor'
import { privacySignal } from '../../../api/common/growth.mjs'
import { isStudentAccount } from '../../../api/common/classroom.mjs'
import { OFFER_PARAM, offerFromQuery } from '../../../api/billing/next-step.mjs'

// The paid funnel's reports from the page (growth.prompt, server/actions/growth-prompt.mjs): a next-step offer shown or
// chosen. Slatebox Cloud only (public.growth.on), never for a browser that asks not to be tracked, never for nobody signed
// in. Fire and forget: a report never holds up the button it rides on. A moment is said to be shown once per page load.
const shown = new Set()
// A student account (Slatebox Classes) is never counted, nor offered anything to count.
const counting = () => Meteor.settings.public?.growth?.on === true && !privacySignal() && !isStudentAccount(Meteor.user())

export function reportPrompt(moment, stage, offer = null, via = 'app') {
  try {
    if (!counting() || !Meteor.userId()) return
    if (stage === 'shown') {
      if (shown.has(moment)) return
      shown.add(moment)
    }
    Meteor.callAsync('growth.prompt', { moment, stage, ...(offer && { offer }), ...(via !== 'app' && { via }) }).catch(() => {})
  } catch {
    /* never in the way */
  }
}

/**
 * A one-click save from the guest save nudge's card ended (growth.mjs pageConverts: google or passkey), said by the saved
 * account. Its people row may be a moment behind a brand-new account (the browser's visit report makes it), so a report
 * that was not counted is asked once more a few seconds later (counted once per account either way).
 */
export function reportSaveConverted(moment, offer, retryMs = 5000) {
  try {
    if (!counting() || !Meteor.userId()) return
    const ask = () => Meteor.callAsync('growth.prompt', { moment, stage: 'converted', offer })
    ask().then((answer) => {
      if (answer?.on && answer.counted !== true) setTimeout(() => { ask().catch(() => {}) }, retryMs)
    }, () => {})
  } catch {
    /* never in the way */
  }
}

/**
 * The guest save card's context or outcome (growth.saveCard, growth.mjs SAVE_CARD_STEPS): step 'shown' or 'outcome',
 * kind as saveCardShownKind / saveCardOutcomeKind make it. Only that: no ids, no names, no slate content.
 */
export function reportSaveCard(step, kind) {
  try {
    if (!counting() || !Meteor.userId() || !kind) return
    Meteor.callAsync('growth.saveCard', { step, kind }).catch(() => {})
  } catch {
    /* never in the way */
  }
}

/**
 * How a way to save from the guest save card ended (growth.saveCard step 'method', growth.mjs saveCardMethodKind). A done
 * is said by the saved account, whose people row may be a moment behind a brand-new account (a Google sign-in), so a done
 * not counted is asked once more a few seconds later (counted once per account either way).
 */
export function reportSaveMethod(kind, retryMs = 5000) {
  try {
    if (!counting() || !Meteor.userId() || !kind) return
    const ask = () => Meteor.callAsync('growth.saveCard', { step: 'method', kind })
    ask().then((counted) => {
      if (counted !== true && kind.split('-')[1] === 'done') setTimeout(() => { ask().catch(() => {}) }, retryMs)
    }, () => {})
  } catch {
    /* never in the way */
  }
}

/**
 * The pay funnel (pay-funnel.mjs): a Pro or Business pane shown, with where it was opened, or closed without paying, with
 * how far the person got (before-account, before-card, after-card, after-error). Only that, never the card, the amount or an address.
 */
export function reportPay(step, { plan, surface, stage = null }) {
  try {
    if (!counting() || !Meteor.userId()) return
    Meteor.callAsync('growth.pay', { step, plan, surface, ...(stage && { stage }) }).catch(() => {})
  } catch {
    /* never in the way */
  }
}

/** Says a moment's offer was shown, once, while `when` is true. */
export function usePromptShown(moment, when = true) {
  useEffect(() => {
    if (when && moment) reportPrompt(moment, 'shown')
  }, [moment, when])
}

// A next-step link an agent handed on (a used-up refusal's details.next, tagged ?offer=agent-limit.pro): the person opened
// it, so the click is theirs. Kept for the tab until someone is signed in (a link opened signed out, then Sign up), said
// once, and the tag is taken out of the address.
const PENDING_KEY = 'sb-offer-link'
const linksSaid = new Set()

/** query: the page's URLSearchParams; setQuery: react-router's; userId: who is signed in (or null). */
export function useOfferLinkReport(query, setQuery, userId) {
  const tagged = query.get(OFFER_PARAM)
  useEffect(() => {
    try {
      const fromLink = offerFromQuery(query)
      if (tagged !== null) {
        if (fromLink && !linksSaid.has(tagged)) sessionStorage.setItem(PENDING_KEY, `${fromLink.moment}.${fromLink.offer}`)
        const next = new URLSearchParams(query)
        next.delete(OFFER_PARAM)
        setQuery(next, { replace: true })
      }
      if (!userId) return
      const pending = offerFromQuery(new URLSearchParams({ [OFFER_PARAM]: sessionStorage.getItem(PENDING_KEY) || '' }))
      if (!pending) return
      sessionStorage.removeItem(PENDING_KEY)
      linksSaid.add(`${pending.moment}.${pending.offer}`)
      if (counting()) reportPrompt(pending.moment, 'clicked', pending.offer, 'agent')
    } catch {
      /* never in the way */
    }
  }, [tagged, userId])
}
