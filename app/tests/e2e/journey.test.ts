// What a customer and the owner do on the site, in a real browser.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { ADMIN, CUSTOMER, SITE, createBackend } from './backend'
import { browserPath, openPage, type Page } from './browser'

if (!browserPath) console.warn('No Chrome or Edge found: browser tests are skipped. Set ZAYAK_BROWSER to its path.')

let page: Page
let backend: Awaited<ReturnType<typeof createBackend>>
let phones = 0
const nextPhone = () => `010${String(20000000 + ++phones)}`
const HOODIE_PRICE = 690 // differs from the price shipped in pure.js, so it proves the database answered

const text = (selector: string) => page.run<string>(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`)
const visible = (selector: string) => page.run<boolean>(
  `(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' })()`)
const orders = () => backend.query<any>(
  `select o.*, (select jsonb_agg(to_jsonb(i)) from order_items i where i.order_id = o.id) items from orders o order by order_no`)

async function open(hash = '', query = '?xmas=off') {
  await page.goto(`${SITE}/${query}${hash}`)
  await page.waitFor(`P('hoodie').base === ${HOODIE_PRICE}`, 'the catalog from the database')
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
    await backend.query(`update products set price = $1 where slug = 'hoodie'`, [HOODIE_PRICE])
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
    expect(await text('#cat-grid [data-cat="hoodie"] .price')).toContain(String(HOODIE_PRICE + 90)) // the least it can be ordered for: the piece and one A4 print
    expect(await page.run('document.querySelectorAll("#ready-grid .ready-card").length')).toBeGreaterThan(3)
    expect(page.errors).toEqual([])
  })

  test('a ready design is ordered with cash on delivery', async () => {
    await open('#store')
    await page.click('[data-open-design="equal"]')
    await page.click('[data-rail-edit]')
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
    expect(order).toMatchObject({ payment: 'cod', deposit_due: 0, source: 'web', shipping: 80 })
    expect(order.items[0].design).toEqual({ kind: 'library', id: 'equal' })
    expect(await page.run('store.cart.length')).toBe(0)
    expect(await page.run('decodeURIComponent(document.querySelector("#drawer-foot a").href)')).toContain(number)
    expect(page.errors).toEqual([])
  })

  test('the menu opens the store, where a design opens, takes a size and is ordered', async () => {
    await open()
    await page.click('.nav a[href="#store"]')
    await page.waitFor(`currentView === 'store' && document.querySelector('#store-grid .ready-card')`)
    await page.click('[data-set="youth"]')
    expect(await page.run('[...document.querySelectorAll("#store-grid .ready-card")].every(c => libById(c.dataset.design).set === "youth")')).toBe(true)
    await page.click('#store-grid [data-design="coffee"] [data-dot="olive"]')
    await page.click('#store-grid [data-open-design="coffee"]')
    await page.click('#sheet-body [data-rail-size="XL"]')
    await page.click('#sheet-body [data-rail-add]')
    await page.waitFor('store.cart.length === 1')
    await toCheckout()
    await fillCheckout()
    await confirmOrder()
    expect((await orders())[0].items[0]).toMatchObject({
      size: 'XL', config: { productId: 'hoodie', colorId: 'olive' }, design: { kind: 'library', id: 'coffee' },
    })
    expect(page.errors).toEqual([])
  })

  test('the store switches the piece and offers the ready-made clothes on WhatsApp', async () => {
    await open('#store')
    await page.click('#view-store [data-piece="slim"]')
    await page.click('#store-grid [data-open-design="rayek"]')
    await page.click('#sheet-body [data-rail-add]')
    expect(await page.run('store.cart[0].config.productId')).toBe('slim')
    const links = await page.run<string[]>('[...document.querySelectorAll(".clothes-card a")].map(a => decodeURIComponent(a.href))')
    expect(links).toHaveLength(3)
    expect(links[0]).toContain('الجاهز')
  })

  test('the quick view offers only the colours and sizes each fit comes in', async () => {
    await open()
    await page.click('#ready-grid [data-open-design="ar01"]')
    const offered = () => page.run<{ colors: string[]; sizes: string[] }>(`({
      colors: [...document.querySelectorAll('#sheet-body [data-rail-tint]')].map(b => b.dataset.railTint),
      sizes: [...document.querySelectorAll('#sheet-body [data-rail-size]')].map(b => b.dataset.railSize) })`)
    const own = (id: string) => page.run<unknown>(`({ colors: P('${id}').colors, sizes: P('${id}').sizes })`)
    expect(await offered()).toEqual(await own('hoodie'))
    await page.click('#sheet-body [data-rail-size="M"]')
    await page.click('#sheet-body [data-rail-fit="slim"]')
    expect(await offered()).toEqual(await own('slim'))
    // the size guide opens over the piece and leads back to it
    await page.click('[data-rail-guide]')
    await page.click('#sheet-body [data-sg="hoodie"]')
    await page.click('[data-rail-back]')
    expect(await page.run('railPick.productId')).toBe('slim')
    expect(await visible('#sheet-body [data-rail-add]')).toBe(true)
    // slim has no M: the choice moves to a size that exists
    expect(await page.run(`P('slim').sizes.includes(railPick.size)`)).toBe(true)
    expect(page.errors).toEqual([])
  })

  test('only print types we do, or price per design, are offered', async () => {
    await open('#design')
    const offered = await page.run<string[]>(`[...document.querySelectorAll('[name="dz-method"]')].map(i => i.value)`)
    expect(offered).toEqual(await page.run('cat().methods.filter(m => m.available || m.ask).map(m => m.id)'))
    expect(offered).toContain('dtf')
  })

  test('the 3D library is fetched only when the designer opens', async () => {
    await open()
    const fetched = () => page.run<boolean>(`performance.getEntriesByType('resource').some(r => r.name.includes('three.min'))`)
    expect(await fetched()).toBe(false)
    await page.run(`location.hash = 'design'`)
    await page.waitFor(`performance.getEntriesByType('resource').some(r => r.name.includes('three.min'))`, 'the 3D library')
  })

  test('while the 3D loads the designer shows a picture of the same hoodie, never a drawing', async () => {
    await open()
    await page.run(`(() => { const load = loadHoodieModel; loadHoodieModel = () => new Promise(done => { window.letIn = () => done(load()) }); location.hash = 'design' })()`)
    await page.waitFor(`window.letIn && document.querySelector('#dz-svg-host image')`, 'the picture')
    const waiting = await page.run<any>(`({ picture: document.querySelector('#dz-svg-host image').getAttribute('href'), print: !!document.querySelector('#dz-design-el'), covered: document.querySelector('#dz-stage').classList.contains('is-3d') })`)
    expect(waiting.picture).toMatch(/^assets\/hoodie\/stage-front-/)
    expect(waiting).toMatchObject({ print: true, covered: false })
    await page.run('letIn()')
    await page.waitFor(`document.querySelector('#dz-stage.is-3d') && garment3d.painted`, 'the 3D model')
    expect(await visible('#dz-svg-host')).toBe(false)
    expect(page.errors).toEqual([])
  })

  test('when the 3D cannot load the picture stays and the print still moves on it', async () => {
    await open()
    await page.run(`(() => { loadHoodieModel = () => Promise.reject(new Error('offline')); location.hash = 'design' })()`)
    await page.waitFor(`loading3d && window.THREE && !garment3d && !document.querySelector('.g3d-host') && document.querySelector('#dz-design-el')`, 'the picture alone')
    const moved = await page.run<any>(`(() => {
      const el = document.querySelector('#dz-design-el'), b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
      el.setPointerCapture = () => {};
      const fire = (type, dy) => el.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y + dy, bubbles: true }));
      fire('pointerdown', 0); fire('pointermove', 20); fire('pointermove', 45); fire('pointerup', 45);
      const now = document.querySelector('#dz-design-el').getBoundingClientRect();
      return { by: now.top + now.height / 2 - y, y: dz.pos.front.y };
    })()`)
    expect(Math.abs(moved.by - 45)).toBeLessThan(12)   // follows the finger, give or take the snap
    expect(moved.y).toBeGreaterThan(200)
    expect(page.errors).toEqual([])
  })

  test('the print step asks for the place and size before the print type', async () => {
    await open('#design')
    expect(await page.run(`[...document.querySelectorAll('#opt-print .sub-h')].map(h => h.id)`)).toEqual(['lbl-place', 'lbl-psize', 'lbl-method'])
  })

  test('the 3D hoodie has a place for every print', async () => {
    await open('#design')
    await page.waitFor(`document.querySelector('#dz-stage.is-3d') && garment3d.glb`, 'the 3D model')
    expect(await page.run('PRINT_SLOTS.filter(s => garment3d.prints["zkForm_" + s])')).toEqual(['front', 'back', 'sleeveL', 'sleeveR'])
    expect(await page.run('garment3d.cloth.length')).toBeGreaterThan(1)   // the body and its pocket take the chosen colour
    expect(page.errors).toEqual([])
  })

  test('every print can be dragged on the 3D hoodie, keeps its size, and reaches the order piece', async () => {
    await open('#design')
    await page.waitFor(`document.querySelector('#dz-stage.is-3d') && garment3d.glb`, 'the 3D model')
    const result = await page.run<any>(`(async () => {
      store.cart = [];
      Object.assign(dz, { productId: 'hoodie', colorId: 'black', printSize: 'A4', scale: 1, rot: 0, placements: ['chest', 'sleeve'], pos: { front: null, back: null, sleeve: null }, design: { kind: 'library', id: 'own01' } });
      renderDesign(); await new Promise(r => setTimeout(r, 800));
      const el = garment3d.renderer.domElement, box = el.getBoundingClientRect();
      // the first place on screen that touches a print
      const find = side => { for (let y = 0.2; y < 0.9; y += 0.02) for (let x = 0.05; x < 0.95; x += 0.02) { const at = { clientX: box.left + box.width * x, clientY: box.top + box.height * y }, h = garment3d.pick(at); if (h && h.side === side && grabPrint(h)) return at } };
      const drag = (from, dx, dy) => { const fire = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, bubbles: true })); el.setPointerCapture = () => {}; fire('pointerdown', from.clientX, from.clientY); for (let i = 1; i <= 8; i++) fire('pointermove', from.clientX + dx * i / 8, from.clientY + dy * i / 8); fire('pointerup', from.clientX + dx, from.clientY + dy) };
      drag(find('front'), 12, box.height * 0.2);
      drag(find('sleeve'), 0, box.height * 0.09);
      return { pos: dz.pos, size: dz.printSize, places: dz.placements };
    })()`)
    expect(result.pos.front.y).toBeGreaterThan(200)
    expect(result.pos.sleeve.y).toBeGreaterThan(45)
    expect(result).toMatchObject({ size: 'A4', places: ['chest', 'sleeve'] })
    await addFromDesigner()
    expect(await page.run('store.cart[0].layout.pos')).toEqual(result.pos)
    expect(page.errors).toEqual([])
  })

  test('every store and hero picture loads', async () => {
    await open('#store')
    await page.waitFor('document.querySelector(".clothes-card img")')
    const broken = await page.run<string[]>(`(async () => {
      const urls = [...READY_CLOTHES.map(c => 'assets/ready/' + c.image + '.webp'), ...HUNG_CLOTHES.map(c => hoodiePhoto(c.image)), ...PHOTO_COLORS.flatMap(c => [hoodiePhoto(c), 'assets/hoodie/stage-front-' + c + '.webp', 'assets/hoodie/stage-back-' + c + '.webp'])]
      const results = await Promise.all(urls.map(u => new Promise(done => { const i = new Image(); i.onload = () => done(''); i.onerror = () => done(u); i.src = u })))
      return results.filter(Boolean)
    })()`)
    expect(broken).toEqual([])
  })

  test('the hero hoodie changes to the chosen colour', async () => {
    await open()
    expect(await page.run(`[...document.querySelectorAll('[data-hero-color]')].map(b => b.dataset.heroColor)`)).toEqual(await page.run(`P('hoodie').colors`))
    await page.click('[data-hero-color="olive"]')
    await page.waitFor(`document.querySelector('#hero-stage .layer:not(.off) img').getAttribute('src').includes('olive')`)
  })

  describe('the clothing rail', () => {
    const waLink = () => page.run<string>('decodeURIComponent(document.querySelector("#sheet-body a").href)')

    test('a ready-made piece opens with its sizes and asks on WhatsApp', async () => {
      await open('#store')
      await page.click('#store-rail .hanger:nth-child(2)')
      expect(await text('#sheet-title')).toBe('هودي أخضر بترولي')
      await page.click('#sheet-body [data-rail-size="XL"]')
      expect(await waLink()).toContain('هودي أخضر بترولي الجاهز مقاس XL')
      await page.run(`document.querySelector('#sheet').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
      expect(await visible('#sheet')).toBe(false)
      expect(await page.run('document.activeElement.dataset.railClothes')).toBe('1')
      expect(page.errors).toEqual([])
    })

    test('a design from the home rail goes to the cart in the chosen colour and size, and is ordered', async () => {
      await open()
      await page.click('#home-rail [data-rail-design="rayek"]')
      await page.click('#sheet-body [data-rail-tint="burgundy"]')
      await page.click('#sheet-body [data-rail-size="2XL"]')
      await page.click('#sheet-body [data-rail-add]')
      await page.waitFor('store.cart.length === 1')
      expect(await visible('#sheet')).toBe(false)
      await toCheckout()
      await fillCheckout()
      await confirmOrder()
      expect((await orders())[0].items[0]).toMatchObject({
        size: '2XL', config: { productId: 'hoodie', colorId: 'burgundy' }, design: { kind: 'library', id: 'rayek' },
      })
      expect(page.errors).toEqual([])
    })

    test('the arrows slide the rail, and nothing sways when motion is reduced', async () => {
      await open()
      const at = () => page.run<number>('document.querySelector("#home-rail .rail").scrollLeft')
      expect(await at()).toBe(0)
      await page.click('#home-rail [data-rail-step="1"]')
      await page.waitFor('document.querySelector("#home-rail .rail").scrollLeft > 0')
      expect(await page.run('getComputedStyle(document.querySelector("#home-rail .swing")).animationName')).toBe('none')
    })

    test('on a phone the rail scrolls inside itself', async () => {
      await page.resize(360, 740, true)
      for (const hash of ['', '#store']) {
        await open(hash)
        expect(await page.run('document.documentElement.scrollWidth - window.innerWidth')).toBeLessThanOrEqual(0)
        const host = hash ? '#store-rail' : '#home-rail'
        expect(await page.run(`(() => { const r = document.querySelector('${host} .rail'); return r.scrollWidth > r.clientWidth })()`)).toBe(true)
      }
    })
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
    // the deposit the checkout shows: the print price of the customer's own picture + the shipping fee
    const shown = await page.run<number>(`depositFor(shippingFor($('#co-gov').value, cat()), cat(), ownArtPrintDue(cartLines()))`)
    await confirmOrder()
    const [order] = await orders()
    expect(order.payment).toBe('deposit')
    expect(order.deposit_due).toBeGreaterThan(order.shipping)
    expect(order.deposit_due).toBe(shown)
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

  test('the cart shows every hoodie on its photo, with the print where the customer put it', async () => {
    await open('#design')
    const spot = async (change: string) => {
      await page.run(`(() => { store.cart = []; Object.assign(dz, { productId: 'slim', colorId: 'petrol', scale: 1, rot: 0, pos: { front: null, back: null }, placements: ['chest'], printSize: 'A4', methodId: 'dtf', design: { kind: 'library', id: 'own01' } }, ${change}); renderDesign() })()`)
      await addFromDesigner()
      await page.click('#cart-btn')
      const seen = await page.run<any>(`(() => {
        const pv = document.querySelector('.cart-item .pv'), art = pv.querySelector('.ph-art image, .ph-art text').getBoundingClientRect(), box = pv.querySelector('.ph').getBoundingClientRect()
        return { photo: pv.querySelector('.ph img').getAttribute('src'), old: !!pv.querySelector('svg.garment'), size: art.width / box.width, x: (art.x + art.width / 2 - box.x) / box.width, y: (art.y + art.height / 2 - box.y) / box.height }
      })()`)
      await page.click('#drawer-close')
      expect(seen.old).toBe(false)
      return seen
    }
    const a4 = await spot('{}')
    const a3 = await spot(`{ printSize: 'A3' }`)
    const back = await spot(`{ placements: ['back'] }`)
    const moved = await spot(`{ printSize: 'A6', pos: { front: { x: 241, y: 137 }, back: null } }`)
    expect(a4.photo).toContain('hoodie/petrol.webp')
    expect(a3.size).toBeGreaterThan(a4.size * 1.15)
    expect(back.photo).toContain('hoodie/back-petrol.webp')
    expect(moved.size).toBeLessThan(a4.size)
    expect(moved.x).toBeGreaterThan(a4.x + 0.05)
    expect(moved.y).toBeLessThan(a4.y)
    await spot(`{ design: { kind: 'text', text: 'زيك', font: 'cairo', color: 'auto' } }`)
    expect(page.errors).toEqual([])
  })

  test('a seasonal design can be ordered during the season', async () => {
    await open('', '?xmas=2026-12-25')
    expect(await visible('.xmas-banner')).toBe(true)
    await page.click('.xmas-banner [data-gift="xmassanta"]')
    await page.click('[data-rail-edit]')
    await addFromDesigner()
    await toCheckout()
    await fillCheckout()
    await confirmOrder()
    expect((await orders())[0].items[0].design).toEqual({ kind: 'library', id: 'xmassanta' })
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

  test('when the database cannot be reached the order can still go by WhatsApp', async () => {
    await open('#design')
    await addFromDesigner()
    await toCheckout()
    await fillCheckout()
    await page.run(`window.fetch = () => Promise.reject(new TypeError('no connection'))`)
    await page.click('#co-submit')
    await page.waitFor(`document.querySelector('#co-form-err a')`, 'the WhatsApp way out')
    const href = await page.run<string>('decodeURIComponent(document.querySelector("#co-form-err a").href)')
    expect(href).toContain('wa.me/')
    expect(href).toContain('هودي')
    expect(await page.run('store.cart.length')).toBe(1)
    expect(await orders()).toHaveLength(0)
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
    expect(href).toContain('هودي')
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

  describe('a customer account', () => {
    const signIn = async () => {
      await open('#account')
      await page.click('[data-google]')
      await page.waitFor(`typeof currentCustomer === 'function' && currentCustomer() && currentView === 'account'`, 'the session after returning from Google')
    }

    test('the sign-in link stays hidden while Google is switched off', async () => {
      backend.auth.google = false
      try {
        await open('#account')
        await page.waitFor(`document.querySelector('#view-account').textContent.includes('لسه مش متاح')`)
        expect(await visible('.topbar [data-account-link]')).toBe(false)
        expect(await page.run('!!document.querySelector("[data-google]")')).toBe(false)
      } finally { backend.auth.google = true }
    })

    test('signing in with Google returns to the account page with a clean address', async () => {
      await signIn()
      expect(await page.run('location.search.includes("code=")')).toBe(false)
      expect(await page.run('location.hash')).toBe('#account')
      expect(await text('#view-account')).toContain(CUSTOMER.email)
      expect(await visible('.topbar [data-account-link]')).toBe(true)
      expect(page.errors).toEqual([])
    })

    test('an order made while signed in appears under my orders, and signing out hides it', async () => {
      await signIn()
      await page.run(`location.hash = 'design'`)
      await addFromDesigner()
      await toCheckout()
      expect(await page.run('document.querySelector("#co-name").value')).toBe(CUSTOMER.name)
      await fillCheckout()
      const number = await confirmOrder()
      expect((await orders())[0].user_id).toBe(CUSTOMER.id)
      await page.click('#drawer-close')
      await page.run(`location.hash = 'account'`)
      await page.waitFor(`document.querySelector('#view-account .order-card')`)
      expect(await text('#view-account .order-card')).toContain(number)
      await page.click('[data-signout]')
      await page.waitFor(`!currentCustomer() && !document.querySelector('#view-account .order-card')`)
    })

    test('a guest order belongs to no account', async () => {
      await open('#design')
      await addFromDesigner()
      await toCheckout()
      await fillCheckout()
      await confirmOrder()
      expect((await orders())[0].user_id).toBeNull()
    })
  })

  describe('on a 360px phone', () => {
    const overflow = () => page.run<number>('document.documentElement.scrollWidth - window.innerWidth')

    test.each(['', '#store', '#design', '#account', '#shipping', '#privacy', '#admin'])('page "%s" fits the screen', async hash => {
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
      await page.waitFor(`document.querySelector('#ad-pb-slim')`)
      await page.fill('#ad-pb-slim', '345')
      await page.waitFor(`P('slim').base === 345`)
      expect(await backend.query(`select price from products where slug = 'slim'`)).toEqual([{ price: 345 }])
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
