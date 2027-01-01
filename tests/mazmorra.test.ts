import { beforeEach, describe, expect, it } from 'vitest'
import type { BossRecord, DeathRecapEvent, PlayerDeath, PlayerSummary } from '../src/preload/combat.types'
import { playRecording, readExpectedResult, type ExpectedResult } from './apoyo/reproductor'
import { invokeChannel, startApplication } from './apoyo/sesion'

const BOSS_RECORDING = 'avaloniana-boss.jsonl'
const DEATHS_RECORDING = 'avaloniana-caidas.jsonl'

beforeEach(function prepareSession() {
  startApplication()
})

describe('Avaloniana simulada con muertes', function () {
  it('obtiene los mismos totales que el simulador', function () {
    const expected: ExpectedResult = readExpectedResult(DEATHS_RECORDING)
    playRecording(DEATHS_RECORDING)

    for (const player of expected.players) {
      const summary = invokeChannel<PlayerSummary>('get-damage', player.name)
      expect(summary.damage, player.name).toBeCloseTo(player.damage, 0)
      expect(-summary.healing, player.name).toBeCloseTo(player.healing, 0)
      expect(summary.damageTaken, player.name).toBeCloseTo(player.damageTaken, 0)
    }
  })

  it('registra cada muerte en su momento y con su causante', function () {
    const expected: ExpectedResult = readExpectedResult(DEATHS_RECORDING)
    playRecording(DEATHS_RECORDING)

    for (const player of expected.players) {
      const deaths = invokeChannel<Array<PlayerDeath>>('get-player-deaths', player.name)
      expect(deaths, player.name).toHaveLength(player.deaths.length)
      for (let i = 0; i < deaths.length; i++) {
        expect(deaths[i].timestamp).toBeCloseTo(player.deaths[i].timeMs, 0)
        expect(deaths[i].causanteNombre).toBe(player.deaths[i].attackerName)

        const lastEvent: DeathRecapEvent = deaths[i].recap[deaths[i].recap.length - 1]
        expect(lastEvent).toMatchObject({
          beforeDeathMs: 0,
          sourceName: player.deaths[i].attackerName,
          remainingHealth: 0
        })
      }
    }
  })
})

describe('Avaloniana simulada con un boss', function () {
  it('detecta el boss y guarda su nombre, su duración y el daño que ha recibido', function () {
    const [expectedBoss] = readExpectedResult(BOSS_RECORDING).bosses
    playRecording(BOSS_RECORDING)

    const history = invokeChannel<Array<BossRecord>>('get-boss-history')
    expect(history).toHaveLength(1)
    expect(history[0].name).toBe(expectedBoss.name)
    expect(history[0].result).toBe('defeated')
    expect(history[0].durationMs).toBeCloseTo(expectedBoss.finishedMs - expectedBoss.startedMs, 0)

    let bossDamage: number = 0
    for (const player of history[0].players) {
      bossDamage += player.bossDamage
    }
    expect(bossDamage).toBeCloseTo(expectedBoss.damage, 0)
  })

  it('reparte todo el daño entre la sesión y el boss, sin repetirlo', function () {
    const expected: ExpectedResult = readExpectedResult(BOSS_RECORDING)
    playRecording(BOSS_RECORDING)
    const [boss] = invokeChannel<Array<BossRecord>>('get-boss-history')

    for (const player of expected.players) {
      const session = invokeChannel<PlayerSummary>('get-damage', player.name)
      const inBoss = boss.players.find(function hasSameName(bossPlayer) {
        return bossPlayer.name == player.name
      })!
      expect(inBoss.damage, player.name).toBeGreaterThan(0)
      expect(session.damage + inBoss.damage, player.name).toBeCloseTo(player.damage, 0)
      expect(-session.healing - inBoss.healing, player.name).toBeCloseTo(player.healing, 0)
      const damageTaken: number = session.damageTaken + inBoss.damageTaken
      expect(damageTaken, player.name).toBeCloseTo(player.damageTaken, 0)
    }
  })
})
