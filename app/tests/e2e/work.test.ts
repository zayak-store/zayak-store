import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { createBackend, SITE } from './backend'
import { browserPath, openPage } from './browser'

let backend: Awaited<ReturnType<typeof createBackend>>
let page: Awaited<ReturnType<typeof openPage>>

describe.skipIf(!browserPath)('real work on the home page', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    backend = await createBackend()
    page = await openPage(backend.handle)
    await page.goto(`${SITE}/?xmas=off&lang=ar`)
  }, 90_000)
  afterAll(async () => { await page?.close() })

  test('every piece has its photo and a WhatsApp link that names it', async () => {
    const links = await page.run<string[]>(`[...document.querySelectorAll('#work-grid .work-ask')].map(a => decodeURIComponent(a.href))`)
    const names = await page.run<string[]>('WORK_PIECES.map(p => p.name)')
    expect(links.length).toBe(names.length)
    links.forEach((href, i) => {
      expect(href).toMatch(/^https:\/\/wa\.me\/\d+\?text=/)
      expect(href).toContain(names[i])
    })
    const statuses = await page.run<number[]>(`Promise.all([...document.querySelectorAll('#work-grid img, #work-video, .team-proof img')]
      .flatMap(e => [e.getAttribute('src'), e.getAttribute('poster'), ...(e.srcset || '').split(',').map(s => s.trim().split(' ')[0])].filter(Boolean))
      .map(u => fetch(u).then(r => r.status)))`)
    expect(statuses.length).toBeGreaterThan(15)
    expect(statuses.every(s => s === 200)).toBe(true)
  })

  test('the pieces are not repeated after the catalog is drawn again', async () => {
    await page.run('redrawWithNewCatalog()')
    expect(await page.run('document.querySelectorAll("#work-grid li").length')).toBe(6)
  })

  // this browser asks for reduced motion
  test('the clip does not start by itself when motion is reduced', async () => {
    await page.run(`document.querySelector('#work-video').scrollIntoView({ block: 'center' })`)
    await page.run('new Promise(done => setTimeout(done, 400))')
    expect(await page.run(`document.querySelector('#work-video').paused`)).toBe(true)
    expect(page.errors).toEqual([])
  })
})
