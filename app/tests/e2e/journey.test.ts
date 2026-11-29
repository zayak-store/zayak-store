// What a customer and the owner do on the site, in a real browser.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { ADMIN, SITE, createBackend } from './backend'
import { browserPath, openPage, type Page } from './browser'

if (!browserPath) console.warn('No Chrome or Edge found: browser tests are skipped. Set ZAYAK_BROWSER to its path.')

let page: Page
let backend: Awaited<ReturnType<typeof createBackend>>
let phones = 0
const nextPhone = () => `010${String(20000000 + ++phones)}`
const TEE_PRICE = 275 // differs from the price shipped in pure.js, so it proves the database answered

const text = (selector: string) => page.run<string>(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`)
const visible = (selector: string) => page.run<boolean>(
  `(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' })()`)
const orders = () => backend.query<any>(
  `select o.*, (select jsonb_agg(to_jsonb(i)) from order_items i where i.order_id = o.id) items from orders o order by order_no`)

async function open(hash = '', query = '?xmas=off') {
  await page.goto(`${SITE}/${query}${hash}`)
  await page.waitFor(`P('tee').base === ${TEE_PRICE}`, 'the catalog from the database')
}
async function addFromDesigner() {
  const before = await page.run<number>('store.cart.length')
  await page.click('#add-btn')
  await page.waitFor(`store.cart.length === ${before + 1}`, 'the piece to reach the cart')
}
async function toCheckout() {
  await page.click('#cart-btn')
  await page.click('#to-checkout')
  await page.waitFor(`document.querySelector('#co-name')`)
}
async function fillCheckout(name = 'عميل تجربة') {
  const phone = nextPhone()
  await page.fill('#co-name', name)
  await page.fill('#co-phone', phone)
  await page.fill('#co-gov', 'القاهرة')
  await page.fill('#co-address', 'عنوان تجربة طويل، عمارة 1')
  return phone
}
async function confirmOrder() {
  await page.click('#co-submit')
  await page.waitFor(`document.querySelector('.receipt .oid')`, 'the receipt')
  return text('.receipt .oid')
}
const upload = () => page.run(`(async () => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 40, height: 40 })
  canvas.getContext('2d').fillRect(5, 5, 30, 30)
  const blob = await new Promise(done => canvas.toBlob(done, 'image/png'))
  const files = new DataTransfer(); files.items.add(new File([blob], 'art.png', { type: 'image/png' }))
  const input = document.querySelector('#up-file'); input.files = files.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
})()`)
async function signInAdmin(password = ADMIN.password) {
  await page.fill('#al-email', ADMIN.email)
  await page.fill('#al-pass', password)
  await page.click('#al-submit')
}

describe.skipIf(!browserPath)('the store in a browser', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    backend = await createBackend()
    await backend.query(`update products set price = $1 where slug = 'tee'`, [TEE_PRICE])
    page = await openPage(backend.handle)
  }, 90_000)
  afterAll(async () => { await page?.close() })
  beforeEach(async () => {
    await backend.query('delete from orders; ')
    await backend.query(`delete from storage.objects`)
    await page.resize(1280, 900)
  })

  test('the home page shows database prices without errors', async () => {
    await open()
    expect(await text('#cat-grid [data-cat="tee"] .price')).toContain(String(TEE_PRICE))
    expect(await page.run('document.querySelectorAll("#ready-grid .ready-card").length')).toBeGreaterThan(3)
    expect(page.errors).toEqual([])
  })

  test('a ready design is ordered with cash on delivery', async () => {
    await open()
    await page.click('[data-order-design="equal"]')
    await page.waitFor(`currentView === 'design'`)
    await addFromDesigner()
    await toCheckout()
    expect(await page.run('document.querySelector("#co-pay-cod").checked')).toBe(true)
    await fillCheckout()
    const shown = await text('#co-totals .sum .num')
    const number = await confirmOrder()
    const [order] = await orders()
    expect(number).toBe('ZK-' + order.order_no)
    expect(shown).toBe(order.total.toLocaleString('en-US') + ' ج.م')
    expect(order).toMatchObject({ payment: 'cod', deposit_due: 0, source: 'web', shipping: 50 })
    expect(order.items[0].design).toEqual({ kind: 'library', id: 'equal' })
    expect(await page.run('store.cart.length')).toBe(0)
    expect(await page.run('decodeURIComponent(document.querySelector("#drawer-foot a").href)')).toContain(number)
    expect(page.errors).toEqual([])
  })

  test('an uploaded picture is stored privately and needs a deposit', async () => {
    await open('#design')
    await page.click('#tab-upload')
    await upload()
    await page.waitFor(`dz.design.kind === 'upload'`)
    await addFromDesigner()
    const files = await backend.query<{ name: string }>(`select name from storage.objects where bucket_id = 'designs'`)
    expect(files).toHaveLength(1)
    await toCheckout()
    expect(await page.run('document.querySelector("#co-pay-cod").disabled')).toBe(true)
    await fillCheckout()
    await confirmOrder()
    const [order] = await orders()
    expect(order.payment).toBe('deposit')
    expect(order.deposit_due).toBe(Math.ceil(order.total / 2))
    expect(order.items[0].design).toEqual({ kind: 'upload', file: files[0].name })
    expect(page.errors).toEqual([])
  })

  test('when uploads are capped the customer is sent to WhatsApp', async () => {
    await backend.query(`insert into storage.objects (bucket_id, name) select 'designs', 'old/' || n from generate_series(1, 100) n`)
    await open('#design')
    await page.click('#tab-upload')
    await upload()
    await page.waitFor(`dz.design.kind === 'upload'`)
    await page.click('#add-btn')
    await page.waitFor(`document.querySelector('#dz-warn a')`, 'the WhatsApp way out')
    expect(await text('#dz-warn')).toContain('واقف مؤقتًا')
    expect(await page.run('document.querySelector("#dz-warn a").href')).toContain('wa.me/')
    expect(await page.run('store.cart.length')).toBe(0)
    expect(await backend.query(`select count(*)::int n from storage.objects`)).toEqual([{ n: 100 }])
  })

  test('typed text on a hoodie with a coupon is priced the same by page and database', async () => {
    await open('#design')
    await page.click('#dzp-hoodie')
    await page.click('#tab-text')
    await page.fill('#txt-input', 'فريق زيك')
    await page.fill('#dz-qty', '6')
    await addFromDesigner()
    await page.click('#cart-btn')
    await page.fill('#coupon-input', 'zayak10')
    await page.run('document.querySelector("#coupon-form").requestSubmit()')
    await page.waitFor(`store.couponCode === 'ZAYAK10'`)
    await page.click('#to-checkout')
    await fillCheckout()
    await confirmOrder()
    const [order] = await orders()
    expect(order.coupon_code).toBe('ZAYAK10')
    expect(order.discount).toBeGreaterThan(0)
    expect(order.items[0]).toMatchObject({ qty: 6, design: { kind: 'text', text: 'فريق زيك' } })
    expect(page.errors).toEqual([])
  })

  test('a seasonal design can be ordered during the season', async () => {
    await open('', '?xmas=2026-12-25')
    expect(await visible('.xmas-banner')).toBe(true)
    await page.click('[data-order-design="xmashat"]')
    await addFromDesigner()
    await toCheckout()
    await fillCheckout()
    await confirmOrder()
    expect((await orders())[0].items[0].design).toEqual({ kind: 'library', id: 'xmashat' })
    expect(page.errors).toEqual([])
  })

  test('an incomplete form sends nothing', async () => {
    await open('#design')
    await addFromDesigner()
    await toCheckout()
    backend.log.length = 0
    await page.click('#co-submit')
    for (const field of ['name', 'phone', 'gov', 'address']) expect(await text(`#co-${field}-err`), field).not.toBe('')
    expect(backend.log.filter(l => l.includes('place_order'))).toEqual([])
  })

  test('a price changed during checkout is shown before it is charged', async () => {
    await open('#design')
    await addFromDesigner()
    await toCheckout()
    await fillCheckout()
    const before = await text('#co-totals .sum .num')
    await backend.query(`update shipping_regions set fee = 60 where id = 'metro'`)
    try {
      await page.click('#co-submit')
      await page.waitFor(`document.querySelector('#co-form-err').textContent.includes('السعر اتغيّر')`)
      expect(await orders()).toHaveLength(0)
      await page.waitFor(`document.querySelector('#co-totals .sum .num').textContent !== ${JSON.stringify(before)}`)
      await confirmOrder()
      expect((await orders())[0].shipping).toBe(60)
    } finally {
      await backend.query(`update shipping_regions set fee = 50 where id = 'metro'`)
    }
  })

  test('the AI tab is hidden and the arrow keys skip it', async () => {
    await open('#design')
    expect(await visible('#tab-ai')).toBe(false)
    await page.click('#tab-text')
    await page.run(`document.querySelector('#tab-text').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))`)
    expect(await page.run('dz.tab')).toBe('upload')
  })

  test('asking about a piece opens WhatsApp with the choices', async () => {
    await open('#design')
    await page.click('#dzs-XL')
    const href = await page.run<string>('decodeURIComponent(document.querySelector("#dz-ask").href)')
    expect(href).toMatch(/^https:\/\/wa\.me\/\d+\?text=/)
    expect(href).toContain('مقاس XL')
    expect(href).toContain('تيشرت')
  })

  test.each([['privacy', 'الخصوصية'], ['shipping', 'الشحن والدفع'], ['returns', 'الاستبدال والاسترجاع'], ['contact', 'تواصل معانا']])(
    'the %s page opens from its link', async (name, title) => {
      await open()
      await page.click(`.footer a[href="#${name}"]`)
      await page.waitFor(`currentView === 'info'`)
      expect(await text('#view-info h1')).toBe(title)
      expect(await visible('#view-home')).toBe(false)
      expect(page.errors).toEqual([])
    })

  test('the shipping page lists every governorate with the database fee', async () => {
    await backend.query(`update shipping_regions set fee = 133 where id = 'frontier'`)
    try {
      await open('#shipping')
      await page.waitFor(`document.querySelector('#view-info').textContent.includes('133')`)
      const shown = await text('#view-info table')
      for (const governorate of await page.run<string[]>('GOVERNORATES.map(g => g[0])')) expect(shown).toContain(governorate)
    } finally {
      await backend.query(`update shipping_regions set fee = 110 where id = 'frontier'`)
    }
  })

  test('reading a policy from checkout keeps the cart and what was typed', async () => {
    await open('#design')
    await addFromDesigner()
    await toCheckout()
    await page.fill('#co-name', 'اسم متكتوب')
    await page.click('.agree a[href="#returns"]')
    await page.waitFor(`currentView === 'info' && !drawerIsOpen()`)
    await page.click('#cart-btn')
    await page.waitFor(`document.querySelector('#co-name')`)
    expect(await page.run('document.querySelector("#co-name").value')).toBe('اسم متكتوب')
  })

  describe('on a 360px phone', () => {
    const overflow = () => page.run<number>('document.documentElement.scrollWidth - window.innerWidth')

    test.each(['', '#design', '#shipping', '#privacy', '#admin'])('page "%s" fits the screen', async hash => {
      await page.resize(360, 740, true)
      await open(hash)
      expect(await overflow()).toBeLessThanOrEqual(0)
    })

    test('the shipping fees are readable without scrolling sideways', async () => {
      await page.resize(360, 740, true)
      await open('#shipping')
      expect(await page.run(`(() => { const t = document.querySelector('#view-info .table-wrap'); return t.scrollWidth - t.clientWidth })()`)).toBeLessThanOrEqual(0)
    })

    test('the checkout drawer fits the screen', async () => {
      await page.resize(360, 740, true)
      await open('#design')
      await addFromDesigner()
      await toCheckout()
      await page.run(`document.querySelector('.agree').scrollIntoView({ block: 'center' })`)
      await page.waitFor(`(() => { const r = document.querySelector('#drawer').getBoundingClientRect(); return Math.round(r.left) === 0 && Math.round(r.width) === 360 })()`, 'the drawer to fill the screen')
      expect(await page.run(`(() => { const b = document.querySelector('#drawer-body'); return b.scrollWidth - b.clientWidth })()`)).toBeLessThanOrEqual(0)
    })

    test('the bottom bar moves between pages and opens the cart', async () => {
      await page.resize(360, 740, true)
      await open()
      expect(await visible('.tabbar')).toBe(true)
      await page.click('.tabbar [data-open-cart]')
      await page.waitFor('drawerIsOpen()')
      await page.click('#drawer-close')
      await page.click('.tabbar a[href="#design"]')
      await page.waitFor(`currentView === 'design'`)
      expect(await visible('.tabbar')).toBe(false)
    })

    test('the garment stays in view while choosing, and an order can be completed', async () => {
      await page.resize(360, 740, true)
      await open('#design')
      await page.run(`document.querySelector('#opt-print').scrollIntoView({ block: 'center', behavior: 'instant' })`)
      const box = await page.run<{ top: number; bottom: number }>(
        `(() => { const r = document.querySelector('#dz-stage').getBoundingClientRect(); return { top: r.top, bottom: r.bottom } })()`)
      expect(box.top).toBeGreaterThanOrEqual(0)
      expect(box.bottom).toBeLessThan(740 * 0.75)
      await addFromDesigner()
      await toCheckout()
      await fillCheckout()
      await confirmOrder()
      expect(await orders()).toHaveLength(1)
      expect(page.errors).toEqual([])
    })
  })

  describe('the admin', () => {
    test('a wrong password stays out', async () => {
      await open('#admin')
      await signInAdmin('wrong')
      await page.waitFor(`document.querySelector('#al-err').textContent.includes('غلط')`)
      expect(await visible('#admin-body')).toBe(false)
    })

    test('a saved price reaches the database and the storefront', async () => {
      await open('#admin')
      await signInAdmin()
      await page.waitFor(`document.querySelector('#ad-pb-oversize')`)
      await page.fill('#ad-pb-oversize', '345')
      await page.waitFor(`P('oversize').base === 345`)
      expect(await backend.query(`select price from products where slug = 'oversize'`)).toEqual([{ price: 345 }])
      expect(page.errors).toEqual([])
    })

    test('a coupon is added and deleted', async () => {
      await open('#admin')
      await signInAdmin()
      await page.click('#at-coupons')
      await page.waitFor(`document.querySelector('[data-cp-del="ZAYAK10"]')`)
      await page.fill('#cp-code', 'E2E15')
      await page.fill('#cp-value', '15')
      await page.fill('#cp-end', '2027-06-30')
      await page.run(`document.querySelector('#cp-form').requestSubmit()`)
      await page.waitFor(`document.querySelector('[data-cp-del="E2E15"]')`)
      await page.click('[data-cp-del="E2E15"]')
      await page.click('#confirm-yes')
      await page.waitFor(`!document.querySelector('[data-cp-del="E2E15"]')`)
      expect(await backend.query(`select 1 from coupons where code = 'E2E15'`)).toEqual([])
    })

    test('hostile text in an order is shown as text, and its status can change', async () => {
      const attack = '<img src=x onerror=window.pwned=1>'
      await open('#design')
      await page.click('#tab-text')
      await page.fill('#txt-input', '"><svg onload=pwn()>')
      await addFromDesigner()
      await toCheckout()
      await fillCheckout(attack)
      await page.fill('#co-notes', attack)
      await page.fill('#co-address', attack + ' شارع')
      await confirmOrder()
      await open('#admin')
      await signInAdmin()
      await page.click('#at-orders')
      await page.waitFor(`document.querySelector('.order-card')`)
      expect(await text('.order-card')).toContain(attack)
      expect(await page.run('window.pwned === undefined && !document.querySelector(".order-card img, .order-card [onload]")')).toBe(true)
      await page.fill('.order-card select', 'confirmed')
      await page.waitFor(`document.querySelector('.status-pill.confirmed')`)
      expect((await orders())[0].status).toBe('confirmed')
      expect(page.errors).toEqual([])
    })

    test('a manual order is recorded and signing out empties the page', async () => {
      await open('#admin')
      await signInAdmin()
      await page.click('#at-orders')
      await page.fill('#mo-name', 'عميل تليفون')
      await page.fill('#mo-phone', nextPhone())
      await page.run(`document.querySelector('#mo-form').requestSubmit()`)
      await page.waitFor(`document.querySelector('.order-card')`)
      expect((await orders())[0]).toMatchObject({ source: 'manual', payment: 'agreed' })
      await page.click('#logout-btn')
      await page.waitFor(`document.querySelector('#al-email')`)
      expect(await text('#ap-orders')).toBe('')
    })
  })
})
