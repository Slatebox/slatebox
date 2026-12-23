import { CARDS } from './series.mjs'

const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const sender = 'Tim at Slatebox <tips@slatebox.com>'
const tagline = 'Visualize everything'
export const origin = 'https://app.slatebox.com'

export function renderTip({ key, link, remove, address, assets = origin, preview = false }) {
  const c = CARDS[key]
  if (!c || (!preview && (c.preview || !address?.trim() || !/^[a-f0-9]{48}$/.test(link) || !/^[a-f0-9]{48}$/.test(remove)))) throw new Error('Incomplete tip')
  const url = preview ? '#preview' : origin + '/tips/' + link
  const stop = preview ? '#preview' : origin + '/tips-off/' + remove
  const caption = 'You chose personalized Slatebox tips.'
  const text = ['Slatebox · ' + tagline, c.title, c.line, c.cta + ' → ' + url, caption, 'Unsubscribe from tips → ' + stop, 'Slatebox LLC · ' + address].join('\n\n')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(c.subject)}</title></head>
<body style="margin:0;background:#f4f3ec;color:#143f36;font-family:Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${escape(c.line)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px 10px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:564px;background:#fffef8;border:1px solid #e2e5dc;border-radius:18px;overflow:hidden">
<tr><td style="padding:15px 18px;background:#223e32;border-radius:17px 17px 0 0">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
<td width="128" valign="middle"><img src="${assets}/brand/email-logo.png" width="128" height="32" alt="Slatebox" style="display:block;color:white;font-size:20px"></td>
<td align="right" valign="middle" style="padding-left:8px;font:italic 17px/20px Georgia,serif;color:#ffda95">${escape(tagline)}</td>
</tr></table></td></tr>
<tr><td style="padding:24px 24px 19px"><h1 style="margin:0 0 8px;font:700 28px/1.1 Arial,sans-serif;letter-spacing:-.8px;color:#103e34">${escape(c.title)}</h1>
<p style="margin:0;font-size:16px;line-height:1.45;color:#435e55">${escape(c.line)}</p></td></tr>
<tr><td style="padding:0 16px"><a href="${url}"><img alt="${escape(c.alt)}" src="${assets}/tips/${c.asset}" width="530" style="display:block;width:100%;height:auto;border:0;border-radius:10px;color:#143f36"></a></td></tr>
<tr><td align="center" style="padding:22px"><a href="${url}" style="display:inline-block;background:#174d40;border:14px solid #174d40;border-left-width:24px;border-right-width:24px;border-radius:26px;color:white;text-decoration:none;font:bold 16px Arial,sans-serif">${escape(c.cta)} &nbsp;→</a></td></tr>
</table>
<p style="margin:18px 0 0;color:#435e55;font:14px/20px Arial,sans-serif">${caption}</p>
<a href="${stop}" style="display:inline-block;padding:12px 16px;color:#174d40;text-decoration:underline;font:bold 16px/22px Arial,sans-serif">Unsubscribe from tips</a>
<p style="margin:2px 0 12px;color:#435e55;font:13px/20px Arial,sans-serif">Slatebox LLC<br>${escape(address)}</p>
</td></tr></table></body></html>`
  return { from: sender, replyTo: 'tips@slatebox.com', subject: c.subject, text, html, headers: { 'List-Unsubscribe': '<' + stop + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click', 'X-Mailgun-Track': 'no', 'X-Slatebox-Tip': key } }
}
