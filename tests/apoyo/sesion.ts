import { rmSync } from 'node:fs'
import path from 'node:path'
import { vi } from 'vitest'
import { GameEventListener } from '../../src/main/backend/capture/GameEventListener'
import { MOB_INDEX_OFFSET } from '../../src/main/backend/models/entities/Mob'
import MOBS from '../../src/main/backend/models/static/mobs.json'
import { ProgramTime } from '../../src/main/backend/models/ProgramTime'
import { SESSION } from '../../src/main/backend/session'
import { ViewController } from '../../src/main/backend/view/ViewController'
import {
  app,
  registeredHandlers,
  registeredListeners,
  sentMessages,
  shownErrors,
  windowState
} from './electronSimulado'
import {
  captureState,
  eventListeners,
  Events,
  Operations,
  responseListeners
} from './snifferSimulado'

export const LOCAL_PLAYER = {
  name: 'Local',
  guid: '00000000-0000-0000-0000-000000000001',
  worldId: 100
}
export const ALLY = { name: 'Aliado', guid: '00000000-0000-0000-0000-000000000002', worldId: 200 }
export const STRANGER = {
  name: 'Extrano',
  guid: '00000000-0000-0000-0000-000000000003',
  worldId: 300
}
export const FIRST_MAP = 'MAPA-1'
export const SECOND_MAP = 'MAPA-2'

/** ID's de objetos reales de items.json */
export const AXE_ITEM_ID = 8406
/** Hechizos reales de spells.json */
export const FIRST_SPELL_ID = 1
export const SECOND_SPELL_ID = 2

export interface TestPlayer {
  name: string
  guid: string
  worldId: number
}

/** Deja la aplicación como recién abierta, con el reloj detenido en manos de la prueba */
export function startApplication(): void {
  vi.useFakeTimers({ toFake: ['performance'] })
  windowState.isDestroyed = false
  captureState.startError = undefined

  eventListeners.clear()
  ViewController.getInstance()
  new GameEventListener().start()

  SESSION.restart()
  SESSION.encounters.clearBossHistory()
  SESSION.party.localPlayer = undefined
  SESSION.party.localPlayerLeftParty()
  SESSION.entities.reset()
  rmSync(path.join(app.getPath(), 'mazmorras'), { recursive: true, force: true })
  SESSION.zones.reload()
  SESSION.loot.reset()
  SESSION.capture.reset()

  const programTime: ProgramTime = ProgramTime.getInstance()
  programTime.programStarted = false
  programTime.paused = false
  programTime.resetTimings()

  sentMessages.length = 0
  shownErrors.length = 0
}

export function advanceTime(milliseconds: number): void {
  vi.advanceTimersByTime(milliseconds)
}

export function emitEvent(
  code: number,
  properties: Record<string, unknown>,
  parameters: Map<number, unknown> = new Map()
): void {
  for (const listener of eventListeners.get(code)!) {
    listener({ properties, parameters })
  }
}

/** Simula la entrada del jugador local en un mapa */
export function joinMap(
  clusterId: string,
  worldId: number = LOCAL_PLAYER.worldId,
  equipmentWorldIds: Array<number> = []
): void {
  responseListeners.get(Operations.Join)!({
    properties: {
      objectId: worldId,
      guid: LOCAL_PLAYER.guid,
      name: LOCAL_PLAYER.name,
      clusterId
    },
    parameters: new Map([[52, equipmentWorldIds]])
  })
}

export function joinParty(members: Array<TestPlayer>): void {
  const memberGuids: Array<string> = []
  const memberNames: Array<string> = []
  for (const member of members) {
    memberGuids.push(member.guid)
    memberNames.push(member.name)
  }
  emitEvent(Events.PartyJoined, { memberGuids, memberNames })
}

export function createEquipment(mainHand: number, offHand: number = 0): Record<string, number> {
  return {
    mainHand,
    offHand,
    head: 0,
    chest: 0,
    shoes: 0,
    bag: 0,
    cape: 0,
    mount: 0,
    potion: 0,
    food: 0
  }
}

/** Simula que un jugador aparece cerca del jugador local */
export function showCharacter(player: TestPlayer, worldId: number = player.worldId): void {
  emitEvent(Events.NewCharacter, {
    objectId: worldId,
    name: player.name,
    guid: player.guid,
    equipment: createEquipment(AXE_ITEM_ID)
  })
}

/** El servidor envía el daño como un cambio de vida negativo */
export function dealDamage(
  worldId: number,
  damage: number,
  spellId: number | undefined = FIRST_SPELL_ID
): void {
  emitEvent(Events.HealthUpdate, {
    causerObjectId: worldId,
    healthChange: -damage,
    causingSpellIndex: spellId
  })
}

export interface HitOptions {
  /** Vida que le queda a la víctima. Albion no la indica en el golpe que mata */
  remainingHealth?: number
  spellId?: number
}

/** Simula un golpe con todos sus datos, tanto el causante como la víctima */
export function hit(
  causerWorldId: number,
  victimWorldId: number,
  damage: number,
  options: HitOptions = {}
): void {
  emitEvent(Events.HealthUpdate, {
    affectedObjectId: victimWorldId,
    healthChange: -damage,
    newHealthValue: options.remainingHealth,
    causerObjectId: causerWorldId,
    causingSpellIndex: options.spellId ?? FIRST_SPELL_ID
  })
}

/**
 * Simula que aparece una criatura cerca del jugador local
 * @param worldId El ID que tendrá en el mapa
 * @param uniqueName Su identificador en mobs.json
 * @param healthFactor Su vida, en proporción a la de mobs.json
 */
export function showMob(worldId: number, uniqueName: string, healthFactor: number = 1): void {
  for (let i = 0; i < MOBS.length; i++) {
    if (MOBS[i].uniqueName != uniqueName) continue

    const maxHitPoints: number = MOBS[i].maxHitPoints * healthFactor
    emitEvent(Events.NewMob, { objectId: worldId, mobIndex: i + MOB_INDEX_OFFSET, maxHitPoints })
    return
  }
  throw new Error(`No existe la criatura ${uniqueName}`)
}

export function invokeChannel<Result>(channel: string, ...values: Array<unknown>): Result {
  return registeredHandlers.get(channel)!(undefined, ...values) as Result
}

export function sendToChannel(channel: string, ...values: Array<unknown>): void {
  registeredListeners.get(channel)!(undefined, ...values)
}

export const FIRST_DUNGEON = '@RANDOMDUNGEON@11111111-1111-1111-1111-111111111111'
export const SECOND_FLOOR = '@RANDOMDUNGEON@22222222-2222-2222-2222-222222222222'
/** Zonas reales de zonas.json */
export const AVALONIAN_ROAD = 'TNL-001'
export const OPEN_WORLD_MAP = '1215'

/** ID's de objetos reales de items.json */
export const RUNE_ITEM_ID = 2029
export const STAFF_ITEM_ID = 7430
export const SILVER_BAG_ITEM_ID = 527

export interface TestItem {
  worldId: number
  itemId: number
  quantity?: number
  quality?: number
  value?: number
}

export function showChest(
  worldId: number,
  rarity: number | undefined,
  uniqueName: string = 'T8_AVALON_CHEST'
): void {
  emitEvent(Events.NewLootChest, { objectId: worldId, uniqueName, rarity })
}

/** Simula que Albion envía los datos de unos objetos */
export function showItems(items: Array<TestItem>): void {
  for (const item of items) {
    const isEquipment: boolean = item.quality != undefined
    emitEvent(isEquipment ? Events.NewEquipmentItem : Events.NewSimpleItem, {
      objectId: item.worldId,
      itemIndex: item.itemId,
      quantity: item.quantity ?? 1,
      quality: item.quality,
      estimatedMarketValue: item.value
    })
  }
}

/** Simula que el jugador local abre un contenedor. Los huecos vacíos llegan como 0 */
export function openContainer(
  worldId: number,
  items: Array<TestItem>,
  tabGuid: string | undefined = undefined
): void {
  const slotObjectIds: Array<number> = [0]
  for (const item of items) {
    slotObjectIds.push(item.worldId)
  }
  emitEvent(Events.AttachItemContainer, {
    objectId: worldId,
    privateContainerGuid: tabGuid,
    slotObjectIds
  })
}
