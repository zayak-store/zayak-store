// A stand-in for Supabase: the site's files from disk, and its API answered by an
// in-process database built from the real migrations.
import type { PGlite } from '@electric-sql/pglite'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { createDb, roles } from '../helpers'
import type { Handler, Reply } from './browser'

export const SITE = 'http://127.0.0.1:4599'
export const ADMIN = { email: 'owner@zayak.test', password: 'local-test-only' }
const API_HOST = 'ymhsfvgdbypzuboegitg.supabase.co'
const ADMIN_TOKEN = 'test-admin-token'
const CUSTOMER_TOKEN = 'test-customer-token'
export const CUSTOMER = { id: '00000000-0000-4000-8000-00000000000a', email: 'sara@zayak.test', name: 'سارة تجربة' }
const MIGRATIONS = ['0001_init.sql', '0002_storage.sql', '0003_seed.sql', '0004_grants.sql',
  '0005_storefront_catalog.sql', '0006_admin_coupons.sql', '0007_orders.sql', '0008_upload_limit.sql', '0009_customer_orders.sql', '0011_real_catalog.sql', '0012_owner_prices.sql', '0013_deposit_print.sql', '0016_sleeve_position.sql']
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp',
}
const ADMIN_TABLES: Record<string, string> = { products: 'slug', fabrics: 'id', print_methods: 'id', offers: 'id', coupons: 'code' }
const IDENTIFIER = /^[a-z_]+$/

const json = (value: unknown, status = 200): Reply => ({ status, body: JSON.stringify(value) })

export async function createBackend() {
  const db: PGlite = await createDb(MIGRATIONS)
  const as = roles(() => db)
  const log: string[] = []
  await db.query('insert into auth.users (id) values ($1)', [CUSTOMER.id])
  /** What Supabase reports about Google sign-in; tests switch it. */
  const auth = { google: true }
  let challenge = ''

  async function api(method: string, url: URL, token: string, body: string): Promise<Reply> {
    const admin = token === ADMIN_TOKEN, customer = token === CUSTOMER_TOKEN
    const who = admin ? as.admin : customer ? as.customer(CUSTOMER.id) : as.anon
    const path = url.pathname
    const input = body && body.startsWith('{') ? JSON.parse(body) : {}
    const one = async (sql: string, values: unknown[]) =>
      json((await who(() => db.query<{ r: unknown }>(sql, values))).rows[0]?.r ?? null)

    if (path === '/rest/v1/rpc/public_catalog') return one('select public_catalog() r', [])
    if (path === '/rest/v1/rpc/coupon_info') return one('select coupon_info($1) r', [input.p_code])
    if (path === '/rest/v1/rpc/place_order') return one('select place_order($1::jsonb) r', [JSON.stringify(input.payload)])
    if (path === '/rest/v1/rpc/set_order_status') {
      return one('select set_order_status($1, $2::order_status) r', [input.p_order, input.p_status])
    }
    if (path.startsWith('/storage/v1/object/sign/designs')) {
      return json((input.paths as string[]).map(p => ({ path: p, signedURL: '/object/sign/designs/' + p })))
    }
    if (path.startsWith('/storage/v1/object/designs/')) {
      const name = path.slice('/storage/v1/object/designs/'.length)
      await who(() => db.query(`insert into storage.objects (bucket_id, name) values ('designs', $1)`, [name]))
      return json({ Key: 'designs/' + name })
    }
    if (path === '/auth/v1/settings') return json({ external: { google: auth.google } })
    if (path === '/auth/v1/authorize') {
      challenge = url.searchParams.get('code_challenge') ?? ''
      return { status: 302, location: url.searchParams.get('redirect_to') + '?code=one-time-code' }
    }
    if (path === '/auth/v1/token' && url.searchParams.get('grant_type') === 'pkce') {
      // as Supabase does: the verifier must hash to the challenge sent with the sign-in
      const proof = createHash('sha256').update(String(input.code_verifier)).digest('base64url')
      if (input.auth_code !== 'one-time-code' || proof !== challenge) return json({ msg: 'invalid grant' }, 400)
      return json({ access_token: CUSTOMER_TOKEN, refresh_token: 'r', expires_in: 3600,
        user: { id: CUSTOMER.id, email: CUSTOMER.email, user_metadata: { full_name: CUSTOMER.name } } })
    }
    if (path === '/auth/v1/token') {
      if (input.email !== ADMIN.email || input.password !== ADMIN.password) return json({ msg: 'Invalid login credentials' }, 400)
      return json({ access_token: ADMIN_TOKEN, refresh_token: 'r', expires_in: 3600, user: { email: ADMIN.email, app_metadata: { role: 'admin' } } })
    }
    if (path === '/auth/v1/logout') return { status: 204 }
    if (path === '/rest/v1/orders' && method === 'GET') {
      const mine = url.searchParams.get('user_id')?.replace('eq.', '') ?? null
      return json((await who(() => db.query(
        `select o.*, coalesce((select jsonb_agg(to_jsonb(i)) from order_items i where i.order_id = o.id), '[]') order_items
           from orders o where $1::uuid is null or o.user_id = $1::uuid order by o.created_at desc limit 200`, [mine]))).rows)
    }

    const table = path.replace('/rest/v1/', '')
    const key = ADMIN_TABLES[table]
    if (!key) return json({ message: 'not found: ' + path }, 404)
    if (method === 'GET') return json((await who(() => db.query(
      `select *, starts_on::text starts_on, ends_on::text ends_on from coupons order by code`))).rows)
    if (method === 'POST') {
      const cols = Object.keys(input).filter(c => IDENTIFIER.test(c))
      return json((await who(() => db.query(
        `insert into ${table} (${cols}) values (${cols.map((_, i) => '$' + (i + 1))}) returning *`, cols.map(c => input[c])))).rows, 201)
    }
    const filter = [...url.searchParams].find(([, v]) => v.startsWith('eq.'))
    if (!filter || !IDENTIFIER.test(filter[0])) return json({ message: 'a write needs a filter' }, 400)
    const where = [filter[1].slice(3)]
    if (method === 'DELETE') {
      return json((await who(() => db.query(`delete from ${table} where ${filter[0]} = $1 returning *`, where))).rows)
    }
    const cols = Object.keys(input).filter(c => IDENTIFIER.test(c))
    return json((await who(() => db.query(
      `update ${table} set ${cols.map((c, i) => `${c} = $${i + 2}`)} where ${filter[0]} = $1 returning *`,
      [...where, ...cols.map(c => input[c])]))).rows)
  }

  // one database connection, and the role is set on it: answer one request at a time
  let queue: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task)
    queue = result.catch(() => {})
    return result
  }

  const handle: Handler = async ({ url, method, headers, body }) => {
    if (url.origin === SITE) {
      const file = url.pathname === '/' ? '/index.html' : url.pathname
      try { return { status: 200, type: TYPES[extname(file)] ?? 'application/octet-stream', body: await readFile(new URL('../../..' + file, import.meta.url)) } }
      catch { return { status: 404, type: 'text/plain', body: 'not found' } }
    }
    if (url.host !== API_HOST) return { status: 404, type: 'text/plain', body: '' } // fonts and CDN: the page must cope without them
    if (method === 'OPTIONS') return { status: 204 }
    log.push(`${method} ${url.pathname}`)
    const token = Object.entries(headers).find(([k]) => k.toLowerCase() === 'authorization')?.[1]
    return inTurn(async () => {
      try { return await api(method, url, token?.replace('Bearer ', '') ?? '', body) }
      catch (error) {
        const e = error as { message: string; code?: string }
        return json({ message: e.message, code: e.code }, 400)
      }
    })
  }

  return {
    db, handle, log, auth,
    query: <T = any>(sql: string, values: unknown[] = []) => inTurn(async () => (await db.query<T>(sql, values)).rows),
  }
}
