// The database prices, checks and stores orders exactly as the storefront promises.
import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { createDb, loadScripts, plain, roles } from './helpers'

const site = loadScripts(['pure.js', 'order-data.js'], ['seedStore', 'computePrice', 'computeCartTotals',
  'validateCoupon', 'shippingFor', 'methodBlockReason', 'needsDeposit', 'depositFor', 'ownArtPrintDue', 'findById', 'GOVERNORATES',
  'orderPayload', 'readOrderRow', 'orderErrorText', 'whatsappOrderText', 'newId'])
const shop = site.seedStore()

let db: PGlite
const { anon, admin, user } = roles(() => db)
const FILE = 'uploads/11111111-2222-4333-8444-555555555555.png'
let phoneCount = 0
const nextPhone = () => `010${String(10000000 + ++phoneCount)}`

const line = (config: object = {}, design: any = { kind: 'library', id: 'equal' }) => ({
  config: { productId: 'hoodie', fabricId: 'sponge', colorId: 'black', size: 'L', methodId: 'dtf', placements: ['chest'], printSize: 'A4', qty: 1, ...config },
  design,
  layout: { scale: 0.8, rot: 10, pos: { front: { x: 200, y: 180 }, back: null } },
})
/** Builds the payload the way the browser does, including the total the customer was shown. */
function payload(items = [line()], extra: any = {}) {
  const customer = { name: 'عميل تجربة', phone: nextPhone(), gov: 'القاهرة', address: 'عنوان تجربة طويل', notes: '', ...extra.customer }
  const lines = items.map(it => ({ productId: it.config.productId, total: site.computePrice(it.config, shop.catalog, shop.offers).total }))
  const coupon = extra.coupon
    ? site.validateCoupon(extra.coupon.code, [extra.coupon], lines, '2026-12-01', shop.catalog)
    : null
  const expectedTotal = site.computeCartTotals(lines, coupon, site.shippingFor(customer.gov, shop.catalog)).total
  return plain(site.orderPayload({
    requestId: site.newId(), items, customer, coupon: extra.coupon?.code ?? '', payment: extra.payment ?? 'cod',
    expectedTotal: extra.expectedTotal === undefined ? expectedTotal : extra.expectedTotal,
  })) as any
}
const send = async (body: object) =>
  (await db.query<{ r: any }>('select place_order($1::jsonb) r', [JSON.stringify(body)])).rows[0].r
const order = (body: object) => anon(() => send(body))
const count = async () => (await db.query<{ n: number }>('select count(*)::int n from orders')).rows[0].n
const hoodie50 = { code: 'HOODIE50', type: 'fixed', value: 50, start: '2026-01-01', end: '2027-12-31', limit: 100, used: 0, active: true, scope: 'hoodie' }

beforeAll(async () => {
  db = await createDb(['0001_init.sql', '0003_seed.sql', '0004_grants.sql',
    '0005_storefront_catalog.sql', '0006_admin_coupons.sql', '0007_orders.sql', '0011_real_catalog.sql', '0012_owner_prices.sql', '0013_deposit_print.sql', '0016_sleeve_position.sql'])
  await db.query(`insert into storage.objects (bucket_id, name) values ('designs', $1)`, [FILE])
}, 60_000)

describe('prices match the storefront', () => {
  const compareAll = async (offers: any) => {
    const wrong: string[] = []
    let compared = 0
    for (const p of shop.catalog.products.filter((x: any) => x.available)) {
      for (const f of p.fabrics) {
        for (const m of shop.catalog.methods) {
          for (const s of shop.catalog.printSizes) {
            for (const qty of [1, 5, 20, 50]) {
              for (const places of [['chest'], ['chest', 'back', 'sleeve']]) {
                const config = { productId: p.id, fabricId: f, methodId: m.id, placements: places, printSize: s.id, qty }
                const js = site.computePrice(config, shop.catalog, offers)
                const row = (await db.query<{ unit: number; total: number }>(
                  'select * from line_price($1, $2, $3, $4, $5, $6)', [p.id, f, m.id, places, s.id, qty])).rows[0]
                if (row.unit !== js.unit || row.total !== js.total) wrong.push(`${JSON.stringify(config)} ${js.total} != ${row.total}`)
                compared++
              }
            }
          }
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([])
    expect(compared).toBeGreaterThan(400)
  }

  test('every combination with the current offer', () => compareAll(shop.offers), 120_000)

  test('every combination with an offer on everything', async () => {
    await db.exec(`begin; update offers set pct = 15, scope = 'all'`)
    try { await compareAll({ active: true, pct: 15, scope: 'all' }) } finally { await db.exec('rollback') }
  }, 120_000)

  test('every governorate ships at the price the site shows', async () => {
    for (const [name] of site.GOVERNORATES) {
      const r = await db.query<{ fee: number }>(
        `select r.fee from shipping_zones z join shipping_regions r on r.id = z.region_id where z.governorate = $1`, [name])
      expect(r.rows[0]?.fee, name).toBe(site.shippingFor(name, shop.catalog))
    }
  })
})

describe('placing an order', () => {
  test('a ready design is accepted, numbered and stored', async () => {
    const r = await order(payload([line({ qty: 2 })]))
    expect(r.order_no).toBeGreaterThan(1000)
    expect(r).toMatchObject({ payment: 'cod', deposit_due: 0, shipping: 80, discount: 0 })
    const item = (await db.query<any>('select * from order_items order by order_id desc limit 100')).rows
      .find(i => i.line_total === r.subtotal)
    expect(item.config).toMatchObject({ productId: 'hoodie', fabricId: 'sponge', colorId: 'black', methodId: 'dtf', qty: 2 })
    expect(item.design).toEqual({ kind: 'library', id: 'equal' })
  })

  test('custom artwork needs a deposit of its print price + the shipping fee, even when cash is requested', async () => {
    const own = line({ qty: 2, placements: ['chest', 'back'] }, { kind: 'upload', url: 'data:image/png;base64,xx', file: FILE })
    const r = await order(payload([own, line()], { payment: 'cod' }))
    const pr = site.computePrice(own.config, shop.catalog, shop.offers)
    expect(r.payment).toBe('deposit')
    expect(r.deposit_due).toBe(r.shipping + pr.printTotal * 2)
    const printDue = site.ownArtPrintDue([{ item: own, pr }, { item: line(), pr: site.computePrice(line().config, shop.catalog, shop.offers) }])
    expect(r.deposit_due).toBe(site.depositFor(r.shipping, shop.catalog, printDue, r.total))
  })

  test('a ready design paid by deposit pays the shipping fee only', async () => {
    const r = await order(payload([line({ qty: 3 })], { payment: 'deposit' }))
    expect(r).toMatchObject({ payment: 'deposit', deposit_due: r.shipping })
    expect(r.deposit_due).toBe(site.depositFor(r.shipping, shop.catalog, 0, r.total))
  })

  test('the slim fit costs 550 and a big quantity gets no automatic discount', async () => {
    const r = await order(payload([line({ productId: 'slim', colorId: 'petrol', qty: 20 })]))
    const pr = site.computePrice({ productId: 'slim', fabricId: 'sponge', methodId: 'dtf', placements: ['chest'], printSize: 'A4', qty: 20 }, shop.catalog, shop.offers)
    expect(pr.base).toBe(550)
    expect(pr.tierPct).toBe(0)
    expect(r.subtotal).toBe(pr.unit * 20)
  })

  test('a ready design needs no deposit', async () => {
    const r = await order(payload([line()], { customer: { gov: 'أسوان' } }))
    expect(r).toMatchObject({ payment: 'cod', deposit_due: 0, shipping: 100 })
  })

  test.each([
    ['the regular fit in every colour and size it has', 'hoodie', ['olive', 'burgundy', 'black', 'offwhite'], ['M', 'L', 'XL', '2XL']],
    ['the slim fit in every colour and size it has', 'slim', ['petrol', 'black', 'beige', 'brown'], ['L', 'XL', '2XL']],
  ])('accepts %s', async (_name, productId, colors, sizes) => {
    for (const colorId of colors) for (const size of sizes) {
      expect((await order(payload([line({ productId, colorId, size })]))).order_no, `${productId} ${colorId} ${size}`).toBeGreaterThan(1000)
    }
  }, 60_000)

  test.each([
    ['the slim fit in M', { productId: 'slim', colorId: 'black', size: 'M' }],
    ['petrol on the regular fit', { productId: 'hoodie', colorId: 'petrol', size: 'L' }],
    ['olive on the slim fit', { productId: 'slim', colorId: 'olive', size: 'L' }],
    ['a colour that is no longer sold', { productId: 'hoodie', colorId: 'navy', size: 'L' }],
    ['the old size name XXL', { productId: 'hoodie', colorId: 'black', size: 'XXL' }],
    ['the round neck, still coming', { productId: 'round', colorId: 'olive', size: 'L' }],
    ['the zip hoodie, still coming', { productId: 'zip', colorId: 'black', size: 'L' }],
    ['the retired T-shirt', { productId: 'tee', colorId: 'black', size: 'L' }],
  ])('refuses %s', async (_name, config) => {
    const body = payload()
    Object.assign(body.items[0], { product: config.productId, color: config.colorId, size: config.size })
    const before = await count()
    await expect(order(body)).rejects.toThrow('unavailable')
    expect(await count()).toBe(before)
  })

  test('a coupon is applied to its product only and counted once', async () => {
    const r = await order(payload([line({ productId: 'hoodie' }), line({ productId: 'slim', colorId: 'black' })], { coupon: hoodie50 }))
    expect(r).toMatchObject({ discount: 50, coupon: 'HOODIE50' })
    expect((await db.query<any>(`select used from coupons where code = 'HOODIE50'`)).rows[0].used).toBe(1)
  })

  test('sending the same order twice creates it once', async () => {
    const body = payload()
    const first = await order(body)
    const before = await count()
    expect(await order(body)).toEqual(first)
    expect(await count()).toBe(before)
  })

  test('the customer is never charged a total they did not see', async () => {
    const before = await count()
    await expect(order(payload([line()], { expectedTotal: 1 }))).rejects.toThrow('price_changed')
    await expect(order(payload([line()], { expectedTotal: null }))).rejects.toThrow('price_changed')
    expect(await count()).toBe(before)
  })

  const refused: [string, string, (p: any) => void][] = [
    ['a short name', 'bad_name', p => { p.customer.name = 'x' }],
    ['a bad phone', 'bad_phone', p => { p.customer.phone = '123' }],
    ['an unknown governorate', 'bad_governorate', p => { p.customer.gov = 'x' }],
    ['a short address', 'bad_address', p => { p.customer.address = 'x' }],
    ['no items', 'bad_items', p => { p.items = [] }],
    ['items that are not a list', 'bad_items', p => { p.items = 'x' }],
    ['zero pieces', 'bad_qty', p => { p.items[0].qty = 0 }],
    ['half a piece', 'bad_qty', p => { p.items[0].qty = 1.5 }],
    ['an unknown product', 'unavailable', p => { p.items[0].product = 'cape' }],
    ['a fabric the product does not come in', 'unavailable', p => { p.items[0].fabric = 'melton' }],
    ['an unknown colour', 'unavailable', p => { p.items[0].color = 'gold' }],
    ['an unknown size', 'unavailable', p => { p.items[0].size = 'XXXL' }],
    ['no print position', 'bad_print', p => { p.items[0].placements = [] }],
    ['the same position twice', 'bad_print', p => { p.items[0].placements = ['chest', 'chest'] }],
    ['an unknown print size', 'bad_print', p => { p.items[0].print_size = 'A0' }],
    ['sublimation on dark cotton', 'method_rule', p => { p.items[0].method = 'sub' }],
    ['screen printing for one piece', 'method_rule', p => { p.items[0].method = 'screen' }],
    ['embroidery of an uploaded picture', 'method_rule', p => { p.items[0].method = 'emb'; p.items[0].design = { kind: 'upload', file: FILE } }],
    ['AI artwork', 'bad_design', p => { p.items[0].design = { kind: 'ai', svg: { inner: '<script/>' } } }],
    ['a visitor claiming an agreed design', 'bad_design', p => { p.items[0].design = { kind: 'manual' } }],
    ['markup instead of a design id', 'bad_design', p => { p.items[0].design = { kind: 'library', id: '"><img src=x onerror=alert(1)>' } }],
    ['markup instead of a font', 'bad_design', p => { p.items[0].design = { kind: 'text', text: 'a', font: '<x>', color: 'auto' } }],
    ['text that is too long', 'bad_design', p => { p.items[0].design = { kind: 'text', text: 'a'.repeat(25), font: 'alex', color: 'auto' } }],
    ['a file outside the uploads folder', 'bad_design', p => { p.items[0].design = { kind: 'upload', file: 'https://evil.test/x.png' } }],
    ['a file that was never uploaded', 'missing_file', p => { p.items[0].design = { kind: 'upload', file: FILE.replace('1111', '9999') } }],
    ['a coupon that does not exist', 'bad_coupon', p => { p.coupon = 'NOPE' }],
    ['a coupon for a product not ordered', 'bad_coupon', p => { p.coupon = 'HOODIE50'; Object.assign(p.items[0], { product: 'slim', color: 'black' }) }],
    ['no request id', 'bad_request', p => { delete p.request_id }],
  ]
  test.each(refused)('refuses %s', async (_name, code, breakIt) => {
    const body = payload()
    breakIt(body)
    const before = await count()
    await expect(order(body)).rejects.toThrow(code)
    expect(await count()).toBe(before)
  })

  test('only the allowed design and layout fields are stored', async () => {
    const body = payload([line({ qty: 3 }, { kind: 'text', text: '<b>فريق</b>', font: 'alex', color: 'volt' })])
    body.items[0].design.preview = '<img src=x onerror=alert(1)>'
    body.items[0].layout = { scale: 99, rot: 'x', pos: { front: { x: '<', y: 1 } }, html: '<x>' }
    const r = await order(body)
    const item = (await db.query<any>(
      'select i.* from order_items i join orders o on o.id = i.order_id where o.order_no = $1', [r.order_no])).rows[0]
    expect(item.design).toEqual({ kind: 'text', text: '<b>فريق</b>', font: 'alex', color: 'volt' })
    expect(item.layout).toEqual({ scale: 1, rot: 0, pos: { front: null, back: null } })
  })

  test('the place of a sleeve print is kept, and kept in range', async () => {
    const stored = async (sleeve: unknown) => {
      const body = payload([line({ qty: 3, placements: ['chest', 'sleeve'] })])
      body.items[0].layout = { scale: 1, rot: 0, pos: { front: null, back: null, sleeve } }
      const r = await order(body)
      return (await db.query<any>('select i.layout from order_items i join orders o on o.id = i.order_id where o.order_no = $1', [r.order_no])).rows[0].layout.pos
    }
    expect(await stored({ x: -60.5, y: 45, note: 'x' })).toEqual({ front: null, back: null, sleeve: { x: -60.5, y: 45 } })
    expect(await stored({ x: '<b>', y: 45 })).toEqual({ front: null, back: null })
  })

  test('hidden or unavailable items cannot be ordered', async () => {
    for (const change of [`update products set available = false where slug = 'hoodie'`,
      `update fabrics set available = false where id = 'sponge'`, `update print_methods set available = false where id = 'dtf'`]) {
      await db.exec(`begin; ${change}`)
      try { await expect(send(payload())).rejects.toThrow(/unavailable|method_rule/) } finally { await db.exec('rollback') }
    }
  })

  test('one phone cannot flood the store', async () => {
    const phone = '01222222222'
    for (let i = 0; i < 5; i++) await order(payload([line()], { customer: { phone } }))
    await expect(order(payload([line()], { customer: { phone } }))).rejects.toThrow('too_many')
  })

  test('the admin records a manual order without an address', async () => {
    const body = payload([line({}, { kind: 'manual' })], { payment: 'agreed', expectedTotal: null, customer: { address: '' } })
    const r = await admin(() => send(body))
    expect(r.payment).toBe('agreed')
    expect((await db.query<any>('select source from orders where order_no = $1', [r.order_no])).rows[0].source).toBe('manual')
  })

  test('a signed-in customer gets no admin powers', async () => {
    const body = payload([line({}, { kind: 'manual' })])
    await expect(user(() => send(body))).rejects.toThrow('bad_design')
  })
})

describe('the admin side', () => {
  test('the admin reads orders and the page can draw them', async () => {
    const rows = (await admin(() => db.query<any>(
      `select o.*, (select jsonb_agg(to_jsonb(i)) from order_items i where i.order_id = o.id) order_items from orders o`))).rows
    const drawn = rows.map(r => site.readOrderRow(plain(r)))
    expect(drawn.length).toBeGreaterThan(0)
    expect(drawn[0]).toMatchObject({ status: 'new' })
    expect(drawn[0].items[0].config.productId).toBeTruthy()
  })

  test('the admin moves an order through its statuses, including undoing a cancel', async () => {
    const id = (await db.query<{ id: string }>('select id from orders limit 1')).rows[0].id
    const set = (status: string) => admin(() => db.query('select set_order_status($1, $2::order_status)', [id, status]))
    for (const s of ['in_production', 'cancelled', 'confirmed']) await set(s)
    expect((await db.query<any>('select status from orders where id = $1', [id])).rows[0].status).toBe('confirmed')
    await expect(user(() => db.query(`select set_order_status($1, 'delivered')`, [id]))).rejects.toThrow('forbidden')
    await expect(anon(() => db.query(`select set_order_status($1, 'delivered')`, [id]))).rejects.toThrow('permission denied')
  })

  test('visitors and customers cannot read or write orders', async () => {
    for (const table of ['orders', 'order_items', 'order_events']) {
      await expect(anon(() => db.query(`select * from ${table}`))).rejects.toThrow('permission denied')
      expect((await user(() => db.query(`select * from ${table}`))).rows).toHaveLength(0)
    }
    await expect(anon(() => db.exec(`insert into orders (customer_name, phone, governorate, address, subtotal, total)
      values ('x','x','x','x',0,0)`))).rejects.toThrow('permission denied')
    expect((await user(() => db.query(`update orders set total = 0 returning 1`))).rows).toHaveLength(0)
  })

  test('the pricing helpers are not callable from outside', async () => {
    await expect(anon(() => db.query(`select * from line_price('hoodie','sponge','dtf','{chest}','A4',1)`))).rejects.toThrow('permission denied')
  })
})

describe('browser helpers', () => {
  test('ids are valid and unique', () => {
    const a = site.newId(), b = site.newId()
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(a).not.toBe(b)
  })

  test('database refusals become messages a customer can act on', () => {
    expect(site.orderErrorText({ message: 'price_changed' })).toContain('السعر')
    expect(site.orderErrorText({ message: 'unavailable:هودي' })).toContain('هودي')
    expect(site.orderErrorText({ message: 'Failed to fetch' })).toContain('النت')
  })

  test('the WhatsApp message carries the order number and total', () => {
    const text = site.whatsappOrderText({ orderNo: 1007, name: 'منة', total: 1234, deposit: 617, lines: ['هودي × 2'] })
    for (const part of ['ZK-1007', 'منة', '1,234', '617', 'هودي × 2']) expect(text).toContain(part)
  })

  test('an order row with unknown values is still readable', () => {
    const row = site.readOrderRow({ id: 'x', order_no: 1, status: 'weird', created_at: null, order_items: [{ qty: 1 }] })
    expect(row.items[0].design).toEqual({ kind: 'manual' })
  })
})
