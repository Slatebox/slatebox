// The slate settings a page never decides: a save doesn't write them (server/methods/native-slate-save.mjs), and a version
// put back doesn't bring them along (server/slate-versions/core.mjs).

// Flags of the retired template gallery, community list and featured presentations: the shared
// library replaced them (server/library). A browser save never writes them, new slate or not.
export const retiredFlags = ['isTemplate', 'templateApproved', 'isCommunity', 'isFeatured']

// Visibility, tenant and identity change through their own workflows. Canvas
// autosaves update content without replacing the persisted options document.
export const protectedOptions = new Set([
  'id', 'shareId', 'userId', 'orgId', 'isPrivate', 'isUnlisted', 'isPublic',
  'allowCollaboration', 'isSharing', 'accessKey', 'url_name', ...retiredFlags,
  // whether viewers may copy it (slateAccess.setCopy): the owner's sharing choice, never a page's save
  'allowCopy',
  // the picture last taken of it: written where it is stored (methods/cloudLinks.js), never by a page's save
  'staticImage', 'staticImageTimestamp',
  // the start conversation's state and plan (server/start): the server keeps them, never a page's save
  'startTalk',
  // where a board's cards came from (server/tool-boards): written by the server when it reads the tool, never by a page's save
  'boardSource',
  // the slate above this one and its level (nested-slate navigation): set by trail.setParent and
  // Living architecture, never by a page's save
  'up', 'level',
  // the published course a slate is part of: set by the course publisher (learn/course-publish.mjs), never by a page's save
  'learn',
])
