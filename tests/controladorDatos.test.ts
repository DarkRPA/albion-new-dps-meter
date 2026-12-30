import { describe, expect, it } from 'vitest'
import { createCombatDataController } from '../src/renderer/src/data-controller.mjs'

interface SimulatedApi {
  isMapLoaded(): Promise<boolean>
  isBossMode(): Promise<boolean>
}

function createApi(isMapLoaded: boolean): SimulatedApi {
  return {
    async isMapLoaded(): Promise<boolean> {
      return isMapLoaded
    },
    async isBossMode(): Promise<boolean> {
      return true
    }
  }
}

/** Deja que terminen las consultas ya resueltas */
async function finishPendingRequests(): Promise<void> {
  await new Promise(function (resolve) {
    setImmediate(resolve)
  })
}

describe('Arranque de la interfaz', function () {
  it('se activa si el mapa ya se había cargado', async function () {
    const controller = createCombatDataController(createApi(true))
    controller.start()
    await finishPendingRequests()

    expect(controller.getView().mapReady).toBe(true)
    expect(controller.read('bossMode')).toBe(true)
  })

  it('sigue esperando si todavía no hay mapa', async function () {
    const controller = createCombatDataController(createApi(false))
    controller.start()
    await finishPendingRequests()

    expect(controller.getView().mapReady).toBe(false)
  })
})
