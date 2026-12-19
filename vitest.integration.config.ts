/**
 * Configuracion de pruebas de integracion sobre PostgreSQL real.
 *
 * Separada de `vitest.config.ts` a proposito: la suite unitaria usa una base
 * SQLite aislada y temporal, mientras que aqui cada archivo aprovisiona su
 * propio contenedor PostgreSQL. Mezclarlas haria depender las pruebas
 * unitarias del daemon de Docker.
 *
 * Uso: bunx vitest run --config vitest.integration.config.ts
 */
import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/integration/**/*.test.ts'],
    setupFiles: [],
    globalSetup: [],
    fileParallelism: false,
    // Los modulos de src/lib construyen su cliente por defecto al importarse,
    // leyendo DATABASE_URL. Estas pruebas inyectan un cliente PostgreSQL, pero
    // el valor por defecto debe apuntar a un destino desechable para que una
    // ruta sin inyeccion jamas alcance una base persistente.
    env: {
      DATABASE_URL: 'file:' + path.resolve(__dirname, './node_modules/.prisma-pg-test/guard.sqlite'),
    },
    // Contenedores PostgreSQL: cada archivo levanta y destruye el suyo.
    testTimeout: 300_000,
    hookTimeout: 300_000,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})