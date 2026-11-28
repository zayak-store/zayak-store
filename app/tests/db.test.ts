// Runs the real migrations on an in-process Postgres and checks pricing, stock and access rules.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'

const sql = (name: string) => readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
let db: PGlite
let hoodie: string

const asRole = async <T>(role: 'anon' | 'authenticated', claims: object, run: () => Promise<T>) => {
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)])
  await db.exec(`set role ${role}`)
  try { return await run() } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false)`)
  }
}
const anon = <T>(run: () => Promise<T>) => asRole('anon', {}, run)
const admin = <T>(run: () => Promise<T>) => asRole('authenticated', { app_metadata: { role: 'admin' } }, run)
const user = <T>(run: () => Promise<T>) => asRole('authenticated', { user_metadata: { role: 'admin' } }, run)

const order = (qty: number, extra: object = {}) => ({
  items: [{ variant_id: hoodie, qty, prints: [{ location: 'front', method_id: 'dtf', size_id: 'a4' }] }],
  governorate: 'القاهرة', customer_name: 'عميل تجربة', phone: '01000000000', address: 'عنوان تجربة طويل', ...extra,
})
const checkout = async (payload: object, commit: boolean) =>
  (await db.query<{ r: any }>('select checkout($1::jsonb, $2) r', [JSON.stringify(payload), commit])).rows[0].r
const stock = async () =>
  (await db.query<{ stock: number }>('select stock from variants where id = $1', [hoodie])).rows[0].stock

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public revoke execute on functions from public;
  `)
  await db.exec(sql('0001_init.sql'))
  await db.exec(sql('0003_seed.sql'))
  await db.exec(sql('0004_grants.sql'))
  hoodie = (await db.query<{ id: string }>(
    `select v.id from variants v join products p on p.id = v.product_id
      where p.slug = 'hoodie' and size = 'L' order by color_name limit 1`)).rows[0].id
}, 60_000)

describe('before the owner sets prices', () => {
  test('checkout refuses a product without a price', async () => {
    await expect(anon(() => checkout(order(1), false))).rejects.toThrow('no_price')
  })
})

describe('with prices and stock', () => {
  beforeAll(async () => {
    await db.exec(`update products set price = 600 where slug = 'hoodie';
      update print_prices set price = 150 where method_id = 'dtf' and size_id = 'a4';
      update shipping_zones set fee = 70 where governorate = 'القاهرة';
      insert into coupons (code, kind, value) values ('ZAYAK10', 'percent', 10);`)
    await db.query('update variants set stock = 5 where id = $1', [hoodie])
  })

  test('quote computes the price on the server and writes nothing', async () => {
    const q = await anon(() => checkout(order(2, { coupon: 'zayak10' }), false))
    expect(q).toMatchObject({ subtotal: 1500, discount: 150, shipping: 70, total: 1420, deposit_due: 675, price_pending: false })
    expect(await stock()).toBe(5)
  })

  test('a price sent by the client is ignored', async () => {
    const q = await anon(() => checkout(order(1, { total: 1, subtotal: 1 }), false))
    expect(q.total).toBe(820)
  })

  test('unknown print price marks the order as pending confirmation', async () => {
    const p = order(1)
    p.items[0].prints[0].method_id = 'foam'
    const q = await anon(() => checkout(p, false))
    expect(q).toMatchObject({ subtotal: 600, price_pending: true })
  })

  test('a print method that does not fit the product is rejected', async () => {
    const p = order(1)
    p.items[0].prints[0].method_id = 'uvdtf'
    await expect(anon(() => checkout(p, false))).rejects.toThrow('bad_print')
  })

  test('an invalid coupon is reported on quote and blocks the order', async () => {
    expect((await anon(() => checkout(order(1, { coupon: 'NOPE' }), false))).coupon_error).toBe('invalid')
    await expect(anon(() => checkout(order(1, { coupon: 'NOPE' }), true))).rejects.toThrow('bad_coupon')
  })

  test('bad phone numbers are rejected', async () => {
    await expect(anon(() => checkout(order(1, { phone: '123' }), true))).rejects.toThrow('bad_phone')
  })

  test('ordering more than the stock fails, also when split over two lines', async () => {
    await expect(anon(() => checkout(order(6), true))).rejects.toThrow('out_of_stock')
    const split = order(3)
    split.items.push({ ...split.items[0], qty: 3 })
    await expect(anon(() => checkout(split, false))).rejects.toThrow('out_of_stock')
    await expect(anon(() => checkout(split, true))).rejects.toThrow('out_of_stock')
    expect(await stock()).toBe(5)
  })

  test('a committed order takes stock, and cancelling returns it exactly once', async () => {
    const r = await anon(() => checkout(order(2), true))
    expect(r.order_no).toBeGreaterThan(1000)
    expect(await stock()).toBe(3)
    const id = (await db.query<{ id: string }>('select id from orders where order_no = $1', [r.order_no])).rows[0].id
    const setStatus = (s: string) => admin(() => db.query('select set_order_status($1, $2::order_status)', [id, s]))
    await setStatus('cancelled')
    await setStatus('cancelled')
    expect(await stock()).toBe(5)
    await expect(setStatus('confirmed')).rejects.toThrow('order_closed')
  })

  test('one phone cannot flood the store', async () => {
    await db.query('update variants set stock = 100 where id = $1', [hoodie])
    const send = () => anon(() => checkout(order(1, { phone: '01111111111' }), true))
    for (let i = 0; i < 5; i++) await send()
    await expect(send()).rejects.toThrow('too_many')
  })
})

describe('access rules', () => {
  test('visitors and normal users cannot read orders or coupons', async () => {
    for (const table of ['orders', 'order_items', 'order_events', 'coupons']) {
      await expect(anon(() => db.query(`select * from ${table}`))).rejects.toThrow('permission denied')
      expect((await user(() => db.query(`select * from ${table}`))).rows).toHaveLength(0)
    }
  })

  test('visitors can read the catalog', async () => {
    for (const table of ['products', 'variants', 'print_methods', 'print_sizes', 'print_prices', 'shipping_zones', 'settings']) {
      expect((await anon(() => db.query(`select * from ${table}`))).rows.length).toBeGreaterThan(0)
    }
  })

  test('the admin can change the catalog and manage coupons', async () => {
    await admin(() => db.exec(`update products set sort = sort; update variants set stock = stock;
      update settings set banner = banner; insert into coupons (code, kind, value) values ('ADMINTEST', 'fixed', 10);`))
    expect((await admin(() => db.query(`select * from coupons where code = 'ADMINTEST'`))).rows).toHaveLength(1)
  })

  test('visitors cannot change prices, stock or settings', async () => {
    for (const change of ['update products set price = 1', 'update variants set stock = 999',
      "update settings set whatsapp = '200000000000'"]) {
      await expect(anon(() => db.exec(change))).rejects.toThrow('permission denied')
      await user(() => db.exec(change))
    }
    const row = (await db.query<any>(`select (select min(price) from products) p,
      (select max(stock) from variants) s, (select whatsapp from settings) w`)).rows[0]
    expect(row.p).toBe(600)
    expect(row.s).toBeLessThan(999)
    expect(row.w).toBe('201017897896')
  })

  test('visitors cannot insert orders directly or change their status', async () => {
    await expect(anon(() => db.exec(`insert into orders (customer_name, phone, governorate, address, subtotal, total)
      values ('x','x','x','x',0,0)`))).rejects.toThrow('permission denied')
    await expect(anon(() => db.query(
      `select set_order_status(gen_random_uuid(), 'delivered')`))).rejects.toThrow(/permission denied/)
    await expect(user(() => db.query(
      `select set_order_status(gen_random_uuid(), 'delivered')`))).rejects.toThrow('forbidden')
  })

  test('inactive products are hidden from visitors and visible to the admin', async () => {
    await db.exec(`update products set active = false where slug = 'tote'`)
    const q = () => db.query(`select * from products where slug = 'tote'`)
    expect((await anon(q)).rows).toHaveLength(0)
    expect((await admin(q)).rows).toHaveLength(1)
  })

  test('the admin can read orders', async () => {
    expect((await admin(() => db.query('select * from orders'))).rows.length).toBeGreaterThan(0)
  })
})
