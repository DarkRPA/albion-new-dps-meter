import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DungeonRecorder } from '../src/main/backend/capture/DungeonRecorder'
import { SESSION } from '../src/main/backend/session'
import type { ZoneDetail, ZoneEventType, RecordSummary } from '../src/preload/dungeon.types'
import { app, saveDialogState } from './apoyo/electronSimulado'
import {
  advanceTime,
  dealDamage,
  emitEvent,
  FIRST_DUNGEON,
  FIRST_MAP,
  hit,
  invokeChannel,
  joinMap,
  LOCAL_PLAYER,
  OPEN_WORLD_MAP,
  SECOND_FLOOR,
  sendToChannel,
  showChest,
  showMob,
  startApplication
} from './apoyo/sesion'
import { Events } from './apoyo/snifferSimulado'

const BOSS_WORLD_ID = 900
const BOSS_NAME = 'T8_MOB_TEMP_AVALON_EAGLE_BOSS'
const STATIC_DUNGEON_TYPE = 'staticDungeon'

beforeEach(startApplication)
afterEach(function restoreMocks() {
  vi.restoreAllMocks()
  saveDialogState.filePath = undefined
})

function getDungeons(): Array<RecordSummary> {
  const dungeons: Array<RecordSummary> = []
  for (const record of invokeChannel<Array<RecordSummary>>('get-records')) {
    if (record.kind != 'openWorld') dungeons.push(record)
  }
  return dungeons
}

function getDetail(position: number = 0): ZoneDetail {
  return invokeChannel('get-zone-detail', getDungeons()[position].id)
}

function getEventTypes(): Array<ZoneEventType> {
  const types: Array<ZoneEventType> = []
  for (const event of getDetail().events) {
    types.push(event.type)
  }
  return types
}

function knockDown(worldId: number): void {
  emitEvent(Events.KnockedDown, {
    knockedDownObjectId: worldId,
    attackerObjectId: 1,
    attackerName: 'Agresor'
  })
}

describe('Reconocimiento de las zonas', function () {
  it.each([
    [FIRST_DUNGEON, 'randomDungeon'],
    ['@CORRUPTEDDUNGEON@a', 'corruptedDungeon'],
    ['@HELLCLUSTER@a', 'hellgate'],
    ['@EXPEDITION@a', 'expedition'],
    ['@MISTS@a', 'mists'],
    ['@MISTSDUNGEON@a', 'mistsDungeon'],
    ['@HELLDUNGEON@a', 'abyssalDepths']
  ])('%s es %s', function (mapId, kind) {
    joinMap(mapId)
    expect(getDungeons()[0].kind).toBe(kind)
  })

  it('no registra como mazmorra ni el mundo abierto ni un mapa desconocido', function () {
    joinMap(OPEN_WORLD_MAP)
    joinMap('@ISLAND@a')
    joinMap('NO-EXISTE')
    expect(getDungeons()).toEqual([])
  })

  it('reconoce una mazmorra estática por el listado de zonas', function () {
    const zones = JSON.parse(readFileSync('src/main/backend/models/static/zonas.json', 'utf8'))
    for (const zone of zones) {
      if (zone.type != 'DUNGEON_BLACK_1' || zone.id.startsWith('DNG-MISTS-')) continue
      joinMap(zone.id)
      expect(getDungeons()[0]).toMatchObject({ kind: STATIC_DUNGEON_TYPE, zoneName: zone.name })
      return
    }
    throw new Error('No hay ninguna mazmorra estática')
  })
})

describe('Registro de una mazmorra', function () {
  it('suma la fama, la credifama y el tiempo solo mientras se está dentro', function () {
    joinMap(OPEN_WORLD_MAP)
    emitEvent(Events.UpdateFame, { gainedFame: 999 })
    joinMap(FIRST_DUNGEON)
    emitEvent(Events.UpdateFame, { gainedFame: 100, isPremiumBonus: true })
    emitEvent(Events.UpdateReSpecPoints, { gainedReSpecPoints: 40 })
    advanceTime(60000)
    joinMap(OPEN_WORLD_MAP)
    advanceTime(5000)
    emitEvent(Events.UpdateFame, { gainedFame: 999 })

    expect(getDungeons()).toHaveLength(1)
    expect(getDungeons()[0]).toMatchObject({
      fame: 150,
      crediFame: 40,
      durationMs: 60000,
      isActive: false
    })
  })

  it('otro mapa del mismo tipo es un piso más', function () {
    joinMap(FIRST_DUNGEON)
    advanceTime(1000)
    joinMap(SECOND_FLOOR)
    advanceTime(1000)
    joinMap(FIRST_DUNGEON)

    expect(getDungeons()).toHaveLength(1)
    expect(getDungeons()[0]).toMatchObject({ floors: 2, durationMs: 2000 })
    expect(getEventTypes()).toEqual(['entered', 'floorChanged'])
  })

  it('otra corrupta seguida es otra mazmorra', function () {
    joinMap('@CORRUPTEDDUNGEON@a')
    joinMap('@CORRUPTEDDUNGEON@b')
    expect(getDungeons()).toHaveLength(2)
  })

  it('volver a la misma la reabre sin contar el tiempo fuera', function () {
    joinMap(FIRST_DUNGEON)
    advanceTime(1000)
    joinMap(OPEN_WORLD_MAP)
    advanceTime(50000)
    joinMap(FIRST_DUNGEON)
    advanceTime(1000)

    expect(getDungeons()).toHaveLength(1)
    expect(getDungeons()[0]).toMatchObject({ durationMs: 2000, isActive: true })
  })

  it('reiniciar la sesión no la afecta', function () {
    joinMap(FIRST_DUNGEON)
    dealDamage(LOCAL_PLAYER.worldId, 500)
    emitEvent(Events.UpdateFame, { gainedFame: 100 })
    advanceTime(1000)
    sendToChannel('reset')

    expect(getDungeons()[0]).toMatchObject({ fame: 100, durationMs: 1000 })
    expect(getDetail().players[0].damage).toBe(500)
  })

  it('incluye el daño a los bosses y sus comienzos y finales', function () {
    joinMap(FIRST_DUNGEON)
    showMob(BOSS_WORLD_ID, BOSS_NAME)
    dealDamage(LOCAL_PLAYER.worldId, 100)
    hit(LOCAL_PLAYER.worldId, BOSS_WORLD_ID, 300, { remainingHealth: 0 })

    expect(getDetail().players[0]).toMatchObject({ damage: 400, bossDamage: 300 })
    expect(getEventTypes()).toEqual(['entered', 'bossStarted', 'bossDefeated'])
  })

  it('anota como no derrotado al boss que sigue vivo al salir', function () {
    joinMap(FIRST_DUNGEON)
    showMob(BOSS_WORLD_ID, BOSS_NAME)
    hit(LOCAL_PLAYER.worldId, BOSS_WORLD_ID, 300, { remainingHealth: 50 })
    joinMap(OPEN_WORLD_MAP)

    expect(getEventTypes()).toEqual(['entered', 'bossStarted', 'bossUnfinished', 'left'])
  })

  it('cuenta una sola muerte aunque Albion avise dos veces', function () {
    joinMap(FIRST_DUNGEON)
    advanceTime(20000)
    knockDown(LOCAL_PLAYER.worldId)
    advanceTime(2000)
    knockDown(LOCAL_PLAYER.worldId)

    const deaths = getDetail().events.slice(1)
    expect(deaths).toEqual([
      { type: 'death', timeMs: 20000, name: LOCAL_PLAYER.name, attackerName: 'Agresor' }
    ])
  })

  it('cuenta los cofres por rareza y los abiertos, sin repetir', function () {
    joinMap(FIRST_DUNGEON)
    showChest(1, 0)
    showChest(1, 0)
    showChest(2, 3)
    showChest(3, undefined, 'T6_KEEPER_SOLO_CHEST_UNCOMMON')
    showChest(4, undefined, 'COFRE_DESCONOCIDO')
    emitEvent(Events.UpdateLootChest, { objectId: 2, state: 7 })
    emitEvent(Events.UpdateLootChest, { objectId: 2, state: 7 })

    expect(getDungeons()[0]).toMatchObject({
      mode: 'avalonian',
      totalChests: 4,
      openedChests: 1,
      chestsByRarity: { common: 1, uncommon: 1, rare: 0, legendary: 1, unknown: 1 }
    })
    expect(getEventTypes()).toEqual(['entered', 'chestOpened'])
  })

  it('lee la rareza de los cofres estáticos de su propio parámetro', function () {
    joinMap(FIRST_DUNGEON)
    emitEvent(Events.NewLootChest, { objectId: 1, uniqueName: 'STATIC_A', staticDungeonRarity: 2 })
    emitEvent(Events.NewLootChest, { objectId: 2, uniqueName: 'OTRO', staticDungeonRarity: 2 })
    expect(getDungeons()[0].chestsByRarity).toMatchObject({ rare: 1, unknown: 1 })
  })
})

describe('Muertes con la sesión en pausa', function () {
  it('cuentan por separado, porque el tiempo de la mazmorra sigue', function () {
    joinMap(FIRST_DUNGEON)
    sendToChannel('pause')
    knockDown(LOCAL_PLAYER.worldId)
    advanceTime(300000)
    knockDown(LOCAL_PLAYER.worldId)
    sendToChannel('unpause')
    expect(getEventTypes()).toEqual(['entered', 'death', 'death'])
  })
})

describe('Registros en disco', function () {
  const folder: string = path.join(app.getPath(), 'mazmorras')

  it('se recuperan al volver a abrir la aplicación', function () {
    joinMap(FIRST_DUNGEON)
    emitEvent(Events.UpdateFame, { gainedFame: 100 })
    SESSION.zones.saveCurrentVisit()
    SESSION.zones.reload()

    expect(getDungeons()).toHaveLength(1)
    expect(getDungeons()[0]).toMatchObject({ fame: 100, isActive: false })
    expect(readdirSync(folder)).toHaveLength(1)
  })

  it('elimina un registro y su archivo, salvo el de la mazmorra en curso', function () {
    joinMap(FIRST_DUNGEON)
    const dungeonId: string = getDungeons()[0].id
    expect(invokeChannel('remove-dungeon', dungeonId)).toBe(false)
    expect(getDungeons()).toHaveLength(1)

    joinMap(FIRST_MAP)
    expect(invokeChannel('remove-dungeon', dungeonId)).toBe(true)
    expect(getDungeons()).toEqual([])
    expect(readdirSync(folder)).toEqual([])
    expect(invokeChannel('remove-dungeon', dungeonId)).toBe(false)
  })

  it('elimina también los registros de sesiones anteriores', function () {
    joinMap(FIRST_DUNGEON)
    SESSION.zones.reload()
    expect(invokeChannel('remove-dungeon', getDungeons()[0].id)).toBe(true)
    SESSION.zones.reload()
    expect(getDungeons()).toEqual([])
  })

  it('omite los archivos dañados', function () {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    joinMap(FIRST_DUNGEON)
    mkdirSync(folder, { recursive: true })
    writeFileSync(path.join(folder, 'roto.json'), '{ esto no es JSON')
    writeFileSync(path.join(folder, 'otro.json'), '{}')
    const brokenChests = { id: 'x', startedAt: 1, players: [], events: [], chests: [null] }
    writeFileSync(path.join(folder, 'cofres.json'), JSON.stringify(brokenChests))
    SESSION.zones.reload()

    expect(getDungeons()).toHaveLength(1)
  })

  it('exporta el registro completo', async function () {
    joinMap(FIRST_DUNGEON)
    emitEvent(Events.HealthUpdate, {
      affectedObjectId: LOCAL_PLAYER.worldId,
      causerObjectId: LOCAL_PLAYER.worldId,
      healthChange: 10.123,
      causingSpellIndex: 1
    })
    saveDialogState.filePath = path.join(mkdtempSync(path.join(tmpdir(), 'albion-')), 'm.json')

    expect(await invokeChannel('export-dungeon', getDungeons()[0].id)).toBe(true)
    expect(JSON.parse(readFileSync(saveDialogState.filePath, 'utf8'))).toMatchObject({
      kind: 'randomDungeon',
      value: { silver: 0 },
      players: [{ healing: 10.12 }]
    })
  })
})

describe('Grabadora de mazmorras', function () {
  it('guarda cada mensaje con todos sus parámetros', function () {
    const filePath: string = path.join(mkdtempSync(path.join(tmpdir(), 'albion-')), 'm.jsonl')
    new DungeonRecorder(filePath).record('NewLootChest', {
      properties: { objectId: 1 },
      parameters: new Map<number, unknown>([[9, 5n]])
    })
    expect(JSON.parse(readFileSync(filePath, 'utf8'))).toMatchObject({
      name: 'NewLootChest',
      properties: { objectId: 1 },
      parameters: { 9: '5' }
    })
  })
})
