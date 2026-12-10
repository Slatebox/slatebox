// A Living architecture slate as the course-from-a-slate tests read it (scripts/learn-course-from-slate.test.mjs):
// a legend card, two boundary frames (one with a frame role, one only by its box), a group of notes outside any
// frame, labeled lines, a drill link to a Components slate, and notes the person may not see (a hidden one, one
// private to someone else, decoration). Ids are the real note ids the course must cite.
export const ORIGIN = 'https://app.slatebox.test'

const note = (id, text, x, y, extra = {}) => ({
  options: { id, text, xPos: x, yPos: y, width: extra.width ?? 180, height: extra.height ?? 80, ...extra.options },
  relationships: { associations: extra.lines ?? [] },
})
const line = (id, parentId, childId, label = '') => ({ id, parentId, childId, label })

export const ARCH_SHARE_ID = 'archCtx01'
export const COMPONENTS_SHARE_ID = 'archCmp02'
export const SECRET_SHARE_ID = 'archSec03'

export const ARCH_SLATE = Object.freeze({
  shareId: ARCH_SHARE_ID,
  title: 'Acme: System context',
  locked: true,
  nodes: [
    note('legend', 'System context: Acme\nHow the checkout product fits together. Each box is a part the team owns.', 0, 0, { width: 260, height: 120 }),
    // a frame by its role: the web tier
    note('fr-web', 'Web tier\nWhat customers touch directly.', 0, 200, { width: 900, height: 320, options: { sbRole: 'frame' } }),
    note('web-app', 'Storefront web app\nRenders the catalog and the cart for shoppers.', 40, 280, {
      lines: [line('l1', 'web-app', 'api', 'calls over HTTPS')],
    }),
    note('cdn', 'CDN edge\nCaches product images close to shoppers.', 300, 280),
    // a frame by its box alone (it holds the two notes below): the services tier
    note('fr-svc', 'Services tier', 0, 600, { width: 900, height: 320 }),
    note('api', 'Checkout API\nTakes orders, checks stock and charges the card.\n12 components ›', 40, 680, {
      options: { link: { type: 'url', data: `${ORIGIN}/canvas/${COMPONENTS_SHARE_ID}`, show: true } },
      lines: [line('l2', 'api', 'orders-db', 'writes orders'), line('l3', 'api', 'payments', 'charges cards')],
    }),
    note('orders-db', 'Orders database\nPostgres; every order and its status lives here.', 300, 680),
    // a group outside any frame: the outside services
    note('payments', 'Payments provider\nStripe charges the card and sends receipts.', 1100, 300, { options: { groupId: 'outside' } }),
    note('email', 'Email service\nSends order confirmations to shoppers.', 1100, 450, { options: { groupId: 'outside' } }),
    note('drill-secret', 'Secrets ›', 1100, 700, { options: { link: { type: 'url', data: `${ORIGIN}/canvas/${SECRET_SHARE_ID}`, show: true } } }),
    // what the person may not see, and decoration
    note('hidden-note', 'An old box nobody should read', 1500, 0, { options: { hidden: true } }),
    note('private-note', 'Draft: maybe move to Kafka', 1500, 200, { options: { privateTo: 'someone-else' } }),
    note('glow', 'decorative background', -50, -50, { width: 2000, height: 2000, options: { sbRole: 'background' } }),
  ],
})

export const COMPONENTS_SLATE = Object.freeze({
  shareId: COMPONENTS_SHARE_ID,
  title: 'Components: Checkout API',
  nodes: [
    note('c-orders', 'Order service\nValidates the cart and creates the order record.', 0, 0, { lines: [line('c1', 'c-orders', 'c-stock', 'reserves')] }),
    note('c-stock', 'Stock service\nReserves items so two shoppers never buy the last one.', 300, 0),
  ],
})

export const SECRET_SLATE = Object.freeze({ shareId: SECRET_SHARE_ID, title: 'Secrets', nodes: [note('s1', 'The vault root token lives in ...', 0, 0)] })

/** The stand-in agent's outline for the fixture: facts cite notes by their addresses (and one made-up note, one web page). */
export function archOutline(link) {
  return {
    title: 'How Acme checkout works',
    summary: 'A first-week course on the checkout system, from its own architecture slate.',
    level: 'intro',
    minutes: 15,
    badge: { name: 'Acme checkout basics', criteria: 'Finish every step.' },
    modules: [
      {
        title: 'Web tier',
        steps: [
          { ref: 'web', kind: 'read', title: 'What shoppers touch', goal: 'Name the web parts.', facts: [
            { text: 'The storefront web app renders the catalog and the cart.', source: link(ARCH_SHARE_ID, 'web-app') },
            { text: 'The CDN caches product images close to shoppers.', source: link(ARCH_SHARE_ID, 'cdn') },
          ] },
        ],
      },
      {
        title: 'Services tier',
        steps: [
          { ref: 'api', kind: 'read', title: 'The checkout API', goal: 'Follow an order.', facts: [
            { text: 'The checkout API writes every order to the orders database.', source: link(ARCH_SHARE_ID, 'api') },
            { text: 'The stock service reserves items so two shoppers never buy the last one.', source: link(COMPONENTS_SHARE_ID, 'c-stock') },
            { text: 'A made-up fact on a note that does not exist.', source: link(ARCH_SHARE_ID, 'no-such-note') },
            { text: 'Postgres is a relational database.', source: 'https://www.postgresql.org/about/' },
          ] },
          { ref: 'check-1', kind: 'check', title: 'Check: the checkout path' },
        ],
      },
    ],
  }
}
