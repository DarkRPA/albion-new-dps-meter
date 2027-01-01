import type { BossPlayerDetail, BossRecord, BossSummary, PlayerAbilities, PlayerDeath, PlayerDpsHistory, PlayerSummary, TakenAbility } from "../../../preload/combat.types";
import type { IpcMainInvokeEvent } from "electron";
import { BossEncounter } from "../models/combat/BossEncounter";
import { Combatant } from "../models/combat/Combatant";
import { Encounter } from "../models/combat/Encounter";
import { Muerte } from "../models/damage/Muerte";
import { Player } from "../models/entities/Player";
import { DEFAULT_ITEM_RENDER_NOT_FOUND_ICON } from "../models/inventory/Item";
import { ProgramTime } from "../models/ProgramTime";
import { SESSION } from "../session";

/* Consultas de la interfaz sobre la sesión. Ninguna modifica nada */

/** Los tiempos de la sesión se cuentan desde su comienzo */
const SESSION_START = 0;

type DpsPoints = PlayerDpsHistory["points"];

export function getFame():number{
  return SESSION.statistics.totalFame;
}

export function getFamePerHour():number{
  return SESSION.statistics.getFamePerHour();
}

export function getCrediFame():number{
  return SESSION.statistics.totalCrediFame;
}

export function getProgramTiming():number{
  return ProgramTime.getInstance().elapsedTime();
}

export function isPaused():boolean{
  return ProgramTime.getInstance().paused;
}

export function isReceivingData():boolean{
  return SESSION.capture.isReceiving();
}

export function isBossMode():boolean{
  return SESSION.encounters.isBossActive();
}

export function getActiveBossName():string|undefined{
  return SESSION.encounters.getActiveBossName();
}

export function isMapLoaded():boolean{
  return ProgramTime.getInstance().programStarted;
}

export function getBossHistory():Array<BossRecord>{
  return SESSION.encounters.getBossRecords();
}

export function getBossSummary():BossSummary{
  return SESSION.encounters.getBossSummary();
}

/**
 * Obtiene el detalle de un jugador en un boss terminado
 * @param _event El evento de Electron
 * @param bossId El ID del boss
 * @param playerName El nombre del jugador
 * @returns El detalle, con los tiempos contados desde el comienzo del boss, o undefined si no participó
 */
export function getBossPlayerDetail(_event:IpcMainInvokeEvent, bossId:number, playerName:string):BossPlayerDetail|undefined{
  const boss:BossEncounter|undefined = SESSION.encounters.findFinishedBoss(bossId);
  const combatant:Combatant|undefined = boss?.findCombatantByName(playerName);
  if(boss == undefined || combatant == undefined) return undefined;

  return {
    deaths: describeDeaths(combatant.deaths, boss.startedAt),
    history: describeDpsHistory(combatant.getDpsByInterval(), boss.startedAt),
    abilities: combatant.getAbilities(),
    takenAbilities: combatant.getTakenAbilities(),
  };
}

/**
 * @returns Los nombres de los miembros de la party
 */
export function getPlayers():Array<string>{
  const names:Array<string> = [];
  for(const member of SESSION.party.membersInParty){
    names.push(member.getName());
  }
  return names;
}

export function getLocalPlayer():string|undefined{
  return SESSION.party.localPlayer?.getName();
}

/**
 * Busca a un jugador de la party, incluido el jugador local
 * @param name El nombre del jugador
 * @returns El jugador o undefined si no está en la party
 */
function findPlayer(name:string):Player|undefined{
  return SESSION.party.getPartyMemberFromName(name)[0];
}

/**
 * Resume los totales de un jugador de la party en el boss activo o, si no hay ninguno, en la sesión
 * @param _event El evento de Electron
 * @param name El nombre del jugador
 * @returns Los totales o undefined si el jugador no está en la party
 */
export function getPlayerSummary(_event:IpcMainInvokeEvent, name:string):PlayerSummary|undefined{
  const player:Player|undefined = findPlayer(name);
  if(player == undefined) return undefined;

  const encounter:Encounter = SESSION.encounters.getVisibleEncounter();
  const combatant:Combatant = encounter.getCombatant(player);
  return {
    damage: combatant.getTotalDamage(),
    healing: combatant.getTotalHealing(),
    hps: combatant.getHps(),
    dps: combatant.getDps(),
    combatDps: encounter.getCombatDps(combatant),
    damageTaken: combatant.getTotalDamageTaken(),
    damageTakenPerSecond: encounter.getDamageTakenPerSecond(combatant),
    idFound: SESSION.party.isInLocalPlayerMap(player),
    weaponImage: player.inventory.getEquipment().mainWeapon?.getRenderUrl() ?? DEFAULT_ITEM_RENDER_NOT_FOUND_ICON,
  };
}

/**
 * @param _event El evento de Electron
 * @param name El nombre del jugador
 * @returns Todas sus muertes de la sesión, incluidas las de los bosses, o undefined si no está en la party
 */
export function getPlayerDeaths(_event:IpcMainInvokeEvent, name:string):Array<PlayerDeath>|undefined{
  const player:Player|undefined = findPlayer(name);
  if(player == undefined) return undefined;
  return describeDeaths(SESSION.encounters.getSessionDeaths(player), SESSION_START);
}

/**
 * @param deaths Las muertes de un jugador
 * @param startedAt El momento de la sesión desde el que se cuenta el tiempo, en milisegundos
 */
function describeDeaths(deaths:Array<Muerte>, startedAt:number):Array<PlayerDeath>{
  const descriptions:Array<PlayerDeath> = [];
  for(const death of deaths){
    descriptions.push({
      timestamp: death.momento - startedAt,
      causanteId: death.causante,
      causanteNombre: death.nombre,
      recap: death.repaso,
    });
  }
  return descriptions;
}

/**
 * Obtiene la evolución del DPS de un jugador de la party: por intervalos si hay un boss activo y por pulls en la sesión
 * @param _event El evento de Electron
 * @param name El nombre del jugador
 * @returns El historial completo o undefined si el jugador no está en la party
 */
export function getPlayerDpsHistory(_event:IpcMainInvokeEvent, name:string):PlayerDpsHistory|undefined{
  const player:Player|undefined = findPlayer(name);
  if(player == undefined) return undefined;

  const combatant:Combatant = SESSION.encounters.getVisibleCombatant(player);
  const points:DpsPoints = SESSION.encounters.isBossActive() ? combatant.getDpsByInterval() : combatant.getDpsByPull();
  return describeDpsHistory(points, SESSION_START);
}

/**
 * @param points Los puntos de la gráfica, en momentos de la sesión
 * @param startedAt El momento de la sesión desde el que se cuenta el tiempo, en milisegundos
 */
function describeDpsHistory(points:DpsPoints, startedAt:number):PlayerDpsHistory{
  const relativePoints:DpsPoints = [];
  for(const point of points){
    relativePoints.push({ elapsedMs: point.elapsedMs - startedAt, averageDps: point.averageDps });
  }
  return { cursor: "cursor_1", replace: true, points: relativePoints };
}

/**
 * Resume el daño y la curación de cada habilidad utilizada por un jugador de la party
 * @param _event El evento de Electron
 * @param name El nombre del jugador
 * @returns El resumen por habilidad o undefined si el jugador no está en la party
 */
export function getPlayerAbilities(_event:IpcMainInvokeEvent, name:string):PlayerAbilities|undefined{
  const player:Player|undefined = findPlayer(name);
  if(player == undefined) return undefined;
  return SESSION.encounters.getVisibleCombatant(player).getAbilities();
}

/**
 * @param _event El evento de Electron
 * @param name El nombre del jugador
 * @returns El daño recibido por habilidad y causante o undefined si el jugador no está en la party
 */
export function getPlayerTakenAbilities(_event:IpcMainInvokeEvent, name:string):Array<TakenAbility>|undefined{
  const player:Player|undefined = findPlayer(name);
  if(player == undefined) return undefined;
  return SESSION.encounters.getVisibleCombatant(player).getTakenAbilities();
}
