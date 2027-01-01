import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SESSION } from '../src/main/backend/session'
import type { LootCheck, LootZoneSummary, ZoneDetail, ZoneSummary } from '../src/preload/dungeon.types'
import {
  AVALONIAN_ROAD,
  emitEvent,
  FIRST_DUNGEON,
  invokeChannel,
  joinMap,
  openContainer,
  OPEN_WORLD_MAP,
  RUNE_ITEM_ID,
  showChest,
  showItems,
  SILVER_BAG_ITEM_ID,
  STAFF_ITEM_ID,
  startApplication,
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

function getZones(): Array<LootZoneSummary> {
  return invokeChannel('get-loot-zones')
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
    expect(invokeChannel<Array<ZoneSummary>>('get-dungeons')).toHaveLength(1)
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

describe('Zonas que se proponen para comprobar', function () {
  const HOUR: number = 60 * 60 * 1000
  const SECOND_DUNGEON = '@RANDOMDUNGEON@99999999-9999-9999-9999-999999999999'

  /** Lo que se ve al abrir la pantalla Botín sin tocar nada */
  function checkProposed(): LootCheck {
    const ids: Array<string> = []
    for (const zone of getZones()) {
      if (zone.isProposed) ids.push(zone.id)
    }
    return invokeChannel('get-loot-check', ids)
  }

  it('una zona ya comprobada no vuelve a salir en rojo al vaciar la pestaña', function () {
    lootChest([STAFF])
    openGuildTab([STAFF])
    expect(checkProposed()).toMatchObject({ missingItems: 0, pendingItems: 0 })
    expect(getZones()[0]).toMatchObject({ isChecked: true, isProposed: true })

    advanceDate(1000)
    joinMap(SECOND_DUNGEON)
    lootChest([RUNES])
    openGuildTab([RUNES])
    expect(checkProposed()).toMatchObject({ missingItems: 0, items: [{ itemId: RUNE_ITEM_ID }] })
  })

  it('el botín sin comprobar se sigue proponiendo al reabrir la aplicación', function () {
    lootChest([STAFF])
    SESSION.zones.reload()
    joinMap(SECOND_DUNGEON)
    lootChest([RUNES])
    openGuildTab([RUNES])
    expect(checkProposed()).toMatchObject({ missingItems: 1, items: [{ itemId: STAFF_ITEM_ID }, {}] })
  })

  it('recuerda en disco que una zona está comprobada', function () {
    lootChest([STAFF])
    openGuildTab([STAFF])
    checkProposed()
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
    checkProposed()
    expect(getZones()[0].isChecked).toBe(false)
    openGuildTab([{ ...RUNES, quantity: 99 }])
    checkProposed()
    expect(getZones()[0].isChecked).toBe(false)
  })

  it('deja de proponer lo que lleva más de 12 horas sin comprobarse si hay algo más nuevo', function () {
    lootChest([STAFF])
    advanceDate(13 * HOUR)
    joinMap(OPEN_WORLD_MAP)
    joinMap(SECOND_DUNGEON)
    lootChest([RUNES])
    expect(checkProposed().items).toHaveLength(1)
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
