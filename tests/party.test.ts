import { beforeEach, describe, expect, it } from 'vitest'
import { SESSION } from '../src/main/backend/session'
import { Events } from './apoyo/snifferSimulado'
import { sentMessages } from './apoyo/electronSimulado'
import {
  ALLY,
  AXE_ITEM_ID,
  createEquipment,
  dealDamage,
  emitEvent,
  FIRST_MAP,
  invokeChannel,
  joinMap,
  joinParty,
  LOCAL_PLAYER,
  SECOND_MAP,
  showCharacter,
  startApplication,
  STRANGER
} from './apoyo/sesion'

const BOW_ITEM_ID: number = AXE_ITEM_ID + 1
const HELMET_WORLD_ID = 5002
const WEAPON_WORLD_ID = 5001

function getTotalDamage(name: string): number {
  return invokeChannel<{ damage: number }>('get-damage', name).damage
}

function getPlayers(): Array<string> {
  return invokeChannel<Array<string>>('get-players')
}

function showItem(worldId: number, itemId: number): void {
  emitEvent(Events.NewEquipmentItem, { objectId: worldId, itemIndex: itemId })
}

beforeEach(function prepareSession() {
  startApplication()
  joinMap(FIRST_MAP)
})

describe('Registro de entidades', function () {
  it('sustituye un objeto cuando su ID de mundo se reutiliza', function () {
    showItem(WEAPON_WORLD_ID, AXE_ITEM_ID)
    showItem(WEAPON_WORLD_ID, BOW_ITEM_ID)

    const foundItems = SESSION.entities.getEquipmentById(WEAPON_WORLD_ID)
    expect(foundItems).toHaveLength(1)
    expect(foundItems[0].itemId).toBe(BOW_ITEM_ID)
  })

  it('no sobrescribe otro objeto si el ID coincide con el de un jugador', function () {
    showItem(WEAPON_WORLD_ID, AXE_ITEM_ID)
    showItem(LOCAL_PLAYER.worldId, BOW_ITEM_ID)

    expect(SESSION.entities.getEquipmentById(WEAPON_WORLD_ID)).toHaveLength(1)
  })

  it('conserva solo el último ID de un jugador visto varias veces', function () {
    showCharacter(ALLY)
    showCharacter(ALLY, 201)

    const foundPlayers = SESSION.entities.getRawPlayerByName(ALLY.name)
    expect(foundPlayers).toHaveLength(1)
    expect(foundPlayers[0].getWorldId()).toBe(201)
  })

  it('no mezcla a los jugadores anónimos, que comparten un GUID a ceros', function () {
    const emptyGuid: string = '00000000-0000-0000-0000-000000000000'
    showCharacter({ name: 'Anonimo1', guid: emptyGuid, worldId: 401 })
    showCharacter({ name: 'Anonimo2', guid: emptyGuid, worldId: 402 })

    expect(SESSION.entities.getRawPlayerById(401)).toHaveLength(1)
    expect(SESSION.entities.getRawPlayerById(402)).toHaveLength(1)
  })
})

describe('Atribución del daño', function () {
  it('no atribuye a un miembro ausente el daño de quien ha heredado su ID', function () {
    joinParty([ALLY])
    showCharacter(ALLY)
    joinMap(SECOND_MAP)
    showCharacter(STRANGER, ALLY.worldId)
    dealDamage(ALLY.worldId, 500)

    expect(getTotalDamage(ALLY.name)).toBe(0)
  })

  it('reconoce por su GUID a un miembro que aparece con otro nombre', function () {
    showCharacter({ ...ALLY, name: 'Oculto' })
    joinParty([ALLY])
    dealDamage(ALLY.worldId, 500)

    expect(getTotalDamage(ALLY.name)).toBe(500)
  })
})

describe('Equipamiento', function () {
  it('no usa el casco como arma si el arma todavía no se conoce', function () {
    showItem(HELMET_WORLD_ID, BOW_ITEM_ID)
    joinMap(SECOND_MAP, LOCAL_PLAYER.worldId, [WEAPON_WORLD_ID, 0, HELMET_WORLD_ID])

    const equipment = SESSION.party.localPlayer!.inventory.getEquipment()
    expect(equipment.mainWeapon).toBeUndefined()
    expect(equipment.helmet).toBeDefined()
  })

  it('conserva el arma conocida si el cambio de mapa trae un objeto desconocido', function () {
    showItem(WEAPON_WORLD_ID, AXE_ITEM_ID)
    joinMap(SECOND_MAP, LOCAL_PLAYER.worldId, [WEAPON_WORLD_ID])
    joinMap(FIRST_MAP, LOCAL_PLAYER.worldId, [9999])

    expect(SESSION.party.localPlayer!.inventory.getEquipment().mainWeapon).toBeDefined()
  })

  it('vacía el hueco cuando el jugador se quita el objeto', function () {
    joinParty([ALLY])
    showCharacter(ALLY)
    const equipmentWithShield = createEquipment(AXE_ITEM_ID, BOW_ITEM_ID)
    emitEvent(Events.CharacterEquipmentChanged, {
      objectId: ALLY.worldId,
      equipment: equipmentWithShield
    })
    emitEvent(Events.CharacterEquipmentChanged, {
      objectId: ALLY.worldId,
      equipment: createEquipment(AXE_ITEM_ID)
    })

    const [ally] = SESSION.party.getPartyMemberFromName(ALLY.name)
    expect(ally.inventory.getEquipment().offhand).toBeUndefined()
    expect(ally.inventory.getEquipment().mainWeapon).toBeDefined()
  })
})

describe('Miembros de la party', function () {
  it('retira a quien ya no está y conserva el daño de quien sigue', function () {
    joinParty([LOCAL_PLAYER, ALLY, STRANGER])
    showCharacter(ALLY)
    dealDamage(ALLY.worldId, 500)
    joinParty([LOCAL_PLAYER, ALLY])

    expect(getPlayers()).toEqual([LOCAL_PLAYER.name, ALLY.name])
    expect(getTotalDamage(ALLY.name)).toBe(500)
  })

  it('conserva el daño de quien sale de la party y vuelve a entrar', function () {
    joinParty([LOCAL_PLAYER, ALLY])
    showCharacter(ALLY)
    dealDamage(ALLY.worldId, 500)
    joinParty([LOCAL_PLAYER])
    joinParty([LOCAL_PLAYER, ALLY])

    expect(getTotalDamage(ALLY.name)).toBe(500)
  })

  it('sale de la party y avisa a la vista cuando se disuelve', function () {
    joinParty([LOCAL_PLAYER, ALLY])
    sentMessages.length = 0
    emitEvent(Events.PartyDisbanded, {})

    expect(SESSION.party.isInParty).toBe(false)
    expect(getPlayers()).toEqual([])
    expect(sentMessages).toEqual([{ channel: 'localplayer-leave', data: true }])
  })
})
