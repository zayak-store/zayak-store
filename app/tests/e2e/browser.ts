// Drives an installed Chrome or Edge over the DevTools protocol. No extra packages.
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CANDIDATES = [
  process.env.ZAYAK_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
]
export const browserPath = CANDIDATES.find((p): p is string => !!p && existsSync(p))

const START_TIMEOUT_MS = 30_000
const WAIT_TIMEOUT_MS = 10_000
const POLL_MS = 50
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export interface Reply { status: number; type?: string; body?: string | Buffer; location?: string }
export type Handler = (request: { url: URL; method: string; headers: Record<string, string>; body: string }) => Promise<Reply>

export interface Page {
  /** JavaScript errors and console.error calls since the last goto. */
  errors: string[]
  goto(url: string): Promise<void>
  run<T = any>(expression: string): Promise<T>
  waitFor(expression: string, what?: string): Promise<void>
  click(selector: string): Promise<void>
  fill(selector: string, value: string): Promise<void>
  resize(width: number, height: number, mobile?: boolean): Promise<void>
  close(): Promise<void>
}

async function debugPort(profile: string, child: ChildProcess): Promise<number> {
  const file = join(profile, 'DevToolsActivePort')
  const end = Date.now() + START_TIMEOUT_MS
  while (Date.now() < end) {
    if (existsSync(file)) {
      const port = Number(readFileSync(file, 'utf8').split('\n')[0])
      if (port) return port
    }
    if (child.exitCode !== null) throw new Error('the browser closed while starting')
    await sleep(POLL_MS)
  }
  throw new Error('the browser did not start in time')
}

/** Every request of the page goes to `handle`; nothing reaches the internet. */
export async function openPage(handle: Handler): Promise<Page> {
  const profile = mkdtempSync(join(tmpdir(), 'zayak-e2e-'))
  const child = spawn(browserPath!, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    // second lock, in case a request ever slips past the interception below
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    'about:blank',
  ], { stdio: 'ignore' })

  const port = await debugPort(profile, child)
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json() as { type: string; webSocketDebuggerUrl: string }[]
  const socket = new WebSocket(targets.find(t => t.type === 'page')!.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })

  let nextId = 0
  const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()
  const errors: string[] = []
  let loaded: () => void = () => {}
  const send = (method: string, params: object = {}) => new Promise<any>((resolve, reject) => {
    const id = ++nextId
    pending.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })

  async function intercept(event: any) {
    const { requestId, request } = event
    try {
      const reply = await handle({
        url: new URL(request.url), method: request.method, headers: request.headers, body: request.postData ?? '',
      })
      await send('Fetch.fulfillRequest', {
        requestId, responseCode: reply.status,
        responseHeaders: [
          { name: 'Content-Type', value: reply.type ?? 'application/json' },
          { name: 'Access-Control-Allow-Origin', value: '*' },
          { name: 'Access-Control-Allow-Headers', value: 'authorization, apikey, content-type, prefer' },
          { name: 'Access-Control-Allow-Methods', value: 'GET,POST,PATCH,DELETE,OPTIONS' },
          { name: 'Cache-Control', value: 'no-store' },
          ...(reply.location ? [{ name: 'Location', value: reply.location }] : []),
        ],
        body: Buffer.from(reply.body ?? '').toString('base64'),
      })
    } catch (error) {
      // a request cut short by leaving the page is not a failure of the store
      if (!String(error).includes('Invalid InterceptionId')) errors.push(`request handler failed for ${request.url}: ${error}`)
    }
  }

  socket.onmessage = message => {
    const data = JSON.parse(String(message.data))
    if (data.id) {
      const call = pending.get(data.id)
      pending.delete(data.id)
      if (data.error) call?.reject(new Error(data.error.message))
      else call?.resolve(data.result)
    } else if (data.method === 'Fetch.requestPaused') void intercept(data.params)
    else if (data.method === 'Page.loadEventFired') loaded()
    else if (data.method === 'Runtime.exceptionThrown') {
      const d = data.params.exceptionDetails
      errors.push(d.exception?.description ?? d.text)
    } else if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') {
      errors.push(data.params.args.map((a: any) => a.value ?? a.description).join(' '))
    }
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })

  const run = async <T>(expression: string): Promise<T> => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description} in: ${expression}`)
    return r.result.value as T
  }
  const waitFor = async (expression: string, what = expression) => {
    const end = Date.now() + WAIT_TIMEOUT_MS
    while (Date.now() < end) {
      if (await run<boolean>(`Boolean(${expression})`).catch(() => false)) return
      await sleep(POLL_MS)
    }
    throw new Error(`timed out waiting for: ${what}\n${errors.join('\n')}`)
  }
  const element = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`
  const navigate = async (url: string) => {
    const arrive = new Promise<void>(resolve => { loaded = resolve })
    await send('Page.navigate', { url })
    await arrive
  }

  return {
    errors, run, waitFor,
    async goto(url) {
      await navigate('about:blank')
      await send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'all' })
      errors.length = 0
      await navigate(url)
    },
    async click(selector) {
      await waitFor(element(selector), selector)
      await run(`${element(selector)}.click()`)
    },
    async fill(selector, value) {
      await waitFor(element(selector), selector)
      await run(`(() => { const el = ${element(selector)}; el.focus(); el.value = ${JSON.stringify(value)};
        el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })) })()`)
    },
    async resize(width, height, mobile = false) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile })
    },
    async close() {
      const gone = new Promise(resolve => child.once('exit', resolve))
      await send('Browser.close').catch(() => child.kill())
      await Promise.race([gone, sleep(5000)])
      socket.close()
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) }
      catch { /* the profile is in the temp folder; the system cleans it */ }
    },
  }
}
