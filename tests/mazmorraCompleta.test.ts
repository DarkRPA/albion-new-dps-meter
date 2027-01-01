import { beforeAll, describe, expect, it } from 'vitest'
import type { LootCheck, ZoneDetail, RecordSummary } from '../src/preload/dungeon.types'
import { dungeonDiscordSummary } from '../src/renderer/src/discord-summary.mjs'
import { checkVerdict } from '../src/renderer/src/loot-view.mjs'
import { type ExpectedResult, playRecording, readExpectedResult } from './apoyo/reproductor'
import { invokeChannel, startApplication } from './apoyo/sesion'

const RECORDING = 'avaloniana-botin.jsonl'
/** El simulador redondea cada golpe a milésimas */
const DECIMALS = 0

interface ExpectedDungeonResult extends ExpectedResult {
  dungeon: Partial<RecordSummary>
  lootCheck: Array<Record<string, unknown>>
}

const expected = readExpectedResult(RECORDING) as ExpectedDungeonResult
let records: Array<RecordSummary>
let detail: ZoneDetail

describe('Mazmorra simulada completa, con cofres y comprobación', function () {
  beforeAll(function () {
    startApplication()
    playRecording(RECORDING)
    records = invokeChannel('get-records')
    detail = invokeChannel('get-zone-detail', records[1].id)
  })

  it('obtiene los totales de la mazmorra', function () {
    // El más reciente es el camino de Ávalon por el que se sale
    expect(records).toMatchObject([{ kind: 'openWorld' }, { kind: 'randomDungeon' }])
    const { durationMs, ...totals } = expected.dungeon
    expect(records[1]).toMatchObject({ ...totals, mode: 'avalonian', isActive: false })
    expect(records[1].durationMs).toBeCloseTo(durationMs!, DECIMALS)
  })

  it('obtiene el daño, la curación y lo recibido de cada jugador, con los bosses incluidos', function () {
    for (const player of expected.players) {
      const summary = detail.players.find(function hasSameName(candidate) {
        return candidate.name == player.name
      })!
      expect(summary.damage).toBeCloseTo(player.damage, DECIMALS)
      expect(Math.abs(summary.healing)).toBeCloseTo(player.healing, DECIMALS)
      expect(summary.damageTaken).toBeCloseTo(player.damageTaken, DECIMALS)
    }
  })

  it('anota el boss derrotado, el cambio de piso y los cofres', function () {
    const types: Array<string> = []
    for (const event of detail.events) {
      types.push(event.type)
    }
    expect(types.filter(Boolean)).toEqual(
      expect.arrayContaining(['entered', 'bossStarted', 'bossDefeated', 'floorChanged', 'left'])
    )
    expect(detail.chests).toHaveLength(6)
  })

  it('descubre el robo y la cantidad incompleta', function () {
    const check: LootCheck = invokeChannel('get-loot-check', [records[0].id, records[1].id])
    expect(check).toMatchObject({ guildTab: { name: 'Loot', unknownItems: 0 }, missingItems: 2 })
    expect(check.unseenChests).toBe(1)
    expect(checkVerdict(check).text).toBe('Faltan 2 de 6 tipos de objeto')
    expect(check.items).toHaveLength(expected.lootCheck.length)
    for (const item of expected.lootCheck) {
      expect(check.items).toContainEqual(expect.objectContaining(item))
    }
  })

  it('crea un resumen para Discord con lo esencial', function () {
    const text: string = dungeonDiscordSummary(detail)
    expect(text).toContain('**Mazmorra avaloniana**')
    expect(text).toContain('Cofres: 5 de 6 abiertos (3 comunes, 1 poco común, 1 raro, 1 legendario)')
    expect(text).toContain('**DPS de la party** · ')
    expect(text).toContain('1 objeto sin valor conocido')
    expect(text.length).toBeLessThan(2000)
  })

  it('solo dice que está todo si no queda ninguna duda', function () {
    const complete = { items: [{}], missingItems: 0, pendingItems: 0, unseenChests: 0, unknownItems: 0 }
    expect(checkVerdict(complete).text).toBe('Está todo')
    expect(checkVerdict({ ...complete, unseenChests: 1 }).text).toBe('Está todo lo que se pudo ver')
    expect(checkVerdict({ ...complete, pendingItems: 1 }).text).toBe('Sin comprobar 1 de 1 tipo de objeto')
  })
})
