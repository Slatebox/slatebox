import { CARDS, primaryAction } from './series.mjs'
import { trio } from './features.mjs'
import { CODE } from './unsubscribe-code.mjs'

const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const sender = 'Tim at Slatebox <tips@slatebox.com>'
const tagline = 'Visualize everything'
export const origin = 'https://app.slatebox.com'

export const targetOf = (b, fallback) => b.path ? (b.path.startsWith('/') ? origin+b.path : b.path) :
  b.connect ? origin+'/integrations?open='+b.connect : fallback

export function renderTip({ key, ids, ownedSlate = false, link, metric, remove, address, assets = origin, preview = false }) {
  const c = CARDS[key]
  const cta = primaryAction(key, ownedSlate)
  if (!c || (!preview && (c.preview || !address?.trim() || !/^[a-f0-9]{48}$/.test(link) || !new RegExp(`^${CODE}$`).test(remove)))) throw new Error('Incomplete tip')
  const intro = ownedSlate && c.ownedLine || c.line
  const track = !preview && /^[a-f0-9]{48}$/.test(metric) ? origin+'/tip-events/'+metric+'/' : ''
  const url = preview ? '#preview' : track ? track+'main' : origin + '/tips/' + link
  const browse = preview ? '#preview' : track ? track+'browse' : origin+'/integrations?tab=browse'
  const stop = preview ? '#preview' : origin + '/tips-off/' + remove
  const caption = 'You chose personalized Slatebox tips.'
  const blocks = trio(key, ids)
  if (!preview && blocks.some(b=>!b.weight)) throw Error('Unreleased demo')
  const destination = b => preview ? '#preview' : track ? track+'card'+blocks.indexOf(b) : targetOf(b,url)
  const action = b => b.action || (b.connect || b.path ? 'Explore ' + b.label : cta)
  const demo = b => preview ? '#preview' : track ? track+'demo'+blocks.indexOf(b) : origin+'/tips/'+b.asset
  const text = ['Slatebox · ' + tagline, c.title, intro, cta + ' → ' + url,
    ...blocks.flatMap((b,i) => [(i+1)+'. '+b.title, b.line,
      ...(b.connect || b.path ? [action(b) + ' → ' + destination(b)] : []),
      ...(!preview ? ['Watch this demo → ' + demo(b)] : [])]),
    caption, 'Unsubscribe from tips → ' + stop, 'Slatebox LLC · ' + address].join('\n\n')
  const sections = blocks.map((b,i) => {
    const accent = ['#ffcf54','#9ceac8','#d8cbff'][i]
    const watch = demo(b)
    return `<tr><td style="padding:24px 22px 14px">
      <span style="background:${accent};color:#182e29;padding:5px 9px;border-radius:5px;font:bold 12px/24px Arial,sans-serif;letter-spacing:1px">0${i+1} &nbsp; ${escape(b.label.toUpperCase())}</span>
      <h2 style="margin:12px 0 7px;font:700 24px/1.16 Arial,sans-serif;letter-spacing:-.7px;color:#123f35">${escape(b.title)}</h2>
      <p style="margin:0;font:16px/1.48 Arial,sans-serif;color:#2f4842">${escape(b.line)}</p></td></tr>
      <tr><td style="padding:0 14px"><a href="${destination(b)}"><img alt="${escape(b.alt)}" src="${assets}/tips/${b.asset}" width="572" style="display:block;width:100%;max-width:572px;height:auto;border:0;border-radius:12px;background:#e8efe6;color:#143f36;font:16px/1.45 Arial,sans-serif"></a></td></tr>
      <tr><td style="padding:11px 22px 20px;border-bottom:1px solid #e0e6d8;font:14px/1.65 Arial,sans-serif">
      ${b.connect || b.path || i===0 ? '<a href="'+destination(b)+'" style="color:#11594b;font-weight:bold">'+escape(action(b))+' →</a> &nbsp; ' : ''}
      <a href="${watch}" style="color:#416459">Watch demo in browser</a></td></tr>`
  }).join('')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(c.subject)}</title></head>
<body style="margin:0;background:#f4f3ec;color:#143f36;font-family:Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${escape(intro)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fffef8;border:1px solid #e2e5dc;border-radius:18px;overflow:hidden">
<tr><td bgcolor="#163e33" style="padding:18px 20px;border-radius:17px 17px 0 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
<td width="120" valign="middle"><img src="${assets}/brand/email-logo.png" width="120" height="30" alt="Slatebox" style="display:block;color:white;font-size:20px"></td>
<td align="right" valign="middle" style="padding-left:8px;font:italic 17px/20px Georgia,serif;color:#ffda95">${escape(tagline)}</td>
</tr></table></td></tr>
<tr><td bgcolor="#163e33" style="padding:15px 22px 28px">
<h1 style="margin:0 0 13px;font:normal 37px/1.08 Georgia,serif;letter-spacing:-1px;color:#fffbed">${escape(c.title)}</h1>
<p style="margin:0 0 18px;font:17px/1.45 Arial,sans-serif;color:#d7f7e4">${escape(intro)}</p>
<a href="${url}" style="display:inline-block;background:#ffda95;border:14px solid #ffda95;border-radius:26px;color:#143f36;text-decoration:none;font:bold 16px Arial,sans-serif">&nbsp; ${escape(cta)} &nbsp;→&nbsp;</a></td></tr>
${sections}
<tr><td align="center" style="padding:24px 12px 20px"><a href="${url}" style="display:inline-block;background:#174d40;border:14px solid #174d40;border-left-width:24px;border-right-width:24px;border-radius:26px;color:white;text-decoration:none;font:bold 16px Arial,sans-serif">${escape(cta)} &nbsp;→</a>
<p style="margin:16px 0 0;font:13px/1.6 Arial,sans-serif;color:#425d55"><a href="${browse}" style="color:#174d40">Browse all integrations</a> &nbsp; · &nbsp; Reply to Tim with a question</p></td></tr>
</table>
<p style="margin:18px 0 0;color:#435e55;font:14px/20px Arial,sans-serif">${caption}</p>
<a href="${stop}" style="display:inline-block;padding:12px 16px;color:#174d40;text-decoration:underline;font:bold 16px/22px Arial,sans-serif">Unsubscribe from tips</a>
<p style="margin:2px 0 12px;color:#435e55;font:13px/20px Arial,sans-serif">Slatebox LLC<br>${escape(address)}</p>
${track ? '<img width="1" height="1" alt="" src="'+track+'open.png">' : ''}
</td></tr></table></body></html>`
  return { from: sender, replyTo: 'tips@slatebox.com', subject: c.subject, text, html, headers: { 'List-Unsubscribe': '<' + stop + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click', 'X-Mailgun-Track': 'no', 'X-Slatebox-Tip': key } }
}

// The artwork is a sample of the course seal. It has no recipient, verification URL or credential ID.
export function renderReminder({ course, done, link, metric, remove, address, preview = false, assets = origin }) {
  if (!course || (!preview && (!address?.trim() || !/^[a-f0-9]{48}$/.test(link) ||
    !/^[a-f0-9]{48}$/.test(metric) || !new RegExp('^'+CODE+'$').test(remove)))) throw new Error('Incomplete course reminder')
  const track = preview ? '' : origin+'/tip-events/'+metric+'/'
  const url = preview ? '#preview' : track+'main'
  const stop = preview ? '#preview' : origin+'/tips-off/'+remove
  const subject = 'Pick up where you left off in '+course.title
  const progress = Number.isInteger(done) && done > 0 && done < course.required
  const left = progress ? course.required - done : null
  const heading = left === 1 ? 'One required step to go' : 'Ready for the next step?'
  const intro = progress
    ? 'You’ve completed '+done+' of '+course.required+' required steps in '+course.title+'. Your place is saved.'
    : 'Your place in '+course.title+' is saved. Come back when it suits you.'
  const award = 'Earn the '+course.badge+' badge'
  const standard = 'Your digitally signed badge uses the Open Badges 3.0 standard. Anyone you share it with can verify who issued it, what you learned and how you earned it.'
  const display = 'Add the badge to LinkedIn or link to it from your portfolio.'
  const compliance = course.team
    ? 'Keep the dated certificate with your team’s after-action report as evidence of training and practice.'
    : 'Save the dated certificate for your manager or a compliance review.'
  const caption = 'You chose personalized Slatebox tips. This is your only course reminder in this series.'
  const text = ['Slatebox · '+tagline, heading, intro, 'Resume course → '+url, award, course.how, standard, display, compliance,
    caption, 'Unsubscribe from tips → '+stop, 'Slatebox LLC · '+address].join('\n\n')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(subject)}</title></head>
<body style="margin:0;background:#f4f3ec;color:#143f36;font-family:Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${escape(award)}. Your place is saved.</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fffef8;border-radius:18px">
<tr><td bgcolor="#223e32" style="padding:22px 24px 30px;border-radius:18px 18px 0 0;color:white">
<span style="float:right;color:#ffda95;font:italic 16px/30px Georgia,serif">${tagline}</span>
<img src="${assets}/brand/email-logo.png" alt="Slatebox" width="120" height="30" style="display:block">
<h1 style="font:normal 36px/1.1 Georgia,serif;margin:28px 0 10px">${heading}</h1>
<p style="margin:0 0 20px;font:17px/1.45 Arial,sans-serif;color:#daf4e5">${escape(intro)}</p>
${progress ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:20px"><tr><td width="${Math.round(100*done/course.required)}%" height="6" bgcolor="#ffda95" style="font-size:0;line-height:0">&nbsp;</td><td height="6" bgcolor="#41685c" style="font-size:0;line-height:0">&nbsp;</td></tr></table>` : ''}
<a href="${url}" style="display:inline-block;background:#ffda95;border:14px solid #ffda95;border-radius:28px;color:#143f36;text-decoration:none;font:bold 16px Arial,sans-serif">&nbsp; Resume course &nbsp;→&nbsp;</a></td></tr>
<tr><td style="padding:24px;font:16px/1.5 Arial,sans-serif">
<a href="${url}"><img width="552" style="width:100%;height:auto;display:block;border:0;border-radius:12px" alt="Preview of the ${escape(course.badge)} badge" src="${assets}/tips/finish-${course.slug}.gif"></a>
<h2 style="font:700 23px/1.2 Arial,sans-serif;margin:20px 0 8px">${escape(award)}</h2>
<p style="margin:0">${escape(course.how)}</p><p>${standard}</p><p>${display} ${compliance}</p>
<a href="${url}" style="color:#11594b;font-weight:bold">Continue ${escape(course.title)}&nbsp;→</a>
</td></tr></table>
<p style="max-width:510px;margin:18px 0 0;color:#435e55;font:14px/20px Arial,sans-serif">${caption}</p>
<a href="${stop}" style="display:inline-block;padding:12px;color:#174d40;text-decoration:underline;font:bold 16px/22px Arial,sans-serif">Unsubscribe from tips</a>
<p style="margin:0 0 12px;color:#435e55;font:13px/20px Arial,sans-serif">Slatebox LLC<br>${escape(address)}</p>
${track ? '<img width="1" height="1" alt="" src="'+track+'open.png">' : ''}
</td></tr></table></body></html>`
  return { from:sender, replyTo:'tips@slatebox.com', subject, text, html, headers:{
    'List-Unsubscribe':'<'+stop+'>', 'List-Unsubscribe-Post':'List-Unsubscribe=One-Click',
    'X-Mailgun-Track':'no', 'X-Slatebox-Tip':'resumeCourse',
  } }
}
