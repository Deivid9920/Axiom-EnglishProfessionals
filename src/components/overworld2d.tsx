'use client'

/*
 * ===================== ARCHIPIÉLAGO 2D ESTILO CUPHEAD (PixiJS v8) =====================
 * Muestra TODOS los 10 módulos de inglés (A1.1 → B1.2) como 10 islas independientes,
 * separadas en un océano continuo sin contornos cuadrados (100% 2D, sin versión 3D):
 *   - Cada módulo tiene su propia isla con silueta/orientación y paleta de acuarela distinta.
 *   - Los módulos futuros bloqueados se muestran en escala de grises real (ColorMatrixFilter)
 *     y al hacer clic abren su vista previa monocromática.
 *   - Un barco caricatura 1930s navega por la ruta marítima de la Isla N a la Isla N+1
 *     cuando se completa un módulo, simulando el desbloqueo de la siguiente isla.
 *   - La mascota de Axiom (lémur Axi) aparece junto al nivel que se está cursando
 *     como si lo estuviera sosteniendo con sus patas.
 */

import { useEffect, useRef, useState } from 'react'
import {
  getIslandAssetForModule,
  getIslandTheme2D,
} from '@/lib/world/overworld2d-themes'
import { AXI_MASCOT_DATA_URI } from '@/lib/world/axi-mascot-svg'
import { BLOCK_LABELS, COURSE_MODULES, type CourseModule } from '@/lib/books/modules'
import type { ScenePhase } from '@/lib/world/configs'
import { MS } from '@/components/icons'
import { axiReactionFor, axiReactionOffset, AXI_REACTION_MS, MASCOT_EVENT, type AxiReactionKind, type MascotEventDetail } from '@/lib/world/mascot'
import {
  islandPier,
  islandPlacement,
  nodePointsOnRoad,
  pierConnector,
  seaRouteBetween,
  seaRoutePointAt,
  type IslandPier,
  type SeaRoute,
} from '@/lib/world/islands'

export interface Overworld2DNode {
  id: string
  title: string
  state: 'done' | 'current' | 'locked'
  block?: 'grammar' | 'writing' | 'speaking' | 'listening' | 'vocab' | 'review' | 'final'
  final?: boolean
  order?: number
}

export interface ModuleArchipelagoStatus {
  code: string
  index: number
  unlocked: boolean
  state: 'available' | 'in_progress' | 'completed' | 'locked'
  done: number
  total: number
  pct: number
  lockReason?: string | null
}

interface Overworld2DProps {
  moduleInfo: CourseModule
  allModulesStatus?: ModuleArchipelagoStatus[]
  phase: ScenePhase
  nodes: Overworld2DNode[]
  focusId?: string | null
  doneCount: number
  totalCount: number
  isCurrentCompleted?: boolean
  onBack?: () => void
  onOpenCert?: () => void
  onNodeSelect: (id: string) => void
  onSelectModule?: (moduleCode: string) => void
  onReady?: () => void
}

// Separación generosa entre cada una de las 10 islas del archipiélago
const ISLAND_STRIDE_X = 1920
const BASE_Y_CENTER = 440
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X']

// Dibuja el muelle de la isla: tablones, pilotes y farolillo. Es el punto fijo
// de atraque del barco y el destino del tramo final del camino dentro de la
// isla, así que se dibuja con el mismo lenguaje visual que los nodos.
function buildPier(PIXI: typeof import('pixi.js'), pier: IslandPier) {
  const wrap = new PIXI.Container()
  wrap.position.set(pier.x, pier.y)

  // Sombra del muelle sobre el agua
  const shadow = new PIXI.Graphics()
  shadow.ellipse(0, 12, 46, 12)
  shadow.fill({ color: 0x2d2a26, alpha: 0.22 })
  wrap.addChild(shadow)

  // Plataforma de tablones en perspectiva
  const deck = new PIXI.Graphics()
  deck.poly([-40, 0, 40, 0, 34, 10, -34, 10])
  deck.fill(0xb98a5e)
  deck.stroke({ width: 2.6, color: 0x2d2a26 })
  deck.moveTo(-36, 3)
  deck.lineTo(36, 3)
  deck.stroke({ width: 1.6, color: 0x6b4a2e, alpha: 0.75 })
  deck.moveTo(-34, 6)
  deck.lineTo(34, 6)
  deck.stroke({ width: 1.6, color: 0x6b4a2e, alpha: 0.6 })
  wrap.addChild(deck)

  // Pilotes clavados en el mar
  ;[-26, -8, 12, 30].forEach((px, i) => {
    const post = new PIXI.Graphics()
    post.roundRect(px - 2.4, 4 + (i % 2) * 3, 4.8, 14 + (i % 2) * 5, 2)
    post.fill(0x6b4a2e)
    post.stroke({ width: 1.8, color: 0x2d2a26 })
    wrap.addChild(post)
  })

  // Farolillo del muelle (luz cálida, animada con el ticker)
  const lamp = new PIXI.Graphics()
  lamp.moveTo(30, -2)
  lamp.lineTo(30, -30)
  lamp.stroke({ width: 2.4, color: 0x2d2a26 })
  lamp.poly([24, -30, 36, -30, 30, -40])
  lamp.fill(0xe9b83e)
  lamp.stroke({ width: 2, color: 0x2d2a26 })
  wrap.addChild(lamp)

  return { wrap, lamp }
}

// Etiqueta flotante del muelle: «Barco a Isla N» (o «Meta final» en la última)
function buildPierLabel(PIXI: typeof import('pixi.js'), text: string) {
  const label = new PIXI.Container()
  const plate = new PIXI.Graphics()
  const w = Math.max(96, text.length * 6.2 + 20)
  plate.roundRect(-w / 2, -13, w, 26, 13)
  plate.fill({ color: 0xfaf3e7, alpha: 0.94 })
  plate.stroke({ width: 2, color: 0x2d2a26 })
  label.addChild(plate)
  const t = new PIXI.Text({
    text,
    style: {
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: 10.5,
      fontWeight: 'bold',
      fill: '#2D2A26',
    },
  })
  t.anchor.set(0.5)
  label.addChild(t)
  return label
}

// Carga estándar vía HTMLImageElement (evita Web Workers blob: bloqueados por CSP)
function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

// Dibuja el barco caricatura estilo Cuphead 1930s que zarpa entre islas
function buildCupheadShip(PIXI: typeof import('pixi.js')) {
  const ship = new PIXI.Container()

  // Estela de agua bajo el casco
  const wake = new PIXI.Graphics()
  wake.ellipse(-4, 15, 38, 10)
  wake.fill({ color: 0xfaf3e7, alpha: 0.48 })
  ship.addChild(wake)

  const g = new PIXI.Graphics()
  // Casco de madera con contorno tinta cacao
  g.poly([-30, 0, 32, 0, 22, 16, -22, 16])
  g.fill(0x8c5535)
  g.stroke({ width: 3, color: 0x2d2a26 })

  // Franja decorativa mostaza en el casco
  g.moveTo(-26, 5)
  g.lineTo(27, 5)
  g.stroke({ width: 3, color: 0xe9b83e })

  // Cabina trasera
  g.roundRect(-22, -10, 16, 10, 3)
  g.fill(0xfaf3e7)
  g.stroke({ width: 2.5, color: 0x2d2a26 })

  // Mástil
  g.moveTo(2, 0)
  g.lineTo(2, -46)
  g.stroke({ width: 3.5, color: 0x2d2a26 })

  // Vela principal abombada (crema + franja coral)
  g.moveTo(4, -40)
  g.quadraticCurveTo(28, -24, 4, -6)
  g.closePath()
  g.fill(0xfaf3e7)
  g.stroke({ width: 2.8, color: 0x2d2a26 })

  g.moveTo(5, -27)
  g.quadraticCurveTo(20, -23, 5, -18)
  g.closePath()
  g.fill(0xe76f51)

  // Vela secundaria izquierda
  g.moveTo(0, -36)
  g.quadraticCurveTo(-15, -24, 0, -10)
  g.closePath()
  g.fill(0xf5e5c4)
  g.stroke({ width: 2.4, color: 0x2d2a26 })

  // Banderín en la punta del mástil
  g.poly([2, -46, 18, -42, 2, -37])
  g.fill(0xe9b83e)
  g.stroke({ width: 2, color: 0x2d2a26 })

  ship.addChild(g)
  return ship
}

// Dibuja a Axi (el lémur mascota de Axiom) junto al nivel actual sosteniendo el medallón
function buildAxiMascotHolding(PIXI: typeof import('pixi.js')) {
  const mascot = new PIXI.Container()

  // Cola anillada característica del lémur (en contenedor propio para animarla)
  const tail = new PIXI.Graphics()
  tail.moveTo(-8, 12)
  tail.bezierCurveTo(-28, 10, -34, -14, -18, -26)
  tail.stroke({ width: 8, color: 0x2d2a26, cap: 'round' })
  tail.moveTo(-8, 12)
  tail.bezierCurveTo(-28, 10, -34, -14, -18, -26)
  tail.stroke({ width: 5, color: 0xe6e1d6, cap: 'round' })
  // Anillos oscuros de la cola
  const rings: [number, number][] = [
    [-16, 10],
    [-25, 2],
    [-27, -10],
    [-22, -21],
  ]
  rings.forEach(([rx, ry]) => {
    tail.circle(rx, ry, 2.7)
    tail.fill(0x2d2a26)
  })
  mascot.addChild(tail)

  const body = new PIXI.Graphics()
  // Sombra
  body.ellipse(0, 22, 16, 5.5)
  body.fill({ color: 0x2d2a26, alpha: 0.28 })

  // Pies
  body.ellipse(-6, 19, 6, 3.8)
  body.fill(0x524e48)
  body.stroke({ width: 2, color: 0x2d2a26 })
  body.ellipse(6, 19, 6, 3.8)
  body.fill(0x524e48)
  body.stroke({ width: 2, color: 0x2d2a26 })

  // Cuerpo gris cálido + pancita crema
  body.roundRect(-10, -2, 20, 21, 9)
  body.fill(0x8d877e)
  body.stroke({ width: 2.5, color: 0x2d2a26 })
  body.ellipse(1, 9, 6.5, 8)
  body.fill(0xfaf3e7)

  // Pañuelo coral de Axiom
  body.roundRect(-11, -3, 22, 5.5, 2.5)
  body.fill(0xe76f51)
  body.stroke({ width: 2, color: 0x2d2a26 })

  // Cabeza redonda de lémur
  body.circle(0, -15, 13)
  body.fill(0xfaf3e7)
  body.stroke({ width: 2.5, color: 0x2d2a26 })

  // Orejas redondas
  body.circle(-11, -24, 5)
  body.fill(0x7c766d)
  body.stroke({ width: 2.2, color: 0x2d2a26 })
  body.circle(11, -24, 5)
  body.fill(0x7c766d)
  body.stroke({ width: 2.2, color: 0x2d2a26 })

  // Antifaz oscuro de lémur + ojos expresivos
  body.ellipse(-4.5, -15.5, 4.6, 5.2)
  body.fill(0x3a3631)
  body.ellipse(5, -15.5, 4.6, 5.2)
  body.fill(0x3a3631)
  body.circle(-4.2, -16, 2.3)
  body.fill(0xe9b83e)
  body.circle(5.3, -16, 2.3)
  body.fill(0xe9b83e)
  body.circle(-4.2, -16, 1.1)
  body.fill(0x2d2a26)
  body.circle(5.3, -16, 1.1)
  body.fill(0x2d2a26)

  // Hocico
  body.ellipse(0.5, -10.5, 3.2, 2.2)
  body.fill(0x2d2a26)

  // Brazos extendidos hacia la derecha sosteniendo el medallón del nivel
  body.moveTo(8, 2)
  body.quadraticCurveTo(18, -2, 24, -6)
  body.stroke({ width: 5.5, color: 0x2d2a26, cap: 'round' })
  body.moveTo(8, 2)
  body.quadraticCurveTo(18, -2, 24, -6)
  body.stroke({ width: 3.2, color: 0x8d877e, cap: 'round' })
  // Patita superior apoyada en el borde del medallón
  body.circle(25, -6, 4.2)
  body.fill(0xfaf3e7)
  body.stroke({ width: 2, color: 0x2d2a26 })

  body.moveTo(9, 10)
  body.quadraticCurveTo(18, 11, 24, 8)
  body.stroke({ width: 5.5, color: 0x2d2a26, cap: 'round' })
  body.moveTo(9, 10)
  body.quadraticCurveTo(18, 11, 24, 8)
  body.stroke({ width: 3.2, color: 0x8d877e, cap: 'round' })
  // Patita inferior sosteniendo el medallón
  body.circle(25, 8, 4.2)
  body.fill(0xfaf3e7)
  body.stroke({ width: 2, color: 0x2d2a26 })

  mascot.addChild(body)
  return { mascot, tail }
}

export function Overworld2D({
  moduleInfo,
  allModulesStatus,
  phase,
  nodes,
  focusId,
  doneCount,
  totalCount,
  isCurrentCompleted = false,
  onBack,
  onOpenCert,
  onNodeSelect,
  onSelectModule,
  onReady,
}: Overworld2DProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const cameraApiRef = useRef<{
    zoomBy: (delta: number) => void
    focusIsland: (moduleIndex: number) => void
    focusNode: (id: string) => void
  } | null>(null)

  const onNodeSelectRef = useRef(onNodeSelect)
  const onSelectModuleRef = useRef(onSelectModule)
  const onReadyRef = useRef(onReady)
  useEffect(() => {
    onNodeSelectRef.current = onNodeSelect
    onSelectModuleRef.current = onSelectModule
    onReadyRef.current = onReady
  }, [onNodeSelect, onSelectModule, onReady])

  const [hoveredNode, setHoveredNode] = useState<{
    index: number
    node: Overworld2DNode
  } | null>(null)
  const [hoveredIsland, setHoveredIsland] = useState<{
    mod: CourseModule
    unlocked: boolean
    completed: boolean
  } | null>(null)
  const [previewModule, setPreviewModule] = useState<CourseModule | null>(null)
  const [focusedIslandIdx, setFocusedIslandIdx] = useState(moduleInfo.index)

  const theme = getIslandTheme2D(moduleInfo.index)
  const nodesSignature = nodes.map(n => `${n.id}:${n.state}`).join('|')
  const statusSignature = (allModulesStatus || [])
    .map(m => `${m.code}:${m.unlocked ? 1 : 0}:${m.state}`)
    .join('|')

  useEffect(() => {
    if (focusId) cameraApiRef.current?.focusNode(focusId)
  }, [focusId])

  useEffect(() => {
    let disposed = false
    const host = hostRef.current
    if (!host) return

    let appInstance: import('pixi.js').Application | null = null
        // Fase IX (opcion 10.4): reaccion pura del sprite de Axi (mundo 2D).
        // Vive en el ambito del efecto para poder registrar y retirar el listener
        // desde el cleanup, igual que el resto de recursos de Pixi.
        type AxiSpriteState = {
          sprite: import('pixi.js').Sprite
          baseY: number
          react?: { kind: AxiReactionKind; startedAt: number }
        }
        let axiSpriteRef: AxiSpriteState | null = null
        const onAxiCue = (e: Event) => {
          if (!axiSpriteRef) return
          const kind = axiReactionFor((e as CustomEvent<MascotEventDetail>).detail?.event)
          if (kind) axiSpriteRef.react = { kind, startedAt: performance.now() }
        }
        window.addEventListener(MASCOT_EVENT, onAxiCue)

    const init = async () => {
      const PIXI = await import('pixi.js')
      // CSP de producción (sin 'unsafe-eval': src/proxy.ts) + Pixi v8:
      // el punto de entrada oficial sustituye la comprobación que exige eval.
      // Sin él, el mundo 2D falla al montar sólo en producción.
      await import('pixi.js/unsafe-eval')
      if (disposed || !hostRef.current) return

      const app = new PIXI.Application()
      // La fase la decide la hora del dispositivo del usuario (lib/world/scene.ts):
      // de dia o en tarde sale el Sol; de noche (a partir de las 19:00) la Luna.
      const isNight = phase === 'night'
      const isDusk = phase === 'dusk'
      const isDawn = phase === 'dawn'

      // Paleta del espacio exterior: fondo oscuro, independiente del bioma
      // (el planeta con las islas flota en el espacio, no bajo un cielo de dia)
      const skyTopCol = 0x060912
      const oceanMidCol = 0x0a1024
      const oceanBotCol = 0x04060f

      await app.init({
        resizeTo: host,
        backgroundColor: oceanMidCol,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      })

      if (disposed) {
        app.destroy(true, { children: true })
        return
      }

      appInstance = app
      host.innerHTML = ''
      host.appendChild(app.canvas)
      app.canvas.style.display = 'block'
      app.canvas.style.width = '100%'
      app.canvas.style.height = '100%'
      app.canvas.style.cursor = 'grab'

      // =====================================================================
      // CAPA 0: ESPACIO EXTERIOR (fondo oscuro, estrellas, Sol/Luna en orbita)
      // =====================================================================
      // El planeta con las islas flota en el espacio: fondo oscuro con estrellas
      // que parpadean despacio, y el Sol o la Luna detras del mundo girando en
      // una orbita lenta.
      const skyOceanLayer = new PIXI.Container()
      app.stage.addChild(skyOceanLayer)

      const skyBg = new PIXI.Graphics()
      const orbG = new PIXI.Graphics()
      const starsG = new PIXI.Graphics()
      const nebulaG = new PIXI.Graphics()
      skyOceanLayer.addChild(skyBg, nebulaG, starsG, orbG)

      // En la ISLA no hay Sol ni Luna: el astro orbitando es exclusivo de la
      // pantalla del planeta. Aqui el cielo es espacio de fondo y, de noche,
      // estrellas; de dia queda despejado para que la isla reciba luz plena.

      // Estrellas: fijas al viewport (no al mundo) para que el cielo no se
      // desplace con la camara. Reparto deterministico y parpadeo LENTO.
      // Estrellas: fijas al viewport (no al mundo) para que el cielo no se
      // desplace con la camara. Reparto deterministico y parpadeo LENTO. Solo
      // se ven de noche; de dia el cielo de la isla queda despejado.
      const stars: { x: number; y: number; r: number; baseA: number; sp: number; ph: number }[] = []
      const seedStars = () => {
        const vw = app.screen.width || 1100
        const vh = app.screen.height || 620
        stars.length = 0
        for (let i = 0; i < 140; i++) {
          const fx = ((i * 173 + 41) % 10007) / 10007
          const fy = ((i * 271 + 97) % 9973) / 9973
          stars.push({
            x: fx * vw,
            // sesgo hacia arriba: el cielo estrellado vive en la mitad alta
            y: fy * fy * (vh * 0.78),
            r: 0.8 + ((i * 7) % 3) * 0.55,
            baseA: 0.28 + ((i * 13) % 5) * 0.13,
            // parpadeo lento: ciclos de ~3-7 s
            sp: 0.55 + ((i * 11) % 7) * 0.17,
            ph: (i % 11) * 0.6,
          })
        }
      }
      seedStars()

      // Reloj propio del cielo: el fondo espacial late con su propio tiempo y no
      // depende del contador del ticker (que se declara mas abajo), para poder
      // repintarlo antes de que el ticker arranque. Solo alimenta el parpadeo
      // de las estrellas: la isla no tiene astro en orbita.
      let skyClock = 0

      // Fondo estatico del espacio: gradiente y nebulosas. Se dibuja una sola vez
      // por cambio de tamano; el ticker sólo redibuja lo que se mueve.
      const drawStaticSpace = () => {
        const vw = app.screen.width || 1100
        const vh = app.screen.height || 620

        skyBg.clear()
        const grad = new PIXI.FillGradient({
          type: 'linear',
          start: { x: 0, y: 0 },
          end: { x: 0, y: vh },
          colorStops: [
            { offset: 0, color: skyTopCol },
            { offset: 0.42, color: oceanMidCol },
            { offset: 1, color: oceanBotCol },
          ],
          textureSpace: 'global',
        })
        skyBg.rect(0, 0, vw, vh)
        skyBg.fill(grad)

        // Nebulosas suaves: dos manchas de color muy tenue que dan profundidad
        // al espacio sin competir con las islas ni con los nodos.
        nebulaG.clear()
        nebulaG.circle(vw * 0.22, vh * 0.2, Math.min(vw, vh) * 0.3)
        nebulaG.fill({ color: 0x1b2a5e, alpha: 0.16 })
        nebulaG.circle(vw * 0.8, vh * 0.62, Math.min(vw, vh) * 0.34)
        nebulaG.fill({ color: 0x2a1b4e, alpha: 0.12 })
      }

      // Parpadeo de estrellas: lo único que cambia cada frame. Se mantiene
      // separado del fondo estatico para no recalcular el gradiente ni las
      // nebulosas 60 veces por segundo.
      const drawSkyMotion = () => {
        const vw = app.screen.width || 1100
        const vh = app.screen.height || 620

        // Cielo de la isla: estrellas solo de noche. Sin Sol ni Luna (eso es
        // exclusivo de la pantalla del planeta), asi los nodos y la isla se ven
        // con luz de dia cuando corresponde.
        starsG.clear()
        if (isNight) {
          for (const st of stars) {
            const tw = 0.62 + 0.38 * Math.sin(skyClock * st.sp + st.ph)
            starsG.circle(st.x, st.y, st.r)
            starsG.fill({ color: 0xfaf3e7, alpha: st.baseA * tw })
          }
        }
        // Sin astro en la isla: el Sol/Luna pertenece a la pantalla del planeta.
        orbG.clear()
      }

      const drawViewportBackdrop = () => {
        drawStaticSpace()
        drawSkyMotion()
      }
      drawViewportBackdrop()

      // Oceano con vida: crestas pequeñas y rápidas más marejadas grandes y
      // lentas. Van por detrás del mundo (skyOceanLayer), así que ninguna
      // tapa islas ni nodos; la marejada además corre a otra velocidad y lee
      // profundidad.
      const oceanWaves: {
        g: import('pixi.js').Graphics
        baseY: number
        phase: number
        ampX: number
        speed: number
        bobAmp: number
        bobSpeed: number
      }[] = []
      const wavesLayer = new PIXI.Container()
      const swellLayer = new PIXI.Container()
      skyOceanLayer.addChild(wavesLayer, swellLayer)
      const spanX = Math.max(320, app.screen.width || 1200)
      const spanY = Math.max(240, app.screen.height || 700)
      for (let i = 0; i < 34; i++) {
        const isSwell = i % 3 === 0
        const wg = new PIXI.Graphics()
        wg.moveTo(0, 0)
        if (isSwell) {
          wg.quadraticCurveTo(24, -9, 48, 0)
          wg.quadraticCurveTo(72, 9, 96, 0)
          wg.stroke({ width: 2.4, color: theme.waveColor, alpha: isNight ? 0.1 : 0.22, cap: 'round' })
        } else {
          wg.quadraticCurveTo(14, -5, 28, 0)
          wg.quadraticCurveTo(42, -5, 56, 0)
          wg.stroke({ width: 2.2, color: theme.waveColor, alpha: isNight ? 0.14 : 0.3, cap: 'round' })
        }
        const wx = 40 + ((i * 137 + 40) % Math.max(1, Math.round(spanX + 120)))
        const wy = 36 + ((i * 91 + 60) % Math.max(1, Math.round(spanY - 60)))
        wg.position.set(wx, wy)
        ;(isSwell ? swellLayer : wavesLayer).addChild(wg)
        oceanWaves.push({
          g: wg,
          baseY: wy,
          phase: i * 0.7,
          ampX: 5 + (i % 3) * 3,
          // Oleaje lento y tranquilo: la cresta avanza despacio.
          speed: (isSwell ? 6 : 9) + (i % 4) * 2,
          bobAmp: isSwell ? 3 : 2,
          // Sube y baja con calma, sin oleaje nervioso.
          bobSpeed: isSwell ? 0.22 : 0.32,
        })
      }

      // =====================================================================
      // CONTENEDOR DEL ARCHIPIÉLAGO (10 islas separadas)
      // =====================================================================
      const world = new PIXI.Container()
      app.stage.addChild(world)

      // Cargar las texturas base recortadas (PNG transparentes) + mascota Axi ilustrada en SVG 2D
      const [img1, img2, axiImg] = await Promise.all([
        loadHtmlImage('/assets/overworld/island-1.png'),
        loadHtmlImage('/assets/overworld/island-2.png'),
        loadHtmlImage(AXI_MASCOT_DATA_URI),
      ])
      if (disposed) return

      const texMap: Record<string, import('pixi.js').Texture | null> = {
        'island-1': img1 ? PIXI.Texture.from(img1) : null,
        'island-2': img2 ? PIXI.Texture.from(img2) : null,
      }
      const axiTex = axiImg ? PIXI.Texture.from(axiImg) : null

      // Mapa de estado por código de módulo
      const statusMap = new Map<string, ModuleArchipelagoStatus>()
      ;(allModulesStatus || []).forEach(s => statusMap.set(s.code, s))

      const getModState = (mod: CourseModule) => {
        const s = statusMap.get(mod.code)
        if (s) {
          const completed =
            s.state === 'completed' || (mod.code === moduleInfo.code && isCurrentCompleted)
          return { unlocked: s.unlocked || mod.index === 1, completed, done: s.done, total: s.total }
        }
        if (mod.code === moduleInfo.code) {
          return { unlocked: true, completed: isCurrentCompleted, done: doneCount, total: totalCount }
        }
        return {
          unlocked: mod.index <= moduleInfo.index,
          completed: mod.index < moduleInfo.index,
          done: 0,
          total: mod.lessons.length,
        }
      }

      // Capas independientes del mundo
      // Fase VIII §9.3: nubes y aves van en una capa de FONDO, detrás de las
      // islas y de los nodos. Antes iban al frente y podían tapar carteles y
      // destinos; ahora sólo ambientan y dan profundidad.
      const skyBackdropLayer = new PIXI.Container()
      const routesLayer = new PIXI.Container()
      const islandsLayer = new PIXI.Container()
      const nodesLayer = new PIXI.Container()
      const shipLayer = new PIXI.Container()
      world.addChild(skyBackdropLayer, routesLayer, islandsLayer, nodesLayer, shipLayer)

      const foams: import('pixi.js').Graphics[] = []
      const pulseRings: import('pixi.js').Graphics[] = []
      const floatArrows: { obj: import('pixi.js').Graphics; baseY: number }[] = []
      const nodePositions = new Map<string, { x: number; y: number }>()

      // =====================================================================
      // RUTAS MARÍTIMAS ENTRE LAS 10 ISLAS (curvas punteadas en el mar)
      // Salen del muelle de una isla y entran en el muelle de la siguiente.
      // =====================================================================
      interface SeaRouteDraw extends SeaRoute {
        unlocked: boolean
      }
      const seaRoutes: SeaRouteDraw[] = []

      // Muelles: uno por isla. Todos miran hacia la isla siguiente (la última
      // no tiene vecina, así que su muelle queda a la derecha): el barco
      // nunca navega hacia la isla que ya dejó atrás.
      const pierOf = new Map<number, IslandPier>()
      COURSE_MODULES.forEach(m => {
        const asset = getIslandAssetForModule(m.index)
        pierOf.set(m.index, islandPier(m.index, asset, 'right'))
      })

      for (let i = 0; i < COURSE_MODULES.length - 1; i++) {
        const modA = COURSE_MODULES[i]
        const modB = COURSE_MODULES[i + 1]
        const stateA = getModState(modA)
        const stateB = getModState(modB)

        const route = seaRouteBetween(
          modA.index,
          pierOf.get(modA.index) as IslandPier,
          modB.index,
          pierOf.get(modB.index) as IslandPier,
        )
        const routeActive = stateA.completed || stateB.unlocked
        seaRoutes.push({ ...route, unlocked: routeActive })

        // Línea punteada marítima estilo mapa pirata / Cuphead
        const rg = new PIXI.Graphics()
        const segments = 22
        for (let s = 0; s < segments; s += 2) {
          const t0 = s / segments
          const t1 = Math.min(1, (s + 0.85) / segments)
          const a = seaRoutePointAt(route, t0)
          const b = seaRoutePointAt(route, t1)
          rg.moveTo(a.x, a.y)
          rg.lineTo(b.x, b.y)
          rg.stroke({
            width: routeActive ? 5 : 4,
            color: routeActive ? 0xe9b83e : 0xfaf3e7,
            alpha: routeActive ? 0.85 : 0.35,
            cap: 'round',
          })
        }
        routesLayer.addChild(rg)
      }

      // =====================================================================
      // RENDER DE LAS 10 ISLAS INDEPENDIENTES
      // =====================================================================
      COURSE_MODULES.forEach(mod => {
        const { cx, cy } = islandPlacement(mod.index)
        const modTheme = getIslandTheme2D(mod.index)
        const asset = getIslandAssetForModule(mod.index)
        const st = getModState(mod)
        const isSelected = mod.code === moduleInfo.code
        const isLocked = !st.unlocked

        const islandWrap = new PIXI.Container()
        islandWrap.position.set(cx, cy)

        // Halo de espuma orgánica alrededor de cada isla (cero bordes cuadrados)
        const foam = new PIXI.Graphics()
        foam.ellipse(0, 26, asset.width * 0.45, asset.height * 0.42)
        foam.fill({ color: isLocked ? 0xd9e0e3 : modTheme.waveColor, alpha: isNight ? 0.08 : 0.16 })
        foam.ellipse(0, 26, asset.width * 0.48, asset.height * 0.45)
        foam.stroke({
          width: 2.5,
          color: isLocked ? 0xd0d6d9 : modTheme.waveColor,
          alpha: isNight ? 0.12 : 0.24,
        })
        islandWrap.addChild(foam)
        foams.push(foam)

        const tex = texMap[asset.key]
        if (tex) {
          const sprite = new PIXI.Sprite(tex)
          sprite.anchor.set(0.5)
          sprite.width = asset.width
          sprite.height = asset.height
          if (modTheme.flipX) sprite.scale.x = -Math.abs(sprite.scale.x)

          // Fase VIII §9.3: halo cálido detrás de la isla abierta para que
          // el destino vigente se lea de un vistazo en el archipiélago.
          if (isSelected) {
            const halo = new PIXI.Graphics()
            halo.ellipse(0, 26, asset.width * 0.5, asset.height * 0.5)
            halo.fill({ color: 0xe9b83e, alpha: isNight ? 0.1 : 0.16 })
            islandWrap.addChildAt(halo, 1)
          }

          const cm = new PIXI.ColorMatrixFilter()
          if (isLocked) {
            cm.desaturate()
            cm.brightness(0.92, true)
            sprite.alpha = 0.82
          } else {
            if (modTheme.hueShift !== 0) cm.hue(modTheme.hueShift, true)
            if (modTheme.saturation !== 0) cm.saturate(modTheme.saturation, true)
            const phaseBrightness = isNight ? 0.86 : isDusk ? 0.94 : modTheme.brightness
            if (phaseBrightness !== 1) cm.brightness(phaseBrightness, true)
            // Fase VIII §9.3: las islas que no son la abierta se alejan
            // visualmente (profundidad); la vigente conserva el color completo.
            if (!isSelected) cm.saturate(-0.12, true)
          }
          sprite.filters = [cm]
          islandWrap.addChild(sprite)
        }

        // Letrero vintage de cada isla arriba de su cima
        const plateY = -asset.height * 0.46
        const plate = new PIXI.Graphics()
        const plateW = 290
        plate.roundRect(-plateW / 2, plateY - 24, plateW, 48, 16)
        plate.fill({
          color: isLocked ? 0x454545 : isSelected ? 0xfaf3e7 : 0xf4ece0,
          alpha: 0.94,
        })
        plate.stroke({
          width: isSelected ? 3.5 : 2.5,
          color: isLocked ? 0xd8d8d8 : isSelected ? 0xe76f51 : 0x2d2a26,
        })
        islandWrap.addChild(plate)

        const titlePrefix = isLocked ? '🔒 ' : st.completed ? '✓ ' : ''
        const islandLabel = new PIXI.Text({
          text: `${titlePrefix}ISLA ${ROMAN[mod.index - 1]} · ${mod.level}`,
          style: {
            fontFamily: 'Georgia, serif',
            fontSize: 15,
            fontWeight: 'bold',
            fill: isLocked ? '#F2F2F2' : '#2D2A26',
          },
        })
        islandLabel.anchor.set(0.5)
        islandLabel.position.set(0, plateY - 7)
        islandWrap.addChild(islandLabel)

        const islandSub = new PIXI.Text({
          text: isLocked
            ? 'Clic para vista previa en gris'
            : st.completed
              ? 'Completada · Clic para visitar'
              : isSelected
                ? modTheme.islandName.replace(/^Isla [IVX]+ · /, '')
                : 'Disponible · Clic para entrar',
          style: {
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: 11,
            fontWeight: 'bold',
            fill: isLocked ? '#D2D2D2' : st.completed ? '#4E6E4D' : '#E76F51',
          },
        })
        islandSub.anchor.set(0.5)
        islandSub.position.set(0, plateY + 11)
        islandWrap.addChild(islandSub)

        // Fase VIII §9.2 — indicador de progreso REAL del módulo bajo su
        // cartel. Misma fuente de verdad que el mundo 3D (allModulesStatus viene
        // de /api/adaptive/plan): aquí no se calcula ni se duplica progreso.
        const pctReal = st.total > 0 ? Math.round((st.done / st.total) * 100) : 0
        const barW = 168
        const barY = plateY + 27
        const bar = new PIXI.Graphics()
        bar.roundRect(-barW / 2, barY, barW, 9, 4.5)
        bar.fill({ color: isLocked ? 0x6f6f6f : 0xdccdb4, alpha: 0.92 })
        if (pctReal > 0) {
          bar.roundRect(-barW / 2, barY, Math.max(7, (barW * pctReal) / 100), 9, 4.5)
          bar.fill({ color: st.completed ? 0x14a085 : 0x6b8e6a })
        }
        bar.stroke({ width: 1.5, color: isLocked ? 0xd8d8d8 : 0x2d2a26, alpha: 0.5 })
        islandWrap.addChild(bar)

        // Si NO es la isla actualmente abierta, toda la isla es clicable (entrar o vista previa gris)
        if (!isSelected) {
          islandWrap.eventMode = 'static'
          islandWrap.cursor = 'pointer'
          let downPos = { x: 0, y: 0 }
          islandWrap.on('pointerover', () => {
            islandWrap.scale.set(1.025)
            setHoveredIsland({ mod, unlocked: !isLocked, completed: st.completed })
          })
          islandWrap.on('pointerout', () => {
            islandWrap.scale.set(1.0)
            setHoveredIsland(prev => (prev?.mod.code === mod.code ? null : prev))
          })
          islandWrap.on('pointerdown', e => {
            downPos = { x: e.global.x, y: e.global.y }
          })
          islandWrap.on('pointerup', e => {
            if (Math.hypot(e.global.x - downPos.x, e.global.y - downPos.y) < 10) {
              if (isLocked) {
                setPreviewModule(mod)
              } else {
                onSelectModuleRef.current?.(mod.code)
              }
            }
          })
        }

        // Muelle de la isla: atraque fijo del barco y destino del tramo final
        // del camino dentro de la isla (último nodo → muelle → siguiente isla).
        const nextInLoop = COURSE_MODULES.find(m => m.index === mod.index + 1) ?? null
        const pier = pierOf.get(mod.index)
        if (pier) {
          const pierArt = buildPier(PIXI, { x: pier.x - cx, y: pier.y - cy, side: pier.side })
          islandWrap.addChild(pierArt.wrap)
          if (isSelected) {
            const pierLabel = buildPierLabel(
              PIXI,
              nextInLoop ? `Barco a Isla ${ROMAN[nextInLoop.index - 1]}` : 'Meta final del recorrido',
            )
            pierLabel.position.set(pier.x - cx, pier.y - cy - 58)
            islandWrap.addChild(pierLabel)
          }
        }

        islandsLayer.addChild(islandWrap)

        // =====================================================================
        // NIVELES + MASCOTA AXI SOSTENIENDO EL NIVEL ACTUAL (en la isla activa)
        // =====================================================================
        if (isSelected) {
          const pts = nodePointsOnRoad(asset, cx, cy, nodes.length, modTheme.flipX)

          // Camino punteado entre los 14 medallones
          const pathG = new PIXI.Graphics()
          for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i]
            const b = pts[i + 1]
            const doneSeg = nodes[i].state === 'done'
            const dist = Math.hypot(b.x - a.x, b.y - a.y)
            const steps = Math.max(3, Math.floor(dist / 16))
            for (let s = 0; s < steps; s += 2) {
              const t0 = s / steps
              const t1 = Math.min(1, (s + 1) / steps)
              const x0 = a.x + (b.x - a.x) * t0
              const y0 = a.y + (b.y - a.y) * t0
              const x1 = a.x + (b.x - a.x) * t1
              const y1 = a.y + (b.y - a.y) * t1
              pathG.moveTo(x0, y0)
              pathG.lineTo(x1, y1)
              pathG.stroke({ width: 7, color: 0x2d2a26, alpha: 0.45, cap: 'round' })
              pathG.moveTo(x0, y0)
              pathG.lineTo(x1, y1)
              pathG.stroke({
                width: 4,
                color: doneSeg ? 0xe9b83e : modTheme.pathColor,
                alpha: doneSeg ? 0.95 : 0.85,
                cap: 'round',
              })
            }
          }
          nodesLayer.addChild(pathG)

          nodes.forEach((node, idx) => {
            const pt = pts[idx]
            if (!pt) return
            nodePositions.set(node.id, pt)

            const isDone = node.state === 'done'
            const isCurrent = node.state === 'current'
            const isNodeLocked = node.state === 'locked'
            const isFinal = Boolean(node.final || node.block === 'final')
            const radius = isFinal ? 28 : 22

            // Mascota Axi bonita parada justo al lado izquierdo del nivel cursando, sosteniéndolo
            if (isCurrent && axiTex) {
              const axiSp = new PIXI.Sprite(axiTex)
              axiSp.anchor.set(0.84, 0.62)
              axiSp.width = 76
              axiSp.height = 80
              const mx = pt.x - radius + 5
              const my = pt.y + 4
              axiSp.position.set(mx, my)
              nodesLayer.addChild(axiSp)
              axiSpriteRef = { sprite: axiSp, baseY: my }
            }

            const container = new PIXI.Container()
            container.position.set(pt.x, pt.y)
            container.eventMode = 'static'
            container.cursor = 'pointer'

            const shadow = new PIXI.Graphics()
            shadow.ellipse(0, radius * 0.55, radius * 1.15, radius * 0.45)
            shadow.fill({ color: 0x2d2a26, alpha: 0.3 })
            container.addChild(shadow)

            if (isCurrent) {
              const ring = new PIXI.Graphics()
              ring.circle(0, 0, radius + 9)
              ring.stroke({ width: 4, color: 0xe9b83e, alpha: 0.95 })
              container.addChild(ring)
              pulseRings.push(ring)

              const arrow = new PIXI.Graphics()
              arrow.poly([-10, -radius - 26, 10, -radius - 26, 0, -radius - 11])
              arrow.fill(0xe9b83e)
              arrow.stroke({ width: 2.8, color: 0x2d2a26 })
              container.addChild(arrow)
              floatArrows.push({ obj: arrow, baseY: 0 })
            }

            const medal = new PIXI.Graphics()
            medal.circle(0, 0, radius + 3)
            medal.fill(0xfaf3e7)
            medal.stroke({ width: 3.5, color: 0x2d2a26 })

            const fillCol = isDone
              ? 0x6b8e6a
              : isCurrent
                ? isFinal
                  ? 0xe9b83e
                  : modTheme.accentNum
                : 0x8f8c86
            medal.circle(0, 0, radius - 2)
            medal.fill(fillCol)
            medal.stroke({ width: 2, color: 0x2d2a26, alpha: 0.5 })
            container.addChild(medal)

            const symbol = isDone
              ? '✓'
              : isNodeLocked
                ? '🔒'
                : isFinal
                  ? '★'
                  : String(idx + 1).padStart(2, '0')

            const text = new PIXI.Text({
              text: symbol,
              style: {
                fontFamily: 'Georgia, serif',
                fontSize: isNodeLocked ? 13 : isFinal ? 18 : 14,
                fontWeight: 'bold',
                fill: isCurrent && isFinal ? '#2D2A26' : '#FAF3E7',
              },
            })
            text.anchor.set(0.5)
            container.addChild(text)

            if (isCurrent || isFinal) {
              const shortLbl =
                node.title.length > 20 ? node.title.slice(0, 19) + '…' : node.title
              const pill = new PIXI.Graphics()
              const tw = Math.max(88, shortLbl.length * 6.8 + 18)
              pill.roundRect(-tw / 2, radius + 7, tw, 22, 11)
              pill.fill({ color: 0xfaf3e7, alpha: 0.94 })
              pill.stroke({ width: 2, color: 0x2d2a26 })
              container.addChild(pill)

              const lbl = new PIXI.Text({
                text: shortLbl,
                style: {
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                  fontSize: 11,
                  fontWeight: 'bold',
                  fill: '#2D2A26',
                },
              })
              lbl.anchor.set(0.5)
              lbl.position.set(0, radius + 18)
              container.addChild(lbl)
            }

            let downPos = { x: 0, y: 0 }
            container.on('pointerover', () => {
              container.scale.set(1.14)
              setHoveredNode({ index: idx, node })
            })
            container.on('pointerout', () => {
              container.scale.set(1.0)
              setHoveredNode(prev => (prev?.node.id === node.id ? null : prev))
            })
            container.on('pointerdown', e => {
              downPos = { x: e.global.x, y: e.global.y }
            })
            container.on('pointerup', e => {
              if (Math.hypot(e.global.x - downPos.x, e.global.y - downPos.y) < 10) {
                onNodeSelectRef.current(node.id)
              }
            })

            nodesLayer.addChild(container)
          })

          // Tramo final del recorrido: del ultimo nodo al muelle, donde espera
          // el barco. Cierra el sentido del camino: recorres la isla y acabas
          // embarcando. Usa el mismo punteado que el camino de nodos.
          const lastPt = pts[pts.length - 1]
          const activePier = pierOf.get(mod.index)
          if (lastPt && activePier) {
            const legs = pierConnector(lastPt, { x: activePier.x, y: activePier.y, side: activePier.side })
            const finalG = new PIXI.Graphics()
            legs.forEach(leg => {
              for (let k = 0; k < leg.length - 1; k++) {
                const a = leg[k]
                const b = leg[k + 1]
                const dist = Math.hypot(b.x - a.x, b.y - a.y)
                const steps = Math.max(3, Math.floor(dist / 16))
                for (let s = 0; s < steps; s += 2) {
                  const t0 = s / steps
                  const t1 = Math.min(1, (s + 1) / steps)
                  const x0 = a.x + (b.x - a.x) * t0
                  const y0 = a.y + (b.y - a.y) * t0
                  const x1 = a.x + (b.x - a.x) * t1
                  const y1 = a.y + (b.y - a.y) * t1
                  finalG.moveTo(x0, y0)
                  finalG.lineTo(x1, y1)
                  finalG.stroke({ width: 6, color: 0x2d2a26, alpha: 0.4, cap: 'round' })
                  finalG.moveTo(x0, y0)
                  finalG.lineTo(x1, y1)
                  finalG.stroke({
                    width: 3.4,
                    color: nodes.every(n => n.state === 'done') ? 0xe9b83e : modTheme.pathColor,
                    alpha: 0.9,
                    cap: 'round',
                  })
                }
              }
            })
            nodesLayer.addChild(finalG)
          }
        }
      })

      // =====================================================================
      // BARCO QUE NAVEGA AL SIGUIENTE MÓDULO AL COMPLETAR EL ACTUAL
      // =====================================================================
      const ship = buildCupheadShip(PIXI)
      shipLayer.addChild(ship)

      const activeRoute = seaRoutes.find(r => r.fromIndex === moduleInfo.index) || null
      // El barco atraca SIEMPRE en el muelle de la isla activa (nunca en un
      // punto arbitrario del oceano): zarpa de ahi y a ahi regresa.
      const activePier = pierOf.get(moduleInfo.index) as IslandPier
      // El barco atraca en el mar, NO sobre el muelle: se desplaza hacia el
      // lado de agua y hacia abajo, de modo que se vea flotando en el oleaje y
      // no montado encima del puente.
      const waterSide = activePier.side === 'left' ? -1 : 1
      const dockedPos = activeRoute
        ? { x: activeRoute.p0.x, y: activeRoute.p0.y + 26 }
        : { x: activePier.x + waterSide * 54, y: activePier.y + 34 }

      // Si el módulo actual ya se completó, el barco zarpa desde Isla N hacia Isla N+1
      let shipProgress = 0
      const shouldSailToNext = Boolean(isCurrentCompleted && activeRoute)
      ship.position.set(dockedPos.x, dockedPos.y)

      // Estela de burbujas blancas que deja el barco al navegar
      const wakeParticles: { g: import('pixi.js').Graphics; life: number }[] = []
      let wakeCooldown = 0

      // =====================================================================
      // CAPA 5: NUBES Y AVES INDEPENDIENTES A LO LARGO DEL ARCHIPIÉLAGO
      // =====================================================================
      const totalArchipelagoW = 760 + COURSE_MODULES.length * ISLAND_STRIDE_X
      const clouds: { g: import('pixi.js').Graphics; speed: number }[] = []
      // Fase VIII §9.3: menos nubes y más altas: ambiente, no invasión.
      for (let c = 0; c < 12; c++) {
        const cl = new PIXI.Graphics()
        // Nube estilo cartoon Cuphead con contorno tinta cacao y relleno crema
        cl.circle(0, 2, 24)
        cl.circle(24, -8, 30)
        cl.circle(52, 1, 22)
        cl.circle(26, 9, 20)
        cl.fill({ color: 0xfaf3e7, alpha: isNight ? 0.28 : 0.92 })
        cl.stroke({ width: 3, color: 0x2d2a26, alpha: isNight ? 0.35 : 0.72 })
        cl.circle(1, 2, 22)
        cl.circle(24, -7, 28)
        cl.circle(51, 1, 20)
        cl.circle(26, 8, 18)
        cl.fill({ color: 0xfaf3e7, alpha: isNight ? 0.25 : 0.94 })
        cl.position.set(c * 1450 + 80, -95 + (c % 3) * 44)
        skyBackdropLayer.addChild(cl)
        clouds.push({ g: cl, speed: 7 + (c % 3) * 4 })
      }

      const birds: { g: import('pixi.js').Graphics; speed: number; baseY: number; phase: number }[] = []
      for (let b = 0; b < 12; b++) {
        const bg = new PIXI.Graphics()
        bg.moveTo(-7, 2)
        bg.quadraticCurveTo(-3, -4, 0, 0)
        bg.quadraticCurveTo(3, -4, 7, 2)
        bg.stroke({ width: 2, color: isNight ? 0xd9e4f0 : 0x2d2a26, alpha: 0.5, cap: 'round' })
        const by = -70 + (b % 4) * 48
        bg.position.set(220 + b * 1550, by)
        skyBackdropLayer.addChild(bg)
        birds.push({ g: bg, speed: 20 + (b % 3) * 5, baseY: by, phase: b * 1.4 })
      }

      // =====================================================================
      // CÁMARA INTERACTIVA (pan libre por las 10 islas + zoom + enfoque suave)
      // =====================================================================
      let scale = 0.72
      let targetScale = 0.72
      let targetX = 0
      let targetY = 0
      let dragging = false
      let dragStart = { x: 0, y: 0, wx: 0, wy: 0 }

      let focusedIdx = moduleInfo.index
      const focusIsland = (modIdx: number) => {
        focusedIdx = modIdx
        const vw = app.screen.width || 1100
        const vh = app.screen.height || 620
        const { cx, cy } = islandPlacement(modIdx)
        const asset = getIslandAssetForModule(modIdx)
        const fit = Math.min(vw / (asset.width * 1.24), vh / (asset.height * 1.18))
        targetScale = Math.max(0.45, Math.min(1.05, fit))
        // Desplazar ligeramente a la izquierda para dejar asomar la siguiente isla en el borde derecho
        const peekOffset = modIdx < COURSE_MODULES.length ? vw * 0.08 : 0
        targetX = vw * 0.5 - peekOffset - cx * targetScale
        targetY = vh * 0.5 - cy * targetScale
        setFocusedIslandIdx(modIdx)
      }

      focusIsland(moduleInfo.index)
      scale = targetScale
      world.scale.set(scale)
      world.position.set(targetX, targetY)

      app.renderer.on('resize', () => {
        // Las estrellas se reparten por el viewport: al cambiar el tamano se
        // recalculan para no dejar franjas sin cielo ni estrellas solapadas.
        seedStars()
        drawStaticSpace()
        drawSkyMotion()
        // El encuadre depende del viewport: si no se recalcula, cualquier cambio
        // de tamano (girar el telefono, abrir o cerrar la barra lateral, el
        // teclado en pantalla) deja la isla activa y sus nodos fuera de vista.
        // Reenfocar la isla vigente mantiene el camino y sus niveles siempre
        // visibles sin que el usuario tenga que buscarlos arrastrando.
        focusIsland(focusedIdx)
        scale = targetScale
        world.scale.set(scale)
        world.position.set(targetX, targetY)
      })

      app.stage.eventMode = 'static'
      app.stage.hitArea = app.screen
      app.stage.on('pointerdown', e => {
        dragging = true
        dragStart = { x: e.global.x, y: e.global.y, wx: targetX, wy: targetY }
        app.canvas.style.cursor = 'grabbing'
      })
      app.stage.on('pointermove', e => {
        if (!dragging) return
        targetX = dragStart.wx + (e.global.x - dragStart.x)
        targetY = dragStart.wy + (e.global.y - dragStart.y)
      })
      const endDrag = () => {
        dragging = false
        app.canvas.style.cursor = 'grab'
      }
      app.stage.on('pointerup', endDrag)
      app.stage.on('pointerupoutside', endDrag)

      const onWheel = (ev: WheelEvent) => {
        ev.preventDefault()
        const rect = app.canvas.getBoundingClientRect()
        const mx = ev.clientX - rect.left
        const my = ev.clientY - rect.top
        const prev = targetScale
        const next = Math.max(0.24, Math.min(1.65, prev - ev.deltaY * 0.0008))
        const wx = (mx - targetX) / prev
        const wy = (my - targetY) / prev
        targetScale = next
        targetX = mx - wx * next
        targetY = my - wy * next
      }
      app.canvas.addEventListener('wheel', onWheel, { passive: false })

      cameraApiRef.current = {
        zoomBy: (delta: number) => {
          const vw = app.screen.width || 1100
          const vh = app.screen.height || 620
          const prev = targetScale
          const next = Math.max(0.24, Math.min(1.65, prev + delta))
          const wx = (vw / 2 - targetX) / prev
          const wy = (vh / 2 - targetY) / prev
          targetScale = next
          targetX = vw / 2 - wx * next
          targetY = vh / 2 - wy * next
        },
        focusIsland,
        focusNode: (id: string) => {
          const pt = nodePositions.get(id)
          if (!pt) return
          const vw = app.screen.width || 1100
          const vh = app.screen.height || 620
          targetScale = Math.max(targetScale, 0.88)
          targetX = vw / 2 - pt.x * targetScale
          targetY = vh / 2 - pt.y * targetScale
        },
      }

      // Ticker 60 FPS
      let elapsed = 0
      app.ticker.add(ticker => {
        const dt = ticker.deltaMS / 1000
        elapsed += dt

        // Cielo espacial: el cuerpo celeste avanza por su orbita y las estrellas
        // parpadean despacio. Va antes del encuadre para que el fondo no dependa
        // de la camara (es espacio, no suelo).
        // El cielo espacial late con su propio tempo
        skyClock += dt
        // Sólo se redibuja lo que se mueve (las estrellas de noche).
        drawSkyMotion()

        scale += (targetScale - scale) * Math.min(1, dt * 9)
        world.scale.set(scale)
        world.x += (targetX - world.x) * Math.min(1, dt * 9)
        world.y += (targetY - world.y) * Math.min(1, dt * 9)

        // Olas oceánicas: la cresta viaja, sube y baja y cambia de relieve, para que
        // el mar no seea una textura quieta.
        const waveSpan = (app.screen.width || 1200) + 160
        oceanWaves.forEach(w => {
          w.g.x += w.speed * dt
          if (w.g.x > waveSpan) w.g.x = -140
          const t = elapsed * w.bobSpeed + w.phase
          w.g.y = w.baseY + Math.sin(t) * w.bobAmp
          w.g.x += Math.sin(t * 0.8) * w.ampX * 0.2
          w.g.scale.y = 1 + Math.sin(t * 1.3) * 0.1
          w.g.alpha = 0.75 + Math.sin(t * 0.9) * 0.18
        })

        // Espuma costera: dos anillos contrapuestos (respiración de la orilla)
        const foamS = 1 + Math.sin(elapsed * 0.5) * 0.006
        const foamS2 = 1 + Math.sin(elapsed * 0.5 + Math.PI) * 0.009
        foams.forEach((f, i) => f.scale.set(i % 2 === 0 ? foamS : foamS2))

        // Animación suave de la mascota Axi sosteniendo el nivel actual
        if (axiSpriteRef) {
                  // base: bob suave permanente (intacto)
                  let ay = axiSpriteRef.baseY + Math.sin(elapsed * 3.0) * 2.4
                  let arot = Math.sin(elapsed * 2.4) * 0.035
                  // Fase IX (opcion 10.4): reaccion a un evento REAL del aprendizaje
                  const react = axiSpriteRef.react
                  if (react) {
                    const progress = (performance.now() - react.startedAt) / AXI_REACTION_MS[react.kind]
                    if (progress >= 1) {
                      axiSpriteRef.react = undefined
                    } else {
                      const off = axiReactionOffset(progress, react.kind)
                      ay += off.dy
                      arot += off.rot
                    }
                  }
                  axiSpriteRef.sprite.y = ay
                  axiSpriteRef.sprite.rotation = arot
        }

        // Pulso del nivel actual
        const pulse = 1 + Math.sin(elapsed * 4.2) * 0.1
        pulseRings.forEach(r => {
          r.scale.set(pulse)
          r.alpha = 0.65 + Math.sin(elapsed * 4.2) * 0.3
        })
        floatArrows.forEach(a => {
          a.obj.y = a.baseY + Math.sin(elapsed * 5.0) * 5
        })

        // Animación del barco:
        // - Si el módulo actual se completó, el barco navega suavemente a la Isla N+1 dejando estela.
        // - Si aún está en curso, se mece suavemente en el muelle listo para zarpar.
        if (shouldSailToNext && activeRoute) {
          if (shipProgress < 1) {
            shipProgress = Math.min(1, shipProgress + dt * 0.22)
            const t = shipProgress
            const sx =
              (1 - t) * (1 - t) * activeRoute.p0.x +
              2 * (1 - t) * t * activeRoute.ctrl.x +
              t * t * activeRoute.p1.x
            const sy =
              (1 - t) * (1 - t) * activeRoute.p0.y +
              2 * (1 - t) * t * activeRoute.ctrl.y +
              t * t * activeRoute.p1.y
            ship.position.set(sx, sy + Math.sin(elapsed * 5) * 3)
            ship.rotation = Math.sin(elapsed * 4) * 0.06

            wakeCooldown -= dt
            if (wakeCooldown <= 0) {
              wakeCooldown = 0.12
              const wp = new PIXI.Graphics()
              wp.circle(0, 0, 5)
              wp.fill({ color: 0xfaf3e7, alpha: 0.65 })
              wp.position.set(sx - 24, sy + 14)
              shipLayer.addChildAt(wp, 0)
              wakeParticles.push({ g: wp, life: 1.0 })
            }
          } else {
            ship.position.set(
              activeRoute.p1.x,
              activeRoute.p1.y + Math.sin(elapsed * 2.4) * 4,
            )
            ship.rotation = Math.sin(elapsed * 1.9) * 0.05
          }
        } else {
          ship.position.set(dockedPos.x, dockedPos.y + Math.sin(elapsed * 2.2) * 4)
          ship.rotation = Math.sin(elapsed * 1.8) * 0.055
        }

        for (let i = wakeParticles.length - 1; i >= 0; i--) {
          const wp = wakeParticles[i]
          wp.life -= dt * 0.75
          wp.g.alpha = Math.max(0, wp.life * 0.6)
          wp.g.scale.set(1 + (1 - wp.life) * 2.2)
          if (wp.life <= 0) {
            wp.g.destroy()
            wakeParticles.splice(i, 1)
          }
        }

        // Nubes y aves
        clouds.forEach(c => {
          c.g.x += c.speed * dt
          if (c.g.x > totalArchipelagoW + 200) c.g.x = -160
        })
        birds.forEach(b => {
          b.g.x += b.speed * dt
          b.g.y = b.baseY + Math.sin(elapsed * 3.2 + b.phase) * 6
          if (b.g.x > totalArchipelagoW + 150) b.g.x = -100
        })
      })

      onReadyRef.current?.()
    }

    init()

    return () => {
      disposed = true
      cameraApiRef.current = null
      if (appInstance) {
        window.removeEventListener(MASCOT_EVENT, onAxiCue)
      appInstance.destroy(true, { children: true })
              appInstance = null
      }
    }
  }, [moduleInfo.code, phase, nodesSignature, statusSignature, isCurrentCompleted])

  const nextModule = COURSE_MODULES.find(m => m.index === moduleInfo.index + 1) ?? null
  const remainingToUnlock = Math.max(0, totalCount - doneCount)

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* Lienzo WebGL2 / Canvas de PixiJS v8 a pantalla completa */}
      <div ref={hostRef} className="w-full h-full" />

      {/* Botón flotante superior izquierdo: volver al Mundo de métricas (+ constancia si completó) */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#2D2A26] bg-[#FAF3E7]/95 hover:bg-[#E9B83E] px-3.5 py-1.5 text-[11px] font-black uppercase tracking-[0.14em] text-[#2D2A26] shadow-[0_3px_0_#2D2A26] transition-colors cursor-pointer"
          >
            <MS name="public" className="!text-[15px]" />
            <span>Mundo</span>
          </button>
        )}
        {isCurrentCompleted && onOpenCert && (
          <button
            type="button"
            onClick={onOpenCert}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#2D2A26] bg-[#6B8E6A] hover:bg-[#587857] px-3 py-1.5 text-[11px] font-black text-[#FAF3E7] shadow-[0_3px_0_#2D2A26] cursor-pointer"
          >
            <MS name="workspace_premium" className="!text-[15px]" />
            <span>Constancia</span>
          </button>
        )}
      </div>

      {/* Navegador rápido de las 10 islas en la parte superior central */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 hidden lg:flex items-center gap-1 rounded-full border-2 border-[#2D2A26] bg-[#FAF3E7]/92 px-2 py-1 shadow-[0_3px_0_#2D2A26]">
        {COURSE_MODULES.map(m => {
          const st = (allModulesStatus || []).find(x => x.code === m.code)
          const unlocked = st ? st.unlocked : m.index <= moduleInfo.index
          const isCurrent = m.code === moduleInfo.code
          const isFocused = focusedIslandIdx === m.index
          return (
            <button
              key={m.code}
              type="button"
              onClick={() => cameraApiRef.current?.focusIsland(m.index)}
              className={`px-2 py-0.5 rounded-full text-[10.5px] font-black transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-[#E76F51] text-[#FAF3E7]'
                  : isFocused
                    ? 'bg-[#2D2A26] text-[#FAF3E7]'
                    : unlocked
                      ? 'bg-[#E9B83E]/30 text-[#2D2A26] hover:bg-[#E9B83E]/60'
                      : 'bg-[#DCDCDC] text-[#666] hover:bg-[#C8C8C8]'
              }`}
              title={`Isla ${ROMAN[m.index - 1]} · ${m.level} (${unlocked ? 'Desbloqueada' : 'Bloqueada · Vista gris'})`}
            >
              {ROMAN[m.index - 1]}
            </button>
          )
        })}
      </div>

      {/* Botón superior derecho: Zarpar al siguiente módulo (si ya terminó) o Vista gris */}
      <div className="absolute top-3 right-14 z-10 flex items-center gap-2">
        {nextModule && isCurrentCompleted ? (
          <button
            type="button"
            onClick={() => onSelectModule?.(nextModule.code)}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#2D2A26] bg-[#E9B83E] hover:bg-[#E76F51] hover:text-white px-3.5 py-1.5 text-[11px] font-black text-[#2D2A26] shadow-[0_3px_0_#2D2A26] transition-colors cursor-pointer dark:bg-[#735315] dark:hover:bg-[#6B3025]"
          >
            <MS name="sailing" className="!text-[15px]" />
            <span>Zarpar a Isla {ROMAN[nextModule.index - 1]} ({nextModule.level})</span>
          </button>
        ) : nextModule ? (
          <button
            type="button"
            onClick={() => setPreviewModule(nextModule)}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#4A4A4A] bg-[#E8E8E8]/95 hover:bg-[#DCDCDC] px-3 py-1.5 text-[11px] font-extrabold text-[#2D2A26] shadow-[0_3px_0_#4A4A4A] transition-transform active:translate-y-[1px] cursor-pointer dark:bg-[#3D3833] dark:hover:bg-[#4A4A4A]"
            title="Ver en gris qué viene en el siguiente nivel de inglés"
          >
            <MS name="visibility" className="!text-[15px] text-[#555]" />
            <span>Siguiente: {nextModule.level} (Vista gris)</span>
          </button>
        ) : null}
      </div>

      {/* Tooltip flotante al pasar sobre un nivel o sobre otra isla del archipiélago */}
      {(hoveredNode || hoveredIsland) && !previewModule && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20">
          {hoveredNode ? (
            <div className="rounded-2xl border-2 border-[#2D2A26] bg-[#FAF3E7]/95 px-4 py-2 shadow-[0_4px_0_#2D2A26] text-center min-w-[210px]">
              <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#E76F51]">
                Nivel {hoveredNode.index + 1} ·{' '}
                {BLOCK_LABELS[hoveredNode.node.block || 'grammar'] || 'Lección'}
              </p>
              <p className="text-xs font-extrabold text-[#2D2A26] mt-0.5">
                {hoveredNode.node.title}
              </p>
              <p className="text-[10.5px] font-semibold text-[#5C5852] mt-0.5">
                {hoveredNode.node.state === 'done'
                  ? '✓ Completado · Clic para repasar'
                  : hoveredNode.node.state === 'current'
                    ? '★ Nivel en curso · Clic para iniciar'
                    : '🔒 Bloqueado · Completa el nivel anterior'}
              </p>
            </div>
          ) : hoveredIsland ? (
            <div
              className={`rounded-2xl border-2 px-4 py-2 text-center ${
                hoveredIsland.unlocked
                  ? 'border-[#2D2A26] bg-[#FAF3E7]/95 shadow-[0_4px_0_#2D2A26]'
                  : 'border-[#4A4A4A] bg-[#ECECEC]/95 shadow-[0_4px_0_#4A4A4A] grayscale'
              }`}
            >
              <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#555]">
                {hoveredIsland.unlocked
                  ? `Isla ${ROMAN[hoveredIsland.mod.index - 1]} · ${hoveredIsland.mod.level}`
                  : `🔒 Isla ${ROMAN[hoveredIsland.mod.index - 1]} · ${hoveredIsland.mod.level}`}
              </p>
              <p className="text-xs font-extrabold text-[#222] mt-0.5">
                {hoveredIsland.mod.title}
              </p>
              <p className="text-[10.5px] font-semibold text-[#555] mt-0.5">
                {hoveredIsland.unlocked
                  ? 'Clic para viajar a esta isla'
                  : 'Clic para abrir la vista previa en gris'}
              </p>
            </div>
          ) : null}
        </div>
      )}

      {/* Controles de cámara (+ / − / Centrar isla actual) */}
      <div className="absolute top-16 right-3 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => cameraApiRef.current?.zoomBy(0.18)}
          className="w-8 h-8 rounded-lg border-2 border-[#2D2A26] bg-[#FAF3E7]/95 hover:bg-[#E9B83E] text-[#2D2A26] font-black text-base shadow-[0_2px_0_#2D2A26] flex items-center justify-center cursor-pointer dark:bg-[#3D3833] dark:hover:bg-[#735315]"
          aria-label="Acercar mapa"
          title="Acercar"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => cameraApiRef.current?.zoomBy(-0.18)}
          className="w-8 h-8 rounded-lg border-2 border-[#2D2A26] bg-[#FAF3E7]/95 hover:bg-[#E9B83E] text-[#2D2A26] font-black text-base shadow-[0_2px_0_#2D2A26] flex items-center justify-center cursor-pointer dark:bg-[#3D3833] dark:hover:bg-[#735315]"
          aria-label="Alejar mapa"
          title="Alejar"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => cameraApiRef.current?.focusIsland(moduleInfo.index)}
          className="w-8 h-8 rounded-lg border-2 border-[#2D2A26] bg-[#FAF3E7]/95 hover:bg-[#6B8E6A] hover:text-white text-[#2D2A26] shadow-[0_2px_0_#2D2A26] flex items-center justify-center cursor-pointer dark:bg-[#3D3833] dark:hover:bg-[#356C4E]"
          aria-label="Centrar en mi isla actual"
          title="Centrar en mi isla"
        >
          <MS name="fit_screen" className="!text-[16px]" />
        </button>
      </div>

      {/* Modal de Vista Previa en Escala de Grises para cualquier módulo futuro */}
      {previewModule && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
          onClick={() => setPreviewModule(null)}
        >
          <div
            className="w-full max-w-xl max-h-[88%] overflow-y-auto rounded-2xl border-2 border-[#4A4A4A] bg-[#F0F0F0] text-[#2E2E2E] shadow-[0_10px_0_#3A3A3A] p-5 grayscale"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b-2 border-dashed border-[#9A9A9A] pb-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#5A5A5A] bg-[#DCDCDC] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-[0.14em] text-[#3A3A3A]">
                  <MS name="lock" className="!text-[12px]" />
                  <span>Vista previa en gris · Isla {ROMAN[previewModule.index - 1]}</span>
                </div>
                <h3 className="mt-1.5 text-lg font-black text-[#222]">
                  Módulo {previewModule.index} · {previewModule.level} — {previewModule.title}
                </h3>
                <p className="text-xs text-[#555] mt-0.5">
                  {previewModule.purpose} · {previewModule.hours} horas estimadas
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModule(null)}
                className="rounded-lg border-2 border-[#4A4A4A] bg-white px-2.5 py-1 text-xs font-extrabold text-[#222] hover:bg-[#E2E2E2] cursor-pointer"
              >
                Cerrar
              </button>
            </div>

            <div className="mt-3 rounded-xl border border-[#B0B0B0] bg-[#E5E5E5] p-3 text-xs text-[#3A3A3A]">
              <div className="flex items-center justify-between font-bold">
                <span>Progreso en Módulo {moduleInfo.index} ({moduleInfo.level})</span>
                <span>
                  {doneCount} / {totalCount} niveles
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#C8C8C8]">
                <div
                  className="h-full bg-[#525252]"
                  style={{
                    width: `${totalCount ? Math.round((doneCount / totalCount) * 100) : 0}%`,
                  }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-[#555]">
                {remainingToUnlock > 0
                  ? `Completa los ${remainingToUnlock} nivel(es) restantes y la evaluación final para que el barco zarpe hacia la siguiente isla.`
                  : 'Completa la evaluación final para que el barco zarpe y desbloquee el siguiente módulo.'}
              </p>
            </div>

            <div className="mt-4">
              <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[#555] mb-2">
                Qué verás en {previewModule.level} ({previewModule.lessons.length} niveles)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {previewModule.lessons.map((lesson, idx) => (
                  <div
                    key={lesson.key}
                    className="flex items-start gap-2 rounded-xl border border-[#BEBEBE] bg-[#E8E8E8]/80 p-2.5 opacity-85"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#666] bg-[#D4D4D4] text-[10px] font-black text-[#333]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#2A2A2A] leading-tight">
                        {lesson.title}
                      </p>
                      <p className="text-[10.5px] font-semibold text-[#5A5A5A] mt-0.5">
                        {BLOCK_LABELS[lesson.block] || lesson.block} · {lesson.hours} h
                      </p>
                      <p className="text-[10.5px] text-[#666] mt-0.5 line-clamp-2">
                        {lesson.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
