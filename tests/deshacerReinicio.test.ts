import { beforeEach, describe, expect, it } from 'vitest'
import { Events } from './apoyo/snifferSimulado'
import {
  advanceTime,
  dealDamage,
  emitEvent,
  FIRST_MAP,
  invokeChannel,
  joinMap,
  LOCAL_PLAYER,
  sendToChannel,
  startApplication
} from './apoyo/sesion'

beforeEach(function playForAMinute() {
  startApplication()
  joinMap(FIRST_MAP)
  advanceTime(60000)
  dealDamage(LOCAL_PLAYER.worldId, 500)
  emitEvent(Events.UpdateFame, { gainedFame: 100 })
  emitEvent(Events.UpdateReSpecPoints, { gainedReSpecPoints: 50 })
  emitEvent(Events.KnockedDown, { knockedDownObjectId: LOCAL_PLAYER.worldId })
})

function getDamage(): number {
  return invokeChannel<{ damage: number }>('get-damage', LOCAL_PLAYER.name).damage
}

describe('Deshacer el reinicio', function () {
  it('recupera todo y el reloj sigue como si no se hubiera reiniciado', function () {
    sendToChannel('reset')
    expect(getDamage()).toBe(0)
    advanceTime(5000)
    dealDamage(LOCAL_PLAYER.worldId, 7)

    expect(invokeChannel('undo-reset')).toBe(true)
    expect(getDamage()).toBe(500)
    expect(invokeChannel('get-fame')).toBe(100)
    expect(invokeChannel('get-credi-fame')).toBe(50)
    expect(invokeChannel('get-player-deaths', LOCAL_PLAYER.name)).toHaveLength(1)
    expect(invokeChannel('get-program-timing')).toBe(65000)
  })

  it('no cuenta las pausas, ni la de antes ni la de después del reinicio', function () {
    sendToChannel('pause')
    advanceTime(20000)
    sendToChannel('reset')
    advanceTime(1000)
    sendToChannel('pause')
    advanceTime(3000)
    expect(invokeChannel('undo-reset')).toBe(true)

    expect(invokeChannel('get-program-timing')).toBe(61000)
    expect(invokeChannel('is-paused')).toBe(true)
    sendToChannel('unpause')
    advanceTime(1000)
    expect(invokeChannel('get-program-timing')).toBe(62000)
  })

  it('no hace nada pasados 10 s, ni por segunda vez, ni con un boss activo', function () {
    sendToChannel('reset')
    advanceTime(10001)
    expect(invokeChannel('undo-reset')).toBe(false)

    sendToChannel('reset')
    sendToChannel('boss-mode', true)
    expect(invokeChannel('undo-reset')).toBe(false)
    sendToChannel('boss-mode', false)
    expect(invokeChannel('undo-reset')).toBe(true)
    expect(invokeChannel('undo-reset')).toBe(false)
  })
})
