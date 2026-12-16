// ChatGPT-only resource _meta for the MCP Apps views (slate-view.mjs, course-view.mjs).
// ChatGPT's app-review keys (Apps SDK reference, checked 2026-12-16): openai/widgetDomain, the app's own origin, is
// "required when submitting a plugin with UI" (Open in app, link handling); redirect_domains in openai/widgetCSP lists
// the trusted targets of the view's "Open in Slatebox" link. Both name only this server's origin; ChatGPT-only keys,
// which other hosts (Claude) ignore. Nothing for an unknown origin.
const originOf = (origin) => {
  try {
    return origin ? new URL(origin).origin : null
  } catch {
    return null
  }
}
export const openaiAppDomain = (origin) => (originOf(origin) ? { 'openai/widgetDomain': originOf(origin) } : {})
export const openaiRedirect = (origin) => (originOf(origin) ? { redirect_domains: [originOf(origin)] } : {})
