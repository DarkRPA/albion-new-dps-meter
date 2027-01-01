import { Events, Operations } from 'ao-network-revitalized'
import type { AlbionEvent, AlbionOperationResponse, CharacterEquipment, PhotonValue, SnifferError } from 'ao-network-revitalized'
import type { ChestRarity } from '../../../preload/dungeon.types.js'
import type { PartyChanges, PlayerIdentity } from '../controllers/SessionController.js'
import { UNKNOWN_SPELL_ID } from '../models/damage/Spell.js'
import { Guid } from '../models/entities/Guid.js'
import { Player } from '../models/entities/Player.js'
import { SESSION } from '../session.js'
import { ViewController } from '../view/ViewController.js'
import { DungeonRecorder } from './DungeonRecorder.js'
import { FameRecorder } from './FameRecorder.js'
import { createGameMessageSource } from './RecordedGame.js'
import type { GameMessageSource } from './RecordedGame.js'

/** Bonificación de fama de las cuentas premium */
const PREMIUM_FAME_MULTIPLIER = 1.5;
/** Parámetro de la respuesta Join con los ID's de mundo del equipamiento. La librería todavía no le da nombre */
const JOIN_EQUIPMENT_KEY = 52;
/** Datos del causante de una muerte cuando el servidor no lo indica */
const UNKNOWN_ATTACKER_ID = -1;
const UNKNOWN_ATTACKER_NAME = "";
/** Las rarezas de los cofres, en el orden con el que las numera Albion */
const CHEST_RARITIES: ReadonlyArray<ChestRarity> = ["common", "uncommon", "rare", "legendary"];
/** Los cofres de las mazmorras estáticas indican su rareza en otro parámetro */
const STATIC_CHEST_PREFIX = "STATIC_";
const OPENED_CHEST_STATE = 7;

/**
 * Clase GameEventListener, recibe los mensajes de Albion Online y los traduce a sucesos de la sesión. Es la única parte de la
 * aplicación que conoce el formato de los mensajes
 */
export class GameEventListener {
  private source: GameMessageSource | undefined;
  private readonly fameRecorder: FameRecorder = FameRecorder.createFromEnvironment();

  /**
   * Registra los listeners y empieza a capturar
   * @throws Error si no se puede abrir ninguna interfaz de red
   */
  public start(): void {
    if (this.source != undefined) return;

    this.source = createGameMessageSource();
    this.registerListeners(this.source);
    this.source.start();
  }

  /**
   * Asocia cada mensaje de Albion Online con la función que lo gestiona
   * @param source El origen de los mensajes
   */
  private registerListeners(source: GameMessageSource): void {
    source.onOperationResponse(Operations.Join, onMapChange);

    source.onEvent(Events.PartyJoined, onPartyJoined);
    source.onEvent(Events.PartyDisbanded, onPartyDisbanded);
    source.onEvent(Events.PartyPlayerJoined, onPartyPlayerJoined);
    source.onEvent(Events.PartyPlayerLeft, onPartyPlayerLeft);

    source.onEvent(Events.NewCharacter, onNewCharacter);
    source.onEvent(Events.NewMob, onNewMob);
    source.onEvent(Events.NewEquipmentItem, onNewEquipmentItem);
    source.onEvent(Events.CharacterEquipmentChanged, onEquipmentChanged);

    source.onEvent(Events.HealthUpdate, onHealthUpdate);
    source.onEvent(Events.HealthUpdates, onHealthUpdates);
    source.onEvent(Events.KnockedDown, onKnockedDown);
    source.onEvent(Events.Unconcious, onUnconscious);

    source.onEvent(Events.UpdateFame, onFameGained);
    source.onEvent(Events.UpdateFame, this.recordFame.bind(this));
    source.onEvent(Events.UpdateReSpecPoints, onCrediFameGained);

    source.onEvent(Events.NewLootChest, onNewLootChest);
    source.onEvent(Events.UpdateLootChest, onLootChestUpdated);
    source.onEvent(Events.AttachItemContainer, onContainerOpened);
    source.onEvent(Events.InventoryDeleteItem, onItemRemoved);
    source.onEvent(Events.GuildVaultInfo, onGuildVaultInfo);
    source.onEvent(Events.OtherGrabbedLoot, onLootGrabbed);
    source.onEvent(Events.NewEquipmentItem, onNewItem);
    source.onEvent(Events.NewSimpleItem, onNewItem);
    source.onEvent(Events.NewFurnitureItem, onNewItem);
    source.onEvent(Events.NewJournalItem, onNewItem);
    source.onEvent(Events.NewKillTrophyItem, onNewItem);
    source.onEvent(Events.NewLaborerItem, onNewItem);
    source.onEvent(Events.NewSiegeBannerItem, onNewItem);

    DungeonRecorder.createFromEnvironment()?.listen(source);

    source.onAnyMessage(SESSION.capture.registerMessage.bind(SESSION.capture));
    source.onError(onSnifferError);
  }

  private recordFame(event: AlbionEvent<typeof Events.UpdateFame>): void {
    this.fameRecorder.record(event.properties, event.parameters);
  }
}

/**
 * Muestra los errores de captura y los que lancen nuestras propias funciones. Los de decodificación se
 * ignoran porque son frecuentes y no dependen de la aplicación.
 * @param error El error recibido desde ao-network
 */
function onSnifferError(error: SnifferError): void {
  if (error.source == "decoding") return;
  console.error(error);
}

/**
 * Convierte el identificador de texto que entrega ao-network en un {@link Guid}.
 * El orden de los bytes no es el de la red, así que solo sirve para compararlo con otros Guid creados aquí.
 * @param guidText El identificador, con el formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
 * @returns El {@link Guid} equivalente
 */
function createGuid(guidText: string): Guid {
  const hexadecimalText: string = guidText.replaceAll("-", "");
  return new Guid(Array.from(Buffer.from(hexadecimalText, "hex")));
}

/**
 * Coloca el equipamiento en el orden que espera {@link Inventory.updateEquipment}
 * @param equipment El equipamiento recibido desde ao-network
 * @returns Los ID's de los objetos, uno por hueco
 */
function convertToEquipmentIds(equipment: CharacterEquipment): Array<number> {
  return [
    equipment.mainHand,
    equipment.offHand,
    equipment.head,
    equipment.chest,
    equipment.shoes,
    equipment.bag,
    equipment.cape,
    equipment.mount,
    equipment.potion,
    equipment.food,
  ];
}

/**
 * Lee una lista de números de un parámetro al que ao-network todavía no da nombre
 * @param value El valor del parámetro
 * @returns Los números de la lista, vacía si el parámetro falta o no es una lista
 */
function readNumberList(value: PhotonValue | undefined): Array<number> {
  const numbers: Array<number> = [];
  if (!Array.isArray(value)) return numbers;
  for (const element of value) {
    numbers.push(Number(element));
  }
  return numbers;
}

/**
 * Gestiona la respuesta Join, que llega al entrar al juego y en cada cambio de mapa
 * @param response La respuesta recibida desde ao-network
 */
function onMapChange(response: AlbionOperationResponse<typeof Operations.Join>): void {
  const { objectId, guid, name, clusterId } = response.properties;
  if (objectId == undefined || guid == undefined || name == undefined || clusterId == undefined) return;

  const equipmentWorldIds: Array<number> = readNumberList(response.parameters.get(JOIN_EQUIPMENT_KEY));
  const newLocalPlayer: Player | undefined = SESSION.enterMap({ name, guid: createGuid(guid) }, objectId, clusterId, equipmentWorldIds);

  if (newLocalPlayer != undefined) ViewController.instance.sendPlayerAdded(newLocalPlayer);
  ViewController.instance.sendMapChanged();
}

/**
 * Gestiona la lista completa de miembros, que llega al entrar en una party
 * @param event El evento recibido desde ao-network
 */
function onPartyJoined(event: AlbionEvent<typeof Events.PartyJoined>): void {
  const { memberGuids, memberNames } = event.properties;
  if (memberGuids == undefined || memberNames == undefined) return;

  //Cada GUID corresponde al nombre que ocupa su misma posición
  const members: Array<PlayerIdentity> = [];
  for (let i = 0; i < memberNames.length && i < memberGuids.length; i++) {
    members.push({ name: memberNames[i], guid: createGuid(memberGuids[i]) });
  }

  const changes: PartyChanges = SESSION.synchronizeParty(members);
  for (const removedPlayer of changes.removedPlayers) {
    ViewController.instance.sendPlayerRemoved(removedPlayer);
  }
  for (const addedPlayer of changes.addedPlayers) {
    ViewController.instance.sendPlayerAdded(addedPlayer);
  }
}

function onPartyPlayerJoined(event: AlbionEvent<typeof Events.PartyPlayerJoined>): void {
  const { playerGuid, playerName } = event.properties;
  if (playerGuid == undefined || playerName == undefined) return;

  const newMember: Player = SESSION.addPartyMember({ name: playerName, guid: createGuid(playerGuid) });
  ViewController.instance.sendPlayerAdded(newMember);
}

/**
 * Gestiona la salida de la party de otro jugador o del propio jugador local
 * @param event El evento recibido desde ao-network
 */
function onPartyPlayerLeft(event: AlbionEvent<typeof Events.PartyPlayerLeft>): void {
  const { playerGuid } = event.properties;
  if (playerGuid == undefined) return;

  const player: Player | undefined = SESSION.party.getPlayerFromGuid(createGuid(playerGuid));
  if (player == undefined) {
    console.log("Sale de la party un jugador desconocido", playerGuid);
    return;
  }

  if (player.isLocalPlayer) {
    onPartyDisbanded();
  } else {
    SESSION.party.removePlayerFromParty(player);
    ViewController.instance.sendPlayerRemoved(player);
  }
}

function onPartyDisbanded(): void {
  SESSION.party.localPlayerLeftParty();
  ViewController.instance.sendLocalPlayerLeft();
}

/**
 * Gestiona la aparición de un jugador cerca del jugador local
 * @param event El evento recibido desde ao-network
 */
function onNewCharacter(event: AlbionEvent<typeof Events.NewCharacter>): void {
  const { objectId, name, guid, equipment } = event.properties;
  if (objectId == undefined || name == undefined || guid == undefined) return;

  const equipmentIds: Array<number> | undefined = equipment == undefined ? undefined : convertToEquipmentIds(equipment);
  SESSION.registerCharacter({ name, guid: createGuid(guid) }, objectId, equipmentIds);
}

/**
 * Gestiona la aparición de una criatura, para poder reconocer a los bosses
 * @param event El evento recibido desde ao-network
 */
function onNewMob(event: AlbionEvent<typeof Events.NewMob>): void {
  const { objectId, mobIndex, maxHitPoints } = event.properties;
  if (objectId == undefined || mobIndex == undefined) return;

  SESSION.registerMob(objectId, mobIndex, maxHitPoints);
}

/**
 * Gestiona la aparición de un objeto de equipamiento, para poder relacionar su ID de mundo con el objeto
 * @param event El evento recibido desde ao-network
 */
function onNewEquipmentItem(event: AlbionEvent<typeof Events.NewEquipmentItem>): void {
  const { objectId, itemIndex } = event.properties;
  if (objectId == undefined || itemIndex == undefined) return;

  SESSION.registerEquipmentItem(objectId, itemIndex);
}

function onEquipmentChanged(event: AlbionEvent<typeof Events.CharacterEquipmentChanged>): void {
  const { objectId, equipment } = event.properties;
  if (objectId == undefined || equipment == undefined) return;

  SESSION.changeEquipment(objectId, convertToEquipmentIds(equipment));
}

/**
 * Gestiona un cambio de vida individual, ya sea daño o curación
 * @param event El evento recibido desde ao-network
 */
function onHealthUpdate(event: AlbionEvent<typeof Events.HealthUpdate>): void {
  const { affectedObjectId, causerObjectId, healthChange, newHealthValue, causingSpellIndex } = event.properties;
  if (causerObjectId == undefined || healthChange == undefined) return;

  SESSION.registerHealthChange({
    causerWorldId: causerObjectId,
    victimWorldId: affectedObjectId,
    amount: healthChange,
    remainingHealth: readRemainingHealth(healthChange, newHealthValue),
    spellId: causingSpellIndex ?? UNKNOWN_SPELL_ID,
  });
}

/**
 * Obtiene la vida que le queda a la víctima. Albion omite el valor cuando el golpe la mata
 * @param healthChange El cambio de vida, negativo si es daño
 * @param newHealthValue La vida recibida desde ao-network
 * @returns La vida restante o undefined si no se conoce
 */
function readRemainingHealth(healthChange: number, newHealthValue: number | undefined): number | undefined {
  if (newHealthValue == undefined && healthChange < 0) return 0;
  return newHealthValue;
}

/**
 * Gestiona varios cambios de vida agrupados en un mismo evento
 * @param event El evento recibido desde ao-network
 */
function onHealthUpdates(event: AlbionEvent<typeof Events.HealthUpdates>): void {
  const { affectedObjectId, causerObjectIds, healthChanges, newHealthValues, causingSpellIndexes } = event.properties;
  if (causerObjectIds == undefined || healthChanges == undefined) return;

  for (let i = 0; i < causerObjectIds.length && i < healthChanges.length; i++) {
    SESSION.registerHealthChange({
      causerWorldId: causerObjectIds[i],
      victimWorldId: affectedObjectId,
      amount: healthChanges[i],
      remainingHealth: readRemainingHealth(healthChanges[i], newHealthValues?.[i]),
      spellId: causingSpellIndexes?.[i] ?? UNKNOWN_SPELL_ID,
    });
  }
}

function onKnockedDown(event: AlbionEvent<typeof Events.KnockedDown>): void {
  const { knockedDownObjectId, attackerObjectId, attackerName } = event.properties;
  registerDeath(knockedDownObjectId, attackerObjectId, attackerName);
}

/**
 * Gestiona el evento que deja inconsciente a un jugador. La librería no da nombre a sus parámetros, se leen por número con
 * el mismo significado que en {@link onKnockedDown}
 * @param event El evento recibido desde ao-network
 */
function onUnconscious(event: AlbionEvent<typeof Events.Unconcious>): void {
  const victimId: PhotonValue | undefined = event.parameters.get(0);
  const attackerId: PhotonValue | undefined = event.parameters.get(2);
  const attackerName: PhotonValue | undefined = event.parameters.get(3);

  registerDeath(
    typeof victimId == "number" ? victimId : undefined,
    typeof attackerId == "number" ? attackerId : undefined,
    typeof attackerName == "string" ? attackerName : undefined,
  );
}

function registerDeath(victimId: number | undefined, attackerId: number | undefined, attackerName: string | undefined): void {
  if (victimId == undefined) return;
  SESSION.registerDeath(victimId, attackerId ?? UNKNOWN_ATTACKER_ID, attackerName ?? UNKNOWN_ATTACKER_NAME);
}

/**
 * Gestiona la obtención de fama. La cantidad ya llega dividida entre 10.000
 * TODO ver por que la obtención no sé está calculando correctamente en dungeons avalonianas
 * @param event El evento recibido desde ao-network
 */
function onFameGained(event: AlbionEvent<typeof Events.UpdateFame>): void {
  const { gainedFame, isPremiumBonus } = event.properties;
  if (gainedFame == undefined) return;

  SESSION.addFame(isPremiumBonus ? gainedFame * PREMIUM_FAME_MULTIPLIER : gainedFame);
}

/**
 * Gestiona la obtención de credifama. La cantidad ya llega dividida entre 10.000
 * @param event El evento recibido desde ao-network
 */
function onCrediFameGained(event: AlbionEvent<typeof Events.UpdateReSpecPoints>): void {
  const { gainedReSpecPoints } = event.properties;
  if (gainedReSpecPoints == undefined) return;

  SESSION.addCrediFame(gainedReSpecPoints);
}

function readChestRarity(rarity: number | undefined): ChestRarity {
  if (rarity == undefined) return "unknown";
  return CHEST_RARITIES[rarity] ?? "unknown";
}

/**
 * Gestiona la aparición de un cofre cerca del jugador local. Se repite cada vez que vuelve a acercarse
 * @param event El evento recibido desde ao-network
 */
function onNewLootChest(event: AlbionEvent<typeof Events.NewLootChest>): void {
  const { objectId, uniqueName = "", rarity, staticDungeonRarity } = event.properties;
  if (objectId == undefined) return;

  const isStaticChest: boolean = uniqueName.startsWith(STATIC_CHEST_PREFIX);
  const knownRarity: number | undefined = rarity ?? (isStaticChest ? staticDungeonRarity : undefined);
  SESSION.loot.registerChest(objectId, uniqueName, readChestRarity(knownRarity));
}

/**
 * Gestiona los cambios de un cofre. Si no llega el estado pero sí los jugadores, también se ha abierto
 * @param event El evento recibido desde ao-network
 */
function onLootChestUpdated(event: AlbionEvent<typeof Events.UpdateLootChest>): void {
  const { objectId, state, playerGuids, rarity } = event.properties;
  if (objectId == undefined) return;

  const isOpened: boolean = state == undefined ? (playerGuids?.length ?? 0) > 0 : state == OPENED_CHEST_STATE;
  SESSION.loot.updateChest(objectId, readChestRarity(rarity), isOpened);
}

/**
 * Gestiona la apertura de un contenedor en la pantalla del jugador local: un cofre, una pestaña del gremio, un cadáver...
 * @param event El evento recibido desde ao-network
 */
function onContainerOpened(event: AlbionEvent<typeof Events.AttachItemContainer>): void {
  const { objectId, privateContainerGuid, slotObjectIds } = event.properties;
  SESSION.loot.openContainer(objectId, privateContainerGuid, slotObjectIds ?? []);
}

function onItemRemoved(event: AlbionEvent<typeof Events.InventoryDeleteItem>): void {
  const { objectId } = event.properties;
  if (objectId != undefined) SESSION.loot.removeItem(objectId);
}

function onGuildVaultInfo(event: AlbionEvent<typeof Events.GuildVaultInfo>): void {
  const { vaultGuids, vaultNames } = event.properties;
  if (vaultGuids == undefined) return;

  SESSION.loot.registerGuildTabs(vaultGuids, vaultNames ?? []);
}

/**
 * Gestiona que un jugador cercano haya recogido algo del suelo. La plata no interesa
 * @param event El evento recibido desde ao-network
 */
function onLootGrabbed(event: AlbionEvent<typeof Events.OtherGrabbedLoot>): void {
  const { lootedFromName, looterName, isSilver, itemIndex, quantity = 1 } = event.properties;
  if (isSilver || !looterName || itemIndex == undefined) return;

  SESSION.registerPickup(looterName, lootedFromName, itemIndex, quantity);
}

/** Lo que tienen en común los eventos que describen un objeto de cualquier tipo */
interface NewItemMessage {
  properties: {
    objectId?: number;
    itemIndex?: number;
    quantity?: number;
    quality?: number;
    estimatedMarketValue?: number;
  };
}

/**
 * Gestiona los datos de un objeto. Albion los envía para los que están en un contenedor abierto, entre otros
 * @param event El evento recibido desde ao-network
 */
function onNewItem(event: NewItemMessage): void {
  const { objectId, itemIndex, quantity = 1, quality, estimatedMarketValue } = event.properties;
  if (objectId == undefined || itemIndex == undefined) return;

  SESSION.loot.registerItem(objectId, { itemId: itemIndex, quantity, quality, estimatedValue: estimatedMarketValue });
}
