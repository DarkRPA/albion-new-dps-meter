import { beforeEach, describe, expect, it } from 'vitest'
import type { PlayerDeath, PlayerSummary } from '../src/preload/combat.types'
import { playRecording, readExpectedResult, type ExpectedResult } from './apoyo/reproductor'
import { invokeChannel, startApplication } from './apoyo/sesion'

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
      }
    }
  })
})
