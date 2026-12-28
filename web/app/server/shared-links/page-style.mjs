// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The look of a shared link's page (page.mjs): the drawing fills the screen, one bar under it, light and dark by the
// reader's own setting, from 320 px up. The colors are /map's (server/repo-map/page-style.mjs).
const DARK = '--bg:#0f1714;--panel:#17221d;--ink:#e9f0ea;--soft:#a9b8ae;--rule:#2b3b33;--go:#fbcc88;--go-ink:#22332b;--wash:#1d2a24;color-scheme:dark'
export const FONT = '/fonts/manrope/manrope-latin-wght-normal.woff2'
export const STYLE = `
:root{--bg:#f8f7ef;--panel:#fff;--ink:#1d2b24;--soft:#53685b;--rule:#dcdfd2;--go:#223e32;--go-ink:#fff;--wash:#f1f1e6;color-scheme:light}
@media(prefers-color-scheme:dark){:root{${DARK}}}
@font-face{font-family:M;font-weight:200 800;font-display:optional;src:url(${FONT}) format("woff2")}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:16px/1.5 M,system-ui,sans-serif}
main{flex:1;display:flex;flex-direction:column}
a{color:inherit;text-underline-offset:3px}h1,h2,p,ul,ol{margin:0}
:focus-visible{outline:3px solid #f0a73a;outline-offset:2px}
.stage{position:relative;flex:1 1 auto;min-height:280px;overflow:hidden;touch-action:pan-y;cursor:grab}
.stage:focus-visible{outline-offset:-4px}.stage.in{touch-action:none}.stage.drag{cursor:grabbing}
.stage img{position:absolute;inset:24px;width:calc(100% - 48px);height:calc(100% - 48px);object-fit:scale-down;user-select:none;-webkit-user-select:none;-webkit-user-drag:none}
.bar{display:flex;align-items:center;gap:12px 20px;padding:12px 24px;border-top:1px solid var(--rule);background:var(--panel)}
h1{flex:1 1 0;min-width:0;font-size:18px;line-height:1.3;font-weight:700;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.zoom{display:flex;flex:none;border:1px solid var(--rule);border-radius:10px;overflow:hidden}
.zoom button{width:44px;height:42px;padding:0;border:0;background:none;color:inherit;font:600 14px/1 M,system-ui,sans-serif;cursor:pointer}.zoom button+button{border-left:1px solid var(--rule)}.zoom button:nth-child(-n+2){font-size:20px}.zoom button:hover{background:var(--wash)}.zoom button:focus-visible{outline-offset:-3px}
nav{display:flex;flex:none;gap:10px}
.do{display:flex;align-items:center;justify-content:center;min-height:44px;padding:0 18px;border:1px solid var(--rule);border-radius:10px;background:var(--panel);color:inherit;font:600 15px/1.2 M,system-ui,sans-serif;text-align:center;text-decoration:none;white-space:nowrap;cursor:pointer;list-style:none}.do:hover{background:var(--wash)}
.do.first{border-color:var(--go);background:var(--go);color:var(--go-ink)}.do.first:hover{opacity:.92}
.files{position:relative}.files summary::-webkit-details-marker{display:none}
.menu{position:absolute;right:0;bottom:calc(100% + 8px);z-index:2;width:248px;margin:0;padding:8px;list-style:none;border:1px solid var(--rule);border-radius:14px;background:var(--panel);box-shadow:0 12px 32px rgb(0 0 0/.16)}
.menu a{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:44px;padding:0 12px;border-radius:8px;font-weight:600;font-size:15px;text-decoration:none}.menu a:hover{background:var(--wash)}.menu small{font-size:13px;font-weight:400;color:var(--soft)}
.told{position:absolute;right:24px;bottom:12px;left:24px;margin:auto;width:fit-content;max-width:calc(100% - 48px);padding:10px 16px;border:1px solid var(--rule);border-radius:10px;background:var(--panel);color:var(--ink);font-size:14px}
.foot{display:flex;flex-wrap:wrap;gap:4px 24px;padding:12px 24px;border-top:1px solid var(--rule);color:var(--soft);font-size:14px}.foot details[open]{order:9;flex-basis:100%}summary{cursor:pointer}
.foot .list{max-width:76ch;padding:8px 0 12px 20px}.foot li{margin-top:4px;overflow-wrap:anywhere}
.say{width:calc(100% - 32px);max-width:520px;margin:auto;padding:32px;border:1px solid var(--rule);border-radius:16px;background:var(--panel);text-align:center}.say h1{display:block;font-size:22px}.say p{margin-top:8px;color:var(--soft)}
@media(max-width:860px){.bar{flex-wrap:wrap;padding:12px 16px}.bar nav{flex:1 1 100%}.bar nav>*{flex:1 1 auto}.stage img{inset:16px;width:calc(100% - 32px);height:calc(100% - 32px)}.foot{padding:12px 16px}}
@media(max-width:480px){nav{gap:8px}.do{padding:0 12px;font-size:14px}nav{position:relative}.files{position:static}.menu{left:0;width:auto}}
@media(max-width:359px){nav{flex-wrap:wrap}.do.first{flex-basis:100%}}
@media print{.bar,.foot{display:none}}`
