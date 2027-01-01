import type { ZoneRecord } from "../../../../preload/dungeon.types";
import { getPartyPickups } from "./LootPickups";

/** Tiempo durante el que se espera que se deposite el botín. Después, una zona sin comprobar deja de considerarse pendiente */
const AWAITING_CHECK_MAXIMUM_MS = 12 * 60 * 60 * 1000;

/**
 * @param record Una zona
 * @returns La última vez que salió botín de la party en ella o, si no salió, cuándo empezó
 */
function getLastLootTime(record:ZoneRecord):number{
    let lastLootTime:number = record.startedAt;
    for(const chest of record.chests){
        lastLootTime = Math.max(lastLootTime, chest.readAt ?? 0);
    }
    for(const { pickedAt } of getPartyPickups(record)){
        lastLootTime = Math.max(lastLootTime, pickedAt);
    }
    return lastLootTime;
}

/**
 * @param record Una zona
 * @returns true si se ha comprobado que su botín estaba en el gremio y después no ha salido más
 */
export function isLootChecked(record:ZoneRecord):boolean{
    return record.checkedAt != undefined && record.checkedAt >= getLastLootTime(record);
}

/**
 * @param record Una zona
 * @returns true si es reciente y aún no se ha comprobado su botín
 */
export function isAwaitingCheck(record:ZoneRecord):boolean{
    return !isLootChecked(record) && Date.now() - getLastLootTime(record) < AWAITING_CHECK_MAXIMUM_MS;
}
