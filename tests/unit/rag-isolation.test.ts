// Fase IV — aislamiento de datos entre usuarios en el RAG (PHASES.md §5.5).
// Reproduce la fuga: los chunks de un usuario NO deben poder recuperarse por
// otro usuario aunque su documento no se indexe con su userId.
import { describe, test, expect, beforeEach } from 'vitest'
import { getVectorStore, indexChunk } from '@/lib/rag/vector-store'
import { embedSync } from '@/lib/llm'

describe('Aislamiento de documentos de usuario', () => {
  beforeEach(() => {
    getVectorStore().clear()
  })

  test('un chunk de usuario A no es recuperable por el usuario B', async () => {
    // Índice del usuario A: documento privado con contenido sensible.
    await indexChunk({
      chunkId: 'a1',
      content: 'confidencial: eta y rh del equipo de Ana',
      documentId: 'doc-A',
      source: 'user_document',
      sourceId: 'doc-A',
      userId: 'user-A',
      domain: 'software_engineering',
      cefrLevel: 'B2',
      metadata: { title: 'documento privado de Ana' },
    })

    // El usuario B consulta con términos muy cercanos.
    const results = await getVectorStore().search({
      vector: embedSync('eta y rh del equipo'),
      topK: 10,
      filter: {
        cefrLevels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
        domain: 'software_engineering',
        // El usuario B busca: exige el filtro de propietario que aplica retrieve().
        userId: 'user-B',
      },
    })

    // Antes de la corrección esto devolvía el chunk de Ana: fuga de datos.
    expect(results.map(r => r.payload.chunkId)).not.toContain('a1')
  })

  test('los documentos del usuario siguen disponibles cuando se filtra por su documento', async () => {
    await indexChunk({
      chunkId: 'a1',
      content: 'checklist de onboarding de Ana',
      documentId: 'doc-A',
      userId: 'user-A',
      source: 'user_document',
      sourceId: 'doc-A',
      domain: 'software_engineering',
      cefrLevel: 'B2',
    })
    const results = await getVectorStore().search({
      vector: embedSync('checklist de onboarding'),
      topK: 10,
      filter: { sourceIds: ['doc-A'], userId: 'user-A' },
    })
    expect(results.map(r => r.payload.chunkId)).toContain('a1')
  })
})