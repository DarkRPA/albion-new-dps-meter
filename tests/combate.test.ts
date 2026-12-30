import { beforeEach, describe, expect, it } from 'vitest'
import { Events } from './apoyo/snifferSimulado'
import {
  advanceTime,
  ALLY,
  dealDamage,
  emitEvent,
  FIRST_MAP,
  FIRST_SPELL_ID,
  invokeChannel,
  joinMap,
  joinParty,
  LOCAL_PLAYER,
  SECOND_SPELL_ID,
  showCharacter,
  startApplication
} from './apoyo/sesion'

const UNKNOWN_SPELL_ID = 999999

interface DamageSummary {
  damage: number
  healing: number
  dps: number
}

interface AbilitySummary {
  localization: string
  ticks: number
  damage: number
  healingTicks: number
  healing: number
}

function getDamage(name: string = LOCAL_PLAYER.name): DamageSummary {
  return invokeChannel<DamageSummary>('get-damage', name)
}

function getAbilities(name: string = LOCAL_PLAYER.name): Record<string, AbilitySummary> {
  return invokeChannel<Record<string, AbilitySummary>>('get-player-abilities', name)
}

beforeEach(function prepareSession() {
  startApplication()
  joinMap(FIRST_MAP)
})

describe('DPS al empezar un pull', function () {
  it('reparte dos golpes casi seguidos en el tiempo mínimo de un pull', function () {
    dealDamage(LOCAL_PLAYER.worldId, 1000)
    advanceTime(50)
    dealDamage(LOCAL_PLAYER.worldId, 1000)

    expect(getDamage().dps).toBe(500)
  })

  it('no devuelve infinito con dos golpes en el mismo instante', function () {
    dealDamage(LOCAL_PLAYER.worldId, 1000)
    dealDamage(LOCAL_PLAYER.worldId, 1000)

    expect(getDamage().dps).toBe(500)
  })

  it('usa la duración real cuando el pull supera el mínimo', function () {
    dealDamage(LOCAL_PLAYER.worldId, 1000)
    advanceTime(3000)
    dealDamage(LOCAL_PLAYER.worldId, 1000)
    advanceTime(3000)
    dealDamage(LOCAL_PLAYER.worldId, 1000)
    advanceTime(2000)
    dealDamage(LOCAL_PLAYER.worldId, 1000)

    expect(getDamage().dps).toBe(500)
  })

  it('incluye en el historial los pulls de un solo golpe', function () {
    dealDamage(LOCAL_PLAYER.worldId, 1000)

    const history = invokeChannel<{ points: Array<{ averageDps: number }> }>(
      'get-player-dps-history',
      LOCAL_PLAYER.name
    )
    expect(history.points[0].averageDps).toBe(250)
  })
})

describe('Hechizos desconocidos', function () {
  it('conserva el daño de un hechizo que no está en spells.json', function () {
    dealDamage(LOCAL_PLAYER.worldId, 700, UNKNOWN_SPELL_ID)

    expect(getDamage().damage).toBe(700)
    expect(getAbilities()[`UNKNOWN_${UNKNOWN_SPELL_ID}`].localization).toBe(
      `Habilidad desconocida (${UNKNOWN_SPELL_ID})`
    )
  })

  it('no pierde el resto de un grupo de golpes por un hechizo desconocido', function () {
    emitEvent(Events.HealthUpdates, {
      causerObjectIds: [LOCAL_PLAYER.worldId, LOCAL_PLAYER.worldId],
      healthChanges: [-100, -200],
      causingSpellIndexes: [UNKNOWN_SPELL_ID, FIRST_SPELL_ID]
    })

    expect(getDamage().damage).toBe(300)
  })

  it('conserva el daño aunque el evento no indique el hechizo', function () {
    emitEvent(Events.HealthUpdate, { causerObjectId: LOCAL_PLAYER.worldId, healthChange: -400 })
    emitEvent(Events.HealthUpdates, {
      causerObjectIds: [LOCAL_PLAYER.worldId],
      healthChanges: [-100]
    })

    expect(getDamage().damage).toBe(500)
  })
})

describe('Desglose por habilidad', function () {
  it('atribuye a su hechizo el primer golpe de quien ya era visible al entrar en la party', function () {
    showCharacter(ALLY)
    joinParty([ALLY])
    dealDamage(ALLY.worldId, 100, SECOND_SPELL_ID)

    const abilityNames: Array<string> = Object.keys(getAbilities(ALLY.name))
    expect(abilityNames).toHaveLength(1)
    expect(abilityNames).not.toContain('PASSIVE_MAXLOAD')
  })

  it('separa el daño y la curación de una misma habilidad', function () {
    dealDamage(LOCAL_PLAYER.worldId, 300)
    dealDamage(LOCAL_PLAYER.worldId, -120)

    const [ability] = Object.values(getAbilities())
    expect(ability).toMatchObject({ ticks: 1, damage: 300, healingTicks: 1, healing: -120 })
  })
})

describe('Muertes', function () {
  function fallUnconscious(): void {
    emitEvent(Events.Unconcious, {}, new Map<number, unknown>([[0, LOCAL_PLAYER.worldId]]))
  }

  function knockDown(): void {
    emitEvent(Events.KnockedDown, { knockedDownObjectId: LOCAL_PLAYER.worldId })
  }

  function countDeaths(): number {
    return invokeChannel<Array<unknown>>('get-player-deaths', LOCAL_PLAYER.name).length
  }

  it('cuenta una sola muerte por caída', function () {
    knockDown()
    advanceTime(3000)
    fallUnconscious()

    expect(countDeaths()).toBe(1)
  })

  it('cuenta dos muertes separadas en el tiempo', function () {
    knockDown()
    advanceTime(30000)
    knockDown()

    expect(countDeaths()).toBe(2)
  })
})
