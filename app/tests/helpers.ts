// An in-process Postgres that behaves like Supabase for roles, JWT claims and default grants.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

/** Evaluates browser scripts in one shared scope, as the page does, and returns the named globals. */
export function loadScripts(files: string[], names: string[]): any {
  const sandbox = createContext({})
  const source = files.map(f => read(`../../js/${f}`)).join('\n')
  runInContext(`${source}\nglobalThis.api = { ${names.join(', ')} }`, sandbox)
  return (sandbox as any).api
}

/** Copies values out of the vm realm so deep equality compares data only. */
export const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value))

export async function createDb(migrations: string[]): Promise<PGlite> {
  const db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
    create table auth.users (id uuid primary key);
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text, created_at timestamptz not null default now());
    alter table storage.objects enable row level security;
    grant usage on schema auth, public, storage to anon, authenticated;
    grant select, insert, update, delete on storage.objects to anon, authenticated;
    alter default privileges in schema public revoke execute on functions from public;
  `)
  for (const file of migrations) await db.exec(read(`../supabase/migrations/${file}`))
  return db
}

export function roles(db: () => PGlite) {
  const asRole = async <T>(role: 'anon' | 'authenticated', claims: object, run: () => Promise<T>) => {
    await db().query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)])
    await db().exec(`set role ${role}`)
    try { return await run() } finally {
      await db().exec(`reset role; select set_config('request.jwt.claims', '', false)`)
    }
  }
  return {
    /** A signed-in customer, identified as Supabase does it: by the token's subject. */
    customer: (id: string) => <T>(run: () => Promise<T>) => asRole('authenticated', { sub: id }, run),
    anon: <T>(run: () => Promise<T>) => asRole('anon', {}, run),
    admin: <T>(run: () => Promise<T>) => asRole('authenticated', { app_metadata: { role: 'admin' } }, run),
    // user_metadata is writable by the user, so it must grant nothing
    user: <T>(run: () => Promise<T>) => asRole('authenticated', { user_metadata: { role: 'admin' } }, run),
  }
}
