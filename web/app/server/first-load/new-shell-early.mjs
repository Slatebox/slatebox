// The served /new (new-shell.mjs) while the app is still on its way: about 11 seconds on a slow phone. What is pressed, typed
// and sent there is taken at once, shown as taken, and carried out by the app when it is here (imports/ui/pages/shellHandover.mjs
// reads it off #sb-new, pages/FirstSlate.jsx and components/make/DoorPage.jsx carry it out):
//   data-sb-sent   the message Enter sent. It stands over the box; what is typed after it is the next one and stays in the box.
//   data-sb-make   the choice pressed last (a board, or a kind that asks for words first)
//   data-sb-group  the filter
//   data-sb-taken  the app is here and carries out what was sent: it can no longer be edited, the next one can be written
//   data-sb-own    words sent on our own home page (new-shell.mjs ownVisit): they stand as sent from the start, once
//   data-sb-hold   the page stays in sight until the app's own start page stands in its place (with script only)
// Nothing here goes to a server, and no press loads the page anew. If the app cannot come, one plain line says so and Try again
// brings everything back (KEPT, this tab only). Without script the choices stay links and the box a plain form.
//
// ES5 in the page, no angle bracket in it. MIT, runs without Meteor; its own <script> after the one that shows the page.
import { GROUPS, MAKE, makesIn } from '../../imports/api/common/make/list.mjs'
import { BARE } from '../../imports/api/common/make/bare.mjs'
import { pickedLine } from '../../imports/api/common/make/picked-line.mjs'
import { WELLS } from '../../imports/api/common/make/wells.mjs'
import { SIGN_IN_WORDS } from '../../imports/api/common/start-top.mjs'
import { SHELL_ART } from './new-shell-art.mjs'

/** How long something may wait for the app before the page says that it takes long. */
export const SHELL_SEND_WAIT_MS = 30000
/** This tab's note of what was pressed and sent, for one reload (Try again, or a page of another release). */
export const SHELL_KEPT = 'sb.startEarly'
export const EARLY_WORDS = Object.freeze({
  sent: 'Sent. Slatebox is still loading and starts on it in a moment.',
  opening: 'Opens in a moment: Slatebox is still loading.',
  going: 'Slatebox is on it. Your slate opens in a moment.',
  first: 'Your first message goes first. Press Edit to change it.',
  next: 'Send this one when your slate is open. It stays here.',
  more: 'Finished ones to copy come in a moment.',
  clip: 'You can add files in a moment: Slatebox is still loading.',
  edit: 'Edit',
  nextHint: 'Your next message',
  slow: 'Slatebox is taking longer than usual.',
  lost: 'Slatebox did not finish loading.',
  offline: 'You are offline. Slatebox goes on when you are back.',
  kept: 'What you wrote and picked is kept.',
  again: 'Try again',
})
/** What the app opens at once when it is pressed; the others stand picked until the words are sent. */
const AT_ONCE = ['job', 'entry', 'picture', 'empty']
/** Under Boards the app draws only the ways to start from nothing here (DoorPage.jsx). */
const under = (group, on) => makesIn(group, on).filter((row) => group !== 'boards' || BARE.includes(row.opens))

const json = (value) => JSON.stringify(value).replaceAll('<', '\\u003c')
const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

export const EARLY_STYLE = '<style>'
  + '#react-target:not(:empty)~#sb-new[data-sb-hold]:not([hidden]):not([data-sb-stalled]){display:block}'
  + '#sb-new [hidden],#sb-new[data-sb-taken] [data-new-edit]{display:none!important}'
  + '#sb-new .sb-new-sent{display:flex;align-items:flex-start;gap:8px;margin:0 0 12px;padding:12px 8px 12px 18px;border-radius:20px;background:#e3ebdf}#sb-new.sb-dark .sb-new-sent{background:#2b4035}'
  + '#sb-new .sb-new-sent div{flex:1;min-width:0}#sb-new .sb-new-sent p{margin:0;overflow-wrap:anywhere}#sb-new .sb-new-sent p+p{margin-top:2px;font-size:14px;color:#53685b}#sb-new.sb-dark .sb-new-sent p+p{color:#bdcdbd}'
  + '#sb-new .sb-new-quiet{width:auto;min-height:44px;padding:0 14px;background:none;color:inherit;text-decoration:underline;text-underline-offset:3px}#sb-new.sb-dark .sb-new-quiet{background:none;color:inherit}'
  + '#sb-new .sb-new-lost{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;margin:0 0 12px;padding:8px 8px 8px 18px;border:1px solid #b3532f;border-radius:20px}#sb-new .sb-new-lost p{flex:1 1 200px;margin:0}'
  + '#sb-new .sb-new-say{margin:0 0 12px;font-size:15px;font-weight:600;line-height:1.5;color:#254b3b}#sb-new.sb-dark .sb-new-say{color:#f2ce8b}#sb-new .sb-new-say:empty{position:absolute}'
  + '#sb-new .sb-new-more{margin:16px 0 0;font-size:15px;color:#53685b}#sb-new.sb-dark .sb-new-more{color:#bdcdbd}'
  + '#sb-new .sb-new-well svg{display:block;width:100%;height:100%}'
  + '#sb-new li a[aria-pressed=true]{outline:2px solid #254b3b;outline-offset:-1px}#sb-new.sb-dark li a[aria-pressed=true]{outline-color:#f2ce8b}'
  + '#sb-new a{-webkit-tap-highlight-color:transparent;touch-action:manipulation}#sb-new a:active{border-color:#254b3b}'
  + '</style>'

/** Over the box: the message that waits, and the line that says the app did not come. */
export const earlyAbove = () => '<div class="sb-new-lost" role="alert" data-new-lost hidden><p></p>'
  + `<button type="button" class="sb-new-quiet" data-new-again>${EARLY_WORDS.again}</button></div>`
  + '<div class="sb-new-sent" data-new-sent hidden><div><p data-new-words></p><p role="status" data-new-wait></p></div>'
  + `<button type="button" class="sb-new-quiet" data-new-edit>${EARLY_WORDS.edit}</button></div>`
/** The app's paperclip, where it stands in the app's box: files can go with a message once the app is here. */
export const earlyClip = () => '<button type="button" class="sb-new-clip" data-new-clip aria-label="Attach a file"><svg viewBox="0 0 24 24" aria-hidden="true">'
  + '<path d="M16.5 6v11.5c0 2.21-1.79 4-4 4s-4-1.79-4-4V5c0-1.38 1.12-2.5 2.5-2.5s2.5 1.12 2.5 2.5v10.5c0 .55-.45 1-1 1s-1-.45-1-1V6H10v9.5c0 1.38 1.12 2.5 2.5 2.5s2.5-1.12 2.5-2.5V5c0-2.21-1.79-4-4-4S7 2.79 7 5v12.5c0 3.04 2.46 5.5 5.5 5.5s5.5-2.46 5.5-5.5V6z"/></svg></button>'
/** Under the filters, or over the jobs: what a press came to. */
export const earlyLine = () => '<p class="sb-new-say" role="status" aria-live="polite" data-new-line></p>'
/** Under the choices of a filter: what the app brings there. */
export const earlyMore = () => `<p class="sb-new-more" data-new-more hidden>${EARLY_WORDS.more}</p>`

/** One picture in its well, from the sheet below. */
export const wellHtml = (id) => `<span class="sb-new-well" style="background:${WELLS[id] ?? '#e3ebdf'}">${SHELL_ART[id] ? `<svg viewBox="0 0 160 90" aria-hidden="true"><use href="#sb-a-${id}"/></svg>` : ''}</span>`
/** Every picture that can stand in a well here, once: the first choices' before them, the filters' at the end of the page. */
export function artSheet(rows, but = []) {
  const ids = [...new Set(rows.map(({ id }) => id))].filter((id) => SHELL_ART[id] && !but.some((one) => one.id === id))
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${ids.map((id) => `<symbol id="sb-a-${id}" viewBox="0 0 160 90">${SHELL_ART[id]}</symbol>`).join('')}</svg>`
}

export const underFilters = (on) => GROUPS.flatMap(({ id }) => makesIn(id, on))

const EXAMPLE = 'For example: '
/** What the script knows of the list: each filter's choices, and of each choice its name, line, well, question, said line (1: EXAMPLE and its hint) and hint. */
export function doorData(on) {
  const groups = Object.fromEntries(GROUPS.filter(({ id }) => id !== 'all').map(({ id }) => [id, under(id, on).map((row) => row.id)]).filter(([, ids]) => ids.length))
  const used = new Set([...Object.values(groups).flat(), ...makesIn('all', on).map(({ id }) => id)])
  const makes = Object.fromEntries(MAKE.filter(({ id }) => used.has(id)).map((row) => [row.id,
    [row.label, row.line, WELLS[row.id] ?? '', SHELL_ART[row.id] ? 1 : 0, AT_ONCE.includes(row.opens) ? 1 : 0, row.ask ?? '', row.hint && pickedLine(row) === EXAMPLE + row.hint ? 1 : pickedLine(row), row.hint ?? '']]))
  const refs = Object.entries({ course: 'courses', present: 'presentations', infograph: 'infographics' }).filter(([, id]) => groups[id])
  return { groups, makes, old: { talks: 'presentations' }, refs }
}

/** data: doorData's on "What should we make?", null on the page of jobs (every job opens at once). */
export function newShellEarlyScript(data = null, own = null) {
  return `<script>(function(){var d=document,el=d.getElementById("sb-new");if(!el||el.hidden||!el.querySelector)return;`
    + 'var f=el.querySelector("form[data-new-say]"),n=f&&f.querySelector("input");if(!n||!n.addEventListener)return;'
    + `var D=${json(data)},W=${json(EARLY_WORDS)},K=${json(SHELL_KEPT)},X=${json(EXAMPLE)},hint,left,sent=null,make=null,group="all",late;`
    + 'try{if(n.getAttribute("data-short")&&matchMedia("(max-width:599.95px)").matches)n.placeholder=n.getAttribute("data-short")}catch(x){}hint=n.placeholder||"";'
    + 'function q(s){return el.querySelector(s)}'
    // (an address may name anything, "constructor" too: only what the page's own list holds)
    + 'function has(o,k){return Object.prototype.hasOwnProperty.call(o,k)}'
    + 'function put(s,t){var p=q(s);if(p&&p.textContent!==t)p.textContent=t}'
    + 'function taken(){return el.hasAttribute("data-sb-taken")}'
    + 'function show(s,on){var p=q(s);if(p)p.hidden=!on}'
    + 'function mark(k,v){if(v===null)el.removeAttribute(k);else el.setAttribute(k,v)}'
    + 'function now(id){return !D||D.makes[id][4]}'
    + 'function tiles(){return [].slice.call(el.querySelectorAll?el.querySelectorAll("[data-new-make],[data-new-job]"):[])}'
    + 'function idOf(a){return a.getAttribute("data-new-make")||a.getAttribute("data-new-job")}'
    // something waits for the app: past WAIT the page says that it takes long
    + `function waits(){clearTimeout(late);if(sent!==null||make&&now(make))late=setTimeout(function(){if(!el.hidden&&!taken()&&!d.getElementById("sb-stopped"))say(W.slow)},${SHELL_SEND_WAIT_MS})}`
    + 'function say(t){put("[data-new-lost] p",t+(sent!==null||make||n.value?" "+W.kept:""));show("[data-new-lost]",true)}'
    + 'function draw(line){mark("data-sb-sent",sent);mark("data-sb-make",make);mark("data-sb-group",group==="all"?null:group);'
    + 'show("[data-new-sent]",sent!==null);put("[data-new-words]",sent||"");put("[data-new-wait]",sent===null?"":taken()?W.going:W.sent);'
    + 'tiles().forEach(function(a){a.setAttribute("aria-pressed",String(idOf(a)===make))});'
    + 'put("[data-new-line]",line!==undefined?line:!make||sent!==null?"":now(make)?(D?D.makes[make][0]+". ":"")+W.opening:D.makes[make][6]===1?X+D.makes[make][7]:D.makes[make][6]);'
    + 'n.placeholder=sent!==null?W.nextHint:make&&D&&!now(make)?D.makes[make][5]:hint;waits()}'
    // a choice: what opens at once waits for the app, and a second press, quick or impatient, is the same wish; anything else
    // stands picked with the cursor in the box, as in the app, and pressed again it is let go
    + 'function pick(id){if(sent!==null){draw(taken()?W.going:W.first);return}make=make===id&&!now(id)?null:id;draw();if(make&&!now(make))n.focus()}'
    // a filter: its choices, small, from the page's own list
    + 'function filter(id){if(!D||(id!=="all"&&!has(D.groups,id))||id===group)return;group=id;if(sent===null)make=null;'
    + '[].forEach.call(el.querySelectorAll("[data-new-group]"),function(a){var on=a.getAttribute("data-new-group")===id;a.setAttribute("aria-pressed",String(on));if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});'
    + 'var u=q("ul:not([data-new-under])"),v=q("[data-new-under]");if(!u||!v)return;u.hidden=id!=="all";v.hidden=id==="all";show("[data-new-fresh]",id!=="all");show("[data-new-more]",id!=="all");v.textContent="";'
    + 'if(id!=="all"){var ids=D.groups[id];v.className=ids.length===1?"sb-new-lone":"sb-new-small";ids.forEach(function(m){v.appendChild(tile(m,ids.length===1))})}draw()}'
    + 'function made(t,c,x){var e=d.createElement(t);if(c)e.className=c;if(x)e.textContent=x;return e}'
    + 'function tile(id,lone){var m=D.makes[id],li=made("li"),a=made("a"),w=made("span","sb-new-well"),b=made("span","sb-new-text");w.style.background=m[2];'
    + 'if(m[3]){var S="http://www.w3.org/2000/svg",s=d.createElementNS(S,"svg"),r=d.createElementNS(S,"use");s.setAttribute("viewBox","0 0 160 90");s.setAttribute("aria-hidden","true");r.setAttribute("href","#sb-a-"+id);s.appendChild(r);w.appendChild(s)}'
    + 'a.href="/new?make="+encodeURIComponent(id);a.setAttribute("data-new-make",id);b.appendChild(made("span","sb-new-job",m[0]));b.appendChild(made("span","sb-new-job-line",m[1]));if(lone&&m[7])b.appendChild(made("span","sb-new-job-line sb-new-hint",X+m[7]));'
    + 'a.appendChild(w);a.appendChild(b);button(a);li.appendChild(a);return li}'
    + 'function button(a){a.setAttribute("role","button");a.setAttribute("aria-pressed","false");a.draggable=false}'
    + 'tiles().forEach(button);if(el.querySelectorAll)[].forEach.call(el.querySelectorAll("[data-new-group]"),function(a){button(a);a.setAttribute("aria-pressed",String(a.getAttribute("data-new-group")==="all"))});'
    + 'function press(e){var a=e.target&&e.target.closest&&e.target.closest("[data-new-make],[data-new-job],[data-new-group]");if(!a||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button)return;e.preventDefault();'
    + 'var g=a.getAttribute("data-new-group");if(g)filter(g);else pick(idOf(a))}'
    + 'el.addEventListener("click",press);'
    + 'el.addEventListener("keydown",function(e){if(e.key===" "&&e.target&&e.target.closest&&e.target.closest("a[role=button]"))press(e)});'
    // mid-word in an input method: the app's box waits for the word (shellHandover.mjs)
    + 'n.addEventListener("compositionstart",function(){n.setAttribute("data-composing","")});'
    + 'n.addEventListener("compositionend",function(){n.removeAttribute("data-composing")});'
    // this box holds one line: what was pasted keeps its own for the app (shellHandover.mjs asPasted)
    + 'n.onpaste=function(e){mark("data-sb-paste",e.clipboardData.getData("text"))};'
    // Enter: the message stands as sent, and the box is free for the next one
    + 'f.addEventListener("submit",function(e){if(el.hidden)return;e.preventDefault();var t=n.value.trim();if(!t)return;'
    + 'if(sent!==null){put("[data-new-wait]",(taken()?W.going:W.sent)+" "+W.next);return}'
    + 'sent=t;n.value="";if(make&&now(make))make=null;draw()});'
    + 'function edit(){if(taken())return;n.value=sent+(n.value?" "+n.value:"");sent=null;draw();n.focus();try{n.setSelectionRange(n.value.length,n.value.length)}catch(x){}}'
    + 'var E=q("[data-new-edit]"),A=q("[data-new-again]"),C=q("[data-new-clip]");if(C)C.addEventListener("click",function(){draw(W.clip)});if(E)E.addEventListener("click",edit);'
    // Try again, and a page of another release: everything comes back
    + 'function keep(){if(el.hidden||n.isConnected===false)return;left=true;try{if(n.value)sessionStorage.setItem("sb.startWords",n.value);'
    + 'if(sent!==null||make||group!=="all")sessionStorage.setItem(K,JSON.stringify({sent:sent,make:make,group:group,ask:el.getAttribute("data-sb-ask"),at:+new Date}))}catch(x){}}'
    + 'function again(){if(navigator.onLine===false){say(W.offline);return}keep();location.reload()}'
    + 'if(A)A.addEventListener("click",again);addEventListener("sb:reload",keep);'
    // the app's files did not come (client/main.html): said here, over nothing, and by itself once there is a connection again
    + 'var gone;window.sbNew={keep:keep,taken:function(){mark("data-sb-taken","");clearTimeout(late);show("[data-new-lost]",false);draw()},lost:function(){if(el.hidden)return false;gone=true;say(navigator.onLine===false?W.offline:W.lost);return true}};'
    + 'addEventListener("offline",function(){if(!el.hidden&&!gone)say(W.offline)});'
    + 'addEventListener("online",function(){if(el.hidden)return;show("[data-new-lost]",false);if(gone)again()});'
    + 'try{var k=JSON.parse(sessionStorage.getItem(K)||"null"),t=sessionStorage.getItem("sb.startWords");sessionStorage.removeItem(K);'
    + 'if(t&&!n.value){n.value=t;n.focus()}'
    + 'if(k&&18e5>new Date-k.at){filter(k.group);if(typeof k.sent==="string"&&k.sent)sent=k.sent;if(k.make&&(D?has(D.makes,k.make):tiles().some(function(a){return idOf(a)===k.make})))make=k.make;if(k.ask)mark("data-sb-ask",k.ask)}'
    // a link to a filter or a choice, or a page of ours a visitor came from (list.mjs groupLink, makeLink)
    + 'else if(D){var s=new URLSearchParams(location.search),r=(s.get("ref")||"").toLowerCase(),g=(s.get("group")||"").toLowerCase(),m=(s.get("make")||"").toLowerCase();if(has(D.old,g))g=D.old[g];'
    + 'if(!has(D.groups,g)&&g!=="all"){g="all";D.refs.forEach(function(x){if(r.indexOf(x[0])===0)g=x[1]})}filter(g);if(has(D.makes,m)&&!now(m))make=m}'
    + '}catch(x){}'
    // sent on our own home page already: as if Enter had been pressed here. They leave the address, so nothing sends them again
    + (!own ? '' : 'if(el.sbOwn){sent=el.getAttribute("data-sb-own-words");el.removeAttribute("data-sb-own");el.removeAttribute("data-sb-own-words");'
    + 'try{var o=new URLSearchParams(location.search);o["delete"]("say");o["delete"]("q");o=o.toString();history.replaceState(history.state,"",location.pathname+(o?"?"+o:""))}catch(x){}}')
    // to sign in: what was sent and written here is in the box on the next New slate (start-top.mjs)
    + 'function all(){return (sent||"")+(sent&&n.value?" ":"")+n.value}'
    + `q("[data-new-top=sign-in]").addEventListener("click",function(){if(all())try{localStorage.setItem("${SIGN_IN_WORDS}",JSON.stringify({text:all(),at:sessionStorage["${SIGN_IN_WORDS}"]=+new Date()}))}catch(x){}});`
    // left or reloaded before the app had it: the words are in the box when they come back, and wait there
    + 'addEventListener("pagehide",function(){if(el.hidden||taken()||sent===null||left)return;try{sessionStorage.setItem("sb.startWords",all())}catch(x){}});'
    + 'addEventListener("pageshow",function(e){if(e.persisted)try{sessionStorage.removeItem("sb.startWords")}catch(x){}});'
    + 'draw();mark("data-sb-hold","")'
    + '})()</script>'
}
