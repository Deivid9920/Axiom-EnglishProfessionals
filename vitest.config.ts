import { defineConfig } from 'vitest/config'
import path from 'path'
import { getOrCreateIsolatedTestDatabase } from './tests/test-database'

getOrCreateIsolatedTestDatabase('unit')

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
    globalSetup: ['./tests/vitest-global-setup.ts'],
    // Los archivos comparten una sola BD SQLite con un beforeEach que limpia
    // tablas; en paralelo un archivo puede borrar filas que otro está usando.
    fileParallelism: false,
    // Aumentar el tiempo de espera por prueba para evitar fallos por
    // contención de escritura en SQLite bajo concurrencia.
    testTimeout: 30000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/lib/**/*.ts'],
      exclude: ['**/*.d.ts', '**/index.ts'],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
