import { beforeEach, describe, expect, it } from 'vitest'
import type {
  BossRecord,
  PlayerDeath,
  PlayerSummary,
  TakenAbility
} from '../src/preload/combat.types'
import {
  advanceTime,
  ALLY,
  emitEvent,
  FIRST_MAP,
  hit,
  invokeChannel,
  joinMap,
  joinParty,
  LOCAL_PLAYER,
  SECOND_SPELL_ID,
  showCharacter,
  showMob,
  startApplication,
  STRANGER
} from './apoyo/sesion'
import { Events } from './apoyo/snifferSimulado'

const KNIGHT_ID = 1000
const MAGE_ID = 1001
const BASILISK_ID = 1002
const KNIGHT_NAME = 'Caballero avaloniano'
const BASIC_ATTACK_ID = -1

function getSummary(name: string = LOCAL_PLAYER.name): PlayerSummary {
  return invokeChannel<PlayerSummary>('get-damage', name)
}

function getDeaths(): Array<PlayerDeath> {
  return invokeChannel<Array<PlayerDeath>>('get-player-deaths', LOCAL_PLAYER.name)
}

function killLocalPlayer(): void {
  emitEvent(Events.KnockedDown, {
    knockedDownObjectId: LOCAL_PLAYER.worldId,
    attackerObjectId: KNIGHT_ID,
    attackerName: KNIGHT_NAME
  })
}

beforeEach(function prepareSession() {
  startApplication()
  joinMap(FIRST_MAP)
  joinParty([LOCAL_PLAYER, ALLY])
  showCharacter(ALLY)
  showMob(KNIGHT_ID, 'T8_MOB_RD_AVALON_KNIGHT_ELITE')
  showMob(MAGE_ID, 'T8_MOB_RD_AVALON_MAGE_ELITE')
  showMob(BASILISK_ID, 'T8_MOB_RD_AVALON_BASILISK_ELITE_BOSS')
})

describe('Daño recibido', function () {
  it('se suma a la víctima y no cuenta como daño hecho ni como actividad', function () {
    hit(KNIGHT_ID, LOCAL_PLAYER.worldId, 400, { remainingHealth: 1600 })
    hit(MAGE_ID, LOCAL_PLAYER.worldId, 100, { remainingHealth: 1500 })

    expect(getSummary()).toMatchObject({ damageTaken: 500, damage: 0, dps: 0 })
    expect(getSummary(ALLY.name).damageTaken).toBe(0)
  })

  it('no resta la curación recibida', function () {
    hit(KNIGHT_ID, LOCAL_PLAYER.worldId, 400, { remainingHealth: 1600 })
    hit(ALLY.worldId, LOCAL_PLAYER.worldId, -300, { remainingHealth: 1900 })

    expect(getSummary().damageTaken).toBe(400)
  })

  it('se desglosa por habilidad y causante', function () {
    hit(KNIGHT_ID, LOCAL_PLAYER.worldId, 400, { remainingHealth: 1600, spellId: BASIC_ATTACK_ID })
    hit(KNIGHT_ID, LOCAL_PLAYER.worldId, 200, { remainingHealth: 1400, spellId: BASIC_ATTACK_ID })
    hit(MAGE_ID, LOCAL_PLAYER.worldId, 100, { remainingHealth: 1300, spellId: BASIC_ATTACK_ID })

    const abilities = invokeChannel<Array<TakenAbility>>(
      'get-player-taken-abilities',
      LOCAL_PLAYER.name
    )
    expect(abilities).toHaveLength(2)
    expect(abilities[0]).toMatchObject({
      localization: 'Ataque básico',
      attackerName: KNIGHT_NAME,
      ticks: 2,
      damage: 600
    })
  })

  it('se guarda aparte durante un boss, también el de quien no ha llegado a actuar', function () {
    hit(KNIGHT_ID, ALLY.worldId, 50, { remainingHealth: 1000 })
    hit(BASILISK_ID, ALLY.worldId, 400, { remainingHealth: 600 })
    hit(LOCAL_PLAYER.worldId, BASILISK_ID, 1000)

    expect(getSummary(ALLY.name).damageTaken).toBe(50)
    const [boss] = invokeChannel<Array<BossRecord>>('get-boss-history')
    expect(boss.players).toMatchObject([
      { name: LOCAL_PLAYER.name, damageTaken: 0 },
      { name: ALLY.name, damageTaken: 400 }
    ])
  })
})

describe('Repaso de una muerte', function () {
  it('contiene los golpes y las curaciones de los 10 s anteriores', function () {
    hit(KNIGHT_ID, LOCAL_PLAYER.worldId, 100, { remainingHealth: 1900 })
    advanceTime(5000)
    hit(KNIGHT_ID, LOCAL_PLAYER.worldId, 400, { remainingHealth: 1500, spellId: BASIC_ATTACK_ID })
    advanceTime(4000)
    hit(ALLY.worldId, LOCAL_PLAYER.worldId, -300, {
      remainingHealth: 1800,
      spellId: SECOND_SPELL_ID
    })
    advanceTime(2000)
    hit(KNIGHT_ID, LOCAL_PLAYER.worldId, 1800, { spellId: BASIC_ATTACK_ID })
    killLocalPlayer()

    const [death] = getDeaths()
    expect(death.recap).toMatchObject([
      { beforeDeathMs: 6000, sourceName: KNIGHT_NAME, amount: -400, remainingHealth: 1500 },
      { beforeDeathMs: 2000, sourceName: ALLY.name, amount: 300, remainingHealth: 1800 },
      { beforeDeathMs: 0, abilityName: 'Ataque básico', amount: -1800, remainingHealth: 0 }
    ])
  })

  it('no incluye los golpes absorbidos por completo', function () {
    hit(KNIGHT_ID, LOCAL_PLAYER.worldId, 0, { remainingHealth: 1800 })
    hit(KNIGHT_ID, LOCAL_PLAYER.worldId, 1800)
    killLocalPlayer()

    expect(getDeaths()[0].recap).toHaveLength(1)
  })

  it('no arrastra los golpes de la muerte anterior', function () {
    hit(KNIGHT_ID, LOCAL_PLAYER.worldId, 1800)
    killLocalPlayer()
    advanceTime(20000)
    killLocalPlayer()

    expect(getDeaths()[1].recap).toEqual([])
  })

  it('reconoce a un jugador ajeno a la party', function () {
    showCharacter(STRANGER)
    hit(STRANGER.worldId, LOCAL_PLAYER.worldId, 1800)
    killLocalPlayer()

    expect(getDeaths()[0].recap[0].sourceName).toBe(STRANGER.name)
  })

  it('deja sin nombre a un causante desconocido', function () {
    hit(9999, LOCAL_PLAYER.worldId, 1800)
    killLocalPlayer()

    expect(getDeaths()[0].recap[0].sourceName).toBeUndefined()
  })
})

describe('DPS de combate', function () {
  it('reparte el daño en el tiempo en que peleó el grupo, no solo ese jugador', function () {
    for (let second = 0; second <= 20; second += 2) {
      hit(ALLY.worldId, KNIGHT_ID, 100, { remainingHealth: 5000 })
      if (second == 0) hit(LOCAL_PLAYER.worldId, KNIGHT_ID, 2000, { remainingHealth: 5000 })
      if (second < 20) advanceTime(2000)
    }

    expect(getSummary().dps).toBe(500)
    expect(getSummary().combatDps).toBe(100)
    expect(getSummary(ALLY.name).combatDps).toBe(getSummary(ALLY.name).dps)
  })

  it('no cuenta los descansos del grupo', function () {
    hit(LOCAL_PLAYER.worldId, KNIGHT_ID, 400, { remainingHealth: 5000 })
    advanceTime(60000)
    hit(ALLY.worldId, KNIGHT_ID, 400, { remainingHealth: 5000 })

    expect(getSummary().combatDps).toBe(50)
  })

  it('es cero cuando nadie ha peleado', function () {
    expect(getSummary().combatDps).toBe(0)
  })
})
