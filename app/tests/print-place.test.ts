// Where prints sit: the numbers shared by the 3D piece, the flat drawing and the cart photo.
import { describe, expect, test } from 'vitest'
import { loadScripts, plain } from './helpers'

const place = loadScripts(['print-place.js'], ['sleeveSpot', 'sleeveNote', 'sleeveBehind', 'alongStops', 'bodyPoint3d', 'bodyUnits', 'armFrame', 'armSpot', 'vec', 'SLEEVE_HOME', 'SLEEVE_REACH'])
const HOODIE = { front: { x: 132, y: 110, w: 136, h: 172 }, back: { x: 128, y: 190, w: 144, h: 170 } }

describe('body prints', () => {
  test.each(['front', 'back'] as const)('a touched place on the %s maps back to the same place', side => {
    for (const c of [{ x: 200, y: 200 }, { x: 110, y: 260 }, { x: 285, y: 400 }]) {
      const back = place.bodyUnits(HOODIE[side], side, place.bodyPoint3d(HOODIE[side], side, c))
      expect(back.x).toBeCloseTo(c.x, 6)
      expect(back.y).toBeCloseTo(c.y, 6)
    }
  })
  test('the right of the back is the left of the front', () => {
    expect(place.bodyPoint3d(HOODIE.front, 'front', { x: 240, y: 200 }).x).toBeGreaterThan(0)
    expect(place.bodyPoint3d(HOODIE.back, 'back', { x: 240, y: 200 }).x).toBeLessThan(0)
  })
})

describe('sleeve prints', () => {
  test('no saved place means the usual one', () => {
    expect(plain(place.sleeveSpot({ front: null, back: null }))).toEqual(plain(place.SLEEVE_HOME))
    expect(place.sleeveNote({ pos: { front: null, back: null } })).toBe('')
    expect(place.sleeveNote(undefined)).toBe('')
  })
  test('stays between the shoulder and the cuff, and the angle wraps', () => {
    expect(plain(place.sleeveSpot({ sleeve: { x: 190, y: 200 } }))).toEqual({ x: -170, y: place.SLEEVE_REACH.to })
    expect(plain(place.sleeveSpot({ sleeve: { x: 0, y: -5 } }))).toEqual({ x: 0, y: place.SLEEVE_REACH.from })
  })
  test.each([1, -1])('a touch on arm %i finds the spot it came from', sign => {
    for (const spot of [{ x: 0, y: 30 }, { x: 80, y: 50 }, { x: -70, y: 70 }]) {
      const f = place.armFrame(spot.y, sign), a = spot.x * Math.PI / 180
      const out = place.vec.mix(f.out, Math.cos(a), f.forward, Math.sin(a))
      const found = place.armSpot(place.vec.mix(f.at, 1, out, 0.07))
      expect(Math.abs(found.x - spot.x)).toBeLessThan(6)
      expect(Math.abs(found.y - spot.y)).toBeLessThan(4)
    }
  })
  test('tells the printer where it goes', () => {
    expect(place.sleeveNote({ pos: { sleeve: { x: 0, y: 30 } } })).toBe('الكُم: فوق عند الكتف، على الجنب')
    expect(place.sleeveNote({ pos: { sleeve: { x: -90, y: 75 } } })).toBe('الكُم: تحت قرب الإسورة، ناحية الضهر')
  })
})
