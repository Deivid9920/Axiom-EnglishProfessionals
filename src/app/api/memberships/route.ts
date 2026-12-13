// GET /api/memberships
//
// Estado comercial y entitlements efectivos del usuario autenticado. Es la
// lectura única que consumen la interfaz y los procesos automatizados, de modo
// que no puede haber discrepancia entre lo contratado y lo autorizado.
import { NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/auth'
import { getEffectiveEntitlements, getAccessibleCurriculumLevels } from '@/lib/memberships'

export async function GET() {
  const ctx = await getAuthContext()
  if (!ctx) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const [entitlements, levels] = await Promise.all([
    getEffectiveEntitlements(ctx.userId),
    getAccessibleCurriculumLevels(ctx.userId),
  ])

  return NextResponse.json({
    ok: true,
    entitlements,
    curriculum: {
      included: entitlements.curriculumLevels,
      accessible: levels,
      b2: {
        // Derecho comercial y disponibilidad real son condiciones distintas.
        contracted: entitlements.b2Commercial,
        contentAvailable: entitlements.b2ContentAvailable,
      },
    },
  })
}