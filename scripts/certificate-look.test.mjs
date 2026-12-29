// The certificate as something to frame and post (owner, 2026-12-27): the page, the PDF and the picture of it, and the
// round badge, each in the course's own color with its own emblem.
//   - the PDF's words are real text in the certificate's own fonts, on US Letter and A4, whatever script the name is in
//   - a long name and a long title keep their whole words, inside the frame, clear of the medal
//   - what a certificate claims is its record's: no more, and never a badge standard for a plain completion record
//   - the files stay light, and the badge fits the limit its PNG is drawn under
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { badgeSvg, certificateLabel, certificatePdf, certificateSvg, paperFor, writtenDate } from '../web/app/server/learn/certificate-render.mjs'
import { badgeLook, certificateLook, learnedOf, PAPERS } from '../web/app/server/learn/certificate-look.mjs'
import { fitLines, inkBoxes, inkOf, leadOf, shape, widthOf } from '../web/app/server/learn/certificate-type.mjs'
import { COURSE_EMBLEMS, EMBLEMS, emblemFor } from '../web/app/imports/api/common/learn/badge-emblems.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { slateSvg } from '../web/app/server/attestations/render.mjs'
import { liveBadgeSvg, shareCardSvg } from '../web/app/server/learn/badge-images.mjs'
import { courseOgSvg, loadFaces } from '../web/app/server/learn/course-og.mjs'
import { verifyPage } from '../web/app/server/attestations/verify-page.mjs'
import { asText } from '../web/app/server/common/pdf-hand.mjs'
import { linesToSet } from '../web/app/server/common/set-text.mjs'
import { renderSvgToPng } from '../web/app/server/common/render-svg.mjs'
import { routesFor, world } from './learn-test-world.mjs'
import { pdfWords } from './certificate-pdf-read.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')

const view = (more = {}) => ({
  kind: 'certificate', certificateId: '7Kq2mZx9Pb4RtW8cYd3LnFhs', learner: { name: 'Maya Okafor' },
  course: { projectId: 'lib:builtin-course-ai-literacy-at-work', title: 'AI literacy at work', version: 7 },
  badge: { name: 'AI literacy at work', color: '#2b6cb0', criteria: 'Finished every lesson and passed each check.' },
  score: { score: 12, max: 14, percent: 86 }, checks: [{ title: 'Check: what Article 4 asks', percent: 86 }, { title: 'Check: sorted by risk', percent: 86 }],
  issuer: 'Slatebox', issuedBy: { name: 'Slatebox', library: true }, issuedAt: '2026-12-27T10:00:00Z', expiresAt: '2027-12-27T10:00:00Z',
  entryHash: '9f2c4d8a71b0e35c6d1f48a2b7c93e05d6f8a1427be39c50d4e7f8126a3b9c0d', verifyUrl: 'https://app.slatebox.com/verify/7Kq2mZx9Pb4RtW8cYd3LnFhs', ...more,
})
const FONTS = loadFaces()
const LONG = {
  learner: { name: 'Alexandra-Konstantina Papadopoulou-Wolfeschlegelstein' },
  course: { projectId: 'p1', title: 'Handling personal data at work: GDPR and UK GDPR basics', version: 2 },
  badge: { name: 'Handling personal data at work', color: '#0f766e' },
  checks: ['what counts as personal data', 'collect less, with a reason', 'when someone asks for their data', 'the first 72 hours', 'who may see what', 'when something goes wrong'].map((title) => ({ title: `Check: ${title}` })),
  issuer: 'Westside Middle School, Department of Science and Technology', issuedBy: { name: 'Westside Middle School, Department of Science and Technology', library: false },
}
const words = (look) => look.shapes.filter((s) => s.text !== undefined)
const said = (look) => words(look).map((s) => s.text).join('\n')

test('every library course has an emblem of its own, and a copy of one keeps it by its badge\'s name', () => {
  assert.equal(LIBRARY_COURSES.length, 19)
  const own = LIBRARY_COURSES.map(({ slug, course }) => {
    const emblem = COURSE_EMBLEMS[slug]
    assert.ok(EMBLEMS[emblem], `${slug} has an emblem`)
    assert.equal(emblemFor({ projectId: `lib:builtin-course-${slug}` }), emblem)
    assert.equal(emblemFor({ projectId: 'a-copy', title: 'My own title', badge: course.badge.name }), emblem, `${slug}'s copy`)
    return emblem
  })
  assert.equal(new Set(own).size, 19, 'no two courses share one')
  assert.ok(EMBLEMS[emblemFor({ title: 'Something else entirely' })], 'any other course gets one too')
})

test('the badge: its whole name, its issuer, the course\'s color; it says when it lapsed; it is light', () => {
  for (const { course, slug } of LIBRARY_COURSES) {
    const look = badgeLook({ name: course.badge.name, projectId: `lib:builtin-course-${slug}`, color: course.badge.color })
    const lines = words(look)
    assert.equal(lines.slice(0, -1).map((s) => s.text).join(' '), course.badge.name, `${slug}: the whole name`)
    for (const s of lines) assert.ok(widthOf(s.role, s.text, s.size, s.tracking) <= 230, `${slug}: "${s.text}" stays inside the round`)
    const svg = badgeSvg({ name: course.badge.name, color: course.badge.color })
    assert.ok(svg.length < 32 * 1024, `${slug}: ${svg.length} bytes`)
    assert.ok(svg.includes(course.badge.color.toLowerCase()))
  }
  assert.match(badgeSvg({ name: 'A "b" <c>', expired: true }), /aria-label="Badge: A &quot;b&quot; &lt;c&gt;\. Lapsed"/)
})

test('the certificate says who, what, when, how it went, who issued it and where to check it, and nothing its record does not', () => {
  const text = said(certificateLook(view()))
  for (const line of ['Certificate of Completion', 'Maya Okafor', 'AI literacy at work', 'What Article 4 asks  ·  Sorted by risk', 'Score 12 of 14 (86%) · Version 7', 'Dec 27, 2026', 'Issued by Slatebox', 'Valid until Dec 27, 2027', 'app.slatebox.com/verify/7Kq2mZx9Pb4RtW8cYd3LnFhs']) assert.ok(text.includes(line), line)
  assert.ok(text.includes(view().entryHash), 'the record\'s hash')
  // a course with no checks says what its badge takes, and claims no check and no score
  const bare = said(certificateLook(view({ checks: [], score: null, expiresAt: null })))
  assert.ok(bare.includes('Finished every lesson and passed each check.') && !/knowledge checks on|Score|Valid until/.test(bare))
  assert.ok(said(certificateLook(view({ expired: true, expiresAt: '2026-12-01T00:00:00Z' }))).includes('Lapsed on Dec 1, 2026'))
  // an author's own course: its issuer, and the server that keeps the record
  const own = said(certificateLook(view(LONG)))
  assert.ok(own.includes('verified by app.slatebox.com') && !own.includes('Issued by Slatebox'))
  assert.deepEqual(learnedOf({ checks: [{ title: 'Badge check: reading' }, { title: 'Knowledge check' }, { title: 'Check: reading' }] }).topics, ['Reading'])
  assert.equal(writtenDate('nothing'), '')
})

test('long names and titles keep every word, inside the frame and clear of the medal, on both papers', () => {
  for (const paper of Object.keys(PAPERS)) for (const one of [view(), view(LONG), view({ ...LONG, learner: { name: 'Bartholomew Montgomery-Featherstonehaugh de la Fontaine y Santillana' } })]) {
    const look = certificateLook(one, { paper })
    const lines = words(look)
    const name = lines.filter((s) => s.role === 'name')
    assert.equal(name.map((s) => s.text).join(' '), one.learner.name, 'the whole name')
    assert.ok(name[0].size >= 34, `the name stays large (${name[0].size})`)
    assert.ok(said(look).replaceAll('\n', ' ').includes(one.course.title), 'the whole title')
    for (const s of lines) {
      const half = widthOf(s.role, s.text, s.size, s.tracking) / 2
      assert.ok(s.x - half > 62 && s.x + half < look.width - 62, `${paper}: "${s.text}" is inside the frame`)
      assert.ok(s.y < look.height - 62)
    }
    // the middle ends above the medal
    const middle = lines.filter((s) => s.x === look.width / 2 && s.role !== 'mono')
    assert.ok(Math.max(...middle.map((s) => s.y)) < look.height - 192 - 66, `${paper}: nothing under the medal`)
    // the lines in the lower left stand clear of each other and of the record's line
    const mono = lines.filter((s) => s.role === 'mono' && s.x === look.width / 2)[0]
    const left = lines.filter((s) => s.x < look.width / 3).sort((a, b) => a.y - b.y)
    for (const [i, s] of left.entries()) assert.ok(s.y + 3 < (left[i + 1]?.y ?? mono.y - mono.size - 24), `${paper}: "${s.text}"`)
    assert.ok(mono.size >= 8, 'the record\'s number can be read in print')
  }
})

test('names in every script the app writes are set in our own fonts; right to left stays whole', () => {
  for (const name of ['Nguyễn Thị Ánh Tuyết', 'Łukasz Żółć', 'Александра Шевченко', 'Ελένη Παπαδοπούλου', 'प्रिया शर्मा', 'Zoë Çelik']) {
    const made = shape('name', name)
    assert.ok(made.runs.every((run) => run.face), `${name}: drawn in our fonts`)
    assert.ok(!certificateSvg(view({ learner: { name } })).includes('<text'), name)
  }
  // no font of ours holds these: they stay text, drawn with the fonts of whoever opens it
  for (const name of ['山田 花子', 'فاطمة الزهراء', 'สมชาย ใจดี']) {
    assert.deepEqual(fitLines('name', name, { width: 700, sizes: [90, 60], most: 1 }).lines, [name])
    assert.ok(certificateSvg(view({ learner: { name } })).includes('<text'), name)
  }
  assert.ok(certificateSvg(view({ learner: { name: 'فاطمة الزهراء' } })).includes('>فاطمة الزهراء</text>'), 'one run, in its own order')
  // for this server's own picture: the forms of the name's language, and a width it stays within
  assert.match(certificateSvg(view({ learner: { name: '山田 はなこ' } })), /<text [^>]*font-family="serif, sans-serif"[^>]* xml:lang="ja"[^>]* data-room="[\d.]+">山田 はなこ<\/text>/)
  assert.ok(linesToSet(certificateSvg(view({ learner: { name: 'Zoë 🎓' } })))?.emoji === 1, 'an emoji is drawn in color')
  assert.deepEqual(shape('name', 'Zoë 🎓 Çelik').runs.map((run) => run.text), ['Zoë ', '🎓', ' Çelik'], 'the space after it stays')
  // a title without spaces breaks between its words (Thai) or letters (Chinese), a closing sign kept with its word
  assert.deepEqual(fitLines('title', 'การดูแลข้อมูลส่วนบุคคล', { width: 330, sizes: [40], most: 2 }).lines.map((line) => line.length > 3), [true, true])
  assert.ok(fitLines('title', '在工作中处理个人数据，基础知识', { width: 330, sizes: [40], most: 2 }).lines.every((line) => !line.startsWith('，')))
})

test('the PDF: one page on the paper asked for, its words real text, its address to press, light', async () => {
  for (const [paper, size] of [['letter', [792, 612]], ['a4', [841.89, 595.28]]]) {
    const pdf = await certificatePdf(view(), { paper })
    assert.ok(pdf.length < 90 * 1024, `${pdf.length} bytes`)
    const read = await pdfWords(pdf)
    assert.equal(read.pages, 1)
    for (const i of [0, 1]) assert.ok(Math.abs(read.size[i] - size[i]) < 0.5, `${paper}: ${read.size}`)
    for (const line of ['Certificate of Completion', 'Maya Okafor', 'AI literacy at work', 'Score 12 of 14 (86%) · Version 7', 'Dec 27, 2026', 'Issued by Slatebox', 'Valid until Dec 27, 2027', view().entryHash]) assert.ok(read.text.includes(line.replace(/\s+/g, '')), `${paper}: ${line}`)
    assert.deepEqual(read.links, [view().verifyUrl])
    assert.equal(read.title, 'Certificate of completion: Maya Okafor, AI literacy at work')
  }
  const other = await pdfWords(await certificatePdf(view({ learner: { name: 'Александра Шевченко' } })))
  assert.ok(other.text.includes('АлександраШевченко'), 'a Cyrillic name is text too')
  // Hindi: outlines of the very letters the page's picture has (its signs stand before and over their letters), the words with them
  const hindi = view({ learner: { name: 'प्रिया शर्मा' } })
  const file = await pdfWords(await certificatePdf(hindi, { picture: () => assert.fail('no picture of letters we have') }))
  assert.ok(file.said.includes('प्रिया शर्मा'))
  assert.ok(!/[\u0900-\u097f]/.test(file.text), 'none set one letter after the other')
  // a name no font of ours holds: a picture of it, and the words themselves with it
  const asked = []
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  const drawn = await certificatePdf(view({ learner: { name: '山田 花子' } }), { picture: async (run) => { asked.push(run.text); return { png, wide: 200, tall: 100 } } })
  assert.deepEqual(asked, ['山田 花子'])
  assert.ok((await pdfWords(drawn)).said.includes('山田 花子'))
})

test('no two lines touch, whatever marks stand over and under their letters, and none has a hole in it', () => {
  const titles = ['พื้นฐานความปลอดภัยของข้อมูลและการป้องกันข้อมูลส่วนบุคคลสำหรับผู้เริ่มต้น', 'أساسيات حماية البيانات الشخصية وأمن المعلومات في مكان العمل للمبتدئين', 'कार्यस्थल पर डेटा सुरक्षा और व्यक्तिगत जानकारी की मूल बातें सबके लिए', 'AN TOÀN DỮ LIỆU VÀ BẢO VỆ THÔNG TIN CÁ NHÂN Ở NƠI LÀM VIỆC', '職場での個人データの取り扱いと AI Act 第4条の基本をチームで学ぶ入門コース', 'Handling personal data at work: GDPR and UK GDPR basics for teams']
  for (const title of titles) {
    const looks = [badgeLook({ name: title, title, issuer: 'Studio' }), ...['letter', 'a4'].map((paper) => certificateLook(view({ course: { projectId: 'p', title, version: 1 }, learner: { name: title.slice(0, 14) } }), { paper }))]
    for (const look of looks) {
      const column = words(look).filter((s) => s.anchor === 'middle' && s.x === look.width / 2).sort((a, b) => a.y - b.y)
      assert.ok(column.length > 3)
      for (const [i, s] of column.entries()) if (i) {
        const [over, under] = [inkOf(shape(column[i - 1].role, column[i - 1].text).runs).down * column[i - 1].size, inkOf(shape(s.role, s.text).runs).up * s.size]
        assert.ok(s.y - column[i - 1].y > over + under, `${column[i - 1].text} / ${s.text}: ${s.y - column[i - 1].y} for ${over + under}`)
      }
    }
  }
  // a line whose width only the server's fonts know is left to them whole; Chinese and Japanese are as wide as they are high
  assert.deepEqual(['개인정보 기초: AI Act', 'データ保護と AI Act', 'สมชาย (Somchai)'].map((line) => shape('title', line).runs.length), [1, 2, 1])
})

test('nothing of a certificate lies under its seal, however tall the letters and however many topics it names', () => {
  const people = [['สมชาย ศรีสุวรรณวงศ์ไพบูลย์กิจเจริญรุ่งเรือง', 'พื้นฐานความปลอดภัยของข้อมูลและการป้องกันข้อมูลส่วนบุคคลสำหรับผู้เริ่มต้น'], ['فاطمة الزهراء بنت محمد بن عبد الله الهاشمي القرشي', 'أساسيات حماية البيانات الشخصية وأمن المعلومات في مكان العمل للمبتدئين'], ['အောင်ဆန်းစုကြည် မောင်မောင်လေး အောင်ဆန်းစုကြည်', 'အချက်အလက် ကာကွယ်ရေး အခြေခံ သင်တန်း အလုပ်ခွင် အချက်အလက် ကာကွယ်ရေး'], ['Maximiliane-Theodora Oberhauser-Wolfeschlegelstein', 'Handling personal data at work: GDPR and UK GDPR basics for everyone who joins']]
  for (const [name, title] of people) for (const person of [name, name.split(' ')[0]]) for (const topics of [0, 3, 9]) for (const paper of ['letter', 'a4']) {
    const look = certificateLook(view({ learner: { name: person }, course: { projectId: 'p', title, version: 1 }, checks: Array.from({ length: topics }, (_, i) => ({ title: `Check: ${title.slice(0, 28)} ${i + 1}` })) }), { paper })
    // (the line at the very foot stands under the seal)
    const column = words(look).filter((s) => s.anchor === 'middle' && s.x === look.width / 2 && s.y < look.height - 100)
    const lowest = Math.max(...column.map((s) => s.y + inkOf(shape(s.role, s.text).runs).down * s.size))
    // (the seal: 66 round a point 192 from the foot)
    assert.ok(lowest < look.height - 258, `${person}, ${topics} topics, ${paper}: ${look.height - lowest} from the foot`)
  }
})

test('a name keeps every letter in the PDF, whatever names were drawn before it', async () => {
  // (the font library makes one letter of each shape and keeps it: the A it made as part of an Á belonged to no text)
  for (const name of ['Ánna Örn Éva Čeněk Şule Żółć', 'ÁÉÍÓÚÝÑÇÄËÏÖÜÅÊÔÛÀÈÌÒÙĀĒĪŌŪĐŁŘŠŤŽ áéíóúýñçäëïöüåêôûàèìòùāēīōūđłřšťž', 'Ấ Ậ Ộ Ữ Ỹ', 'Йо Ї Ё', 'Ά Έ Ή ΐ']) {
    certificateSvg(view({ learner: { name }, course: { projectId: 'p', title: name, version: 1 }, issuer: name, issuedBy: { name, library: false } }))
    badgeSvg({ name, title: name, issuer: name })
  }
  for (const name of ['Anna Orn Eva Aaron', 'Quincy Zoller Yusuf', 'office affluent fjord', 'Иван Евгений', 'Αλέξανδρος Ηλίας', 'Ánna Örn']) {
    const title = `${name} abcdefghijklmnopqrstuvwxyz`, { text } = await pdfWords(await certificatePdf(view({ learner: { name }, course: { projectId: 'p', title, version: 1 }, issuer: name, issuedBy: { name, library: false } })))
    assert.equal(text.split(name.replaceAll(' ', '')).length - 1 >= 3, true, `${name}: ${text}`)
  }
})

test('the certificate for the page is light, one picture with its words told, and safe with any name', () => {
  const svg = certificateSvg(view(LONG))
  assert.ok(svg.length < 200 * 1024, `${svg.length} bytes`)
  assert.ok(svg.includes(`role="img" aria-label="${certificateLabel(view(LONG))}"`))
  assert.ok(!certificateSvg(view({ learner: { name: '<script>x</script>' } })).includes('<script>'))
})

// Every script, each with words that try to end the attribute and the tag they stand in.
const CLOSING = ['Ana', '王', '東京 はなこ', '김하늘', 'فاطمة', 'דנה', 'प्रिया', 'สมชาย', 'Александр', '🎓'].flatMap((name) => [`${name} "><script>x()</script>`, `"/><image href="x:y" onload='x()'/> ${name}`, `${name}' onload="x()`])
/** Every tag of a file is one we write, and no value in it was closed early. */
function onlyOurs(file, name, elements) {
  const rest = file.replace(/<\/?([\w:]+)((?:\s+[\w:-]+="[^"<>]*")*)\s*\/?>/g, (_, element, set) => {
    assert.match(element, elements, `${name}: <${element}>`)
    for (const [, attribute, value] of set.matchAll(/\s([\w:-]+)="([^"]*)"/g)) assert.ok(!/^on/i.test(attribute) && !(attribute === 'href' && value === 'x:y'), `${name}: ${attribute}`)
    return ''
  })
  assert.doesNotMatch(rest, /[<>]/, name)
}

test('no name, title or school can become markup, in any script: certificate, badge, link pictures, a sign-off\'s picture', () => {
  const drawn = /^(svg|defs|path|use|g|text|rect|circle|clipPath|linearGradient|radialGradient|stop|title|line|ellipse|tspan|image|style|pattern|filter|fe\w+|mask)$/
  for (const text of CLOSING) {
    const course = { projectId: 'p1', title: text, version: 1 }
    const each = [{ learner: { name: text } }, { course, badge: { name: text, color: '#0f766e' } }, { issuer: text, issuedBy: { name: text, library: false } }, { checks: [{ title: `Check: ${text}` }] }]
    for (const more of each) onlyOurs(certificateSvg(view(more)), text, /^(svg|defs|path|use|g|text)$/)
    onlyOurs(badgeSvg({ name: text, title: text, projectId: 'p1', color: `#0f766e${text}`, issuer: text }), text, /^(svg|defs|path|use|g|text)$/)
    for (const faces of [{}, FONTS]) {
      onlyOurs(shareCardSvg(view({ learner: { name: text }, course, issuer: text, issuedBy: { name: text, library: false } }), { name: text, faces }), text, drawn)
      onlyOurs(courseOgSvg({ title: text, topicTitle: text, badge: { name: text }, author: text }, { faces }), text, drawn)
    }
    onlyOurs(slateSvg({ options: {}, nodes: [{ options: { id: 'a', text, xPos: 0, yPos: 0, width: 200, height: 80 } }] }, { footer: `Signed off by ${text}` }).svg, text, drawn)
  }
})

test('a badge says its whole name in Khmer, and in Tamil and German words too long for its larger sizes', () => {
  for (const name of ['ភាសាខ្មែរ', 'សុវត្ថិភាពទិន្នន័យ', 'தகவல்பாதுகாப்பு', 'Datenschutzgrundverordnung']) {
    const said = words(badgeLook({ name, title: name, issuer: 'Ana' })).filter((s) => s.role === 'title')
    assert.equal(said.map((s) => s.text).join(''), name)
    for (const s of said) assert.ok(widthOf('title', s.text, s.size) <= 212, `${name}: ${s.size}`)
  }
  assert.ok(badgeLook({ name: 'ភាសាខ្មែរ' }).shapes.find((s) => s.role === 'title').size >= 28)
})

// The inner ring of the round lies 139 from its middle.
const LONG_ISSUER = 'Westside Middle School, Department of Science and Technology'
const BADGE_NAMES = ['Safety', 'Startup security decisions', 'Handling personal data at work', 'Handling personal data at work: GDPR and UK GDPR basics for teams', 'Datenschutzgrundverordnung', 'Основы защиты данных', 'Βασικές αρχές προστασίας δεδομένων', 'Bảo vệ dữ liệu cá nhân', 'डेटा सुरक्षा की मूल बातें', 'कार्यस्थल पर डेटा सुरक्षा और व्यक्तिगत जानकारी की मूल बातें सबके लिए']
const SERVER_NAMES = ['データ保護の基本', '職場での個人データの取り扱いと AI Act 第4条の基本をチームで学ぶ入門コース', '数据保护基础', '개인정보 기초: AI Act', 'أساسيات حماية البيانات', 'أساسيات حماية البيانات الشخصية وأمن المعلومات في مكان العمل للمبتدئين', 'יסודות הגנת מידע', 'พื้นฐานความปลอดภัย', 'พื้นฐานความปลอดภัยของข้อมูลและการป้องกันข้อมูลส่วนบุคคลสำหรับผู้เริ่มต้น', 'កិច្ចការពារទិន្នន័យ', 'ကိုယ်ရေးအချက်အလက် ကာကွယ်ရေး', 'தகவல்பாதுகாப்பு', '🎓🎓🎓 🎓🎓🎓 🎓🎓🎓']

test('emblem, name and issuer of a badge stand clear inside its ring, in every alphabet, with a long name and a long issuer', () => {
  for (const name of [...BADGE_NAMES, ...SERVER_NAMES, ...LIBRARY_COURSES.map(({ course }) => course.badge.name)]) for (const issuer of ['Slatebox', 'Westside Middle School', LONG_ISSUER, name]) {
    const look = badgeLook({ name, title: name, issuer })
    const emblem = look.shapes.find((s) => s.scale === 0.96)
    assert.ok(Math.abs(emblem.y + 48 - 200) + 46 < 136, `${name}, ${issuer}: the emblem`)
    for (const s of words(look)) {
      const wide = widthOf(s.role, s.text, s.size, s.tracking)
      for (const { from, to, up, down } of inkBoxes(shape(s.role, s.text).runs, s.tracking)) for (const x of [from, to]) for (const y of [s.y - up * s.size, s.y + down * s.size]) {
        assert.ok(Math.hypot(x * s.size - wide / 2, y - 200) < 136, `${name}, ${issuer}: ${s.text} at ${s.size}`)
      }
    }
    assert.ok(words(look)[0].size >= 16)
  }
})

test('the picture of a badge has nothing between its words or emblem and its ring', async () => {
  // (an issuer in Hindi too: its line has more glyphs than letters, and is drawn wider for it)
  const drawn = [...BADGE_NAMES.flatMap((name) => [LONG_ISSUER, name].map((issuer) => ({ name, title: name, issuer }))), ...LIBRARY_COURSES.map(({ course, slug }) => ({ name: course.badge.name, projectId: `lib:builtin-course-${slug}`, color: '#2b6cb0', expired: slug.length % 2 === 0 }))]
  for (const one of drawn) {
    const { png } = await renderSvgToPng(badgeSvg({ color: '#2b6cb0', ...one }), { density: 144 })
    const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const k = info.width / 400
    let [bright, seen] = [0, 0]
    for (let turn = 0; turn < 3600; turn += 1) for (const r of [136.6, 137.2]) {
      const a = (turn / 1800) * Math.PI, at = (Math.floor((200 + r * Math.sin(a)) * k) * info.width + Math.floor((200 + r * Math.cos(a)) * k)) * 3
      seen += 1
      if (Math.max(data[at], data[at + 1]) > 125) bright += 1
    }
    assert.equal(bright, 0, `${one.name}: ${bright} of ${seen} points beside the ring are not its ground`)
  }
})

test('a badge whose name already stood clear is the badge it was, to the last point', () => {
  // (how every badge was laid out before the ring was asked)
  const before = ({ name, issuer = 'Slatebox' }) => {
    const set = fitLines('title', name, { width: 212, sizes: [34, 31, 28, 25, 22, 20, 18, 16], most: 3 }), last = set.lines.length - 1
    const step = set.size * leadOf('title', set.lines, 1.06), under = Math.max(32, inkOf(shape('title', set.lines[last]).runs).down * set.size + 23)
    const top = 200 - (96 + 20 + set.lines.length * step + under - 6) / 2, first = top + 96 + 20 + set.size * 0.74
    const from = fitLines('strong', issuer, { width: 168, sizes: [15, 13, 11.5], most: 1 })
    return { emblem: top, lines: [...set.lines.map((text, i) => [text, 200, first + i * step, set.size]), [from.lines[0], 200, first + last * step + under, from.size]] }
  }
  const short = ['Safety', 'AI literacy', 'First week', 'Evals for LLM apps', 'データ保護', '数据保护基础', '개인정보 기초', 'יסודות הגנת מידע', 'أمن البيانات', 'सुरक्षा', 'ความปลอดภัย', 'Основы', 'Ασφάλεια', 'An toàn'].flatMap((name) => ['Slatebox', 'Studio', 'Ana Lee'].map((issuer) => ({ name, title: name, issuer })))
  const ours = LIBRARY_COURSES.map(({ course, slug }) => ({ name: course.badge.name, projectId: `lib:builtin-course-${slug}`, color: course.badge.color }))
  assert.equal(ours.length, 19)
  for (const one of [...short, ...ours]) for (const expired of [false, true]) {
    const look = badgeLook({ ...one, expired }), was = before(one)
    assert.ok(Math.abs(look.shapes.find((s) => s.scale === 0.96).y - was.emblem) < 1e-9, one.name)
    assert.deepEqual(words(look).filter((s) => s.text !== 'Lapsed').map((s) => [s.text, s.x, s.y, s.size]), was.lines, one.name)
  }
})

test('a score with no topics over it stands clear of the title, however deep its letters go', () => {
  for (const title of ['ការការពារទិន្នន័យផ្ទាល់ខ្លួន', 'ကိုယ်ရေးအချက်အလက် ကာကွယ်ရေး', 'Judging agency']) for (const paper of ['letter', 'a4']) {
    const said = words(certificateLook(view({ course: { projectId: 'p', title, version: 1 }, badge: { name: title, color: '#2b6cb0' }, checks: [] }), { paper }))
    const score = said.find((s) => s.text.startsWith('Score 12 of 14'))
    const last = said.filter((s) => s.role === 'title' && s.y < score.y).at(-1)
    const air = score.y - inkOf(shape('strong', score.text).runs).up * score.size - last.y - inkOf(shape('title', last.text).runs).down * last.size
    assert.ok(air >= score.size * 0.6, `${title}, ${paper}: ${air.toFixed(1)} under the title`)
  }
})

test('a sign no picture can hold is left out of a name or title: every picture is still made, and the record keeps it', async () => {
  for (const sign of ['\u0001', '\u0008', '\uffff', '\ufffe', '\ud800']) for (const letter of ['a', '王']) {
    const name = `An${sign}${letter}`
    const one = view({ learner: { name }, course: { projectId: 'p', title: name, version: 1 }, badge: { name, color: '#2b6cb0' }, checks: [{ title: name }], issuer: name, issuedBy: { name, library: false } })
    const kept = JSON.stringify(one)
    const pictures = { certificate: certificateSvg(one), badge: badgeSvg({ name, title: name, issuer: name }), live: liveBadgeSvg(one, { name }), share: shareCardSvg(one, { name, faces: FONTS }) }
    for (const [what, svg] of Object.entries(pictures)) assert.ok((await renderSvgToPng(svg)).png.length > 100, `${what} ${JSON.stringify(sign)}`)
    assert.ok(said(certificateLook(one)).includes(`An${letter}`))
    assert.ok((await certificatePdf(one)).length > 1000)
    assert.equal(JSON.stringify(one), kept)
  }
  // a name of nothing but such signs is no empty line
  assert.ok(said(certificateLook(view({ learner: { name: '\uffff' } }))).includes('Someone'))
  // a line break of a word processor is still a space
  assert.ok(said(certificateLook(view({ learner: { name: 'Ana\u000bLee' } }))).includes('Ana Lee'))
})

test('every line of a name written from the right is set from the right, one that begins in English too', () => {
  const lines = (name, most) => {
    const svg = certificateSvg(view({ learner: { name }, checks: [] }))
    return [...svg.matchAll(/<text([^>]*)>([^<]*)</g)].filter(([, , text]) => most.includes(text)).map(([, set]) => /direction="rtl"/.test(set))
  }
  const run = { text: 'Vol 2 שלום', x: 0, width: 5, hangs: 'start' }
  const way = (more) => asText(run, run.text, { role: 'name', size: 10, color: '#000000', ...more }, 0, 0)
  assert.ok(!way({}).includes('direction="rtl"'))
  assert.match(way({ fromRight: true }), /text-anchor="end" direction="rtl"/)
  assert.ok(!asText({ ...run, text: 'שלום' }, 'שלום', { role: 'name', size: 10, color: '#000000', fromRight: false }, 0, 0).includes('direction="rtl"'))
  // and the certificate says so of each of its lines
  const long = 'שלומית אברהמסון כהן מזרחי בן דוד הלוי Vol 2 שלום רבקה אברהמסון כהן מזרחי'
  const own = words(certificateLook(view({ learner: { name: long } }))).filter((s) => s.role === 'name')
  assert.ok(own.length > 1 && own.every((s) => s.fromRight === true))
  assert.deepEqual(lines(long, own.map((s) => s.text)), own.map(() => true))
})

test('a title far too long is cut where it is full without measuring the rest of it', () => {
  for (const words of ['数据安全基础课程学习', 'ความปลอดภัยของข้อมูล', 'Security of data ']) {
    const started = performance.now()
    const long = fitLines('title', words.repeat(200), { width: 700, sizes: [42, 38, 34, 30], most: 2 })
    const took = performance.now() - started
    assert.ok(long.cut && long.lines.length === 2 && long.lines[1].endsWith('…'), words)
    for (const line of long.lines) assert.ok(widthOf('title', line, long.size) <= 700)
    // the same as of a text only a little too long
    assert.deepEqual(fitLines('title', words.repeat(20), { width: 700, sizes: [42, 38, 34, 30], most: 2 }), long)
    assert.ok(took < 3000, `${words}: ${Math.round(took)} ms`)
  }
})

test('the paper a reader most likely has', () => {
  assert.deepEqual(['en-US,en;q=0.9', 'en-CA', 'es-MX', 'en-GB,en', 'de-DE', 'zh-Hant-TW', 'en', undefined].map(paperFor), ['letter', 'letter', 'letter', 'a4', 'a4', 'a4', 'letter', 'letter'])
})

test('/verify: the certificate on the page, its PDF and picture; none of them once it is revoked', async () => {
  const t = await world()
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'ben', role: 'viewer' })
  await t.read(t.person('ben'))
  const { credential } = await t.submit(t.person('ben'), 2)
  const id = credential.certificateId
  const call = routesFor(t, { certificatePng: async () => Buffer.from('png') })
  const page = (await call('/verify/:id', { id })).body
  const label = 'Certificate of completion: Ben finished the course AI 2010-2026, issued by Team One'
  assert.ok(page.includes(`<img id="certificate" src="/verify/${id}/certificate.svg?paper=letter" width="1056" height="816" alt="${label}">`))
  for (const words of [`href="/verify/${id}/certificate.pdf?paper=letter" download>Download PDF<`, `href="/verify/${id}/certificate.pdf?paper=a4" download>`, `href="/verify/${id}/certificate.png?paper=letter" download>`, 'id="print"', '@page { size: landscape; margin: 0; }']) assert.ok(page.includes(words), words)
  const files = Object.fromEntries(await Promise.all(['svg', 'pdf', 'png'].map(async (ext) => [ext, await call('/verify/:id/certificate.:ext', { id, ext }, { query: { paper: 'a4' } })])))
  assert.deepEqual(Object.values(files).map((f) => [f.statusCode, f.kind]), [[200, 'image/svg+xml'], [200, 'application/pdf'], [200, 'image/png']])
  assert.match(files.svg.body, /viewBox="0 0 1122\.52 793\.7"/)
  assert.equal(files.pdf.headers['X-Robots-Tag'], 'noindex')
  assert.match(files.pdf.headers['Content-Disposition'], /^attachment; filename="certificate-[\w-]+\.pdf"$/)
  // the reader's own paper when none is asked for
  assert.match((await call('/verify/:id/certificate.:ext', { id, ext: 'svg' }, { headers: { 'accept-language': 'de-DE' } })).body, /viewBox="0 0 1122\.52/)
  assert.equal((await call('/verify/:id/certificate.:ext', { id, ext: 'exe' })).statusCode, 404)
  assert.equal((await call('/verify/:id/certificate.:ext', { id: 'certnope0000000000000', ext: 'pdf' })).statusCode, 404)
  await t.run(t.person('ana'), 'learn.revokeCertificate', { certificateId: id })
  const gone = (await call('/verify/:id', { id })).body
  assert.ok(!gone.includes('/certificate.') && gone.includes('was revoked by its issuer'))
  for (const ext of ['svg', 'pdf', 'png']) assert.equal((await call('/verify/:id/certificate.:ext', { id, ext })).statusCode, 410, ext)
})

test('an answer that is not the picture is never kept by a browser, nor saved as one', async () => {
  const t = await world()
  await t.run(t.person('ana'), 'projects.share', { projectId: t.projectId, userId: 'ben', role: 'viewer' })
  await t.read(t.person('ben'))
  const id = (await t.submit(t.person('ben'), 2)).credential.certificateId
  const fails = async () => { throw new Error('no picture') }
  const all = [['/verify/:id/certificate.:ext', 'png'], ['/verify/:id/certificate.:ext', 'pdf'], ['/verify/:id/badge.:ext', 'png'], ['/verify/:id/credential.:ext', 'png'], ['/verify/:id/share.png'], ['/badges/:id.svg']]
  const works = routesFor(t, { certificatePng: async () => Buffer.from('png'), sharePng: async () => Buffer.from('png'), faces: FONTS })
  const broken = routesFor(t, { certificatePng: fails, badgePng: fails, sharePng: fails, faces: FONTS, log: () => {} })
  for (const [path, ext] of all) {
    const name = `${path} ${ext || ''}`
    const good = await works(path, { id, ext })
    assert.equal(good.statusCode, 200, name)
    if (!path.includes('credential')) assert.match(good.headers['Cache-Control'], /max-age=\d+/, name)
    const none = await works(path, { id: 'certnope0000000000000', ext })
    assert.deepEqual([none.statusCode, none.headers['Cache-Control'], none.headers['Content-Disposition']], [404, 'no-store', undefined], name)
    if (ext !== 'png' && !path.includes('share')) continue
    const bad = await broken(path, { id, ext })
    assert.deepEqual([bad.statusCode, bad.headers['Cache-Control'], bad.headers['Content-Disposition']], [500, 'no-store', undefined], name)
  }
})

test('a completion record (a server with no signing key) has a page that opens, and never passes for a verifiable badge', () => {
  const record = view({ kind: 'completion-record', note: 'Completion record from Slatebox at learn.example. Not a verifiable badge.', issuer: 'Slatebox at learn.example', issuedBy: { name: 'Slatebox at learn.example', library: true }, verifyUrl: 'https://learn.example/verify/7Kq2mZx9Pb4RtW8cYd3LnFhs', linkedInUrl: 'https://www.linkedin.com/profile/add?name=x', badgeUrls: { svg: '/b.svg', png: '/b.png' } })
  const page = verifyPage(record, { nonce: 'n', badge: badgeSvg({ name: 'x' }), shareCard: true, paper: 'letter' })
  for (const words of ['Maya Okafor finished AI literacy at work', 'Not a verifiable badge.', 'Download PDF', 'What this record says']) assert.ok(page.includes(words), words)
  for (const words of ['Open Badges', 'Add to LinkedIn', 'Copy Markdown', 'og:image', 'Share on LinkedIn']) assert.ok(!page.includes(words), words)
  assert.ok(said(certificateLook(record)).startsWith('Slatebox at learn.example\nRecord of Completion'))
})
