import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SESSION } from '../src/main/backend/session'
import type { LootCheck, RecordSummary, ZoneDetail } from '../src/preload/dungeon.types'
import { pickupSectionHtml } from '../src/renderer/src/dungeons-view.mjs'
import { comparisonHtml } from '../src/renderer/src/loot-view.mjs'
import {
  ALLY,
  AVALONIAN_ROAD,
  emitEvent,
  FIRST_DUNGEON,
  invokeChannel,
  joinMap,
  joinParty,
  LOCAL_PLAYER,
  openContainer,
  OPEN_WORLD_MAP,
  RUNE_ITEM_ID,
  showChest,
  showItems,
  SILVER_BAG_ITEM_ID,
  STAFF_ITEM_ID,
  startApplication,
  STRANGER,
  type TestItem
} from './apoyo/sesion'
import { Events } from './apoyo/snifferSimulado'

const CHEST_ID = 50
const VAULT_ID = 60
const LOOT_TAB = 'aaaaaaaa-0000-0000-0000-000000000001'
const OTHER_TAB = 'aaaaaaaa-0000-0000-0000-000000000002'
const RUNES: TestItem = { worldId: 1, itemId: RUNE_ITEM_ID, quantity: 10, value: 100 }
const STAFF: TestItem = { worldId: 2, itemId: STAFF_ITEM_ID, quality: 4, value: 5000 }

beforeEach(function enterDungeon() {
  startApplication()
  joinMap(FIRST_DUNGEON)
})

function lootChest(items: Array<TestItem>, chestId: number = CHEST_ID): void {
  showChest(chestId, 3)
  showItems(items)
  openContainer(chestId, items)
}

/** Va al cofre del gremio y abre una pestaña. Albion asigna allí otros ID's de mundo a los objetos */
function openGuildTab(items: Array<TestItem>, tabGuid: string = LOOT_TAB): void {
  joinMap(OPEN_WORLD_MAP)
  emitEvent(Events.GuildVaultInfo, {
    objectId: VAULT_ID,
    vaultGuids: [LOOT_TAB, OTHER_TAB],
    vaultNames: ['Loot', '@BUILDINGS_T1_BANK']
  })
  const depositedItems: Array<TestItem> = []
  for (const item of items) {
    depositedItems.push({ ...item, worldId: item.worldId + 1000 })
  }
  showItems(depositedItems)
  openContainer(VAULT_ID, depositedItems, tabGuid)
}

/** Los registros que se pueden comparar con el cofre del gremio */
function getZones(): Array<RecordSummary> {
  const zones: Array<RecordSummary> = []
  for (const record of invokeChannel<Array<RecordSummary>>('get-records')) {
    if (record.hasLoot) zones.push(record)
  }
  return zones
}

function getChests(): ZoneDetail['chests'] {
  return invokeChannel<ZoneDetail>('get-zone-detail', getZones()[0].id).chests
}

function checkAll(): LootCheck {
  const ids: Array<string> = []
  for (const zone of getZones()) {
    ids.push(zone.id)
  }
  return invokeChannel('get-loot-check', ids)
}

afterEach(function restoreClock() {
  vi.restoreAllMocks()
})

/** Avanza la fecha del ordenador, que distingue si la pestaña se leyó antes o después que el cofre */
function advanceDate(milliseconds: number): void {
  const now: number = Date.now() + milliseconds
  vi.spyOn(Date, 'now').mockReturnValue(now)
}

describe('Contenido de los cofres', function () {
  it('guarda lo que hay en cada cofre y su valor', function () {
    lootChest([RUNES, STAFF])

    expect(getChests()[0]).toMatchObject({ number: 1, rarity: 'legendary', isOpened: true })
    expect(getChests()[0].items).toMatchObject([
      { name: 'Runa del gran maestro', tier: 'T7', quantity: 10 },
      { name: 'Gran bastón arcano del anciano', tier: 'T8.3', quality: 4, quantity: 1 }
    ])
    expect(getZones()[0].value).toEqual({ silver: 6000, unvaluedItems: 0 })
  })

  it('completa los objetos que llegan después del contenedor', function () {
    showChest(CHEST_ID, 3)
    openContainer(CHEST_ID, [RUNES, STAFF])
    expect(getChests()[0]).toMatchObject({ items: [], unknownItems: 2 })

    showItems([RUNES, STAFF])
    expect(getChests()[0].items).toHaveLength(2)
    expect(getChests()[0].unknownItems).toBe(0)
  })

  it('conserva lo que había la primera vez aunque después falte algo', function () {
    lootChest([RUNES, STAFF])
    openContainer(CHEST_ID, [RUNES])
    openContainer(CHEST_ID, [])
    expect(getChests()[0].items).toHaveLength(2)
  })

  it('espera al contenido si la primera vez llega vacío', function () {
    lootChest([])
    expect(getZones()[0].readChests).toBe(0)
    lootChest([RUNES])
    expect(getChests()[0].items).toHaveLength(1)
  })

  it('no incluye las bolsas de plata', function () {
    lootChest([RUNES, { worldId: 3, itemId: SILVER_BAG_ITEM_ID, value: 9999 }])
    expect(getChests()[0].items).toHaveLength(1)
    expect(getZones()[0].value.silver).toBe(1000)
  })

  it('cuenta los objetos de los que no se conoce el valor', function () {
    lootChest([RUNES, { ...STAFF, value: undefined }])
    expect(getZones()[0].value).toEqual({ silver: 1000, unvaluedItems: 1 })
  })

  it('ignora los contenedores que no son cofres', function () {
    showItems([RUNES])
    openContainer(777, [RUNES])
    expect(getZones()).toEqual([])
  })

  it('registra los cofres de fuera de las mazmorras, con el nombre del mapa', function () {
    joinMap(AVALONIAN_ROAD)
    lootChest([RUNES])

    expect(getZones()).toHaveLength(1)
    expect(getZones()[0]).toMatchObject({ kind: 'openWorld', zoneName: 'Ouyos-Aoeuam' })
    expect(invokeChannel<Array<RecordSummary>>('get-records')).toHaveLength(2)
  })

  it('se guarda en disco al verlo, sin esperar a salir', function () {
    lootChest([RUNES])
    SESSION.zones.reload()
    expect(getChests()[0].items).toHaveLength(1)
  })
})

describe('Comprobación en el cofre del gremio', function () {
  it('queda pendiente hasta que se abre una pestaña', function () {
    lootChest([RUNES])
    expect(checkAll().guildTab).toBeUndefined()
    expect(checkAll().items[0].status).toBe('pending')
  })

  it('distingue lo que está de lo que falta, y pone primero lo que falta', function () {
    lootChest([RUNES, STAFF])
    openGuildTab([RUNES])

    const check: LootCheck = checkAll()
    expect(check.guildTab?.name).toBe('Loot')
    expect(check.missingItems).toBe(1)
    expect(check.items).toMatchObject([
      { itemId: STAFF_ITEM_ID, status: 'missing', foundQuantity: 0 },
      { itemId: RUNE_ITEM_ID, status: 'present', foundQuantity: 10 }
    ])
  })

  it('ordena lo que falta por el valor perdido, no por el total', function () {
    const manyRunes: TestItem = { ...RUNES, quantity: 1000 }
    lootChest([manyRunes, STAFF])
    openGuildTab([{ ...manyRunes, quantity: 999 }])
    expect(checkAll().items).toMatchObject([{ itemId: STAFF_ITEM_ID }, { itemId: RUNE_ITEM_ID }])
  })

  it('falta si solo está una parte', function () {
    lootChest([RUNES])
    openGuildTab([{ ...RUNES, quantity: 7 }])
    expect(checkAll().items[0]).toMatchObject({ status: 'missing', quantity: 10, foundQuantity: 7 })
  })

  it('no acepta el mismo objeto con otra calidad', function () {
    lootChest([STAFF])
    openGuildTab([{ ...STAFF, quality: 1 }])
    expect(checkAll().items[0].status).toBe('missing')
  })

  it('suma los cofres y los montones del mismo objeto', function () {
    lootChest([RUNES], 51)
    lootChest([{ ...RUNES, worldId: 4, quantity: 5 }], 52)
    openGuildTab([RUNES, { ...RUNES, worldId: 9, quantity: 5 }])

    expect(checkAll().items).toHaveLength(1)
    expect(checkAll().items[0]).toMatchObject({ status: 'present', quantity: 15 })
    expect(checkAll().items[0].sources).toMatchObject([{ chestNumber: 1 }, { chestNumber: 2 }])
  })

  it('usa la última pestaña abierta y la conserva al cambiar de mapa', function () {
    lootChest([RUNES])
    openGuildTab([RUNES])
    openGuildTab([], OTHER_TAB)
    joinMap(AVALONIAN_ROAD)

    expect(checkAll().guildTab?.name).toBe('Pestaña 2')
    expect(checkAll().items[0].status).toBe('missing')
  })

  it('no tiene en cuenta el banco personal', function () {
    lootChest([RUNES])
    openGuildTab([RUNES], 'bbbbbbbb-0000-0000-0000-000000000001')
    expect(checkAll().items[0].status).toBe('pending')
  })

  it('avisa de los objetos de la pestaña que no se han podido identificar', function () {
    lootChest([RUNES])
    joinMap(OPEN_WORLD_MAP)
    emitEvent(Events.GuildVaultInfo, { vaultGuids: [LOOT_TAB], vaultNames: ['Loot'] })
    openContainer(VAULT_ID, [RUNES], LOOT_TAB)
    expect(checkAll().guildTab?.unknownItems).toBe(1)
  })
})

describe('Fiabilidad de la comprobación', function () {
  it('avisa de los cofres sin ver y de los objetos sin identificar', function () {
    showChest(CHEST_ID, 3)
    showItems([RUNES])
    openContainer(CHEST_ID, [RUNES, STAFF])
    showChest(51, 0)
    emitEvent(Events.UpdateLootChest, { objectId: 51, state: 7 })
    openGuildTab([RUNES])

    expect(checkAll()).toMatchObject({ missingItems: 0, unseenChests: 1, unknownItems: 1 })
  })

  it('no usa una pestaña leída antes de abrir el cofre', function () {
    openGuildTab([RUNES])
    advanceDate(1000)
    joinMap(FIRST_DUNGEON)
    lootChest([RUNES, STAFF])
    expect(checkAll()).toMatchObject({ missingItems: 0, pendingItems: 2 })

    advanceDate(1000)
    openGuildTab([RUNES])
    expect(checkAll()).toMatchObject({ missingItems: 1, pendingItems: 0 })
  })

  it('actualiza un montón ampliado cuyos datos llegan después de reabrir la pestaña', function () {
    lootChest([RUNES])
    const stack: TestItem = { ...RUNES, quantity: 7 }
    openGuildTab([stack])
    openContainer(VAULT_ID, [{ ...stack, worldId: 1001 }], LOOT_TAB)
    showItems([{ ...RUNES, worldId: 1001 }])
    expect(checkAll().items[0]).toMatchObject({ status: 'present', foundQuantity: 10 })
  })

  it('en otro mapa, los mismos ID no cambian la pestaña leída', function () {
    lootChest([RUNES])
    openGuildTab([RUNES])
    joinMap(AVALONIAN_ROAD)
    showItems([{ ...STAFF, worldId: 1001 }])
    expect(checkAll().items[0].status).toBe('present')
  })

  it('no da nada por perdido si la pestaña tiene objetos sin identificar', function () {
    lootChest([STAFF])
    joinMap(OPEN_WORLD_MAP)
    emitEvent(Events.GuildVaultInfo, { vaultGuids: [LOOT_TAB], vaultNames: ['Loot'] })
    openContainer(VAULT_ID, [{ ...STAFF, worldId: 1002 }], LOOT_TAB)
    expect(checkAll().items[0].status).toBe('pending')
  })

  it('avisa si en la pestaña hay más de lo que salió en las zonas elegidas', function () {
    lootChest([RUNES])
    openGuildTab([{ ...RUNES, quantity: 90 }])
    expect(checkAll().hasSurplus).toBe(true)
  })

  it('cada viaje al mismo mapa abierto es un registro distinto', function () {
    joinMap(AVALONIAN_ROAD)
    lootChest([RUNES])
    joinMap(OPEN_WORLD_MAP)
    joinMap(AVALONIAN_ROAD)
    lootChest([RUNES])
    expect(getZones()).toHaveLength(2)
    expect(getZones()[0].chestsByRarity.legendary).toBe(1)
  })

  it('no cuenta dos veces un cofre visto antes y después de reabrir la aplicación', function () {
    lootChest([STAFF])
    SESSION.zones.reload()
    joinMap(FIRST_DUNGEON)
    lootChest([STAFF])
    expect(getZones()).toHaveLength(2)
    expect(checkAll().items[0].quantity).toBe(1)
  })
})

describe('Zonas pendientes de comprobar', function () {
  const HOUR: number = 60 * 60 * 1000
  const SECOND_DUNGEON = '@RANDOMDUNGEON@99999999-9999-9999-9999-999999999999'

  it('una zona deja de estar pendiente al comprobarse que está todo', function () {
    lootChest([STAFF])
    openGuildTab([STAFF])
    expect(getZones()[0]).toMatchObject({ isChecked: false, isAwaitingCheck: true })
    expect(checkAll()).toMatchObject({ missingItems: 0, pendingItems: 0 })
    expect(getZones()[0]).toMatchObject({ isChecked: true, isAwaitingCheck: false })
  })

  it('el botín sin comprobar sigue pendiente al reabrir la aplicación', function () {
    lootChest([STAFF])
    SESSION.zones.reload()
    expect(getZones()[0].isAwaitingCheck).toBe(true)
  })

  it('una mazmorra sin cofres abiertos no está pendiente ni se puede comparar', function () {
    const records: Array<RecordSummary> = invokeChannel('get-records')
    expect(records[0]).toMatchObject({ hasLoot: false, isAwaitingCheck: false })
  })

  it('recuerda en disco que una zona está comprobada', function () {
    lootChest([STAFF])
    openGuildTab([STAFF])
    checkAll()
    SESSION.zones.reload()
    expect(getZones()[0].isChecked).toBe(true)
  })

  it('el usuario puede dar por comprobada una zona aunque falte algo, también tras reabrir', function () {
    lootChest([RUNES, STAFF])
    openGuildTab([RUNES])
    expect(checkAll().missingItems).toBe(1)
    expect(getZones()[0].isChecked).toBe(false)

    invokeChannel('mark-loot-as-checked', [getZones()[0].id])
    expect(getZones()[0]).toMatchObject({ isChecked: true, isAwaitingCheck: false })
    SESSION.zones.reload()
    expect(getZones()[0].isChecked).toBe(true)
  })

  it('no da por comprobada una zona si falta o sobra algo', function () {
    lootChest([RUNES])
    openGuildTab([])
    checkAll()
    expect(getZones()[0].isChecked).toBe(false)
    openGuildTab([{ ...RUNES, quantity: 99 }])
    checkAll()
    expect(getZones()[0].isChecked).toBe(false)
  })

  it('lo que lleva más de 12 horas sin comprobarse deja de estar pendiente', function () {
    lootChest([STAFF])
    advanceDate(13 * HOUR)
    joinMap(OPEN_WORLD_MAP)
    joinMap(SECOND_DUNGEON)
    lootChest([RUNES])
    expect(getZones()).toMatchObject([{ isAwaitingCheck: true }, { isAwaitingCheck: false }])
  })

  it('cuenta una vez el cofre de un mapa abierto al que se vuelve enseguida, y dos si es al cabo de horas', function () {
    joinMap(AVALONIAN_ROAD)
    lootChest([STAFF])
    joinMap(OPEN_WORLD_MAP)
    joinMap(AVALONIAN_ROAD)
    lootChest([STAFF])
    expect(checkAll().items[0].quantity).toBe(1)

    advanceDate(2 * HOUR)
    joinMap(OPEN_WORLD_MAP)
    joinMap(AVALONIAN_ROAD)
    lootChest([STAFF])
    expect(checkAll().items[0].quantity).toBe(2)
  })

  it('un montón retirado de la pestaña deja de actualizarla', function () {
    lootChest([RUNES])
    openGuildTab([{ ...RUNES, quantity: 7 }])
    emitEvent(Events.InventoryDeleteItem, { objectId: 1001 })
    showItems([{ ...RUNES, worldId: 1001 }])
    expect(checkAll().items[0]).toMatchObject({ status: 'missing', foundQuantity: 7 })
  })

  it('incluye la mazmorra en la que otro ha abierto el único cofre', function () {
    showChest(CHEST_ID, 3)
    emitEvent(Events.UpdateLootChest, { objectId: CHEST_ID, state: 7 })
    expect(getZones()).toHaveLength(1)
  })
})

describe('Recogido del suelo', function () {
  /** Simula que un jugador recoge algo de una bolsa. Albion no indica la calidad ni el valor */
  function grabLoot(looterName: string, itemIndex: number, quantity: number, lootedFromName = '@MOB_KEEPER'): void {
    emitEvent(Events.OtherGrabbedLoot, { lootedFromName, looterName, itemIndex, quantity, isSilver: false })
  }

  function getPickups(): NonNullable<ZoneDetail['pickups']> {
    const records: Array<RecordSummary> = invokeChannel('get-records')
    return invokeChannel<ZoneDetail>('get-zone-detail', records[0].id).pickups!
  }

  beforeEach(function joinAlly() {
    joinParty([LOCAL_PLAYER, ALLY])
  })

  it('anota quién recoge qué, con la party y los demás por separado', function () {
    grabLoot(ALLY.name, RUNE_ITEM_ID, 3)
    grabLoot(ALLY.name, RUNE_ITEM_ID, 2)
    grabLoot(STRANGER.name, STAFF_ITEM_ID, 1)
    grabLoot(LOCAL_PLAYER.name, RUNE_ITEM_ID, 1)

    expect(getPickups()).toMatchObject([
      { playerName: ALLY.name, isPartyMember: true, name: 'Runa del gran maestro', quantity: 5 },
      { playerName: STRANGER.name, isPartyMember: false, itemId: STAFF_ITEM_ID, quantity: 1 },
      { playerName: LOCAL_PLAYER.name, isPartyMember: true, quantity: 1 }
    ])
  })

  it('ignora la plata y los mensajes incompletos', function () {
    emitEvent(Events.OtherGrabbedLoot, { looterName: ALLY.name, isSilver: true, quantity: 50000 })
    emitEvent(Events.OtherGrabbedLoot, { looterName: ALLY.name, quantity: 1 })
    grabLoot(ALLY.name, SILVER_BAG_ITEM_ID, 1)
    expect(getPickups()).toEqual([])
  })

  it('conserva un mapa abierto en el que alguien ha recogido algo, también en disco', function () {
    joinMap(AVALONIAN_ROAD)
    grabLoot(ALLY.name, RUNE_ITEM_ID, 3)
    joinMap(OPEN_WORLD_MAP)
    SESSION.zones.reload()

    expect(getZones()).toMatchObject([{ kind: 'openWorld', hasLoot: true }])
    expect(getPickups()).toMatchObject([{ playerName: ALLY.name, quantity: 3 }])
  })

  it('exige en el gremio lo de la party, pero no lo de otros', function () {
    grabLoot(STRANGER.name, STAFF_ITEM_ID, 1)
    expect(getZones()).toEqual([])

    grabLoot(ALLY.name, RUNE_ITEM_ID, 3)
    openGuildTab([])
    const check: LootCheck = checkAll()
    expect(check.items).toMatchObject([
      { itemId: RUNE_ITEM_ID, status: 'missing', quantity: 3, sources: [{ playerName: ALLY.name, quantity: 3 }] }
    ])
    expect(comparisonHtml(getZones(), [getZones()[0].id], check)).toContain('Suelo: Aliado (3)')
  })

  it('acepta cualquier calidad, porque Albion no la indica', function () {
    grabLoot(ALLY.name, STAFF_ITEM_ID, 1)
    openGuildTab([STAFF])
    expect(checkAll().items).toMatchObject([{ status: 'present', foundQuantity: 1 }])
  })

  it('lo depositado cubre primero los cofres y no se cuenta dos veces', function () {
    lootChest([STAFF])
    grabLoot(ALLY.name, STAFF_ITEM_ID, 1)
    openGuildTab([STAFF])
    expect(checkAll()).toMatchObject({ missingItems: 1, hasSurplus: false })

    openGuildTab([STAFF, { ...STAFF, worldId: 5, quality: 1 }])
    expect(checkAll()).toMatchObject({ missingItems: 0, hasSurplus: false })

    openGuildTab([{ ...STAFF, quantity: 3 }])
    expect(checkAll()).toMatchObject({ missingItems: 0, hasSurplus: true })
  })

  it('no cuenta dos veces lo que se saca de un cofre', function () {
    lootChest([RUNES])
    grabLoot(ALLY.name, RUNE_ITEM_ID, 10, 'T8_AVALON_CHEST')
    openGuildTab([RUNES])
    expect(checkAll().items).toMatchObject([{ status: 'present', quantity: 10 }])
  })

  it('no usa una pestaña leída antes de recoger el objeto', function () {
    openGuildTab([])
    advanceDate(1000)
    joinMap(FIRST_DUNGEON)
    grabLoot(ALLY.name, RUNE_ITEM_ID, 3)
    expect(checkAll()).toMatchObject({ missingItems: 0, pendingItems: 1 })
  })

  it('una recogida posterior deja el registro pendiente otra vez', function () {
    lootChest([RUNES])
    openGuildTab([RUNES])
    checkAll()
    expect(getZones()[0].isChecked).toBe(true)
    advanceDate(1000)
    joinMap(FIRST_DUNGEON)
    grabLoot(ALLY.name, RUNE_ITEM_ID, 1)
    expect(getZones()[0].isChecked).toBe(false)
  })

  it('se muestra por jugador, primero la party, y admite registros antiguos', function () {
    grabLoot(STRANGER.name, STAFF_ITEM_ID, 1)
    grabLoot(ALLY.name, RUNE_ITEM_ID, 3, '@MOB_A')
    grabLoot(ALLY.name, RUNE_ITEM_ID, 2, '@MOB_B')
    const html: string = pickupSectionHtml(getPickups())
    expect(html.indexOf(ALLY.name)).toBeLessThan(html.indexOf('Otros jugadores'))
    expect(html.indexOf('Otros jugadores')).toBeLessThan(html.indexOf(STRANGER.name))
    expect(html).toContain('5 unidades')
    expect(pickupSectionHtml(undefined)).toBe('')
  })
})
