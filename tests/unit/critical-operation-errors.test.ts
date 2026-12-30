import { afterEach, describe, expect, test, vi } from 'vitest'
import fs from 'fs/promises'
import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { issueReportDocument } from '@/lib/issued-docs'
import * as vectorStoreModule from '@/lib/rag/vector-store'
import * as auth from '@/lib/auth'

vi.mock('@/lib/auth', () => ({
  requirePermission: vi.fn(),
}))

afterEach(() => {
  vi.restoreAllMocks()
})

describe('fallos de operaciones críticas', () => {
  test('no elimina el registro del documento si falla el borrado del archivo', async () => {
    const user = await db.user.create({
      data: {
        email: 'document-delete@example.test',
        passwordHash: 'test-hash',
      },
    })
    const doc = await db.userDocument.create({
      data: {
        userId: user.id,
        title: 'Documento ficticio',
        fileType: 'txt',
        sizeBytes: 4,
        contentHash: 'fake-document-hash',
        storagePath: 'C:\\temp\\fake-document.txt',
      },
    })

    vi.mocked(auth.requirePermission).mockResolvedValue({
      ok: true,
      ctx: { userId: user.id, email: user.email, roles: [], jti: 'test-jti', requestId: 'req-doc-01' },
    })
    const store = vectorStoreModule.getVectorStore()
    vi.spyOn(store, 'deleteByDocumentId').mockResolvedValue(undefined)
    vi.spyOn(fs, 'unlink').mockRejectedValue(
      Object.assign(new Error('EACCES while removing document'), { code: 'EACCES' }),
    )

    const { DELETE } = await import('@/app/api/documents/route')
    const response = await DELETE(
      new NextRequest(`http://localhost:3000/api/documents?id=${doc.id}`, { method: 'DELETE' }),
    )

    expect(response.status).toBe(500)
    expect(await db.userDocument.findUnique({ where: { id: doc.id } })).not.toBeNull()
  })

  test('propaga fallos de base de datos al emitir un documento', async () => {
    const failure = Object.assign(new Error('database connection unavailable'), { code: 'P2024' })
    vi.spyOn(db.issuedDocument, 'create').mockRejectedValue(failure)

    await expect(
      issueReportDocument({
        userId: 'test-user-issue',
        holderName: 'Titular ficticio',
        holderEmail: 'holder@example.test',
        windowDays: 30,
        snapshot: { periods: [] },
        issuedBy: 'test-issuer',
      }),
    ).rejects.toBe(failure)
  })
})
