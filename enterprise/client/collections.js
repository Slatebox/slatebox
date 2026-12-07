// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What connectors.forSlate publishes to every screen on a slate: its invited agents
// (enterprise/server/meteor.js). Their suggestions are the app's own (agentSuggestions.forSlate).
import { Mongo } from 'meteor/mongo'

export const McpConnections = new Mongo.Collection('mcpConnections')

// Recipes (enterprise/server/recipes/meteor.js): recipes.forProject(projectId) publishes a project's
// recipe instances; recipes.runsFor(instanceId, limit) its latest runs, with their log lines.
export const RecipeInstances = new Mongo.Collection('recipeInstances')
export const RecipeRuns = new Mongo.Collection('recipeRuns')
// recipes.liveProjects(driveIds): one small row per recipe that is on in those drives (the live dot beside a project).
export const RecipeLive = new Mongo.Collection('recipeLive')

// Slatebox Live (enterprise/server/live/meteor.js): live.listening(shareId) publishes the slate's
// listening sessions for the Listening badge (enterprise/live/listening.mjs: no transcript).
export const LiveListening = new Mongo.Collection('liveListening')
