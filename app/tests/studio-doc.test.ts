import { describe, expect, test } from 'vitest'
import {
  MAX_BRUSH_POINTS,
  MAX_JSON_BYTES,
  MAX_LAYERS,
  MAX_TEXT_LEN,
  MAX_UNDO,
  addAsset,
  addLayer,
  createHistory,
  createScene,
  duplicateLayer,
  findLayer,
  pruneUnusedAssets,
  removeLayer,
  reorderLayer,
  updateLayer,
  validateScene,
} from '../../js/studio/doc.js'

const ASSET_PATH = 'uploads/11111111-2222-4333-8444-555555555555.png'

const textLayer = (id = 't1', overrides: object = {}) => ({
  id,
  kind: 'text',
  x: 15,
  y: 20,
  w: 12,
  h: 4,
  text: 'البس زيّك',
  font: 'alex',
  color: '#D6FF38',
  align: 'center',
  spacing: 0,
  curve: 0,
  ...overrides,
})

const libraryLayer = (id = 'equal', overrides: object = {}) => ({
  id,
  kind: 'library',
  x: 15,
  y: 18,
  w: 14,
  h: 14,
  ver: 1,
  colors: { p: '#FFFFFF', a: '#D6FF38' },
  ...overrides,
})

describe('studio scene schema & validation', () => {
  test('accepts a valid multi-zone scene with all layer kinds', () => {
    let doc = createScene('hoodie', ['front', 'back', 'sleeve_r'])
    doc = addAsset(doc, 'a1', { path: ASSET_PATH, w: 3000, h: 2400, mime: 'image/png' })
    doc = addLayer(doc, 'front', {
      id: 'img1',
      kind: 'image',
      x: 15,
      y: 20,
      w: 20,
      h: 16,
      asset: 'a1',
      crop: { x: 0, y: 0, w: 1, h: 1 },
    })
    doc = addLayer(doc, 'front', textLayer())
    doc = addLayer(doc, 'back', {
      id: 'sh1',
      kind: 'shape',
      x: 15,
      y: 15,
      w: 10,
      h: 10,
      type: 'star',
      fill: '#D6FF38',
      stroke: 'none',
    })
    doc = addLayer(doc, 'sleeve_r', libraryLayer('rayek'))
    doc = addLayer(doc, 'back', {
      id: 'br1',
      kind: 'brush',
      x: 10,
      y: 10,
      w: 8,
      h: 8,
      strokes: [{ pts: [[1, 1], [2, 3], [4, 4]], size: 0.5, color: '#FFFFFF', erase: false }],
    })
    const res = validateScene(doc)
    expect(res.ok).toBe(true)
    expect(Object.isFrozen(res.doc)).toBe(true)
  })

  test('rejects invalid version, unknown zone, missing asset, markup, and non-whitelisted values', () => {
    const base = createScene('tee', ['front'])
    expect(validateScene({ ...base, v: 2 }).ok).toBe(false)
    expect(validateScene({ ...base, zones: { collar: { layers: [] } } }).ok).toBe(false)

    const withMarkup = {
      ...base,
      zones: { front: { layers: [textLayer('t1', { text: '<script>' })] } },
    }
    expect(validateScene(withMarkup).ok).toBe(false)

    const missingAsset = {
      ...base,
      zones: { front: { layers: [{ id: 'i1', kind: 'image', x: 10, y: 10, w: 10, h: 10, asset: 'nope' }] } },
    }
    expect(validateScene(missingAsset).ok).toBe(false)

    const badFont = {
      ...base,
      zones: { front: { layers: [textLayer('t1', { font: 'comic-sans' })] } },
    }
    expect(validateScene(badFont).ok).toBe(false)

    const badLib = {
      ...base,
      zones: { front: { layers: [libraryLayer('BAD_ID!')] } },
    }
    expect(validateScene(badLib).ok).toBe(false)

    const badAssetPath = {
      ...base,
      assets: { a1: { path: '../etc/passwd.png', w: 100, h: 100, mime: 'image/png' } },
    }
    expect(validateScene(badAssetPath).ok).toBe(false)
  })

  test('enforces limits: 40 layers, 200 text chars, 5000 brush points, 256 KB JSON', () => {
    let doc = createScene('tee', ['front', 'back'])
    for (let i = 0; i < MAX_LAYERS; i++) {
      doc = addLayer(doc, i % 2 === 0 ? 'front' : 'back', textLayer(`t${i}`))
    }
    expect(() => addLayer(doc, 'front', textLayer('overflow'))).toThrow(/exceeds 40/)

    const longText = textLayer('t1', { text: 'أ'.repeat(MAX_TEXT_LEN + 1) })
    expect(validateScene({ ...createScene('tee', ['front']), zones: { front: { layers: [longText] } } }).ok).toBe(false)

    const pts = Array.from({ length: MAX_BRUSH_POINTS + 1 }, (_, i) => [i * 0.001, 1])
    const bigBrush = {
      id: 'b1',
      kind: 'brush',
      x: 10,
      y: 10,
      w: 5,
      h: 5,
      strokes: [{ pts, size: 0.4, color: '#FFFFFF', erase: false }],
    }
    expect(validateScene({ ...createScene('tee', ['front']), zones: { front: { layers: [bigBrush] } } }).ok).toBe(false)

    const hugeDoc = createScene('tee', ['front'])
    const ptsPerLayer = 4000
    const lotsOfLayers = Array.from({ length: 12 }, (_, idx) => ({
      id: `b${idx}`,
      kind: 'brush',
      x: 10,
      y: 10,
      w: 5,
      h: 5,
      strokes: [{
        pts: Array.from({ length: ptsPerLayer }, (_, j) => [Number((j * 0.00123456).toFixed(6)), 1.234567]),
        size: 0.4,
        color: '#FFFFFF',
        erase: false,
      }],
    }))
    const over256 = { ...hugeDoc, zones: { front: { layers: lotsOfLayers } } }
    expect(JSON.stringify(over256).length).toBeGreaterThan(MAX_JSON_BYTES)
    expect(validateScene(over256).ok).toBe(false)
  })
})

describe('immutable ops & undo/redo', () => {
  test('add, update, locked protection, duplicate, reorder, remove, pruneUnusedAssets', () => {
    let doc = createScene('tee', ['front'])
    doc = addAsset(doc, 'a1', { path: ASSET_PATH, w: 1000, h: 1000, mime: 'image/png' })
    doc = addLayer(doc, 'front', libraryLayer('equal'))
    doc = addLayer(doc, 'front', textLayer('t1'))

    const dup = duplicateLayer(doc, 'front', 'equal', 'equal_2')
    expect(findLayer(dup, 'front', 'equal_2')?.libraryId).toBe('equal')
    expect(dup.zones.front.layers.map((l: any) => l.id)).toEqual(['equal', 'equal_2', 't1'])

    const reordered = reorderLayer(dup, 'front', 't1', 0)
    expect(reordered.zones.front.layers.map((l: any) => l.id)).toEqual(['t1', 'equal', 'equal_2'])

    const locked = updateLayer(reordered, 'front', 't1', { locked: true })
    expect(() => updateLayer(locked, 'front', 't1', { x: 5 })).toThrow(/locked/)
    const unlocked = updateLayer(locked, 'front', 't1', { locked: false })
    const moved = updateLayer(unlocked, 'front', 't1', { x: 5 })
    expect(findLayer(moved, 'front', 't1')?.x).toBe(5)
    expect(findLayer(locked, 'front', 't1')?.x).toBe(15) // original immutable

    const removed = removeLayer(moved, 'front', 'equal_2')
    expect(findLayer(removed, 'front', 'equal_2')).toBeNull()

    const pruned = pruneUnusedAssets(removed)
    expect(Object.keys(pruned.assets)).toEqual([])
  })

  test('undo/redo supports 100 steps and clears redo branch on new push', () => {
    const start = createScene('tee', ['front'])
    const history = createHistory(start)
    expect(history.canUndo()).toBe(false)

    let doc = start
    for (let i = 0; i < MAX_UNDO + 10; i++) {
      doc = i === 0
        ? addLayer(doc, 'front', textLayer('t1', { x: 1 }))
        : updateLayer(doc, 'front', 't1', { x: 1 + i * 0.1 })
      history.push(doc)
    }

    expect(history.depth().past).toBe(MAX_UNDO)
    expect(history.canUndo()).toBe(true)

    let steps = 0
    while (history.canUndo()) {
      history.undo()
      steps++
    }
    expect(steps).toBe(MAX_UNDO)
    expect(history.canRedo()).toBe(true)

    history.redo()
    expect(history.current().zones.front.layers[0].x).toBeCloseTo(2.0, 4)

    // Pushing after undo discards redo future
    const branched = updateLayer(history.current(), 'front', 't1', { y: 25 })
    history.push(branched)
    expect(history.canRedo()).toBe(false)
    expect(history.current().zones.front.layers[0].y).toBe(25)
  })
})
