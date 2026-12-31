// The vouchers the layouts are drawn with: a bike shop's for a tune-up, a restaurant's for an amount, a present made at home, a salon that
// has not said what it is worth, and a bookshop in Spanish. Names and places are made up.
const S = (text) => ({ text, sample: true }), L = { to: 'To', from: 'From', until: 'Valid until', number: 'No.' }, lines = (own, given = {}, ids = ['to', 'from', 'until', 'number']) => ids.map((id) => ({ id, label: own[id], value: given[id] ?? null }))
export const VOUCHER = {
  bike: { lang: 'en', thing: 'bike', host: 'Spoke & Chain Bike Shop', title: 'Gift voucher', worth: 'One full tune-up', more: 'Brakes, gears, chain and wheels, for any bike', lines: lines(L), notes: 'Bring this voucher with you. No change is given.', reach: '218 Alder Street, 555-0142' },
  dinner: { lang: 'en', host: 'The Copper Table', title: 'Gift certificate', worth: '$100', more: 'For dinner and wine', lines: lines(L, { number: '0117', until: 'December 31, 2027' }), notes: null, reach: 'coppertable.example' },
  home: { lang: 'en', host: null, title: 'A voucher for you, Mom', worth: 'Three evenings of babysitting', more: null, lines: lines(L, { to: 'Mom', from: 'Lena and Theo' }, ['to', 'from']), notes: null, reach: null },
  salon: { lang: 'en', host: 'Fern Hair Studio', title: 'Gift certificate', worth: S('What it is worth'), more: null, lines: lines(L), notes: null, reach: null },
  spanish: { lang: 'es', thing: 'book', host: 'Librería El Faro', title: 'Vale de regalo', worth: '40 €', more: 'Para libros, cuadernos y mapas', lines: lines({ to: 'Para', from: 'De', until: 'Válido hasta', number: 'N.º' }), notes: 'No se cambia por dinero.', reach: 'Calle del Puerto, 7' },
}
export const VOUCHERS = (o = {}) => Object.fromEntries([['bike', 'voucher-us', 'bike'], ['dinner', 'voucher-us', 'dinner'], ['home', 'voucher-us', 'home'], ['salon', 'voucher-us', 'salon'], ['spanish', 'voucher', 'spanish'], ['phone', 'story', 'bike'], ['phoneDinner', 'story', 'dinner'], ['phoneHome', 'story', 'home']].map(([name, size, of]) => [name, { size, content: { labels: {}, ...VOUCHER[of] }, ...o[of] }]))
