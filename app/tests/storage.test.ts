// Who may add, read and delete customer design files, and how many may be added.
import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { createDb, roles } from './helpers'

let db: PGlite
const { anon, admin, user } = roles(() => db)

const HOURLY_LIMIT = 30
const DAILY_LIMIT = 100
const path = (n: number) => `uploads/00000000-0000-4000-8000-${String(n).padStart(12, '0')}.png`
const insert = (name: string, bucket = 'designs') =>
  db.query('insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, name])
/** Files that arrived earlier, written past the policies. */
const seed = (count: number, age: string) => db.query(
  `insert into storage.objects (bucket_id, name, created_at)
   select 'designs', 'old/' || n, now() - $2::interval from generate_series(1, $1::int) n`, [count, age])

beforeAll(async () => {
  db = await createDb(['0001_init.sql', '0002_storage.sql', '0008_upload_limit.sql'])
}, 60_000)
beforeEach(async () => { await db.exec('delete from storage.objects') })

describe('design files', () => {
  test('a visitor and a signed-in customer can add one', async () => {
    await anon(() => insert(path(1)))
    await user(() => insert(path(2)))
    expect((await db.query('select 1 from storage.objects')).rows).toHaveLength(2)
  })

  test.each([
    ['another folder', 'other/00000000-0000-4000-8000-000000000001.png'],
    ['another file type', path(1).replace('.png', '.svg')],
    ['a chosen name', 'uploads/my-file.png'],
  ])('a visitor cannot add %s', async (_name, name) => {
    await expect(anon(() => insert(name))).rejects.toThrow('row-level security')
  })

  test('a visitor cannot write to the product photos', async () => {
    await expect(anon(() => insert(path(1), 'catalog'))).rejects.toThrow('row-level security')
  })

  test('only the admin reads or deletes them', async () => {
    await insert(path(1))
    for (const who of [anon, user]) {
      expect((await who(() => db.query('select * from storage.objects'))).rows).toHaveLength(0)
      expect((await who(() => db.query('delete from storage.objects returning 1'))).rows).toHaveLength(0)
    }
    expect((await admin(() => db.query('select * from storage.objects'))).rows).toHaveLength(1)
    expect((await admin(() => db.query('delete from storage.objects returning 1'))).rows).toHaveLength(1)
  })

  test('uploads stop at the hourly limit', async () => {
    await seed(HOURLY_LIMIT - 1, '10 minutes')
    await anon(() => insert(path(1)))
    await expect(anon(() => insert(path(2)))).rejects.toThrow('row-level security')
  })

  test('uploads stop at the daily limit and start again the next day', async () => {
    await seed(DAILY_LIMIT, '5 hours')
    await expect(anon(() => insert(path(1)))).rejects.toThrow('row-level security')
    await db.exec(`update storage.objects set created_at = now() - interval '25 hours'`)
    await anon(() => insert(path(1)))
  })

  test('the admin is not limited', async () => {
    await seed(DAILY_LIMIT, '10 minutes')
    await admin(() => insert(path(1)))
  })
})
