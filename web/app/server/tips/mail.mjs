import { CARDS } from './series.mjs'
import { trio } from './features.mjs'
import { CODE } from './unsubscribe-code.mjs'

const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const sender = 'Tim at Slatebox <tips@slatebox.com>'
const tagline = 'Visualize everything'
export const origin = 'https://app.slatebox.com'

export const targetOf = (b, fallback) => b.path ? (b.path.startsWith('/') ? origin+b.path : b.path) :
  b.connect ? origin+'/integrations?open='+b.connect : fallback

export function renderTip({ key, ids, link, metric, remove, address, assets = origin, preview = false }) {
  const c = CARDS[key]
  if (!c || (!preview && (c.preview || !address?.trim() || !/^[a-f0-9]{48}$/.test(link) || !new RegExp(`^${CODE}$`).test(remove)))) throw new Error('Incomplete tip')
  const track = !preview && /^[a-f0-9]{48}$/.test(metric) ? origin+'/tip-events/'+metric+'/' : ''
  const url = preview ? '#preview' : track ? track+'main' : origin + '/tips/' + link
  const browse = preview ? '#preview' : track ? track+'browse' : origin+'/integrations?tab=browse'
  const stop = preview ? '#preview' : origin + '/tips-off/' + remove
  const caption = 'You chose personalized Slatebox tips.'
  const blocks = trio(key, ids)
  const destination = b => preview ? '#preview' : track ? track+'card'+blocks.indexOf(b) : targetOf(b,url)
  const demo = b => preview ? '#preview' : track ? track+'demo'+blocks.indexOf(b) : origin+'/tips/'+b.asset
  const text = ['Slatebox · ' + tagline, c.title, c.line,
    ...blocks.flatMap((b,i) => [(i+1)+'. '+b.title, b.line,
      ...(b.connect || b.path ? ['Explore ' + b.label + ' → ' + destination(b)] : []),
      ...(!preview ? ['Watch this demo → ' + demo(b)] : [])]),
    c.cta + ' → ' + url, caption, 'Unsubscribe from tips → ' + stop, 'Slatebox LLC · ' + address].join('\n\n')
  const sections = blocks.map((b,i) => {
    const accent = ['#ffcf54','#9ceac8','#d8cbff'][i]
    const watch = demo(b)
    return `<tr><td style="padding:24px 22px 14px">
      <span style="background:${accent};color:#182e29;padding:5px 9px;border-radius:5px;font:bold 12px/24px Arial,sans-serif;letter-spacing:1px">0${i+1} &nbsp; ${escape(b.label.toUpperCase())}</span>
      <h2 style="margin:12px 0 7px;font:700 24px/1.16 Arial,sans-serif;letter-spacing:-.7px;color:#123f35">${escape(b.title)}</h2>
      <p style="margin:0;font:16px/1.48 Arial,sans-serif;color:#2f4842">${escape(b.line)}</p></td></tr>
      <tr><td style="padding:0 14px"><a href="${destination(b)}"><img alt="${escape(b.alt)}" src="${assets}/tips/${b.asset}" width="572" style="display:block;width:100%;max-width:572px;height:auto;border:0;border-radius:12px;background:#e8efe6;color:#143f36;font:16px/1.45 Arial,sans-serif"></a></td></tr>
      <tr><td style="padding:11px 22px 20px;border-bottom:1px solid #e0e6d8;font:14px/1.65 Arial,sans-serif">
      ${b.connect || b.path || i===0 ? '<a href="'+destination(b)+'" style="color:#11594b;font-weight:bold">'+escape(b.connect || b.path?'Explore '+b.label:c.cta)+' →</a> &nbsp; ' : ''}
      <a href="${watch}" style="color:#416459">Watch demo in browser</a></td></tr>`
  }).join('')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(c.subject)}</title></head>
<body style="margin:0;background:#f4f3ec;color:#143f36;font-family:Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${escape(c.line)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fffef8;border:1px solid #e2e5dc;border-radius:18px;overflow:hidden">
<tr><td bgcolor="#163e33" style="padding:18px 20px;border-radius:17px 17px 0 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
<td width="120" valign="middle"><img src="${assets}/brand/email-logo.png" width="120" height="30" alt="Slatebox" style="display:block;color:white;font-size:20px"></td>
<td align="right" valign="middle" style="padding-left:8px;font:italic 17px/20px Georgia,serif;color:#ffda95">${escape(tagline)}</td>
</tr></table></td></tr>
<tr><td bgcolor="#163e33" style="padding:15px 22px 28px">
<h1 style="margin:0 0 13px;font:normal 37px/1.08 Georgia,serif;letter-spacing:-1px;color:#fffbed">${escape(c.title)}</h1>
<p style="margin:0;font:17px/1.45 Arial,sans-serif;color:#d7f7e4">${escape(c.line)}</p></td></tr>
${sections}
<tr><td align="center" style="padding:24px 12px 20px"><a href="${url}" style="display:inline-block;background:#174d40;border:14px solid #174d40;border-left-width:24px;border-right-width:24px;border-radius:26px;color:white;text-decoration:none;font:bold 16px Arial,sans-serif">${escape(c.cta)} &nbsp;→</a>
<p style="margin:16px 0 0;font:13px/1.6 Arial,sans-serif;color:#425d55"><a href="${browse}" style="color:#174d40">Browse all integrations</a> &nbsp; · &nbsp; Reply to Tim with a question</p></td></tr>
</table>
<p style="margin:18px 0 0;color:#435e55;font:14px/20px Arial,sans-serif">${caption}</p>
<a href="${stop}" style="display:inline-block;padding:12px 16px;color:#174d40;text-decoration:underline;font:bold 16px/22px Arial,sans-serif">Unsubscribe from tips</a>
<p style="margin:2px 0 12px;color:#435e55;font:13px/20px Arial,sans-serif">Slatebox LLC<br>${escape(address)}</p>
${track ? '<img width="1" height="1" alt="" src="'+track+'open.png">' : ''}
</td></tr></table></body></html>`
  return { from: sender, replyTo: 'tips@slatebox.com', subject: c.subject, text, html, headers: { 'List-Unsubscribe': '<' + stop + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click', 'X-Mailgun-Track': 'no', 'X-Slatebox-Tip': key } }
}
