// Pages with made-up people and places on them, as a slate stores them: a resume with a side column and dated work, and
// pages in other alphabets, with links, a turned line and words a picture leaves out. order: what is read, in this order.
const note = (id, x, y, width, height, more = {}) => ({ options: {
  id, text: '', xPos: 1000 + x, yPos: 500 + y, width, height, shape: 'rectangle', vectorPath: 'rectangle', borderWidth: 0, opacity: 1, backgroundOpacity: 0, backgroundColor: '#ffffff',
  fontColor: '#1b2733', fontFamily: 'Inter', fontSize: 12, textXAlign: 'left', textYAlign: 'top', textFit: 'fixed', pageId: 'page', ...more } })
const paper = (w, h, unit = 'in') => { const k = unit === 'in' ? 96 : 1; return note('page', 0, 0, w * k, h * k, { page: { unit, w, h }, pageId: undefined, pageName: 'Page', backgroundOpacity: 1 }) }
const slate = (...nodes) => ({ options: { name: 'Words' }, nodes })
const words = (id, x, y, width, height, text, fontSize = 12, more = {}) => note(id, x, y, width, height, { text, fontSize, ...more })

export const resume = {
  slate: slate(paper(8.5, 11),
    note('tint', 0, 0, 260, 1056, { backgroundColor: '#e3ebf0', backgroundOpacity: 1 }),
    // stored out of order on purpose: the order is read from the page
    words('job2', 300, 420, 340, 60, 'Shift lead, Harbor Bakery\nRan the morning bake for six shops'), words('year2', 680, 420, 110, 30, '2018 to 2021'),
    words('job1', 300, 330, 340, 60, 'Kitchen manager, Tern & Tide\nLed a team of fourteen people'), words('year1', 680, 330, 110, 30, '2021 to now'),
    words('skills', 30, 420, 200, 90, 'Menu planning\nFood safety\nBudgets'), words('skillsHead', 30, 385, 200, 30, 'SKILLS', 14, { fontWeight: '700' }),
    words('contact', 30, 230, 200, 90, 'maya.okafor@example.com\nwww.example.com/maya\n(612) 555-0142', 11), words('contactHead', 30, 195, 200, 30, 'CONTACT', 14, { fontWeight: '700' }),
    words('name', 300, 60, 480, 60, 'Maya Okafor', 38, { fontWeight: '700' }), words('role', 300, 125, 480, 30, 'Kitchen manager', 18),
    words('about', 300, 190, 480, 60, 'Fifteen years in busy kitchens, with a steady hand for people, stock and the numbers behind them.'),
    words('workHead', 300, 295, 340, 30, 'WORK', 14, { fontWeight: '700' })),
  order: ['CONTACT', 'maya.okafor@example.com', '(612) 555-0142', 'SKILLS', 'Menu planning', 'Budgets', 'Maya Okafor', 'Kitchen manager', 'Fifteen years', 'WORK',
    'Kitchen manager, Tern & Tide', '2021 to now', 'Shift lead, Harbor Bakery', '2018 to 2021'],
  links: ['mailto:maya.okafor@example.com', 'https://www.example.com/maya'],
}
export const accents = {
  slate: slate(paper(1080, 1080, 'px'),
    words('a', 80, 100, 900, 120, 'Crème brûlée à volonté', 64), words('b', 80, 300, 900, 120, 'Señor Núñez, mañana en Málaga', 48), words('c', 80, 480, 900, 120, 'Łódź, Đakovo, Şanlıurfa', 48),
    words('turned', 700, 760, 300, 60, 'Straße', 40, { rotate: { rotationAngle: 30 } }),
    words('press', 80, 700, 420, 80, 'Reserve a table', 40, { link: { show: true, type: 'url', data: 'https://example.com/book?for=2&name=(Ana)' } })),
  order: ['Crème brûlée à volonté', 'Señor Núñez, mañana en Málaga', 'Łódź, Đakovo, Şanlıurfa', 'Reserve a table', 'Straße'],
  links: ['https://example.com/book?for=2&name=%28Ana%29'],
}
export const hebrew = {
  slate: slate(paper(5, 7), words('a', 40, 60, 400, 80, 'שלום לכולם', 40, { textXAlign: 'right' }), words('b', 40, 200, 400, 60, 'מסיבה ביום 12 במאי', 24, { textXAlign: 'right' }), words('c', 40, 320, 400, 60, 'Café בתל אביב', 24)),
  order: ['שלום לכולם', 'מסיבה ביום 12 במאי', 'Café בתל אביב'],
}
export const chinese = {
  slate: slate(paper(5, 7), words('a', 40, 60, 400, 80, '春節快樂', 48), words('b', 40, 220, 400, 60, '二月十日 晚上七點', 24), words('c', 40, 330, 400, 60, '今日のランチ', 24), words('d', 40, 440, 400, 60, '김치찌개 9,000원', 24)),
  order: ['春節快樂', '二月十日 晚上七點', '今日のランチ', '김치찌개 9,000원'],
}
