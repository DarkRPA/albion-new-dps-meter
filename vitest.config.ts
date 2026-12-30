import path from 'node:path'
import { defineConfig } from 'vitest/config'

const supportDirectory: string = path.join(__dirname, 'tests/apoyo')

// Las pruebas no abren Electron ni capturan red: ambos módulos se sustituyen por simuladores.
export default defineConfig({
  resolve: {
    alias: {
      electron: path.join(supportDirectory, 'electronSimulado.ts'),
      'ao-network-revitalized': path.join(supportDirectory, 'snifferSimulado.ts')
    }
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 10000
  }
})
