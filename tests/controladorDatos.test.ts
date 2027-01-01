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

describe('Consultas de la interfaz', function () {
  interface ChangeNotice {
    areas: Array<string>
    playerNames?: Array<string>
  }

  interface NoticeListener {
    (notice: ChangeNotice): void
  }

  class CountingApi {
    public readonly requestedPlayers: Array<string> = []
    public bossRequests: number = 0
    public notify: NoticeListener | undefined

    public async isMapLoaded(): Promise<boolean> {
      return true
    }
    public async getPlayers(): Promise<Array<string>> {
      return ['Aliado', 'Otro']
    }
    public async getDamageAndDPS(name: string): Promise<object> {
      this.requestedPlayers.push(name)
      return {}
    }
    public async getBossHistory(): Promise<Array<unknown>> {
      this.bossRequests++
      return []
    }
    public async getBossPlayerDetail(bossId: number, name: string): Promise<object> {
      return { bossId, name }
    }
    public onCombatDataChanged(listener: NoticeListener): void {
      this.notify = listener
    }
  }

  it('solo vuelve a pedir los datos del jugador que ha cambiado', async function () {
    const api = new CountingApi()
    createCombatDataController(api).start()
    await finishPendingRequests()
    api.requestedPlayers.length = 0

    api.notify!({ areas: ['damage'], playerNames: ['Aliado'] })
    await finishPendingRequests()

    expect(api.requestedPlayers).toEqual(['Aliado'])
  })

  it('conserva el detalle de un boss aunque su jugador ya no esté en la party', async function () {
    const api = new CountingApi()
    const controller = createCombatDataController(api)
    controller.start()
    await finishPendingRequests()
    controller.setSection('Bosses')
    controller.selectBoss(1, 'Antiguo')
    await finishPendingRequests()
    api.notify!({ areas: ['players'] })
    await finishPendingRequests()

    const detailKey: string = controller.bossDetailKey(1, 'Antiguo')
    expect(controller.read(detailKey)).toEqual({ bossId: 1, name: 'Antiguo' })
  })

  it('pide el historial de bosses al abrir su sección y cuando cambia', async function () {
    const api = new CountingApi()
    const controller = createCombatDataController(api)
    controller.start()
    await finishPendingRequests()
    expect(api.bossRequests).toBe(0)

    controller.setSection('Bosses')
    await finishPendingRequests()
    expect(api.bossRequests).toBe(1)

    controller.setSection('Combate')
    api.notify!({ areas: ['bossHistory'], playerNames: [] })
    controller.setSection('Bosses')
    await finishPendingRequests()
    expect(api.bossRequests).toBe(2)
  })
})

interface StoredZone {
  id: string
  isFromThisSession: boolean
}

describe('Pantallas con registros guardados', function () {
  const storedZones: Array<StoredZone> = [
    { id: 'nueva', isFromThisSession: false },
    { id: 'antigua', isFromThisSession: false }
  ]
  const requestedChecks: Array<Array<string>> = []
  const api = {
    async getLootZones(): Promise<Array<StoredZone>> {
      return storedZones
    },
    async getLootCheck(recordIds: Array<string>): Promise<{ items: [] }> {
      requestedChecks.push(recordIds)
      return { items: [] }
    },
    async getZoneDetail(recordId: string): Promise<{ id: string }> {
      return { id: recordId }
    }
  }

  it('se pueden consultar sin haber entrado en ningún mapa, con la zona más reciente elegida', async function () {
    const controller = createCombatDataController(api)
    controller.start()
    await controller.setSection('Botín')
    await finishPendingRequests()

    expect(controller.getView().mapReady).toBe(false)
    expect(controller.getSelectedLootZones()).toEqual(['nueva'])
    expect(controller.read(controller.zoneDetailKey('nueva'))).toEqual({ id: 'nueva' })
  })

  it('comprueban las zonas que elige el usuario', async function () {
    const controller = createCombatDataController(api)
    controller.start()
    await controller.setSection('Botín')
    await finishPendingRequests()
    await controller.toggleLootZone('antigua')
    await controller.toggleLootZone('nueva')

    expect(requestedChecks).toContainEqual(['nueva', 'antigua'])
    expect(requestedChecks.at(-1)).toEqual(['antigua'])
  })

  it('eligen todas las zonas de la sesión, también las que aparecen tras cambiar la selección', async function () {
    const zones: Array<StoredZone> = [
      { id: 'b', isFromThisSession: true },
      { id: 'a', isFromThisSession: true },
      { id: 'ayer', isFromThisSession: false }
    ]
    const controller = createCombatDataController({
      ...api,
      async getLootZones() {
        return [...zones]
      }
    })
    controller.start()
    await controller.setSection('Botín')
    await finishPendingRequests()
    expect(controller.getSelectedLootZones()).toEqual(['b', 'a'])

    await controller.toggleLootZone('a')
    zones.unshift({ id: 'c', isFromThisSession: true })
    await controller.invalidate({ areas: ['loot'] })
    expect(controller.getSelectedLootZones()).toEqual(['c', 'b'])
  })
})
