// The English version: no Arabic is left on the customer pages, and an order still reaches the database.
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { SITE, createBackend } from './backend'
import { browserPath, openPage, type Page } from './browser'

let page: Page
let backend: Awaited<ReturnType<typeof createBackend>>
const found = new Set<string>()

/** Arabic still on the page, outside the places that stay Arabic on purpose. */
const SCAN = `(() => {
  const AR = /[\\u0600-\\u06FF]/, out = []
  const skip = e => e.closest('[data-no-i18n], #view-admin, script, style, svg, textarea')
  const walk = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (AR.test(n.nodeValue) && n.parentElement && !skip(n.parentElement)) out.push(n.nodeValue.trim())
  }
  document.querySelectorAll('body [aria-label], body [placeholder], body [title], body [alt]').forEach(e => {
    if (e.closest('[data-no-i18n], #view-admin')) return
    for (const a of ['aria-label', 'placeholder', 'title', 'alt']) if (AR.test(e.getAttribute(a) || '')) out.push(a + ': ' + e.getAttribute(a))
  })
  return out
})()`
/** Visible blocks wider than the screen, outside the strips that scroll or slide on purpose. */
const TOO_WIDE = `[...document.querySelectorAll('main:not([hidden]) *, header *')]
  .filter(e => e.getClientRects().length && !(e instanceof SVGElement) && !e.closest('.cloth-grid, .set-chips, .rail, .rail-track, .table-wrap, .fx-list, .xmas-garland, .hero-stage, [class*="scroll"]'))
  .filter(e => { const r = e.getBoundingClientRect(); return r.width > innerWidth + 1 })
  .map(e => e.tagName.toLowerCase() + '.' + e.className + ' ' + Math.round(e.getBoundingClientRect().width))`
const pause = (ms = 150) => page.run(`new Promise(done => setTimeout(done, ${ms}))`)
const scan = async (where: string) => {
  await pause()
  for (const s of await page.run<string[]>(SCAN)) found.add(`[${where}] ${s}`)
}

describe.skipIf(!browserPath)('the store in English', { timeout: 90_000 }, () => {
  beforeAll(async () => {
    backend = await createBackend()
    page = await openPage(backend.handle)
  }, 90_000)
  afterAll(async () => { await page?.close() })

  test('the language button switches the page and the choice is remembered', async () => {
    await page.goto(`${SITE}/?xmas=off`)
    expect(await page.run('document.documentElement.dir')).toBe('rtl')
    await page.click('[data-lang-switch]')
    await page.waitFor(`document.documentElement.dir === 'ltr' && typeof store !== 'undefined'`, 'English')
    await page.run(`history.replaceState(null, '', '/?xmas=off'); location.reload()`)
    await pause(800)
    expect(await page.run('document.documentElement.lang')).toBe('en')
    expect(page.errors).toEqual([])
  })

  test('customer pages show no Arabic, and an order is stored with Arabic values', async () => {
    await page.resize(1280, 900)
    await page.goto(`${SITE}/?xmas=2026-12-10&lang=en`)
    await page.waitFor(`document.querySelector('.xmas-banner')`, 'the season')
    await scan('home')
    await page.click('[data-size-guide]')
    await scan('sizes')
    await page.click('#sheet-close')
    await page.click('#ready-grid [data-open-design]')
    await page.click('[data-rail-fit="slim"]')
    await scan('quick view')
    await page.click('#sheet-close')
    for (const id of await page.run<string[]>(`[...document.querySelectorAll('#fx-list [data-fx]')].map(b => b.dataset.fx)`)) {
      await page.click(`#fx-list [data-fx="${id}"]`)
      await scan('effects')
    }
    for (const hash of ['store', 'design']) {
      await page.run(`location.hash = '${hash}'`)
      await scan(hash)
    }
    for (const tab of ['#tab-upload', '#tab-text', '#tab-library']) {
      await page.click(tab)
      await scan('design')
    }
    await page.click('#add-btn')
    await page.waitFor('store.cart.length === 1', 'the piece in the cart')
    await scan('added')
    await page.click('#cart-btn')
    await scan('cart')
    await page.click('#to-checkout')
    await page.waitFor(`document.querySelector('#co-name')`)
    await page.click('#co-submit')
    await scan('checkout errors')
    await page.fill('#co-name', 'Test Customer')
    await page.fill('#co-phone', '01055555555')
    await page.fill('#co-gov', 'القاهرة')
    await page.fill('#co-address', '1 Test Street, Nasr City')
    await scan('checkout')
    await page.click('#co-submit')
    await page.waitFor(`document.querySelector('.receipt .oid')`, 'the receipt')
    await scan('receipt')
    expect(await page.run(`document.querySelector('.receipt .thanks').textContent`)).toContain('Thank you for choosing us')
    const saved = await backend.query<{ governorate: string }>('select * from orders')
    expect(JSON.stringify(saved)).toContain('القاهرة')
    for (const hash of ['privacy', 'shipping', 'returns', 'contact', 'account']) {
      await page.run(`location.hash = '${hash}'`)
      await scan(hash)
    }
    expect([...found]).toEqual([])
    expect(page.errors).toEqual([])
  })

  test('a phone shows English without sideways scrolling', async () => {
    await page.resize(375, 760, true)
    await page.goto(`${SITE}/?xmas=2026-12-10&lang=en`)
    for (const hash of ['home', 'store', 'design', 'shipping']) {
      await page.run(`location.hash = '${hash}'`)
      await pause(250)
      expect(await page.run('document.documentElement.scrollWidth - innerWidth'), hash).toBeLessThanOrEqual(0)
      expect(await page.run(TOO_WIDE), hash).toEqual([])
    }
  })

  // this browser asks for reduced motion, so there is no snow and no button for it
  test('there is no snow button when motion is reduced', async () => {
    await page.goto(`${SITE}/?xmas=2026-12-10&lang=ar`)
    await page.waitFor(`document.querySelector('.xmas-banner')`, 'the season')
    expect(await page.run(`document.querySelector('.xmas-snow-btn').hidden`)).toBe(true)
    expect(page.errors).toEqual([])
  })
})
