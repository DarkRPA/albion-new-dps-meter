import type { IpcMainInvokeEvent } from "electron";
import type { ChestRarity, LootCheck, ZoneDetail, ZoneRecord, ZoneSummary } from "../../../preload/dungeon.types";
import { calculateLootValue } from "../models/loot/LootComparison";
import { SESSION } from "../session";

/* Consultas de la interfaz sobre las mazmorras y el botín. Ninguna modifica nada */

/**
 * @returns Los resúmenes de las mazmorras, primero la más reciente
 */
export function getDungeons():Array<ZoneSummary>{
  const summaries:Array<ZoneSummary> = [];
  for(const record of SESSION.zones.getRecords()){
    if(record.kind != "openWorld") summaries.push(summarizeRecord(record));
  }
  return summaries;
}

/**
 * @returns Los resúmenes de las mazmorras y demás zonas en las que se ha visto el contenido de algún cofre
 */
export function getLootZones():Array<ZoneSummary>{
  const summaries:Array<ZoneSummary> = [];
  for(const record of SESSION.zones.getRecords()){
    const summary:ZoneSummary = summarizeRecord(record);
    if(summary.readChests > 0) summaries.push(summary);
  }
  return summaries;
}

/**
 * @param _event El evento de Electron
 * @param recordId El identificador del registro
 * @returns El registro completo o undefined si no existe
 */
export function getZoneDetail(_event:IpcMainInvokeEvent|undefined, recordId:string):ZoneDetail|undefined{
  const record:ZoneRecord|undefined = SESSION.zones.findRecord(recordId);
  if(record == undefined) return undefined;
  return { ...record, value: calculateLootValue(record.chests) };
}

/**
 * @param _event El evento de Electron
 * @param recordIds Los registros cuyo botín se comprueba
 */
export function getLootCheck(_event:IpcMainInvokeEvent, recordIds:Array<string>):LootCheck{
  return SESSION.loot.checkLoot(recordIds);
}

function summarizeRecord(record:ZoneRecord):ZoneSummary{
  const { id, kind, mode, zoneName, startedAt, durationMs, isActive, floors, fame, crediFame, chests } = record;
  const chestsByRarity:Record<ChestRarity, number> = { common: 0, uncommon: 0, rare: 0, legendary: 0, unknown: 0 };
  let openedChests:number = 0;
  let readChests:number = 0;
  for(const chest of chests){
    chestsByRarity[chest.rarity]++;
    if(chest.isOpened) openedChests++;
    if(chest.items != undefined) readChests++;
  }

  return {
    id, kind, mode, zoneName, startedAt, durationMs, isActive, floors, fame, crediFame,
    totalChests: chests.length,
    openedChests,
    readChests,
    chestsByRarity,
    value: calculateLootValue(chests),
    isFromThisSession: SESSION.zones.isFromThisSession(id),
  };
}

/**
 * Prepara un registro para compartirlo fuera de la aplicación
 * @param dungeon El registro
 * @returns Su contenido en JSON, con la curación en positivo y sin más de dos decimales
 */
export function createDungeonExport(dungeon:ZoneDetail):string{
  const players:ZoneDetail["players"] = [];
  for(const player of dungeon.players){
    players.push({ ...player, healing: Math.abs(player.healing), hps: Math.abs(player.hps) });
  }
  return JSON.stringify({ ...dungeon, players }, roundNumber, 2);
}

function roundNumber(_key:string, value:unknown):unknown{
  return typeof value == "number" ? Math.round(value * 100) / 100 : value;
}
