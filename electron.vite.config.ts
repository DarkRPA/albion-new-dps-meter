import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {
    build: {
      target: "node22"
    }
  },
  preload: {},
  renderer: {}
})
