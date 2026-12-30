import { beforeEach, describe, expect, it } from 'vitest'
import { ViewController } from '../src/main/backend/view/ViewController'
import type {
  BossPlayerDetail,
  BossRecord,
  BossSummary,
  CombatDataChanged
} from '../src/preload/combat.types'
import { sentMessages } from './apoyo/electronSimulado'
import {
  advanceTime,
  ALLY,
  emitEvent,
  FIRST_MAP,
  FIRST_SPELL_ID,
  hit,
  invokeChannel,
  joinMap,
  joinParty,
  LOCAL_PLAYER,
  SECOND_MAP,
  sendToChannel,
  showCharacter,
  showMob,
  startApplication
} from './apoyo/sesion'
import { Events } from './apoyo/snifferSimulado'

const BASILISK = 'T8_MOB_RD_AVALON_BASILISK_ELITE_BOSS'
const BASILISK_NAME = 'Basilisco de cristal avaloniano'
const MAGE = 'T8_MOB_RD_AVALON_MAGE_ELITE_BOSS'
const KNIGHT = 'T8_MOB_RD_AVALON_KNIGHT_ELITE'
const BASILISK_ID = 1000
const MAGE_ID = 1001
const KNIGHT_ID = 1002
const ALIVE = { remainingHealth: 5000 }

function getBossHistory(): Array<BossRecord> {
  return invokeChannel<Array<BossRecord>>('get-boss-history')
}

function isBossActive(): boolean {
  return invokeChannel<boolean>('is-boss-mode')
}

function getVisibleDamage(): number {
  return invokeChannel<{ damage: number }>('get-damage', LOCAL_PLAYER.name).damage
}

beforeEach(function prepareSession() {
  startApplication()
  joinMap(FIRST_MAP)
  joinParty([LOCAL_PLAYER, ALLY])
  showCharacter(ALLY)
  showMob(BASILISK_ID, BASILISK)
  showMob(MAGE_ID, MAGE)
  showMob(KNIGHT_ID, KNIGHT)
})

describe('Comienzo de un boss', function () {
  it('empieza con el primer golpe de la party y guarda aparte su daño', function () {
    hit(LOCAL_PLAYER.worldId, KNIGHT_ID, 200, ALIVE)
    expect(isBossActive()).toBe(false)

    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700, ALIVE)
    expect(isBossActive()).toBe(true)
    expect(invokeChannel('get-active-boss-name')).toBe(BASILISK_NAME)
    expect(getVisibleDamage()).toBe(700)

    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 300)
    expect(isBossActive()).toBe(false)
    expect(getVisibleDamage()).toBe(200)
  })

  it('empieza también si es el boss quien golpea primero', function () {
    hit(BASILISK_ID, ALLY.worldId, 500, ALIVE)
    expect(isBossActive()).toBe(true)
  })

  it('no empieza si el boss pelea con alguien que no es de la party', function () {
    hit(BASILISK_ID, 999, 500, ALIVE)
    expect(isBossActive()).toBe(false)
  })

  it('no empieza en pausa', function () {
    sendToChannel('pause')
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700, ALIVE)
    expect(isBossActive()).toBe(false)
  })

  it('no confunde con un boss a una criatura cuya vida no corresponde', function () {
    showMob(1003, BASILISK, 0.01)
    hit(LOCAL_PLAYER.worldId, 1003, 700, ALIVE)
    expect(isBossActive()).toBe(false)
  })

  it('ignora una criatura que no está en el catálogo', function () {
    emitEvent(Events.NewMob, { objectId: 1003, mobIndex: 999999, maxHitPoints: 100 })
    hit(LOCAL_PLAYER.worldId, 1003, 700, ALIVE)

    expect(isBossActive()).toBe(false)
    expect(getVisibleDamage()).toBe(700)
  })
})

describe('Final de un boss', function () {
  it('separa el daño al boss del daño a sus acompañantes', function () {
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700, ALIVE)
    hit(LOCAL_PLAYER.worldId, KNIGHT_ID, 200, ALIVE)
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 300)

    const [boss] = getBossHistory()
    expect(boss).toMatchObject({ name: BASILISK_NAME, result: 'defeated' })
    expect(boss.players[0]).toMatchObject({ damage: 1200, bossDamage: 1000 })
  })

  it('reconoce los golpes agrupados y el que mata', function () {
    emitEvent(Events.HealthUpdates, {
      affectedObjectId: BASILISK_ID,
      causerObjectIds: [LOCAL_PLAYER.worldId, LOCAL_PLAYER.worldId],
      healthChanges: [-100, -200],
      newHealthValues: [200],
      causingSpellIndexes: [FIRST_SPELL_ID, FIRST_SPELL_ID]
    })

    expect(getBossHistory()[0]).toMatchObject({ result: 'defeated', players: [{ damage: 300 }] })
  })

  it('termina aunque lo mate alguien que no es de la party', function () {
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700, ALIVE)
    hit(999, BASILISK_ID, 700)

    expect(getBossHistory()[0].result).toBe('defeated')
  })

  it('con dos bosses a la vez, espera a que caigan ambos', function () {
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700, ALIVE)
    hit(LOCAL_PLAYER.worldId, MAGE_ID, 700, ALIVE)
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 300)
    expect(isBossActive()).toBe(true)

    hit(LOCAL_PLAYER.worldId, MAGE_ID, 300)
    expect(getBossHistory()).toHaveLength(1)
    expect(getBossHistory()[0].name).toBe(`${BASILISK_NAME}, Archimaga avaloniana`)
  })

  it('lo da por abandonado tras 60 s sin golpes, sin contarlos en la duración', function () {
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700, ALIVE)
    advanceTime(10000)
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700, ALIVE)
    advanceTime(59000)
    ViewController.instance.sendPendingChanges()
    expect(isBossActive()).toBe(true)

    advanceTime(2000)
    ViewController.instance.sendPendingChanges()
    expect(isBossActive()).toBe(false)
    expect(getBossHistory()[0]).toMatchObject({ result: 'unfinished', durationMs: 10000 })
  })

  it('lo da por abandonado al cambiar de mapa', function () {
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700, ALIVE)
    joinMap(SECOND_MAP)

    expect(isBossActive()).toBe(false)
    expect(getBossHistory()[0].result).toBe('unfinished')
  })
})

describe('Botón del modo Boss', function () {
  it('termina un boss detectado y no vuelve a empezarlo con el siguiente golpe', function () {
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700, ALIVE)
    sendToChannel('boss-mode', false)
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 300, ALIVE)

    expect(isBossActive()).toBe(false)
    expect(getBossHistory()).toHaveLength(1)
    expect(getVisibleDamage()).toBe(300)
  })

  it('si lo ha empezado el usuario, solo termina cuando él quiera', function () {
    sendToChannel('boss-mode', true)
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700)
    advanceTime(120000)
    ViewController.instance.sendPendingChanges()
    joinMap(SECOND_MAP)
    expect(isBossActive()).toBe(true)

    sendToChannel('boss-mode', false)
    expect(getBossHistory()).toHaveLength(1)
    expect(getBossHistory()[0]).toMatchObject({ name: BASILISK_NAME, result: 'defeated' })
  })

  it('sin un boss reconocido, el historial no indica nombre ni resultado', function () {
    sendToChannel('boss-mode', true)
    hit(LOCAL_PLAYER.worldId, KNIGHT_ID, 700, ALIVE)
    sendToChannel('boss-mode', false)

    expect(getBossHistory()[0].name).toBeUndefined()
    expect(getBossHistory()[0].result).toBe('unknown')
  })
})

describe('Consulta de los bosses terminados', function () {
  it('resume lo que no está sumado en la sesión', function () {
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700)
    hit(LOCAL_PLAYER.worldId, MAGE_ID, 400)

    expect(invokeChannel<BossSummary>('get-boss-summary')).toEqual({ count: 2, damage: 1100 })
  })

  it('conserva las habilidades, la gráfica y las muertes, contadas desde su comienzo', function () {
    advanceTime(30000)
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700, ALIVE)
    advanceTime(5000)
    emitEvent(Events.KnockedDown, { knockedDownObjectId: LOCAL_PLAYER.worldId })
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 300)

    const [boss] = getBossHistory()
    const detail = invokeChannel<BossPlayerDetail>(
      'get-boss-player-detail',
      boss.id,
      LOCAL_PLAYER.name
    )
    expect(Object.values(detail.abilities)[0].damage).toBe(1000)
    expect(detail.history.points[0].elapsedMs).toBe(0)
    expect(detail.deaths[0].timestamp).toBe(5000)
  })

  it('dibuja la gráfica por intervalos, pues un boss suele ser un único pull', function () {
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 1000, ALIVE)
    advanceTime(3000)
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 500, ALIVE)
    advanceTime(3000)
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 2000)

    const detail = invokeChannel<BossPlayerDetail>(
      'get-boss-player-detail',
      getBossHistory()[0].id,
      LOCAL_PLAYER.name
    )
    expect(detail.history.points).toEqual([
      { elapsedMs: 0, averageDps: 300 },
      { elapsedMs: 5000, averageDps: 400 }
    ])
  })

  it('no devuelve nada de un boss o un jugador que no existen', function () {
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700)

    expect(invokeChannel('get-boss-player-detail', 999, LOCAL_PLAYER.name)).toBeUndefined()
    expect(
      invokeChannel('get-boss-player-detail', getBossHistory()[0].id, 'Nadie')
    ).toBeUndefined()
  })
})

describe('Avisos a la interfaz', function () {
  it('pide actualizar los datos de todos los jugadores al empezar y al terminar', function () {
    for (const remainingHealth of [5000, undefined]) {
      hit(LOCAL_PLAYER.worldId, BASILISK_ID, 700, { remainingHealth })
      sentMessages.length = 0
      ViewController.instance.sendPendingChanges()

      const notice = sentMessages[0].data as CombatDataChanged
      expect(notice.playerNames).toBeUndefined()
      expect(notice.areas).toEqual(
        expect.arrayContaining(['damage', 'abilities', 'history', 'controls', 'bossHistory'])
      )
    }
  })
})
