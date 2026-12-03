---
trigger: always_on
---

# Reglas y Contexto Fundamental de Axiom

## 1. Alcance
- Este repositorio contiene **Axiom Inglés Profesional**. Axiom Náhuatl es un proyecto hermano, separado y con su propio currículo; no traslades a este repositorio sus requisitos, contenidos ni decisiones de producto.
- Usa el código y la documentación vigente de este repositorio para confirmar niveles, horas, módulos y habilidades antes de afirmarlos o modificarlos.

## 2. Decisiones de Base de Datos y Vectorización
- La persistencia transaccional vigente usa Prisma; comprueba `prisma/schema.prisma` y `DATABASE_URL` antes de operar. El esquema actual especifica SQLite: no presupongas compatibilidad ya implementada con PostgreSQL, MongoDB o Firebase ni cambies de proveedor sin plan y autorización.
- El almacén vectorial es una capacidad separada de la persistencia transaccional. Confirma la implementación y sus fallbacks en `src/lib/rag/` antes de asumir un proveedor.

## 3. Principio Pedagógico: Evaluación Determinista
- La evaluación pedagógica crítica debe permanecer verificable y determinista donde así lo establezcan la implementación y las pruebas. Comprueba `src/lib/pedagogy/` y `src/lib/algorithms/`; no apliques reglas fonéticas específicas del proyecto Náhuatl a Inglés.
- La capa LLM no es juez único de una evaluación. Confirma el proveedor y el comportamiento opcional/fallback en `src/lib/llm/` antes de describirlos o cambiarlos.

## 4. Identidad Visual y Experiencia
- Sigue los tokens, componentes, temas y criterios de accesibilidad existentes. Verifica su implementación antes de fijar colores, flujos de onboarding o controles como reglas invariables.
