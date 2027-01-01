import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NetworkWatcher, type RestartableSource } from '../src/main/backend/capture/NetworkWatcher'
import { RecordStorage } from '../src/main/backend/controllers/RecordStorage'
import { PullList } from '../src/main/backend/models/combat/PullList'
import { SESSION } from '../src/main/backend/session'
import { ViewController } from '../src/main/backend/view/ViewController'
import { app, sentMessages, windowListeners, windowState } from './apoyo/electronSimulado'
import {
  advanceTime,
  ALLY,
  dealDamage,
  emitEvent,
  FIRST_DUNGEON,
  FIRST_MAP,
  invokeChannel,
  joinMap,
  joinParty,
  LOCAL_PLAYER,
  openContainer,
  RUNE_ITEM_ID,
  SECOND_MAP,
  showCharacter,
  showChest,
  showItems,
  startApplication,
  type TestItem
} from './apoyo/sesion'
import { Events } from './apoyo/snifferSimulado'

const KNOWN_PLAYERS_LIMIT = 2000
const AUTOSAVE_INTERVAL_MS = 30000

beforeEach(function prepareSession() {
  startApplication()
  joinMap(FIRST_MAP)
})

afterEach(function restoreMocks() {
  windowState.isMinimized = false
  vi.restoreAllMocks()
})

function getTotalDamage(name: string): number {
  return invokeChannel<{ damage: number }>('get-damage', name).damage
}

describe('Registro de entidades en sesiones largas', function () {
  it('no atribuye a un jugador el daño de la criatura que ha heredado su ID', function () {
    joinParty([ALLY])
    showCharacter(ALLY)
    joinMap(SECOND_MAP)
    emitEvent(Events.NewMob, { objectId: ALLY.worldId, mobIndex: 20, maxHitPoints: 1000 })
    dealDamage(ALLY.worldId, 500)

    expect(getTotalDamage(ALLY.name)).toBe(0)
  })

  it('olvida a los jugadores más antiguos al cambiar de mapa, pero no al local', function () {
    showCharacter(ALLY)
    for (let i = 0; i < KNOWN_PLAYERS_LIMIT + 10; i++) {
      const guid: string = `00000000-0000-0000-0001-${String(i).padStart(12, '0')}`
      showCharacter({ name: `Jugador${i}`, guid, worldId: 10000 + i })
    }
    joinMap(SECOND_MAP)
    dealDamage(LOCAL_PLAYER.worldId, 500)

    expect(SESSION.entities.getRawPlayerByName(ALLY.name)).toBeUndefined()
    expect(SESSION.entities.getRawPlayerById(ALLY.worldId)).toBeUndefined()
    expect(SESSION.entities.getRawPlayerByName('Jugador2000')).toBeDefined()
    expect(getTotalDamage(LOCAL_PLAYER.name)).toBe(500)
  })
})

describe('Tiempo en combate', function () {
  it('suma todos los pulls, también el que sigue abierto', function () {
    const pulls: PullList = new PullList()
    for (const timestamp of [0, 3000, 6000, 20000, 50000, 53000, 56000, 59000]) {
      pulls.addHit(10, timestamp)
    }
    // 6 s, 4 s como mínimo y 9 s
    expect(pulls.getActiveSeconds()).toBe(19)
  })
})

describe('Guardado de la mazmorra', function () {
  const folder: string = path.join(app.getPath(), 'mazmorras')

  function readSavedFame(): number {
    const [fileName] = readdirSync(folder)
    return JSON.parse(readFileSync(path.join(folder, fileName), 'utf8')).fame
  }

  it('no escribe en disco una vez por cada objeto del cofre', function () {
    joinMap(FIRST_DUNGEON)
    showChest(700, 1)
    const items: Array<TestItem> = []
    for (let i = 0; i < 30; i++) {
      items.push({ worldId: 800 + i, itemId: RUNE_ITEM_ID })
    }
    const save = vi.spyOn(RecordStorage.prototype, 'save')
    openContainer(700, items)
    showItems(items)

    expect(save.mock.calls.length).toBeLessThanOrEqual(2)
    expect(save.mock.lastCall![0].chests[0].items).toHaveLength(30)
  })

  it('se guarda sola cada cierto tiempo, por si la aplicación falla', function () {
    joinMap(FIRST_DUNGEON)
    ViewController.instance.sendPendingChanges()
    emitEvent(Events.UpdateFame, { gainedFame: 100 })
    ViewController.instance.sendPendingChanges()
    expect(readSavedFame()).toBe(0)

    advanceTime(AUTOSAVE_INTERVAL_MS)
    ViewController.instance.sendPendingChanges()
    expect(readSavedFame()).toBe(100)
  })

  it('no conserva en memoria los mapas abiertos sin botín', function () {
    joinMap(FIRST_DUNGEON)
    joinMap(SECOND_MAP)
    joinMap(FIRST_MAP)

    // La mazmorra y el mapa actual
    expect(SESSION.zones['visits']).toHaveLength(2)
    expect(SESSION.zones.getRecords()).toHaveLength(1)
  })
})

describe('Ventana minimizada', function () {
  it('no recibe avisos y se pone al día al restaurarla', function () {
    ViewController.instance.sendPendingChanges()
    sentMessages.length = 0
    windowState.isMinimized = true
    dealDamage(LOCAL_PLAYER.worldId, 500)
    ViewController.instance.sendPendingChanges()
    expect(sentMessages).toEqual([])

    windowState.isMinimized = false
    windowListeners.get('restore')!()
    expect(sentMessages[0].data).toMatchObject({ playerNames: [LOCAL_PLAYER.name] })
  })
})

describe('Cambios de red', function () {
  class CountingSource implements RestartableSource {
    public readonly calls: Array<string> = []
    public startError: Error | undefined

    public start(): void {
      this.calls.push('start')
      if (this.startError != undefined) throw this.startError
    }
    public stop(): void {
      this.calls.push('stop')
    }
  }

  let addresses: Array<string>
  function readAddresses(): Array<string> {
    return addresses
  }

  it('vuelve a abrir la captura solo cuando cambian las direcciones', function () {
    addresses = ['eth0 192.168.1.2']
    const source: CountingSource = new CountingSource()
    const watcher: NetworkWatcher = new NetworkWatcher(source, readAddresses)
    watcher.check()
    expect(source.calls).toEqual([])

    addresses = ['eth0 192.168.1.2', 'tun0 10.8.0.2']
    watcher.check()
    watcher.check()
    expect(source.calls).toEqual(['stop', 'start'])
  })

  it('sigue vigilando si la red nueva no se puede abrir', function () {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    addresses = ['eth0 192.168.1.2']
    const source: CountingSource = new CountingSource()
    const watcher: NetworkWatcher = new NetworkWatcher(source, readAddresses)
    source.startError = new Error('sin red')
    addresses = []
    watcher.check()
    addresses = ['eth0 192.168.1.3']
    watcher.check()

    expect(source.calls).toEqual(['stop', 'start', 'stop', 'start'])
  })
})
