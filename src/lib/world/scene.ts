// Escenas del mundo: variante de bioma y fase del día.
// CAPA PURA — sin three.js ni React, para que la app (src/app/page.tsx), el
// mundo 2D y el mundo 3D usen LA MISMA regla y no divergan por copia.
// Antes vivía duplicada en src/app/page.tsx (sceneVariantFor/scenePhase).

import type { ScenePhase } from './configs'

// Ciclo de 6 biomas (WORLDS) asignado por número de módulo: el camino 2D y
// la isla 3D de un módulo comparten escenario.
export function sceneVariantFor(moduleIndex: number): number {
  return ((((moduleIndex - 1) % 6) + 6) % 6) + 1
}

// Fase del cielo por hora local (madrugada/día/atardecer/noche).
export function scenePhaseForDate(d: Date = new Date()): ScenePhase {
  const h = d.getHours() + d.getMinutes() / 60
  if (h >= 5 && h < 8) return 'dawn'
  if (h >= 8 && h < 18) return 'day'
  if (h >= 18 && h < 20.5) return 'dusk'
  return 'night'
}