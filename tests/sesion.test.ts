import { beforeEach, describe, expect, it } from 'vitest'
import {
  PARTY_CONTROLLER,
  SNAPSHOT_CONTROLLER,
  STATISTIC_CONTROLLER
} from '../src/main/backend/controllers/MainController'
import { ProgramTime } from '../src/main/backend/models/ProgramTime'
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

function getLocalDamage(): number {
  return invokeChannel<{ damage: number }>('get-damage', LOCAL_PLAYER.name).damage
}

function countLocalDeaths(): number {
  return invokeChannel<Array<unknown>>('get-player-deaths', LOCAL_PLAYER.name).length
}

function killLocalPlayer(): void {
  emitEvent(Events.KnockedDown, { knockedDownObjectId: LOCAL_PLAYER.worldId })
}

beforeEach(function prepareSession() {
  startApplication()
  joinMap(FIRST_MAP)
})

describe('Reinicio', function () {
  it('borra fama, credifama, daños y muertes', function () {
    emitEvent(Events.UpdateFame, { gainedFame: 100, isPremiumBonus: false })
    emitEvent(Events.UpdateReSpecPoints, { gainedReSpecPoints: 50 })
    dealDamage(LOCAL_PLAYER.worldId, 500)
    killLocalPlayer()

    sendToChannel('reset')

    expect(invokeChannel('get-fame')).toBe(0)
    expect(invokeChannel('get-credi-fame')).toBe(0)
    expect(getLocalDamage()).toBe(0)
    expect(countLocalDeaths()).toBe(0)
  })

  it('deja el reloj en marcha y a cero aunque estuviera en pausa', function () {
    advanceTime(5000)
    sendToChannel('pause')
    sendToChannel('reset')
    advanceTime(1000)

    expect(invokeChannel('is-paused')).toBe(false)
    expect(invokeChannel('get-program-timing')).toBe(1000)
  })
})

describe('Pausa', function () {
  it('ignora una segunda pausa', function () {
    advanceTime(1000)
    sendToChannel('pause')
    advanceTime(4000)
    sendToChannel('pause')
    advanceTime(1000)
    sendToChannel('unpause')

    expect(invokeChannel('get-program-timing')).toBe(1000)
  })

  it('ignora una segunda reanudación', function () {
    advanceTime(1000)
    sendToChannel('pause')
    advanceTime(1000)
    sendToChannel('unpause')
    advanceTime(1000)
    sendToChannel('unpause')

    expect(invokeChannel('get-program-timing')).toBe(2000)
  })
})

describe('Fama por hora', function () {
  it('se calcula con la fama y el tiempo de sesión', function () {
    emitEvent(Events.UpdateFame, { gainedFame: 1000, isPremiumBonus: false })
    advanceTime(1800000)

    expect(invokeChannel('get-fame-per-hour')).toBe(2000)
  })

  it('es cero cuando todavía no ha pasado tiempo', function () {
    emitEvent(Events.UpdateFame, { gainedFame: 1000, isPremiumBonus: false })

    expect(invokeChannel('get-fame-per-hour')).toBe(0)
  })
})

describe('Modo Boss', function () {
  it('separa el daño del boss y restaura el anterior al terminar', function () {
    dealDamage(LOCAL_PLAYER.worldId, 500)
    sendToChannel('boss-mode', true)
    dealDamage(LOCAL_PLAYER.worldId, 900)
    expect(getLocalDamage()).toBe(900)

    sendToChannel('boss-mode', false)
    expect(getLocalDamage()).toBe(500)
  })

  it('suma el daño que continúa justo después de salir', function () {
    dealDamage(LOCAL_PLAYER.worldId, 500)
    sendToChannel('boss-mode', true)
    advanceTime(1000)
    sendToChannel('boss-mode', false)
    dealDamage(LOCAL_PLAYER.worldId, 200)

    expect(getLocalDamage()).toBe(700)
  })

  it('no guarda snapshots que ya no se pueden utilizar', function () {
    sendToChannel('boss-mode', true)
    sendToChannel('boss-mode', false)

    expect(SNAPSHOT_CONTROLLER.getLastNormalTypedSnapshot()).toBeNull()
  })

  it('conserva las muertes al salir', function () {
    sendToChannel('boss-mode', true)
    killLocalPlayer()
    sendToChannel('boss-mode', false)

    expect(countLocalDeaths()).toBe(1)
  })
})

describe('Clonado profundo', function () {
  it('copia las muertes y la credifama', function () {
    killLocalPlayer()
    emitEvent(Events.UpdateReSpecPoints, { gainedReSpecPoints: 50 })

    expect(PARTY_CONTROLLER.clone().localPlayer!.muertes).toHaveLength(1)
    expect(STATISTIC_CONTROLLER.clone().totalCrediFame).toBe(50)
  })

  it('mantiene el shard activo dentro de la lista de shards', function () {
    dealDamage(LOCAL_PLAYER.worldId, 500)

    const clonedPlayer = PARTY_CONTROLLER.localPlayer!.clone()
    expect(clonedPlayer.activeShard).not.toBeNull()
    expect(clonedPlayer.shardList).toContain(clonedPlayer.activeShard)
  })
})

describe('Reloj antes de empezar', function () {
  it('marca cero mientras no se ha cargado ningún mapa', function () {
    startApplication()
    advanceTime(5000)

    expect(ProgramTime.getInstance().elapsedTime()).toBe(0)
  })
})
