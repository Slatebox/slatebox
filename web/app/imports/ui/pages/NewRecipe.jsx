// /recipes/new?words=…&from=…: build a recipe from words (slatebox.com's "Build it in Slatebox", the
// recipes pages' example sentences). Pick the project it keeps up to date (the last one you used, or a
// new one), then the describe-first dialog opens with the words filled in (enterprise slot recipes.new,
// where recipes run). Someone signed out, or a guest, signs in first and comes back here with the words.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Navigate, useLocation } from 'react-router-dom'
import Typography from '@mui/material/Typography'
import AppPage from '../common/AppPage'
import EnterpriseSlot from '../common/EnterpriseSlot'
import { recipeNewPath } from '../../api/common/login-return.mjs'

export default function NewRecipe() {
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  const words = (params.get('words') || '').slice(0, 2000)
  const from = params.get('from') || ''
  const { userId, guest, loading } = useTracker(() => ({ userId: Meteor.userId(), guest: Boolean(Meteor.user()?.isAnonymous), loading: Meteor.loggingIn() }), [])
  if (loading) return null
  if (!userId || guest) {
    const back = new URLSearchParams({ recipe: 'new', ...(words && { words }), ...(from && { from }) })
    return <Navigate to={`/login?${back.toString()}`} replace />
  }
  return (
    <AppPage title="New recipe" subtitle="Tell Slatebox what should stay up to date, in plain words. You check it, try it, then turn it on.">
      <EnterpriseSlot name="recipes.new" words={words} from={from} returnTo={recipeNewPath(words, from)} />
      <noscript><Typography>Recipes need JavaScript.</Typography></noscript>
    </AppPage>
  )
}
