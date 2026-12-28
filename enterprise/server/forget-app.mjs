// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What enterprise code holds only because of a connected app, removed once the app is disconnected
// (web/app/server/connections/forget.mjs runs it): the cards that wait for the person to approve what the app asked for
// (placeHandoffs), and the app's id on a recipe's Sync to GitHub (the confirmation it was given, who turned it on). The
// recipe itself is the person's and runs on.
export async function forgetAppInEnterprise({ tokenId }, { collection, idsOf, inBatches }) {
  const cards = { 'by.tokenId': tokenId }
  await inBatches(await idsOf('placeHandoffs', cards), (ids) => collection('placeHandoffs').deleteMany({ _id: { $in: ids }, ...cards }))
  await collection('recipeInstances').updateMany({ 'repoSyncConfirm.subject': tokenId }, { $unset: { repoSyncConfirm: '' } })
  await collection('recipeInstances').updateMany({ 'repoSync.viaAgent': tokenId }, { $set: { 'repoSync.viaAgent': 'agent' } })
}
