import type { ChestRecord, LootPickup, ZoneRecord } from "../../../../preload/dungeon.types";

/**
 * Elige lo recogido del suelo que debe acabar en el cofre del gremio
 * @param record Una zona
 * @returns Lo que ha recogido la party, sin lo que procede de un cofre cuyo contenido ya se conoce, que se contaría dos veces
 */
export function getPartyPickups(record:ZoneRecord):Array<LootPickup>{
    const partyPickups:Array<LootPickup> = [];
    //Los registros anteriores a la 5.0.2 no tienen recogidas
    for(const pickup of record.pickups ?? []){
        if(pickup.isPartyMember && !isFromReadChest(pickup, record.chests)) partyPickups.push(pickup);
    }
    return partyPickups;
}

function isFromReadChest({ sourceName }:LootPickup, chests:Array<ChestRecord>):boolean{
    if(sourceName == undefined) return false;
    for(const { uniqueName, items } of chests){
        if(items != undefined && uniqueName && sourceName.includes(uniqueName)) return true;
    }
    return false;
}
