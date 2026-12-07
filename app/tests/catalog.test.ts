// The database must describe the same shop the storefront ships with, and bad data must be refused.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { beforeAll, describe, expect, test } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const sql = (name: string) => read(`../supabase/migrations/${name}`)

// The browser scripts share one global scope, so evaluate them the same way.
const sandbox = createContext({})
runInContext(
  `${read('../../js/pure.js')}\n${read('../../js/remote.js')}
   globalThis.api = { seedStore, computePrice, readRemoteData }`,
  sandbox,
)
const { seedStore, computePrice, readRemoteData } = (sandbox as any).api
// copy values out of the vm realm so deep equality compares data only
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value))

let db: PGlite
const asAnon = async <T>(run: () => Promise<T>) => {
  await db.exec('set role anon')
  try { return await run() } finally { await db.exec('reset role') }
}
const queryCatalog = async () => (await db.query<{ r: any }>('select public_catalog() r')).rows[0].r
const fetchAsVisitor = () => asAnon(queryCatalog)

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
  for (const file of ['0001_init.sql', '0003_seed.sql', '0004_grants.sql', '0005_storefront_catalog.sql', '0011_real_catalog.sql', '0012_owner_prices.sql']) {
    await db.exec(sql(file))
  }
}, 60_000)

describe('public_catalog()', () => {
  test('the seeded database matches the catalog shipped with the site', async () => {
    const seed = seedStore()
    const remote = readRemoteData(await fetchAsVisitor(), seed.catalog)

    expect(plain(remote.catalog)).toEqual(plain(seed.catalog))
    expect(plain(remote.offers)).toEqual(plain(seed.offers))
    expect(remote.whatsapp).toBe('201040698906')
  })

  test('every combination costs the same from the database as from the site', async () => {
    const seed = seedStore()
    const remote = readRemoteData(await fetchAsVisitor(), seed.catalog)
    let compared = 0
    for (const p of seed.catalog.products) {
      for (const f of p.fabrics) {
        for (const m of seed.catalog.methods) {
          for (const s of seed.catalog.printSizes) {
            for (const qty of [1, 5, 20, 50]) {
              const config = { productId: p.id, fabricId: f, methodId: m.id, placements: ['chest', 'sleeve'], printSize: s.id, qty }
              expect(computePrice(config, remote.catalog, remote.offers).total)
                .toBe(computePrice(config, seed.catalog, seed.offers).total)
              compared++
            }
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(400)
  })

  test('a price changed in the database reaches the price the customer sees', async () => {
    await db.exec(`begin; update products set price = 300 where slug = 'hoodie'`)
    try {
      const seed = seedStore()
      const remote = readRemoteData(await queryCatalog(), seed.catalog)
      const config = { productId: 'hoodie', fabricId: 'sponge', methodId: 'dtf', placements: [], printSize: 'A4', qty: 1 }
      // the seed's 10% offer is on everything, so the page shows 270
      expect(computePrice(config, remote.catalog, { active: false, pct: 0, scope: 'all' }).total).toBe(300)
    } finally {
      await db.exec('rollback')
    }
  })

  test('hiding items in the database marks them unavailable and keeps other changes', async () => {
    await db.exec(`begin;
      update products set active = false where slug = 'slim';
      update products set price = null where slug = 'zip';
      update print_methods set price = null where id = 'dtf';
      update products set price = 700 where slug = 'hoodie'`)
    try {
      const remote = readRemoteData(await queryCatalog(), seedStore().catalog)
      const product = (id: string) => remote.catalog.products.find((p: any) => p.id === id)
      expect(product('slim').available).toBe(false)
      expect(product('zip').available).toBe(false)
      expect(remote.catalog.methods.find((m: any) => m.id === 'dtf').available).toBe(false)
      expect(product('hoodie')).toMatchObject({ base: 700, available: true })
    } finally {
      await db.exec('rollback')
    }
  })

  test('visitors can read the new tables but change nothing', async () => {
    for (const table of ['fabrics', 'colors', 'qty_tiers', 'offers', 'shipping_regions']) {
      expect((await asAnon(() => db.query(`select * from ${table}`))).rows.length).toBeGreaterThan(0)
      await expect(asAnon(() => db.exec(`delete from ${table}`))).rejects.toThrow('permission denied')
    }
    await expect(asAnon(() => db.query('select * from coupons'))).rejects.toThrow('permission denied')
  })
})

describe('readRemoteData() refuses data the site cannot draw', () => {
  const seed = seedStore().catalog
  const good = () => plain({ catalog: seed, offers: seedStore().offers, whatsapp: '201000000000' })
  const cases: [string, (d: any) => void][] = [
    ['a missing colour', d => { d.catalog.colors.shift() }],
    ['an empty list', d => { d.catalog.tiers = [] }],
    ['a null list', d => { d.catalog.fabrics = null }],
    ['a price that is not a number', d => { d.catalog.products[0].base = '250' }],
    ['an id that could break the page', d => { d.catalog.colors.push({ id: '"><img>', name: 'x', hex: '#000000', light: false }) }],
    ['a colour value that is not a colour', d => { d.catalog.colors[0].hex = 'red" onload="x' }],
    ['a product with an unknown fabric', d => { d.catalog.products[0].fabrics = ['silk'] }],
    ['a missing shipping region', d => { delete d.catalog.zones.metro }],
    ['tiers that do not start at one piece', d => { d.catalog.tiers[0].min = 2 }],
    ['an impossible offer', d => { d.offers.pct = 250 }],
    ['a product with an unknown colour', d => { d.catalog.products[0].colors = ['gold'] }],
    ['a product with no sizes', d => { d.catalog.products[0].sizes = [] }],
    ['a size that could break the page', d => { d.catalog.products[0].sizes = ['"><x>'] }],
    ['no deposit rule', d => { delete d.catalog.depositTrips }],
    ['a print method without its ask flag', d => { delete d.catalog.methods[0].ask }],
  ]

  test('accepts a good document', () => expect(readRemoteData(good(), seed)).not.toBeNull())
  test.each(cases)('%s', (_name, breakIt) => {
    const data = good()
    breakIt(data)
    expect(readRemoteData(data, seed)).toBeNull()
  })
  test('rubbish input', () => {
    for (const junk of [null, undefined, 'x', 5, {}, { catalog: {} }]) expect(readRemoteData(junk, seed)).toBeNull()
  })
  test('drops a product the site has no drawing for', () => {
    const data = good()
    data.catalog.products.push({ id: 'cape', name: 'x', base: 1, available: true, soon: false, fabrics: ['sponge'], colors: ['black'], sizes: ['L'] })
    expect(readRemoteData(data, seed).catalog.products.map((p: any) => p.id)).not.toContain('cape')
  })
})
