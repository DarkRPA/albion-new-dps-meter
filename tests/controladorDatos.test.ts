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

interface StoredRecord {
  id: string
  hasLoot: boolean
}

describe('Pantalla Registros', function () {
  class RecordsApi {
    public records: Array<StoredRecord> = [
      { id: 'mazmorra', hasLoot: true },
      { id: 'mapa', hasLoot: true },
      { id: 'sin-botin', hasLoot: false }
    ]
    public readonly requestedChecks: Array<Array<string>> = []

    public async getRecords(): Promise<Array<StoredRecord>> {
      return [...this.records]
    }
    public async getLootCheck(recordIds: Array<string>): Promise<{ items: [] }> {
      this.requestedChecks.push(recordIds)
      return { items: [] }
    }
  }

  async function openRecords(api: RecordsApi): Promise<ReturnType<typeof createCombatDataController>> {
    const controller = createCombatDataController(api)
    controller.start()
    await controller.setSection('Registros')
    await finishPendingRequests()
    return controller
  }

  it('se puede consultar sin haber entrado en ningún mapa y sin nada elegido', async function () {
    const api = new RecordsApi()
    const controller = await openRecords(api)

    expect(controller.getView().mapReady).toBe(false)
    expect(controller.read('records')).toHaveLength(3)
    expect(controller.getSelectedRecordIds()).toEqual([])
    controller.openComparison()
    expect(controller.getView().isComparing).toBe(false)
  })

  it('conserva la selección al cambiar de pestaña y solo compara al pedirlo', async function () {
    const api = new RecordsApi()
    const controller = await openRecords(api)
    controller.toggleRecord('mapa')
    controller.setRecordTab('openWorld')
    controller.toggleRecord('mazmorra')
    await finishPendingRequests()
    expect(api.requestedChecks).toEqual([])

    await controller.openComparison()
    expect(api.requestedChecks).toEqual([['mazmorra', 'mapa']])

    controller.closeComparison()
    await controller.invalidate({ areas: ['loot'] })
    expect(api.requestedChecks).toHaveLength(1)
  })

  it('no elige registros sin botín, y olvida los eliminados', async function () {
    const api = new RecordsApi()
    const controller = await openRecords(api)
    controller.toggleRecord('sin-botin')
    controller.toggleRecord('mapa')
    expect(controller.getSelectedRecordIds()).toEqual(['mapa'])

    api.records = [{ id: 'mazmorra', hasLoot: true }]
    await controller.invalidate({ areas: ['dungeons'] })
    expect(controller.getSelectedRecordIds()).toEqual([])
  })
})
