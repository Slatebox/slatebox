// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A Sync to GitHub pull request, where people look (owner 2026-12-07: "how would a user know to do
// this?"): while it is open, "Waiting for you: pull request #86 · Review and merge on GitHub ↗" as a
// link to it (a new tab); once merged, "Merged ✓ Dec 7". On the recipe card in the project's Recipes
// tab, in the slate's "Synced: …" panel and in the "Kept up to date by" panel's row. call is
// pullRequestCall()'s answer (recipesModel.mjs); nothing shows without one.
import React from 'react'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'

export default function PullRequestCall({ call, id = null }) {
  if (!call) return null
  if (call.kind === 'merged') {
    return (
      <Typography
        variant="caption"
        data-pr-merged={call.number}
        {...(id && { 'data-pr-for': id })}
        sx={{
          color: "success.main"
        }}>{call.text}</Typography>
    );
  }
  return (
    <Link href={call.url} target="_blank" rel="noopener noreferrer" variant="body2" underline="always" data-pr-waiting={call.number} {...(id && { 'data-pr-for': id })}
      sx={{ fontWeight: 700, color: 'warning.dark', justifySelf: 'start', overflowWrap: 'anywhere' }}
      aria-label={`${call.text.replace(' ↗', '')} (opens GitHub in a new tab)`}>
      {call.text}
    </Link>
  )
}
