// A signed-in customer sees their own orders and nobody else's.
import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { createDb, loadScripts, plain, roles } from './helpers'

const site = loadScripts(['pure.js', 'order-data.js'],
  ['seedStore', 'computePrice', 'computeCartTotals', 'shippingFor', 'orderPayload', 'newId'])
const shop = site.seedStore()
const SARA = '00000000-0000-4000-8000-00000000000a'
const OMAR = '00000000-0000-4000-8000-00000000000b'

let db: PGlite
const { anon, admin, customer } = roles(() => db)
let phones = 0

function payload(design: object = { kind: 'library', id: 'equal' }, extra: object = {}) {
  const item = {
    config: { productId: 'hoodie', fabricId: 'sponge', colorId: 'black', size: 'L', methodId: 'dtf', placements: ['chest'], printSize: 'A4', qty: 1 },
    design, layout: { scale: 1, rot: 0, pos: { front: null, back: null } },
  }
  const who = { name: 'عميل تجربة', phone: `010${30000000 + ++phones}`, gov: 'القاهرة', address: 'عنوان تجربة طويل', notes: '' }
  const lines = [{ productId: 'hoodie', total: site.computePrice(item.config, shop.catalog, shop.offers).total }]
  const expectedTotal = site.computeCartTotals(lines, null, site.shippingFor(who.gov, shop.catalog)).total
  return { ...plain(site.orderPayload({ requestId: site.newId(), items: [item], customer: who, coupon: '', payment: 'cod', expectedTotal })), ...extra }
}
const send = async (body: object) =>
  (await db.query<{ r: any }>('select place_order($1::jsonb) r', [JSON.stringify(body)])).rows[0].r
const owner = async (orderNo: number) =>
  (await db.query<{ user_id: string | null }>('select user_id from orders where order_no = $1', [orderNo])).rows[0].user_id
const visible = async (table: string) => (await db.query<any>(`select * from ${table}`)).rows

beforeAll(async () => {
  db = await createDb(['0001_init.sql', '0003_seed.sql', '0004_grants.sql', '0005_storefront_catalog.sql',
    '0006_admin_coupons.sql', '0007_orders.sql', '0009_customer_orders.sql', '0011_real_catalog.sql', '0012_owner_prices.sql', '0013_deposit_print.sql'])
  await db.query('insert into auth.users (id) values ($1), ($2)', [SARA, OMAR])
}, 60_000)

describe('customer orders', () => {
  test('an order belongs to the signed-in customer, or to nobody for a guest', async () => {
    const mine = await customer(SARA)(() => send(payload()))
    const guest = await anon(() => send(payload()))
    expect(await owner(mine.order_no)).toBe(SARA)
    expect(await owner(guest.order_no)).toBeNull()
  })

  test('the order data cannot name another owner', async () => {
    const guest = await anon(() => send(payload(undefined, { user_id: SARA })))
    const omar = await customer(OMAR)(() => send(payload(undefined, { user_id: SARA })))
    expect(await owner(guest.order_no)).toBeNull()
    expect(await owner(omar.order_no)).toBe(OMAR)
  })

  test('each customer reads only their own orders and pieces', async () => {
    for (const id of [SARA, OMAR]) {
      const rows = await customer(id)(() => visible('orders'))
      expect(rows.length).toBeGreaterThan(0)
      expect(rows.every(r => r.user_id === id)).toBe(true)
      const items = await customer(id)(() => visible('order_items'))
      expect(items.length).toBeGreaterThan(0)
      expect(items.every(i => rows.some(r => r.id === i.order_id))).toBe(true)
    }
  })

  test('a customer cannot change an order or record one for someone else', async () => {
    expect((await customer(SARA)(() => db.query('update orders set total = 0 returning 1'))).rows).toHaveLength(0)
    await expect(customer(SARA)(() => send(payload({ kind: 'manual' })))).rejects.toThrow('bad_design')
  })

  test('the admin still sees every order, and manual ones belong to no account', async () => {
    const manual = await admin(() => send({ ...payload({ kind: 'manual' }), payment: 'agreed', expected_total: null }))
    expect(await owner(manual.order_no)).toBeNull()
    expect((await admin(() => visible('orders'))).length).toBe((await visible('orders')).length)
  })

  test('deleting an account keeps the store records', async () => {
    const before = (await visible('orders')).length
    await db.query('delete from auth.users where id = $1', [OMAR])
    expect(await visible('orders')).toHaveLength(before)
    expect(await customer(OMAR)(() => visible('orders'))).toHaveLength(0)
  })
})
