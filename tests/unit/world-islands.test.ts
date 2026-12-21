// Capa pura del archipiélago 2D: colocación, muelle, rutas marítimas y nodos
// sobre el camino. Sin PixiJS, sin React, sin BD ni red.
import { describe, expect, it } from 'vitest'
import {
  islandPier, islandPlacement, ISLAND_NAMES, ISLAND_STRIDE_X, nodePointsOnRoad,
  pierConnector, seaRouteBetween, seaRoutePointAt,
} from '@/lib/world/islands'
import { getIslandAssetForModule, getIslandTheme2D, ISLAND_ASSETS } from '@/lib/world/overworld2d-themes'
import { COURSE_MODULES } from '@/lib/books/modules'

describe('nombres de isla compartidos', () => {
  it('hay un nombre por módulo y ninguno vacío', () => {
    expect(ISLAND_NAMES).toHaveLength(COURSE_MODULES.length)
    ISLAND_NAMES.forEach(n => expect(n.trim().length).toBeGreaterThan(0))
  })
})

describe('colocación de las islas', () => {
  it('separa cada isla por el stride y las repite en orden', () => {
    const a = islandPlacement(1)
    const b = islandPlacement(2)
    expect(b.cx - a.cx).toBe(ISLAND_STRIDE_X)
    expect(islandPlacement(10).cx).toBe(islandPlacement(1).cx + 9 * ISLAND_STRIDE_X)
  })

  it('el vaivén vertical es acotado (nunca sale del área visible)', () => {
    for (let i = 1; i <= COURSE_MODULES.length; i++) {
      const { cy } = islandPlacement(i)
      expect(cy).toBeGreaterThanOrEqual(350)
            expect(cy).toBeLessThanOrEqual(530)
    }
  })
})

describe('muelle de zarpe', () => {
  it('se apoya en la costa que el ilustrado dibuja (bridgeAnchor) y mira a la isla vecina', () => {
    const asset = ISLAND_ASSETS['island-1']
    const pier = islandPier(1, asset, 'right')
    const { cx, cy } = islandPlacement(1)
    expect(pier.x).toBeCloseTo(cx + asset.width * 0.42, 5)
    expect(pier.y).toBeCloseTo(cy - asset.height * 0.5 + asset.bridgeAnchor[1] * asset.height, 5)
    expect(pier.side).toBe('right')
  })

  it('el muelle del lado izquierdo es el espejo del derecho', () => {
    const asset = ISLAND_ASSETS['island-1']
    const { cx } = islandPlacement(1)
    const right = islandPier(1, asset, 'right')
    const left = islandPier(1, asset, 'left')
    expect(left.x).toBeCloseTo(cx - asset.width * 0.42, 5)
    expect(left.x).toBeCloseTo(2 * cx - right.x, 5)
    expect(left.y).toBeCloseTo(right.y, 5)
  })

  it('cada isla tiene su muelle a la altura de su propia costa', () => {
    const heights = COURSE_MODULES.map(m => {
      const asset = getIslandAssetForModule(m.index)
      const { cy } = islandPlacement(m.index)
      return islandPier(m.index, asset, 'right').y - cy
    })
    expect(new Set(heights.map(h => Math.round(h))).size).toBeGreaterThan(1)
    heights.forEach(h => {
      expect(h).toBeGreaterThan(50)
      expect(h).toBeLessThan(220)
    })
  })
})

describe('rutas marítimas entre islas', () => {
  it('salen del muelle de una isla y entran en el muelle de la siguiente', () => {
    const assetA = getIslandAssetForModule(1)
    const assetB = getIslandAssetForModule(2)
    const pierA = islandPier(1, assetA)
    const pierB = islandPier(2, assetB)
    const route = seaRouteBetween(1, pierA, 2, pierB)
    expect(route.p0).toEqual(pierA)
    expect(route.p1).toEqual(pierB)
    // el control queda por debajo de ambos muelles: la curva se abomba hacia el mar
    expect(route.ctrl.y).toBeGreaterThan(Math.max(pierA.y, pierB.y))
    expect(route.fromIndex).toBe(1)
    expect(route.toIndex).toBe(2)
  })

  it('el barco recorre la curva de un muelle al otro', () => {
    const assetA = getIslandAssetForModule(1)
    const assetB = getIslandAssetForModule(2)
    const route = seaRouteBetween(1, islandPier(1, assetA), 2, islandPier(2, assetB))
    const start = seaRoutePointAt(route, 0)
        const end = seaRoutePointAt(route, 1)
        expect(start.x).toBeCloseTo(route.p0.x, 5)
        expect(start.y).toBeCloseTo(route.p0.y, 5)
        expect(end.x).toBeCloseTo(route.p1.x, 5)
        expect(end.y).toBeCloseTo(route.p1.y, 5)
    const mid = seaRoutePointAt(route, 0.5)
    expect(mid.y).toBeGreaterThan(route.p0.y)
    expect(mid.x).toBeCloseTo((route.p0.x + route.p1.x) * 0.5, 5)
  })

  it('un destino fuera de rango no produce NaN', () => {
    const assetA = getIslandAssetForModule(1)
    const assetB = getIslandAssetForModule(10)
    const route = seaRouteBetween(1, islandPier(1, assetA), 10, islandPier(10, assetB))
    const p = seaRoutePointAt(route, 0.3)
    expect(Number.isFinite(p.x)).toBe(true)
    expect(Number.isFinite(p.y)).toBe(true)
  })
})

describe('nodos sobre el camino de la isla', () => {
  const asset = getIslandAssetForModule(1)
  const { cx, cy } = islandPlacement(1)

  it('sin nodos no inventa posiciones', () => {
    expect(nodePointsOnRoad(asset, cx, cy, 0)).toEqual([])
  })

  it('un solo nodo cae en el primer waypoint (el muelle)', () => {
    const pts = nodePointsOnRoad(asset, cx, cy, 1)
    expect(pts).toHaveLength(1)
    expect(pts[0].x).toBeCloseTo(cx - asset.width * 0.5 + asset.roadWaypoints[0][0] * asset.width, 5)
    expect(pts[0].y).toBeCloseTo(cy - asset.height * 0.5 + asset.roadWaypoints[0][1] * asset.height, 5)
  })

  it('con el total de nodos recorre del primero al último waypoint', () => {
    const count = 14
    const pts = nodePointsOnRoad(asset, cx, cy, count)
    expect(pts).toHaveLength(count)
    const last = asset.roadWaypoints[asset.roadWaypoints.length - 1]
    expect(pts[count - 1].x).toBeCloseTo(cx - asset.width * 0.5 + last[0] * asset.width, 5)
    // siempre avanzan de izquierda a derecha sobre la isla sin espejar
    expect(pts[count - 1].x).toBeGreaterThan(pts[0].x)
  })

  it('el muestreo es determinista (el E2E lo reproduce)', () => {
    const a = nodePointsOnRoad(asset, cx, cy, 10)
    const b = nodePointsOnRoad(asset, cx, cy, 10)
    expect(a).toEqual(b)
  })

  it('el espejado del tema invierte el orden de los nodos', () => {
    const flipped = getIslandAssetForModule(3)
    const theme = getIslandTheme2D(3)
    const center = islandPlacement(3)
    const normal = nodePointsOnRoad(flipped, center.cx, center.cy, 6, false)
    const mirror = nodePointsOnRoad(flipped, center.cx, center.cy, 6, true)
    expect(mirror[0].x).toBeCloseTo(center.cx + (center.cx - normal[0].x), 5)
    expect(mirror[5].x).toBeLessThan(mirror[0].x)
  })

  it('los nodos quedan dentro de la isla ilustrada', () => {
    const pts = nodePointsOnRoad(asset, cx, cy, 14)
    const left = cx - asset.width * 0.5
    const top = cy - asset.height * 0.5
    pts.forEach(p => {
      expect(p.x).toBeGreaterThanOrEqual(left)
      expect(p.x).toBeLessThanOrEqual(left + asset.width)
      expect(p.y).toBeGreaterThanOrEqual(top)
      expect(p.y).toBeLessThanOrEqual(top + asset.height)
    })
  })
})

describe('tramo final de la isla al muelle', () => {
  it('conecta el último nodo con el barco sin romper el camino', () => {
    const asset = getIslandAssetForModule(2)
    const { cx, cy } = islandPlacement(2)
    const pier = islandPier(2, asset)
    const pts = nodePointsOnRoad(asset, cx, cy, 6)
    const segments = pierConnector(pts[pts.length - 1], pier)
    expect(segments).toHaveLength(2)
    expect(segments[0][0]).toEqual(pts[pts.length - 1])
    expect(segments[1][segments[1].length - 1]).toEqual(pier)
    // los tramos son continuos: el final de uno es el inicio del siguiente
    expect(segments[0][segments[0].length - 1]).toEqual(segments[1][0])
    // nunca se sale del área del mundo
    segments.flat().forEach(p => {
      expect(Number.isFinite(p.x)).toBe(true)
      expect(Number.isFinite(p.y)).toBe(true)
    })
  })
})