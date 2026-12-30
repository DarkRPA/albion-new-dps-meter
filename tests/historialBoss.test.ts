import { readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { BossRecord } from '../src/preload/combat.types'
import { saveDialogState } from './apoyo/electronSimulado'
import {
  advanceTime,
  ALLY,
  dealDamage,
  FIRST_MAP,
  invokeChannel,
  joinMap,
  joinParty,
  LOCAL_PLAYER,
  sendToChannel,
  showCharacter,
  startApplication
} from './apoyo/sesion'

function getBossHistory(): Array<BossRecord> {
  return invokeChannel<Array<BossRecord>>('get-boss-history')
}

function fightBoss(): void {
  sendToChannel('boss-mode', true)
  dealDamage(LOCAL_PLAYER.worldId, 300)
  dealDamage(ALLY.worldId, 900)
  advanceTime(10000)
  sendToChannel('boss-mode', false)
}

beforeEach(function prepareSession() {
  startApplication()
  joinMap(FIRST_MAP)
  joinParty([LOCAL_PLAYER, ALLY])
  showCharacter(ALLY)
})

describe('Historial de bosses', function () {
  it('guarda la duración y los daños de cada jugador, de mayor a menor', function () {
    dealDamage(LOCAL_PLAYER.worldId, 5000)
    fightBoss()

    const [boss] = getBossHistory()
    expect(boss.durationMs).toBe(10000)
    expect(boss.players).toMatchObject([
      { name: ALLY.name, damage: 900 },
      { name: LOCAL_PLAYER.name, damage: 300 }
    ])
  })

  it('no guarda un boss en el que nadie ha actuado', function () {
    sendToChannel('boss-mode', true)
    sendToChannel('boss-mode', false)

    expect(getBossHistory()).toEqual([])
  })

  it('guarda el boss activo si se reinicia la sesión', function () {
    sendToChannel('boss-mode', true)
    dealDamage(LOCAL_PLAYER.worldId, 300)
    sendToChannel('reset')

    expect(invokeChannel('is-boss-mode')).toBe(false)
    expect(getBossHistory()).toHaveLength(1)
  })

  it('coloca primero el más reciente', function () {
    fightBoss()
    fightBoss()

    const history: Array<BossRecord> = getBossHistory()
    expect(history).toHaveLength(2)
    expect(history[0].id).toBeGreaterThan(history[1].id)
  })

  it('se exporta a un archivo JSON', async function () {
    fightBoss()
    const filePath: string = path.join(tmpdir(), `bosses-${process.pid}.json`)
    saveDialogState.filePath = filePath

    expect(await invokeChannel('export-boss-history')).toBe(true)
    expect(JSON.parse(readFileSync(filePath, 'utf8'))).toEqual(getBossHistory())
    rmSync(filePath)
  })

  it('no escribe nada si se cancela la exportación', async function () {
    saveDialogState.filePath = undefined

    expect(await invokeChannel('export-boss-history')).toBe(false)
  })
})
