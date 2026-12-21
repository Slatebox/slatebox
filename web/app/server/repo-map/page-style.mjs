// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The look of the /map pages (page.mjs): light and dark by the reader's own setting, from 320 px up.
const DARK = '--bg:#0f1714;--panel:#17221d;--ink:#e9f0ea;--soft:#a9b8ae;--rule:#2b3b33;--go:#fbcc88;--go-ink:#22332b;--wash:#1d2a24;color-scheme:dark'
export const STYLE = `
:root{--bg:#f8f7ef;--panel:#fff;--ink:#1d2b24;--soft:#53685b;--rule:#dcdfd2;--go:#223e32;--go-ink:#fff;--wash:#f1f1e6;color-scheme:light}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){${DARK}}}:root[data-theme=dark]{${DARK}}
@font-face{font-family:M;font-weight:200 800;font-display:optional;src:url(/fonts/manrope/manrope-latin-wght-normal.woff2) format("woff2")}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 M,system-ui,sans-serif}
a{color:inherit;text-underline-offset:3px}h1,h2,p,ul{margin:0}ul{padding:0;list-style:none}
:focus-visible{outline:3px solid #f0a73a;outline-offset:2px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.bar{display:flex;align-items:center;gap:20px;height:64px;padding:0 24px}
.brand{display:flex;align-items:center;gap:10px;text-decoration:none;font-size:18px}.logo{width:28px;height:26px;fill:#f0a73a}
.right{margin-left:auto;display:flex;gap:10px}
.second{height:40px;min-width:98px;padding:0 14px;border:1px solid var(--rule);border-radius:10px;background:var(--panel);color:inherit}.second:hover{background:var(--wash)}
button,.primary{font:600 15px/1 M,system-ui,sans-serif;cursor:pointer}
.primary{display:inline-flex;align-items:center;justify-content:center;height:40px;padding:0 18px;border-radius:10px;background:var(--go);color:var(--go-ink);text-decoration:none;white-space:nowrap}
.ask{display:flex;flex:0 1 380px;height:40px;border:1px solid var(--rule);border-radius:10px;background:var(--panel);overflow:hidden}
.ask:focus-within{border-color:var(--go)}
.ask input{flex:1;min-width:0;border:0;padding:0 14px;background:none;color:inherit;font:15px M,system-ui,sans-serif;outline:0}.ask input::placeholder{color:var(--soft);opacity:1}
.ask button{border:0;padding:0 16px;background:var(--wash);color:inherit;border-left:1px solid var(--rule)}
.ask.big{width:min(560px,100%);height:56px;border-radius:14px;margin:0 auto}.ask.big input{font-size:17px;padding:0 18px}.ask.big button{background:var(--go);color:var(--go-ink);padding:0 24px;font-size:16px}
main{padding:0 24px}
.intro{display:flex;align-items:end;justify-content:space-between;gap:12px 32px;min-height:72px;padding:4px 0 14px}
h1{font-size:26px;line-height:1.2;font-weight:800;letter-spacing:-.02em;overflow-wrap:anywhere}h1 a{text-decoration:none}h1 a:hover{text-decoration:underline}h1 span{margin:0 .18em;color:var(--soft);font-weight:400}h1 a:first-child{font-weight:500;color:var(--soft)}
.by{color:var(--soft);font-size:13px;margin-top:4px}
.about{color:var(--soft);margin-top:2px;max-width:72ch;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}.chips li{font-size:13px;line-height:26px;padding:0 10px;border:1px solid var(--rule);border-radius:99px;white-space:nowrap;color:var(--soft)}.chips a{text-decoration:none}
.note{margin:0 0 14px;padding:12px 16px;border:1px solid var(--rule);border-left:4px solid #f0a73a;border-radius:10px;background:var(--panel)}
.stage{position:relative;height:max(440px,calc(100dvh - 172px));border:1px solid var(--rule);border-radius:16px;overflow:hidden;background:var(--rm-page)}
.view{position:absolute;inset:0 0 44px;touch-action:pan-y;cursor:grab}.view.in{touch-action:none}.view.drag{cursor:grabbing}.view svg{display:block;width:100%;height:100%;user-select:none;-webkit-user-select:none}
.view>svg{overflow:visible}.tall{display:none}
.zoom{position:absolute;left:12px;bottom:12px;display:flex;border:1px solid var(--rule);border-radius:10px;overflow:hidden;background:var(--panel)}
.zoom button{width:40px;height:36px;border:0;background:none;color:inherit}.zoom button:nth-child(-n+2){font-size:20px;border-right:1px solid var(--rule)}.zoom button:last-child{width:48px;font-size:14px}.zoom button:hover{background:var(--wash)}
.legend{position:absolute;right:12px;bottom:12px;display:flex;flex-wrap:wrap;gap:4px 16px;height:36px;align-items:center;padding:0 14px;border:1px solid var(--rule);border-radius:10px;background:var(--panel);font-size:13px;color:var(--soft)}
.legend li{display:flex;align-items:center;gap:7px}.legend i{width:20px;border-top:2.5px solid var(--rm-l-uses)}.legend .k-connects{border-color:var(--rm-l-connects)}.legend .k-keeps{border-color:var(--rm-l-keeps)}.legend .k-client{border-color:var(--rm-l-client)}.legend .k-calls{border-color:var(--rm-l-calls);border-top-style:dashed}.legend .k-way{border-color:var(--rm-l-way);border-top-width:4px}
.rm-box,.rm-strip,.rm-line{cursor:pointer;transition:opacity .15s}.rm-box:hover>.rm-shape,.rm-box:focus-visible>.rm-shape{stroke-width:3.5}.rm-box:focus,.rm-strip:focus{outline:0}.rm-strip:focus-visible>rect,.rm-strip:hover>rect{stroke-width:2.5}
svg.pick .rm-box,svg.pick .rm-line,svg.pick .rm-strip{opacity:.2}svg.pick .on{opacity:1}svg.pick .on .rm-ink{stroke-opacity:1}
.card{position:absolute;top:12px;right:12px;width:320px;max-height:calc(100% - 72px);overflow:auto;padding:16px;border:1px solid var(--rule);border-radius:14px;background:var(--panel);box-shadow:0 12px 32px rgb(0 0 0/.16)}
.card-top{display:flex;align-items:center;justify-content:space-between;min-height:28px}.kind{font-size:13px;color:var(--soft)}.x{display:grid;place-items:center;width:28px;height:28px;margin-right:-6px;border:0;border-radius:8px;background:none;color:var(--soft)}.x:hover{background:var(--wash)}
.card h2{font-size:18px;line-height:1.3;overflow-wrap:anywhere}.card p:empty{display:none}.facts{font-size:14px;color:var(--soft)}.words{margin-top:8px;font-size:15px}.why{margin-top:8px;font-size:14px;color:var(--soft)}.seen{margin-top:12px;font-size:13px;color:var(--soft)}
.proof li{margin-top:6px}.proof span{display:block;font-size:13px;color:var(--soft)}.proof a{font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere}
.open{display:flex;align-items:center;justify-content:center;height:40px;margin-top:14px;border:1px solid var(--rule);border-radius:10px;text-decoration:none;font-weight:600;font-size:15px}.open:hover{background:var(--wash)}
.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin:24px 0}
.panel{display:flex;flex-direction:column;gap:10px;padding:20px;border:1px solid var(--rule);border-radius:16px;background:var(--panel)}.panel p{color:var(--soft);font-size:15px}.panel img{display:block;margin-top:8px}.panel>:last-child{margin-top:auto}
h2{font-size:18px;line-height:1.3;font-weight:700}
.code{display:flex;height:40px;border:1px solid var(--rule);border-radius:10px;overflow:hidden}.code code{flex:1;min-width:0;padding:0 12px;font:13px/38px ui-monospace,SFMono-Regular,Menlo,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:var(--wash)}.code button{width:134px;white-space:nowrap;border:0;border-left:1px solid var(--rule);background:none;color:inherit;font-size:14px}.code button:hover{background:var(--wash)}
.plain{max-width:76ch;margin:32px 0}.plain p{margin-top:8px;color:var(--soft)}.plain code{font:14px ui-monospace,Menlo,monospace;background:var(--wash);padding:2px 6px;border-radius:6px}details{margin-top:16px}summary{cursor:pointer;font-weight:600}.list li{margin-top:8px;overflow-wrap:anywhere}.list span{color:var(--soft)}
.foot{display:flex;flex-wrap:wrap;gap:8px 24px;padding:24px;border-top:1px solid var(--rule);color:var(--soft);font-size:14px}
.say{display:flex;flex-direction:column;align-items:center;gap:12px;min-height:calc(100dvh - 140px);padding:12vh 24px 48px;text-align:center}.say p{max-width:56ch;color:var(--soft)}#wait{min-height:3em}.say .which{font-weight:700;color:var(--ink);overflow-wrap:anywhere}.say form{margin-top:16px}
.sketch{width:min(560px,100%);height:auto;margin-top:20px}.sketch rect{fill:var(--panel);stroke:var(--rule);stroke-width:2}.sketch path{fill:none;stroke:var(--rule);stroke-width:2}
.home{max-width:1128px;margin:0 auto;padding-top:8vh;text-align:center}.home h1{font-size:clamp(32px,5vw,52px);line-height:1.08}.lead{max-width:60ch;margin:16px auto 28px;font-size:18px;color:var(--soft)}.wrong{margin-top:12px;font-weight:600}
.home section{margin-top:56px;text-align:left}.home .plain{margin-bottom:56px}.shots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:16px}.shots a{display:block;height:100%;border:1px solid var(--rule);border-radius:16px;overflow:hidden;background:var(--panel);text-decoration:none}.shots a:hover{border-color:var(--soft)}.shot{display:grid;place-items:center;aspect-ratio:1200/630;background:#fff;border-bottom:1px solid var(--rule);overflow:hidden}.shot img{display:block;width:100%;height:100%}.shot .sketch{width:80%;margin:0}.shot .sketch rect{fill:#f8fafc;stroke:#cbd5e1}.shot .sketch path{stroke:#cbd5e1}.shots b{display:block;padding:14px 16px;font-size:15px;overflow-wrap:anywhere}
.embed{height:100dvh;display:flex;flex-direction:column}.embed .stage{flex:1;height:auto;min-height:0;border:0;border-radius:0}.embed .say{min-height:0;flex:1;padding-top:8vh}
.made{display:flex;align-items:center;gap:8px;height:40px;padding:0 14px;border-top:1px solid var(--rule);background:var(--panel);text-decoration:none;font-size:13px;white-space:nowrap}.made b{overflow:hidden;text-overflow:ellipsis}.made span{color:var(--soft)}.made .logo{width:18px;height:17px;margin-left:auto}
@media(max-width:1100px){.cards{grid-template-columns:minmax(0,1fr)}.panel>:last-child{margin-top:0}.panel .primary{align-self:flex-start}}
@media(max-width:820px){.intro{flex-direction:column;align-items:flex-start}.chips{justify-content:flex-start}.shots{grid-template-columns:repeat(2,minmax(0,1fr))}.stage{height:max(440px,calc(100dvh - 230px))}}
@media(max-width:699px){.wide{display:none}.tall{display:block}.bar{flex-wrap:wrap;height:auto;padding:12px 16px;gap:12px}.bar .ask{order:3;flex:1 0 100%}main{padding:0 16px}h1{font-size:22px}.stage{height:78dvh}
.view{bottom:88px}.legend{left:12px;right:12px;bottom:12px;justify-content:center;gap:4px 12px;font-size:12px;padding:0 8px;height:32px}.zoom{bottom:50px;left:50%;transform:translateX(-50%)}
.card{position:fixed;z-index:2;top:auto;left:8px;right:8px;bottom:8px;width:auto;max-height:60dvh}.home{padding-top:4vh}.home section{margin-top:40px}.foot{padding:24px 16px}.made span:first-of-type{display:none}}
@media(max-width:519px){.shots{grid-template-columns:minmax(0,1fr)}.right .second{display:none}.ask.big button{padding:0 16px}}
@media(prefers-reduced-motion:no-preference){
.rm-frame,.rm-strip{animation:f .35s backwards}.rm-box{animation:p .4s cubic-bezier(.2,.8,.3,1) backwards;animation-delay:calc(var(--i)*28ms + 80ms)}.rm-strip{animation-delay:calc(var(--i)*28ms + 200ms)}
.rm-line{animation:f .2s backwards;animation-delay:calc(var(--i)*28ms + 260ms)}.rm-ink[pathLength]{animation:d .5s ease-out backwards;animation-delay:calc(var(--i)*28ms + 260ms)}
.sketch rect,.sketch path{animation:w 1.8s ease-in-out infinite alternate;animation-delay:calc(var(--i)*140ms)}.shot .sketch *{animation:none}
@keyframes f{from{opacity:0}}@keyframes p{from{opacity:0;transform:translateY(14px)}}@keyframes d{from{stroke-dasharray:1;stroke-dashoffset:1}to{stroke-dasharray:1;stroke-dashoffset:0}}@keyframes w{from{stroke:var(--rule)}to{stroke:#f0a73a}}}
`.replace(/\n/g, '')
