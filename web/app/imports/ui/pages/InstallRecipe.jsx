// /recipes/install/:key: the recipe install wizard, one way to install every recipe (a built-in by its
// id, a library item by its id, new to build one from words, pick to choose one). Its steps are
// enterprise code (slot recipes.install), filled where recipes run; this page passes whether someone is
// signed in (a guest is not) and the Account step, so someone signed out makes an account or signs in
// inside the wizard and goes on at the same address (signing in here lets its preview run on its own:
// a link alone never does). While the enterprise module is still loading it waits; only where it is
// not here does it say recipes are not on.
import React, { useRef, useSyncExternalStore } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useParams } from '../router'
import Typography from '@mui/material/Typography'
import CircularProgress from '@mui/material/CircularProgress'
import AppPage from '../common/AppPage'
import EnterpriseSlot from '../common/EnterpriseSlot'
import useOutsideApps from '../common/useOutsideApps'
import { STUDENT_LOCKS } from '../../api/common/classroom.mjs'
import InstallAccount from '../components/recipes/InstallAccount'
import { enterpriseSlots, enterpriseStillLoading } from '../../api/client/enterprise-slots.mjs'

export default function InstallRecipe() {
  const { key } = useParams()
  const { signedIn, loading } = useTracker(() => ({ signedIn: Boolean(Meteor.userId() && !Meteor.user()?.isAnonymous), loading: Meteor.loggingIn() || (Meteor.userId() && !Meteor.user()) }), [])
  const filled = useSyncExternalStore(enterpriseSlots.subscribe, () => Boolean(enterpriseSlots.get('recipes.install')))
  const waiting = useSyncExternalStore(enterpriseSlots.subscribe, () => enterpriseStillLoading(Meteor.settings))
  const apps = useOutsideApps()
  // signed out (or a guest) on this page, then signed in here
  const sawSignedOut = useRef(false)
  if (!loading && !signedIn) sawSignedOut.current = true
  if (loading) return null
  const recipeKey = /^[A-Za-z0-9_-]{1,120}$/.test(key || '') ? key : 'new'
  return (
    <AppPage title="Set up a recipe" subtitle="An agent that keeps a project's slates up to date from your tools. You see what it makes before anything is saved.">
      {/* keyed by the signed-in state and the recipe: signing in inside the wizard, or opening another recipe, starts its setup at once */}
      <EnterpriseSlot key={`${signedIn ? 'in' : 'out'}:${recipeKey}`} name="recipes.install" recipeKey={recipeKey} signedIn={signedIn} Account={InstallAccount} armed={signedIn && sawSignedOut.current} />
      {!filled && waiting && <CircularProgress size={22} aria-label="Getting the setup ready" data-install-loading="" />}
      {!filled && !waiting && !apps && <Typography color="text.secondary" data-install-student="">{STUDENT_LOCKS.mcp}</Typography>}
      {!filled && !waiting && apps && <Typography color="text.secondary" data-install-unavailable="">Recipes are not on here yet. An admin turns them on in Admin › Recipes.</Typography>}
      <noscript><Typography>Recipes need JavaScript.</Typography></noscript>
    </AppPage>
  )
}
