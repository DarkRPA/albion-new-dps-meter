import type { ZoneRecord } from "../../../../preload/dungeon.types";

/** Tiempo durante el que se espera que se deposite el botín. Después, una zona sin comprobar deja de proponerse */
const AWAITING_CHECK_MAXIMUM_MS = 12 * 60 * 60 * 1000;

/**
 * @param record Una zona
 * @returns La última vez que se vio un cofre en ella o, si no se vio ninguno, cuándo empezó
 */
function getLastLootTime(record:ZoneRecord):number{
    let lastLootTime:number = record.startedAt;
    for(const chest of record.chests){
        lastLootTime = Math.max(lastLootTime, chest.readAt ?? 0);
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

/**
 * Elige qué zonas conviene comprobar: las recientes sin comprobar, que se suelen depositar juntas. Si no hay ninguna, las de
 * la última comprobación, para que su resultado siga a la vista, o la zona más reciente
 * @param records Las zonas con cofres, primero la más reciente
 * @returns Las zonas propuestas
 */
export function proposeZones(records:Array<ZoneRecord>):Array<ZoneRecord>{
    const awaitingRecords:Array<ZoneRecord> = [];
    let lastCheckedRecords:Array<ZoneRecord> = [];
    for(const record of records){
        if(isAwaitingCheck(record)) awaitingRecords.push(record);
        if(!isLootChecked(record)) continue;

        const lastCheck:number = lastCheckedRecords[0]?.checkedAt ?? 0;
        if(record.checkedAt! > lastCheck) lastCheckedRecords = [record];
        else if(record.checkedAt == lastCheck) lastCheckedRecords.push(record);
    }
    if(awaitingRecords.length > 0) return awaitingRecords;
    return lastCheckedRecords.length > 0 ? lastCheckedRecords : records.slice(0, 1);
}
