import { defineConfig } from 'electron-vite'
import { createStaticDataPlugin } from './scripts/reducirDatosEstaticos'

export default defineConfig({
  main: {
    plugins: [createStaticDataPlugin()],
    build: {
      target: "node22"
    }
  },
  preload: {},
  renderer: {}
})
