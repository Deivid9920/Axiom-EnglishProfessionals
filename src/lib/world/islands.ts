/*
 * CAPA PURA DEL ARCHIPIÉLAGO 2D (sin PixiJS, sin React, sin three.js).
 *
 * Traduce el catálogo de módulos (`lib/books/modules`) y el catálogo de islas
 * ilustradas (`overworld2d-themes`) a geometría del mundo: colocación de cada
 * isla, muelle de zarpe, rutas marítimas entre islas y posición de los nodos
 * sobre el camino pintado de la isla.
 *
 * Reglas que este archivo respeta:
 *   - No calcula progreso ni desbloqueos: los estados llegan desde el plan
 *     (/api/adaptive/plan) al componente. Aquí sólo hay geometría y nombres.
 *   - El muelle de una isla es su `bridgeAnchor` (el punto por donde sale el
 *     puente hacia la isla vecina): el barco siempre atraca y zarpa del mismo
 *     sitio, y el último nodo de la isla se conecta a él.
 *   - El muestreo de nodos sobre el camino es determinista: el E2E calcula la
 *     misma posición para pulsar el nodo actual, así que no puede cambiar de
 *     forma arbitraria.
 */

import type { IslandAssetSpec } from './overworld2d-themes'

// Nombres de las paradas de la ruta (México → York). Fuente única compartida
// por el globo 2D y por el archipiélago 2D: la misma isla se llama igual en
// ambos mundos, con el mismo índice y el mismo nivel.
export const ISLAND_NAMES: string[] = [
  'Casa · México',
  'Maletas y despedida',
  'Vuelo · Atlántico',
  'Llegada · London',
  'Tren · North Yorkshire',
  'York · Primer día',
  'The Shambles · Trabajo',
  'Hogar · Vecindad',
  'Museos · Historia viva',
  'York Minster · Meta B1',
]

/** Separación generosa entre cada una de las 10 islas del archipiélago. */
export const ISLAND_STRIDE_X = 1920
export const BASE_Y_CENTER = 440

/** Vaivén vertical orgánico para que el archipiélago no parezca una cuadrícula. */
const ISLAND_Y_OFFSETS = [0, -85, 65, -55, 80, -70, 55, -80, 60, -30]

export interface IslandPlacement {
  cx: number
  cy: number
}

/** Centro de una isla en coordenadas de mundo (1 = Isla I). */
export function islandPlacement(index1Based: number): IslandPlacement {
  const i = index1Based - 1
  return {
    cx: 760 + i * ISLAND_STRIDE_X,
    cy: BASE_Y_CENTER + (ISLAND_Y_OFFSETS[i % ISLAND_Y_OFFSETS.length] || 0),
  }
}

/** Lado de la isla por donde se entra y se sale (dirección de la ruta). */
export type PierSide = 'left' | 'right'

export interface IslandPier {
  x: number
  y: number
  /** lado del muelle: siempre de cara a la isla vecina, para no navegar hacia atrás */
  side: PierSide
}

/**
 * Muelle de la isla. La altura la fija el `bridgeAnchor` del ilustrado (la
 * costa real donde el arte dibuja el puente hacia la vecina); el lado lo fija
 * la dirección del recorrido, de modo que el barco siempre zarpa hacia la
 * isla siguiente y nunca hacia la que ya dejó atrás.
 */
export function islandPier(index1Based: number, asset: IslandAssetSpec, side: PierSide = 'right'): IslandPier {
  const { cx, cy } = islandPlacement(index1Based)
  const top = cy - asset.height * 0.5
  return {
    x: cx + (side === 'right' ? asset.width * 0.42 : -asset.width * 0.42),
    y: top + asset.bridgeAnchor[1] * asset.height,
    side,
  }
}

export interface SeaRoute {
  fromIndex: number
  toIndex: number
  p0: { x: number; y: number }
  ctrl: { x: number; y: number }
  p1: { x: number; y: number }
}

/**
 * Ruta marítima entre dos islas: sale del muelle de la primera y entra en el
 * muelle de la segunda (nunca de un punto arbitrario del océano), con una
 * curva que se abomba hacia abajo para leerse como camino de navegación.
 */
export function seaRouteBetween(
  fromIndex: number,
  fromPier: IslandPier,
  toIndex: number,
  toPier: IslandPier,
): SeaRoute {
  const ctrl = {
    x: (fromPier.x + toPier.x) * 0.5,
    y: Math.max(fromPier.y, toPier.y) + 95,
  }
  return { fromIndex, toIndex, p0: fromPier, ctrl, p1: toPier }
}

/** Punto de la curva cuadrática en `t` (0 = origen, 1 = destino). */
export function seaRoutePointAt(route: SeaRoute, t: number): { x: number; y: number } {
  const { p0, ctrl, p1 } = route
  const u = 1 - t
  return {
    x: u * u * p0.x + 2 * u * t * ctrl.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * ctrl.y + t * t * p1.y,
  }
}

/**
 * Posiciones de los nodos sobre el camino pintado de la isla, repartidas de
 * forma uniforme entre el primero y el último waypoint. Determinista: el E2E
 * reproduce este muestreo para pulsar el nodo vigente.
 */
export function nodePointsOnRoad(
  asset: IslandAssetSpec,
  cx: number,
  cy: number,
  count: number,
  flipX?: boolean,
): { x: number; y: number }[] {
  const waypoints = asset.roadWaypoints
  if (count <= 0) return []
  const left = cx - asset.width * 0.5
  const top = cy - asset.height * 0.5
  const mapX = (nx: number) => left + (flipX ? 1 - nx : nx) * asset.width
  const mapY = (ny: number) => top + ny * asset.height
  if (count === 1) {
    return [{ x: mapX(waypoints[0][0]), y: mapY(waypoints[0][1]) }]
  }
  const out: { x: number; y: number }[] = []
  const lastIdx = waypoints.length - 1
  for (let i = 0; i < count; i++) {
    const t = (i / (count - 1)) * lastIdx
    const i0 = Math.floor(t)
    const i1 = Math.min(lastIdx, i0 + 1)
    const frac = t - i0
    const nx = waypoints[i0][0] + (waypoints[i1][0] - waypoints[i0][0]) * frac
    const ny = waypoints[i0][1] + (waypoints[i1][1] - waypoints[i0][1]) * frac
    out.push({ x: mapX(nx), y: mapY(ny) })
  }
  return out
}

/**
 * Tramo final del recorrido dentro de la isla: del último nodo al muelle, en
 * dos arcos (bajada a la costa y llegada al embarcadero). Es la continuación
 * visual del camino: terminar la isla y llegar al barco es el mismo gesto.
 */
export function pierConnector(
  from: { x: number; y: number },
  pier: IslandPier,
): { x: number; y: number }[][] {
  const midX = (from.x + pier.x) * 0.5
  const down = { x: midX, y: Math.min(from.y, pier.y) + 40 }
  const coast = { x: pier.x, y: pier.y - 26 }
  return [
    [from, down, coast],
    [coast, pier],
  ]
}