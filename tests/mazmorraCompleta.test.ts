import { beforeAll, describe, expect, it } from 'vitest'
import type { LootCheck, ZoneDetail, ZoneSummary } from '../src/preload/dungeon.types'
import { discordSummary } from '../src/renderer/src/dungeons-view.mjs'
import { type ExpectedResult, playRecording, readExpectedResult } from './apoyo/reproductor'
import { invokeChannel, startApplication } from './apoyo/sesion'

const RECORDING = 'avaloniana-botin.jsonl'
/** El simulador redondea cada golpe a milésimas */
const DECIMALS = 0

interface ExpectedDungeonResult extends ExpectedResult {
  dungeon: Partial<ZoneSummary>
  lootCheck: Array<Record<string, unknown>>
}

const expected = readExpectedResult(RECORDING) as ExpectedDungeonResult
let dungeons: Array<ZoneSummary>
let detail: ZoneDetail

describe('Mazmorra simulada completa, con cofres y comprobación', function () {
  beforeAll(function () {
    startApplication()
    playRecording(RECORDING)
    dungeons = invokeChannel('get-dungeons')
    detail = invokeChannel('get-zone-detail', dungeons[0].id)
  })

  it('obtiene los totales de la mazmorra', function () {
    expect(dungeons).toHaveLength(1)
    const { durationMs, ...totals } = expected.dungeon
    expect(dungeons[0]).toMatchObject({ ...totals, mode: 'avalonian', isActive: false })
    expect(dungeons[0].durationMs).toBeCloseTo(durationMs!, DECIMALS)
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
    const zones: Array<ZoneSummary> = invokeChannel('get-loot-zones')
    expect(zones).toHaveLength(2)

    const check: LootCheck = invokeChannel('get-loot-check', [zones[0].id, zones[1].id])
    expect(check).toMatchObject({ guildTab: { name: 'Loot', unknownItems: 0 }, missingItems: 2 })
    expect(check.items).toHaveLength(expected.lootCheck.length)
    for (const item of expected.lootCheck) {
      expect(check.items).toContainEqual(expect.objectContaining(item))
    }
  })

  it('crea un resumen para Discord con lo esencial', function () {
    const text: string = discordSummary(detail)
    expect(text).toContain('**Mazmorra avaloniana**')
    expect(text).toContain('Cofres: 5 de 6 abiertos (3 comunes, 1 poco común, 1 raro, 1 legendario)')
    expect(text).toContain('**DPS de la party**')
    expect(text.length).toBeLessThan(2000)
  })
})
