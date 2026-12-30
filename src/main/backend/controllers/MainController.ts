 
 
 
import { Events, Operations } from 'ao-network-revitalized'
import type { AlbionEvent, AlbionOperationResponse, CharacterEquipment, PhotonValue, SnifferError } from 'ao-network-revitalized'
import { createGameMessageSource } from '../capture/RecordedGame.js'
import type { GameMessageSource } from '../capture/RecordedGame.js'
import { Player } from '../models/entities/Player.js'
import { DamagePacket } from '../models/damage/DamagePacket.js'
import { ViewController } from '../view/ViewController.js'
import { PartyController } from './PartyController.js'
import { EntityController } from './EntityController.js'
import { StatisticController } from './StatisticController.js'
import { Guid } from '../models/entities/Guid.js'
import { RawPlayer } from '../models/entities/RawPlayer.js'
import { ItemEntity } from '../models/entities/ItemEntity.js'
import { ChangeController } from './ChangeController.js'
import { FameRecorder } from './FameRecorder.js'
import { SnapshotController } from './SnapshotController.js'
import { Snapshot } from '../models/Snapshot.js'
import { ProgramTime } from '../models/ProgramTime.js'
import { DEFAULT_ITEM, Item } from '../models/inventory/Item.js'
import { Spell, UNKNOWN_SPELL_ID } from '../models/damage/Spell.js'
import { Muerte } from '../models/damage/Muerte.js'

export let PARTY_CONTROLLER = new PartyController();
export let ENTITY_CONTROLLER = new EntityController();
export let STATISTIC_CONTROLLER = new StatisticController();
export const SNAPSHOT_CONTROLLER = new SnapshotController();
export const CHANGE_CONTROLLER = new ChangeController();
const PROGRAM_TIME = ProgramTime.getInstance();

/** Bonificación de fama de las cuentas premium */
const PREMIUM_FAME_MULTIPLIER = 1.5;
/** Parámetro de la respuesta Join con los ID's de mundo del equipamiento. La librería todavía no le da nombre */
const JOIN_EQUIPMENT_KEY = 52;
/** Datos del causante de una muerte cuando el servidor no lo indica */
const UNKNOWN_ATTACKER_ID = -1;
const UNKNOWN_ATTACKER_NAME = "";

/**
 * Clase NetworkListener, se encarga de inicializar el servicio de escucha del paquete ao-network-revitalized
 * y maneja los eventos que vamos recibiendo por parte de Albion Online
 */
export class NetworkListener {
  //La instancia de la ao-network
  private sniffer: GameMessageSource | undefined;
  private readonly fameRecorder: FameRecorder = FameRecorder.createFromEnvironment();

  /**
   * Punto de entrada del programa. Registra los listeners y empieza a capturar.
   * @throws Error si no se puede abrir ninguna interfaz de red
   */
  public init(): void {
    if (this.sniffer != undefined) return;

    this.sniffer = createGameMessageSource();
    this.registerListeners(this.sniffer);
    this.sniffer.start();
  }

  /**
   * Asocia cada mensaje de Albion Online con la función que lo gestiona
   * @param sniffer La instancia de ao-network
   */
  private registerListeners(sniffer: GameMessageSource): void {
    sniffer.onOperationResponse(Operations.Join, onMapChange);

    sniffer.onEvent(Events.PartyJoined, enterToParty);
    sniffer.onEvent(Events.PartyDisbanded, partyDisbanded);
    sniffer.onEvent(Events.PartyPlayerJoined, playerJoinParty);
    sniffer.onEvent(Events.PartyPlayerLeft, leaveParty);

    sniffer.onEvent(Events.NewCharacter, onNewCharacter);
    sniffer.onEvent(Events.NewEquipmentItem, onNewEquipmentItem);
    sniffer.onEvent(Events.CharacterEquipmentChanged, onEquipmentChanged);

    sniffer.onEvent(Events.HealthUpdate, onHealthUpdate);
    sniffer.onEvent(Events.HealthUpdates, onHealthUpdates);
    sniffer.onEvent(Events.KnockedDown, onKnockedDown);
    sniffer.onEvent(Events.Unconcious, onUnconscious);

    sniffer.onEvent(Events.UpdateFame, obtainFame);
    sniffer.onEvent(Events.UpdateFame, this.recordFame.bind(this));
    sniffer.onEvent(Events.UpdateReSpecPoints, obtainCrediFame);

    sniffer.onError(onSnifferError);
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
 * Traduce los ID's de mundo del equipamiento a ID's de objeto. Cada uno conserva su posición, que indica el hueco
 * @param equipmentWorldIds Los ID's de mundo, 0 en los huecos vacíos
 * @returns Los ID's de los objetos, 0 en los huecos vacíos y undefined en los objetos que aún no conocemos
 */
function convertWorldIdsToItemIds(equipmentWorldIds: Array<number>): Array<number | undefined> {
  const itemIds: Array<number | undefined> = [];
  for (const worldId of equipmentWorldIds) {
    const foundItems: Array<ItemEntity> = ENTITY_CONTROLLER.getEquipmentById(worldId);
    itemIds.push(worldId == 0 ? 0 : foundItems[0]?.itemId);
  }
  return itemIds;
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
 * Funcion encargada de controlar el evento de ingreso a una party
 * @param event El evento recibido desde ao-network
 */
function enterToParty(event: AlbionEvent<typeof Events.PartyJoined>): void {
  const { memberGuids, memberNames } = event.properties;
  if (memberGuids == undefined || memberNames == undefined) return;

  //Jugadores en la party
  if(!PARTY_CONTROLLER.isInParty){
    if(PARTY_CONTROLLER.membersInParty.length > 0) PARTY_CONTROLLER.membersInParty = [];
    PARTY_CONTROLLER.isInParty = true;
  }

  const currentGuids: Array<Guid> = [];
  for (const memberGuid of memberGuids) {
    currentGuids.push(createGuid(memberGuid));
  }

  for (const removedPlayer of PARTY_CONTROLLER.removeMissingMembers(currentGuids)) {
    ViewController.instance.sendPlayerRemoved(removedPlayer);
  }

  //Iteramos cada jugador en la party, cada GUID corresponde al nombre que ocupa su misma posición
  for (let i = 0; i < memberNames.length && i < currentGuids.length; i++) {
    const guid: Guid = currentGuids[i];
    if (PARTY_CONTROLLER.isPlayerInParty(guid)) continue;

    addPartyMember(memberNames[i], guid);
  }
}

/**
 * Reinicializa todas las variables a 0
 */
export function reloadEverything(shallow:boolean = false):void{
  //Si es shallow, significa que solo borraremos los daños, lo demás lo dejaremos intacto
  if(shallow){
    PARTY_CONTROLLER.restartDamage();
    return;
  }
  STATISTIC_CONTROLLER.restart();
  PROGRAM_TIME.resetTimings();
  PARTY_CONTROLLER.restartCombatHistory();
}

/**
 * Funcion encargada de registrar a los jugadores que aparecen cerca del jugador local
 * @param event El evento recibido desde ao-network
 */
function onNewCharacter(event: AlbionEvent<typeof Events.NewCharacter>): void {
  const { objectId, name, guid, equipment } = event.properties;
  if (objectId == undefined || name == undefined || guid == undefined) return;

  const rawPlayer: RawPlayer = new RawPlayer(objectId, PARTY_CONTROLLER.localPlayer?.getWorldMap() || "", name, createGuid(guid));
  if (equipment != undefined) {
    rawPlayer.inventory.updateEquipment(convertToEquipmentIds(equipment));
  }

  ENTITY_CONTROLLER.addRawPlayer(rawPlayer);
  PARTY_CONTROLLER.updatePlayerFromRawData(rawPlayer);
  registerAppearanceChange(rawPlayer);
}

/**
 * Anota que han cambiado el arma o el mapa de un jugador, si es de la party
 * @param rawPlayer El jugador visto en el mapa
 */
function registerAppearanceChange(rawPlayer: RawPlayer): void {
  const partyMember: Player | undefined = PARTY_CONTROLLER.getPartyMemberFromRawPlayer(rawPlayer);
  if (partyMember != undefined) CHANGE_CONTROLLER.registerPlayerChange(partyMember.getName(), "damage");
}

/**
 * Funcion encargada de registrar los objetos de equipamiento, para poder relacionar su ID de mundo con el objeto
 * @param event El evento recibido desde ao-network
 */
function onNewEquipmentItem(event: AlbionEvent<typeof Events.NewEquipmentItem>): void {
  const { objectId, itemIndex } = event.properties;
  if (objectId == undefined || itemIndex == undefined) return;

  const itemEntity: ItemEntity = new ItemEntity(objectId, PARTY_CONTROLLER.localPlayer?.getWorldMap() || "", itemIndex);
  ENTITY_CONTROLLER.addItemEntity(itemEntity);
}

/**
 * Funcion encargada de actualizar el equipamiento de un jugador cuando lo cambia
 * @param event El evento recibido desde ao-network
 */
function onEquipmentChanged(event: AlbionEvent<typeof Events.CharacterEquipmentChanged>): void {
  const { objectId, equipment } = event.properties;
  if (objectId == undefined || equipment == undefined) return;

  const players: Array<RawPlayer> = ENTITY_CONTROLLER.getRawPlayerById(objectId);
  if (players.length == 0) return;
  players[0].inventory.updateEquipment(convertToEquipmentIds(equipment));
  registerAppearanceChange(players[0]);
}

/**
 * Funcion encargada de gestionar el evento de entrada de un usuario a la party del usuario local
 * @param event El evento recibido desde ao-network
 */
function playerJoinParty(event: AlbionEvent<typeof Events.PartyPlayerJoined>): void {
  const { playerGuid, playerName } = event.properties;
  if (playerGuid == undefined || playerName == undefined) return;

  addPartyMember(playerName, createGuid(playerGuid));
}

/**
 * Añade un jugador a la party y avisa a la vista. Si ya se había visto en el mapa, aprovecha sus datos
 * @param name El nombre del jugador
 * @param guid El {@link Guid} del jugador
 */
function addPartyMember(name: string, guid: Guid): void {
  const player: Player = new Player(0, "", name, guid);
  PARTY_CONTROLLER.addPlayerToParty(player);

  const rawPlayer: RawPlayer | undefined = ENTITY_CONTROLLER.getRawPlayerByName(name)[0];
  if (rawPlayer != undefined) PARTY_CONTROLLER.updatePlayerFromRawData(rawPlayer);

  ViewController.instance.sendPlayerAdded(player);
}

/**
 * Funcion encargada de gestionar el evento de salida de un usuario a la party del usuario local o el mismo usuario local
 * @param event El evento recibido desde ao-network
 */
function leaveParty(event: AlbionEvent<typeof Events.PartyPlayerLeft>): void {
  const { playerGuid } = event.properties;
  if (playerGuid == undefined) return;

  const player: Player | undefined = PARTY_CONTROLLER.getPlayerFromGuid(createGuid(playerGuid));
  if (player == undefined) {
    console.log("Sale de la party un jugador desconocido", playerGuid);
    return;
  }

  if (player.isLocalPlayer) {
    PARTY_CONTROLLER.localPlayerLeftParty();
    ViewController.instance.sendLocalPlayerLeft();
  } else {
    PARTY_CONTROLLER.removePlayerFromParty(player);
    ViewController.instance.sendPlayerRemoved(player);
  }
}

/**
 * Funcion encargada de gestionar un cambio de vida individual, ya sea daño o curación
 * @param event El evento recibido desde ao-network
 */
function onHealthUpdate(event: AlbionEvent<typeof Events.HealthUpdate>): void {
  const { causerObjectId, healthChange, causingSpellIndex } = event.properties;
  if (causerObjectId == undefined || healthChange == undefined) return;

  hitEnemy(causerObjectId, healthChange, causingSpellIndex ?? UNKNOWN_SPELL_ID);
}

/**
 * Funcion encargada de gestionar varios cambios de vida agrupados en un mismo evento
 * @param event El evento recibido desde ao-network
 */
function onHealthUpdates(event: AlbionEvent<typeof Events.HealthUpdates>): void {
  const { causerObjectIds, healthChanges, causingSpellIndexes } = event.properties;
  if (causerObjectIds == undefined || healthChanges == undefined) return;

  for (let i = 0; i < causerObjectIds.length; i++) {
    hitEnemy(causerObjectIds[i], healthChanges[i], causingSpellIndexes?.[i] ?? UNKNOWN_SPELL_ID);
  }
}

/**
 * Busca al miembro de la party que tiene un ID en el mapa actual y le actualiza el ID si ha cambiado. No basta con el ID
 * guardado en la party: si el miembro está en otro mapa, ese ID puede ser ahora de otro jugador
 * @param worldId El ID del mundo recibido en un evento
 * @returns El miembro de la party o undefined si ese ID no es de ninguno
 */
function findPartyMemberByWorldId(worldId: number): Player | undefined {
  const rawPlayers: Array<RawPlayer> = ENTITY_CONTROLLER.getRawPlayerById(worldId);
  if (rawPlayers.length == 0) return undefined;

  const player: Player | undefined = PARTY_CONTROLLER.getPartyMemberFromRawPlayer(rawPlayers[0]);
  if (player == undefined) return undefined;

  player.setWorldId(worldId);
  // Si actúa cerca del jugador local, está en su mismo mapa
  player.setWorldMap(PARTY_CONTROLLER.localPlayer?.getWorldMap() || "");
  // Si por temas de albion el equipamiento del jugador no ha llegado se lo reiniciamos desde los datos que hemos recibido en NewCharacter
  if (player.inventory.getEquipment().mainWeapon == undefined) {
    player.inventory = rawPlayers[0].inventory;
  }

  return player;
}

/**
 * Funcion encargada de gestionar el evento de golpear a una entidad en el mundo.
 * @param causante El ID del mundo del causante
 * @param damage El Daño causado
 * @param spellId El ID del hechizo utilizado
 * @returns void
 */
function hitEnemy(causante:number, damage:number, spellId:number): void {
  if(!PROGRAM_TIME.programStarted || PROGRAM_TIME.paused) return;

  const player:Player|undefined = findPartyMemberByWorldId(causante);
  if(player == undefined) return;

  const playerWeapon:Item = player.inventory.getEquipment().mainWeapon ?? Item.getItem(DEFAULT_ITEM);
  const spell:Spell = Spell.getSpellFromID(spellId);

  player.addPacket(new DamagePacket(damage, playerWeapon, spell));
  CHANGE_CONTROLLER.registerPlayerChange(player.getName(), "damage", "history", "abilities");
}

/**
 * Metodo encargado de gestionar el evento partyDisbanded
 * y de eliminar a todos los miembros de la party pues en principio ya no estamos en ninguna party
 */
function partyDisbanded(): void {
  PARTY_CONTROLLER.localPlayerLeftParty();
  ViewController.instance.sendLocalPlayerLeft();
}

/**
 * Funcion de Evento encargada de gestionar la obtención de fama. La cantidad ya llega dividida entre 10.000
 * TODO ver por que la obtención no sé está calculando correctamente en dungeons avalonianas
 * @param event El evento recibido desde ao-network
 */
function obtainFame(event: AlbionEvent<typeof Events.UpdateFame>): void {
  const { gainedFame, isPremiumBonus } = event.properties;
  if (gainedFame == undefined) return;

  STATISTIC_CONTROLLER.addFame(isPremiumBonus ? gainedFame * PREMIUM_FAME_MULTIPLIER : gainedFame);
  CHANGE_CONTROLLER.registerSessionChange("fame");
}

/**
 * Funcion de Evento encargada de gestionar la obtención de credifama. La cantidad ya llega dividida entre 10.000
 * @param event El evento recibido desde ao-network
 */
function obtainCrediFame(event: AlbionEvent<typeof Events.UpdateReSpecPoints>): void {
  const { gainedReSpecPoints } = event.properties;
  if (gainedReSpecPoints == undefined) return;

  STATISTIC_CONTROLLER.addCrediFame(gainedReSpecPoints);
  CHANGE_CONTROLLER.registerSessionChange("creditFame");
}

/**
 * Funcion encargada de gestionar la respuesta Join, que llega al entrar al juego y en cada cambio de mapa.
 * Agarra todos los datos necesarios como el worldId del usuario local, el mapa actual en el que está y demás datos
 * relacionados con el usuario
 * @param response La respuesta recibida desde ao-network
 */
function onMapChange(response: AlbionOperationResponse<typeof Operations.Join>): void {
  const { objectId, guid, name, clusterId } = response.properties;
  if (objectId == undefined || guid == undefined || name == undefined || clusterId == undefined) return;

  if (!PROGRAM_TIME.programStarted) {
    PROGRAM_TIME.programStarted = true;
    PROGRAM_TIME.startingTime = performance.now();
  }

  let localPlayer: Player;

  if (PARTY_CONTROLLER.localPlayer == undefined) {
    localPlayer = new Player(objectId, clusterId, name, createGuid(guid));
    localPlayer.isLocalPlayer = true;
    PARTY_CONTROLLER.loadLocalPlayer(localPlayer);

    ViewController.instance.sendPlayerAdded(localPlayer);
  } else {
    localPlayer = PARTY_CONTROLLER.localPlayer;
    localPlayer.setWorldId(objectId);
    localPlayer.setWorldMap(clusterId);
  }

  const equipmentWorldIds: Array<number> = readNumberList(response.parameters.get(JOIN_EQUIPMENT_KEY));
  ENTITY_CONTROLLER.addRawPlayer(localPlayer);
  localPlayer.inventory.updateEquipment(convertWorldIdsToItemIds(equipmentWorldIds));

  ViewController.instance.sendMapChanged();
}

/**
 * Funcion encargada de gestionar el derribo de un jugador
 * @param event El evento recibido desde ao-network
 */
function onKnockedDown(event: AlbionEvent<typeof Events.KnockedDown>): void {
  const { knockedDownObjectId, attackerObjectId, attackerName } = event.properties;
  registerDeath(knockedDownObjectId, attackerObjectId, attackerName);
}

/**
 * Funcion encargada de gestionar el evento que deja inconsciente a un jugador. La librería no da nombre a sus
 * parámetros, se leen por número con el mismo significado que en {@link onKnockedDown}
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

/**
 * Registra la muerte de un miembro de la party, las de otros jugadores se ignoran
 * @param victimId El ID del mundo de la víctima
 * @param attackerId El ID del mundo del causante, si se conoce
 * @param attackerName El nombre del causante, si se conoce
 */
function registerDeath(victimId: number | undefined, attackerId: number | undefined, attackerName: string | undefined): void {
  if (victimId == undefined) return;

  const victim: Player | undefined = findPartyMemberByWorldId(victimId);
  if (victim == undefined) return;

  victim.registrarMuerte(new Muerte(attackerId ?? UNKNOWN_ATTACKER_ID, attackerName ?? UNKNOWN_ATTACKER_NAME));
  CHANGE_CONTROLLER.registerPlayerChange(victim.getName(), "deaths");
}

/**
 * Restaura la snapshot especificada
 * @param snapshot La snapshot a restaurar
 */
export function restoreSnapshot(snapshot:Snapshot, shallow:boolean = false):void{
  //Funcionalidad para restauraciones sin profundidad, solo restaura los daños. Equipamiento, fama, miembros de la party se verán intactos.

  if(shallow){
    //Solo restauramos el DPS, solo eso.
    const savedPartyController:PartyController|null = snapshot.getPartyController();
    if(savedPartyController != null) PARTY_CONTROLLER.restoreDamageFrom(savedPartyController);
    return;
  }

  //Restauración profunda normal

  PROGRAM_TIME.restoreSnapshot(snapshot);
  if(snapshot.getPartyController() != null){
    PARTY_CONTROLLER = snapshot.getPartyController()!
  }
  if(snapshot.getEntityController() != null){
    ENTITY_CONTROLLER = snapshot.getEntityController()!
  }
  if(snapshot.getStatisticController() != null){
    STATISTIC_CONTROLLER = snapshot.getStatisticController()!
  }
}