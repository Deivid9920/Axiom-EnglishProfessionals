'use client'

/*
 * Fondo 3D del encabezado de autenticación.
 *
 * Inspiración: la composición de ondas fluidas y esferas que el propietario
 * adjuntó (curvas de producto apiladas + orbes flotando). Se recrea 100%
 * procedural con three.js: una malla de ondas que se desplaza en el tiempo y
 * tres esferas con materiales que responden a la fase del día. Sin texturas,
 * sin modelos externos y sin peticiones de red.
 *
 * Decisiones:
 * - three.js directo (no @react-three/fiber), igual que el resto de escenas
 *   del proyecto (`scene3d.tsx`), para no añadir un segundo runtime 3D.
 * - Se monta con `next/dynamic` y `ssr:false`, así three.js no entra en el
 *   bundle inicial ni en el SSR.
 * - Degradación elegante: si no hay WebGL, el encabezado conserva el
 *   degradado CSS que ya tenía. Nunca queda en blanco.
 * - Respeta «menos movimiento»: si el usuario lo pidió, la escena se pinta
 *   quieta y no anima.
 */

import { useEffect, useRef } from 'react'

type AuthHero3DProps = {
  /** Fase del cielo, la misma regla compartida que el mundo y las islas. */
  phase?: 'dawn' | 'day' | 'dusk' | 'night'
  className?: string
}

type WaveUniforms = {
  uTime: { value: number }
  uAmp: { value: number }
  uSpeed: { value: number }
  uColorA: { value: { r: number; g: number; b: number } }
  uColorB: { value: { r: number; g: number; b: number } }
}

const PALETTE: Record<string, { a: [number, number, number]; b: [number, number, number]; fog: number }> = {
  dawn: { a: [0.98, 0.85, 0.66], b: [0.36, 0.13, 0.28], fog: 0x2a1a2e },
  day: { a: [0.55, 0.84, 0.98], b: [0.10, 0.31, 0.55], fog: 0x12283f },
  dusk: { a: [0.99, 0.62, 0.42], b: [0.19, 0.12, 0.42], fog: 0x2b1a3d },
  night: { a: [0.30, 0.42, 0.85], b: [0.05, 0.07, 0.20], fog: 0x080b1a },
}

/** Degradado del encabezado: si three.js no puede montar, se ve esto. */
const CSS_FALLBACK: Record<string, string> = {
  dawn: 'linear-gradient(135deg, #F2B880 0%, #7B4A6E 100%)',
  day: 'linear-gradient(135deg, #8FD0FA 0%, #1A4F8C 100%)',
  dusk: 'linear-gradient(135deg, #FB9E6B 0%, #31206B 100%)',
  night: 'linear-gradient(135deg, #4A6BD9 0%, #0D1433 100%)',
}

export function AuthHero3D({ phase = 'day', className }: AuthHero3DProps) {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    // Movimiento reducido o ausencia de WebGL: se queda el degradado CSS.
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let three: typeof import('three')
    let cancelled = false
    let raf = 0
    let renderer: import('three').WebGLRenderer | null = null

    const start = async () => {
      try {
        three = await import('three')
      } catch {
        return
      }
      if (cancelled || !hostRef.current) return

      const canvas = document.createElement('canvas')
      canvas.style.display = 'block'
      canvas.style.width = '100%'
      canvas.style.height = '100%'
      hostRef.current.appendChild(canvas)

      try {
        renderer = new three.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
      } catch {
        // Sin WebGL: el degradado CSS sigue siendo el fondo. Nada que limpiar.
        canvas.remove()
        return
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))

      const scene = new three.Scene()
      const pal = PALETTE[phase] ?? PALETTE.day
      scene.fog = new three.FogExp2(pal.fog, 0.055)

      const camera = new three.PerspectiveCamera(48, 1, 0.1, 100)
      camera.position.set(0, 1.35, 5.4)
      camera.lookAt(0, 0.15, 0)

      // ── ondas fluidas: plano desplazado por ruido en el vertex shader ──
      const uniforms: WaveUniforms = {
        uTime: { value: 0 },
        uAmp: { value: 0.42 },
        uSpeed: { value: 0.35 },
        uColorA: { value: new three.Color(pal.a[0], pal.a[1], pal.a[2]) },
        uColorB: { value: new three.Color(pal.b[0], pal.b[1], pal.b[2]) },
      }

      const waveGeo = new three.PlaneGeometry(26, 26, 96, 96)
      const waveMat = new three.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          uniform float uTime;
          uniform float uAmp;
          uniform float uSpeed;
          varying float vH;
          varying vec2 vUv;

          // Ruido barato y determinista: senos apilados, sin texturas.
          float wave(vec2 p, float t) {
            float h = 0.0;
            h += sin(p.x * 0.55 + t) * 0.55;
            h += sin(p.y * 0.42 - t * 0.82) * 0.48;
            h += sin((p.x + p.y) * 0.85 + t * 0.60) * 0.22;
            h += sin((p.x - p.y) * 1.35 - t * 1.10) * 0.12;
            return h;
          }

          void main() {
            vUv = uv;
            vec3 pos = position;
            float t = uTime * uSpeed;
            float h = wave(pos.xy, t);
            // La cresta se amortigua hacia los bordes: el plano acaba difuminado
            // en la niebla en lugar de cortarse en una recta visible.
            float fade = smoothstep(0.0, 0.35, distance(uv, vec2(0.5)));
            pos.z = h * uAmp * fade;
            vH = pos.z;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          varying float vH;
          varying vec2 vUv;

          void main() {
            // Mezcla por altura: valles oscuros, crestas claras.
            float mixv = clamp(vH * 1.15 + 0.5, 0.0, 1.0);
            vec3 col = mix(uColorB, uColorA, mixv);
            // Borde suave: sin un recorte duro en el cuadro.
            float edge = smoothstep(0.42, 0.06, distance(vUv, vec2(0.5)));
            gl_FragColor = vec4(col, edge * 0.95);
          }
        `,
      })
      const waves = new three.Mesh(waveGeo, waveMat)
      waves.rotation.x = -Math.PI * 0.46
      waves.position.set(0, -0.55, -1.2)
      scene.add(waves)

      // ── esferas: los «orbes» de la composición ──
      const sphereGeo = new three.SphereGeometry(1, 48, 48)
      const orbs: { mesh: import('three').Mesh; mat: import('three').MeshStandardMaterial; base: import('three').Vector3 }[] = []
      const ORB_DEFS = [
        { p: new three.Vector3(-2.05, 0.95, -1.6), r: 0.92, color: 0x1b2c6b, rough: 0.18, metal: 0.65 },
        { p: new three.Vector3(-1.12, 1.45, -2.35), r: 0.5, color: 0xf26d8d, rough: 0.3, metal: 0.2 },
        { p: new three.Vector3(2.35, 0.62, -2.0), r: 1.15, color: 0x2f7fd6, rough: 0.12, metal: 0.75 },
        { p: new three.Vector3(1.5, 1.35, -3.1), r: 0.34, color: 0xffc46b, rough: 0.25, metal: 0.35 },
      ]
      for (const d of ORB_DEFS) {
        const mat = new three.MeshStandardMaterial({
          color: d.color,
          roughness: d.rough,
          metalness: d.metal,
        })
        const mesh = new three.Mesh(sphereGeo, mat)
        mesh.position.copy(d.p)
        mesh.scale.setScalar(d.r)
        scene.add(mesh)
        orbs.push({ mesh, mat, base: d.p.clone() })
      }

      // Luces: una direccional marcada y una de relleno fría.
      const key = new three.DirectionalLight(0xffffff, phase === 'night' ? 0.7 : 1.35)
      key.position.set(-2.4, 3.2, 2.6)
      scene.add(key)
      const fill = new three.DirectionalLight(new three.Color(pal.a[0], pal.a[1], pal.a[2]), 0.55)
      fill.position.set(2.8, -1.2, 1.4)
      scene.add(fill)
      scene.add(new three.AmbientLight(0xffffff, phase === 'night' ? 0.22 : 0.4))

      const resize = () => {
        const w = hostRef.current?.clientWidth || 1
        const h = hostRef.current?.clientHeight || 1
        renderer?.setSize(w, h, false)
        camera.aspect = w / h
        // En pantallas estrechas el encuadre se abre para que no se corte nada.
        camera.position.z = w / h < 0.95 ? 6.6 : 5.4
        camera.updateProjectionMatrix()
      }
      resize()
      const ro = new ResizeObserver(resize)
      if (hostRef.current) ro.observe(hostRef.current)

      const clock = new three.Clock()
      const renderFrame = () => {
        if (cancelled) return
        const dt = Math.min(clock.getDelta(), 0.05)
        const t = clock.elapsedTime
        if (!reduce) {
          uniforms.uTime.value = t
          // Flotación muy lenta y desacompasada entre orbes.
          orbs.forEach((o, i) => {
            const s = 0.16 + i * 0.05
            o.mesh.position.y = o.base.y + Math.sin(t * s + i * 1.7) * 0.12
            o.mesh.position.x = o.base.x + Math.cos(t * s * 0.7 + i) * 0.06
            o.mesh.rotation.y += dt * 0.08
          })
          waves.position.y = -0.55 + Math.sin(t * 0.18) * 0.03
        }
        renderer?.render(scene, camera)
        raf = requestAnimationFrame(renderFrame)
      }
      renderFrame()
    }

    void start()

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      const canvasEl = hostRef.current?.querySelector('canvas')
      if (renderer) {
        renderer.dispose()
        renderer = null
      }
      canvasEl?.remove()
    }
  }, [phase])

  return (
    <div
      ref={hostRef}
      className={className}
      // Degradado de respaldo: si three.js no monta (sin WebGL), esto queda a
      // la vista en lugar de un hueco vacío.
      style={{ background: CSS_FALLBACK[phase] ?? CSS_FALLBACK.day }}
      aria-hidden="true"
    />
  )
}