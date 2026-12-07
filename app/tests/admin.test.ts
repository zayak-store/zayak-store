// What the admin page writes must reach visitors, and nobody else may write it.
import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { createDb, loadScripts, plain, roles } from './helpers'

const { seedStore, validateCoupon, readRemoteData, readCoupon } = loadScripts(
  ['pure.js', 'remote.js'], ['seedStore', 'validateCoupon', 'readRemoteData', 'readCoupon'])

let db: PGlite
const { anon, admin, user } = roles(() => db)
const info = async (code: string) =>
  (await anon(() => db.query<{ r: any }>('select coupon_info($1) r', [code]))).rows[0].r

beforeAll(async () => {
  db = await createDb(['0001_init.sql', '0003_seed.sql', '0004_grants.sql',
    '0005_storefront_catalog.sql', '0006_admin_coupons.sql', '0011_real_catalog.sql', '0012_owner_prices.sql'])
}, 60_000)

describe('coupons', () => {
  test('the code advertised on the site exists and the site accepts it', async () => {
    const coupon = readCoupon(await info(' zayak10 '))
    const result = validateCoupon('ZAYAK10', [coupon], [{ productId: 'hoodie', total: 300 }], '2026-12-01', seedStore().catalog)
    expect(plain(result)).toMatchObject({ ok: true, discount: 30 })
  })

  test('a coupon limited to one product keeps that limit', async () => {
    const coupon = readCoupon(await info('HOODIE50'))
    expect(plain(coupon)).toMatchObject({ type: 'fixed', value: 50, scope: 'hoodie', limit: 100, used: 0, active: true })
  })

  test('an unknown code returns nothing', async () => {
    expect(await info('NOPE')).toBeNull()
    expect(readCoupon(null)).toBeNull()
  })

  test('visitors cannot list or edit coupons', async () => {
    await expect(anon(() => db.query('select * from coupons'))).rejects.toThrow('permission denied')
    await expect(anon(() => db.exec('delete from coupons'))).rejects.toThrow('permission denied')
    expect((await user(() => db.query('select * from coupons'))).rows).toHaveLength(0)
    await expect(user(() => db.exec(
      `insert into coupons (code, kind, value, starts_on, ends_on) values ('FREE', 'percent', 90, '2026-01-01', '2027-01-01')`,
    ))).rejects.toThrow('row-level security')
  })

  test('the admin adds, pauses and deletes a coupon', async () => {
    await admin(() => db.exec(
      `insert into coupons (code, kind, value, starts_on, ends_on) values ('EID20', 'percent', 20, '2026-01-01', '2027-01-01')`))
    await admin(() => db.exec(`update coupons set active = false where code = 'EID20'`))
    expect((await info('EID20')).active).toBe(false)
    await admin(() => db.exec(`delete from coupons where code = 'EID20'`))
    expect(await info('EID20')).toBeNull()
  })

  test.each([
    ['a lower-case code', `('eid', 'percent', 10, '2026-01-01', '2027-01-01')`],
    ['more than 90 percent', `('EID95', 'percent', 95, '2026-01-01', '2027-01-01')`],
    ['an end before the start', `('EIDX', 'fixed', 10, '2027-01-01', '2026-01-01')`],
  ])('the database refuses %s', async (_name, values) => {
    await expect(admin(() => db.exec(
      `insert into coupons (code, kind, value, starts_on, ends_on) values ${values}`))).rejects.toThrow('check constraint')
  })

  test('the old checkout function is gone', async () => {
    await expect(db.query(`select checkout('{}'::jsonb, false)`)).rejects.toThrow('does not exist')
  })
})

describe('catalog edits', () => {
  const visitorSees = async () =>
    readRemoteData((await anon(() => db.query<{ r: any }>('select public_catalog() r'))).rows[0].r, seedStore().catalog)
  const edits = [
    `update products set price = 275, available = true where slug = 'hoodie' returning 1`,
    `update fabrics set add_price = 75, available = false where id = 'sponge' returning 1`,
    `update print_methods set price = 99 where id = 'dtf' returning 1`,
    `update offers set active = true, pct = 25, scope = 'all' where id returning 1`,
  ]

  test('a signed-in customer changes nothing', async () => {
    for (const edit of edits) expect((await user(() => db.query(edit))).rows).toHaveLength(0)
    expect((await visitorSees()).catalog.products.find((p: any) => p.id === 'hoodie').base).toBe(650)
  })

  // orders are handed off to this number, so it matters as much as the prices
  test('only the admin can change the WhatsApp number', async () => {
    const change = `update settings set whatsapp = '200000000000' where id returning 1`
    await expect(anon(() => db.query(change))).rejects.toThrow('permission denied')
    expect((await user(() => db.query(change))).rows).toHaveLength(0)
    expect((await db.query<any>('select whatsapp from settings')).rows[0].whatsapp).toBe('201040698906')
  })

  test('the admin changes reach visitors', async () => {
    for (const edit of edits) expect((await admin(() => db.query(edit))).rows).toHaveLength(1)
    const { catalog, offers } = plain(await visitorSees()) as any
    expect(catalog.products.find((p: any) => p.id === 'hoodie').base).toBe(275)
    expect(catalog.fabrics.find((f: any) => f.id === 'sponge')).toMatchObject({ add: 75, available: false })
    expect(catalog.methods.find((m: any) => m.id === 'dtf').price).toBe(99)
    expect(offers).toEqual({ active: true, pct: 25, scope: 'all' })
  })
})
