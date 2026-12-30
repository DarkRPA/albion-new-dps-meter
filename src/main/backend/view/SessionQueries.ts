import type { BossRecord, PlayerAbilities, PlayerDeath, PlayerDpsHistory, PlayerSummary } from "../../../preload/combat.types";
import type { IpcMainInvokeEvent } from "electron";
import { Combatant } from "../models/combat/Combatant";
import { Muerte } from "../models/damage/Muerte";
import { Player } from "../models/entities/Player";
import { DEFAULT_ITEM_RENDER_NOT_FOUND_ICON } from "../models/inventory/Item";
import { ProgramTime } from "../models/ProgramTime";
import { SESSION } from "../session";

/* Consultas de la interfaz sobre la sesión. Ninguna modifica nada */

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

export function isBossMode():boolean{
  return SESSION.encounters.isBossActive();
}

export function isMapLoaded():boolean{
  return ProgramTime.getInstance().programStarted;
}

export function getBossHistory():Array<BossRecord>{
  return SESSION.encounters.getBossRecords();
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

  const combatant:Combatant = SESSION.encounters.getVisibleCombatant(player);
  return {
    damage: combatant.getTotalDamage(),
    healing: combatant.getTotalHealing(),
    hps: combatant.getHps(),
    dps: combatant.getDps(),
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
  return describeDeaths(SESSION.encounters.getSessionDeaths(player));
}

function describeDeaths(deaths:Array<Muerte>):Array<PlayerDeath>{
  const descriptions:Array<PlayerDeath> = [];
  for(const death of deaths){
    descriptions.push({ timestamp: death.momento, causanteId: death.causante, causanteNombre: death.nombre });
  }
  return descriptions;
}

/**
 * Obtiene el DPS promedio de cada pull de un jugador de la party
 * @param _event El evento de Electron
 * @param name El nombre del jugador
 * @returns El historial completo o undefined si el jugador no está en la party
 */
export function getPlayerDpsHistory(_event:IpcMainInvokeEvent, name:string):PlayerDpsHistory|undefined{
  const player:Player|undefined = findPlayer(name);
  if(player == undefined) return undefined;

  const points:PlayerDpsHistory["points"] = [];
  for(const pull of SESSION.encounters.getVisibleCombatant(player).pulls.getPulls()){
    points.push({ elapsedMs: pull.startedAt, averageDps: pull.getDps() });
  }

  return { cursor: "cursor_1", replace: true, points };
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
