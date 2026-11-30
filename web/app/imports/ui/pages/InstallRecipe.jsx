// /recipes/install/:key: the recipe install wizard, one way to install every recipe (a built-in by its
// id, a library item by its id, new to build one from words, pick to choose one). Its steps are
// enterprise code (slot recipes.install), filled where recipes run; this page passes whether someone is
// signed in (a guest is not) and the Account step, so someone signed out makes an account or signs in
// inside the wizard and goes on at the same address. Everywhere else it says recipes are not here.
import React, { useSyncExternalStore } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useParams } from 'react-router-dom'
import Typography from '@mui/material/Typography'
import AppPage from '../common/AppPage'
import EnterpriseSlot from '../common/EnterpriseSlot'
import InstallAccount from '../components/recipes/InstallAccount'
import { enterpriseSlots } from '../../api/client/enterprise-slots.mjs'

export default function InstallRecipe() {
  const { key } = useParams()
  const { signedIn, loading } = useTracker(() => ({ signedIn: Boolean(Meteor.userId() && !Meteor.user()?.isAnonymous), loading: Meteor.loggingIn() || (Meteor.userId() && !Meteor.user()) }), [])
  const filled = useSyncExternalStore(enterpriseSlots.subscribe, () => Boolean(enterpriseSlots.get('recipes.install')))
  if (loading) return null
  return (
    <AppPage title="Set up a recipe" subtitle="An agent that keeps a project's slates up to date from your tools. You see what it makes before anything is saved.">
      {/* keyed by the signed-in state: signing in inside the wizard starts the setup at once */}
      <EnterpriseSlot key={signedIn ? 'in' : 'out'} name="recipes.install" recipeKey={/^[A-Za-z0-9_-]{1,120}$/.test(key || '') ? key : 'new'} signedIn={signedIn} Account={InstallAccount} />
      {!filled && <Typography color="text.secondary" data-install-unavailable="">Recipes are not on here yet. An admin turns them on in Admin › Recipes.</Typography>}
      <noscript><Typography>Recipes need JavaScript.</Typography></noscript>
    </AppPage>
  )
}
