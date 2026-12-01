import { describe, expect, test } from 'vitest'
import {
  PRINT_PX_PER_CM,
  cmToPx,
  layerDpi,
  pxToCm,
  rotatedBox,
  snapPosition,
  snapRotation,
  tierForBox,
  tierNudge,
  zoneBoundingBox,
  zoneTier,
} from '../../js/studio/geom.js'

describe('studio geometry', () => {
  test('29.7 cm = 3508 px at 300 DPI and round-trips cleanly', () => {
    expect(cmToPx(29.7)).toBe(3508)
    expect(cmToPx(21.0)).toBe(2480)
    expect(pxToCm(3508, PRINT_PX_PER_CM)).toBeCloseTo(29.7, 2)
  })

  test('A-tier containment uses dimensions in either orientation, not area (5x40 = A3)', () => {
    expect(tierForBox(5, 40)).toBe('A3')
    expect(tierForBox(40, 5)).toBe('A3')
    expect(tierForBox(10.5, 14.8)).toBe('A6')
    expect(tierForBox(14.8, 10.5)).toBe('A6')
    expect(tierForBox(14.8, 21)).toBe('A5')
    expect(tierForBox(21, 14.8)).toBe('A5')
    expect(tierForBox(21, 29.7)).toBe('A4')
    expect(tierForBox(29.7, 21)).toBe('A4')
    expect(tierForBox(22, 22)).toBe('A3')
  })

  test('sleeves, hood and pocket always bill at A6; front/back follow bounding box', () => {
    for (const z of ['sleeve_r', 'sleeve_l', 'hood', 'pocket']) {
      expect(zoneTier(z, { w: 25, h: 25 })).toBe('A6')
    }
    expect(zoneTier('front', { w: 12, h: 18 })).toBe('A5')
    expect(zoneTier('back', { w: 22, h: 30 })).toBe('A3')
  })

  test('rotated bounding box and visible-only zoneBoundingBox', () => {
    const b0 = rotatedBox({ x: 10, y: 10, w: 10, h: 20, rot: 0 })
    expect(b0.w).toBeCloseTo(10, 5)
    expect(b0.h).toBeCloseTo(20, 5)

    const b90 = rotatedBox({ x: 10, y: 10, w: 10, h: 20, rot: 90 })
    expect(b90.w).toBeCloseTo(20, 5)
    expect(b90.h).toBeCloseTo(10, 5)

    const b45 = rotatedBox({ x: 10, y: 10, w: 10, h: 10, rot: 45 })
    expect(b45.w).toBeCloseTo(10 * Math.SQRT2, 5)
    expect(b45.h).toBeCloseTo(10 * Math.SQRT2, 5)

    // Hidden layer is ignored
    const bbox = zoneBoundingBox([
      { x: 10, y: 10, w: 6, h: 8, rot: 0, hidden: false },
      { x: 25, y: 35, w: 10, h: 10, rot: 0, hidden: true },
    ])
    expect(bbox).toMatchObject({ w: 6, h: 8, count: 1 })
    expect(zoneBoundingBox([{ x: 10, y: 10, w: 6, h: 8, hidden: true }])).toBeNull()
  })

  test('tierNudge suggests dropping a tier when <= 1 cm smaller', () => {
    expect(tierNudge(15.5, 21.0)).toEqual({ targetTier: 'A5', reduceCm: 0.7 })
    expect(tierNudge(25.0, 29.7)).toBeNull()
    expect(tierNudge(10.0, 14.0)).toBeNull()
  })

  test('DPI badge thresholds (<120 low, <200 warn, >=200 ok)', () => {
    // 20 cm = 7.874 in; 2000 px -> ~254 DPI (ok)
    expect(layerDpi({ w: 20, h: 20 }, { w: 2000, h: 2000 })?.level).toBe('ok')
    // 20 cm with 1200 px -> ~152 DPI (warn)
    expect(layerDpi({ w: 20, h: 20 }, { w: 1200, h: 1200 })?.level).toBe('warn')
    // 20 cm with 800 px -> ~102 DPI (low)
    expect(layerDpi({ w: 20, h: 20 }, { w: 800, h: 800 })?.level).toBe('low')
    // Cropped half-width halves horizontal DPI
    expect(layerDpi({ w: 20, h: 20, crop: { x: 0, y: 0, w: 0.5, h: 1 } }, { w: 1600, h: 2000 })?.level).toBe('low')
  })

  test('snapping aligns to zone centre, edges, other layers, and 15 deg steps', () => {
    const zone = { w: 30, h: 42 }
    const snappedCenter = snapPosition({ x: 15.3, y: 20.8, w: 10, h: 10 }, zone, [], 0.6)
    expect(snappedCenter.x).toBe(15)
    expect(snappedCenter.y).toBe(21)
    expect(snappedCenter.guides.length).toBe(2)

    const snappedEdge = snapPosition({ x: 5.2, y: 12, w: 10, h: 10 }, zone, [], 0.6)
    expect(snappedEdge.x).toBe(5)

    const snappedOther = snapPosition({ x: 18.2, y: 10, w: 6, h: 6 }, zone, [{ x: 18, y: 30, w: 8, h: 8 }], 0.6)
    expect(snappedOther.x).toBe(18)

    expect(snapRotation(14)).toEqual({ rot: 15, snapped: true })
    expect(snapRotation(-43)).toEqual({ rot: -45, snapped: true })
    expect(snapRotation(23)).toEqual({ rot: 23, snapped: false })
  })
})
