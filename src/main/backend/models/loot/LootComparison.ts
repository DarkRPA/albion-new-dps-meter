import type { ChestRecord, GuildTabReading, LootCheck, LootCheckItem, LootItem, LootStatus, LootValue, ZoneRecord } from "../../../../preload/dungeon.types";

/** Lo último que se ha leído del cofre del gremio */
export interface GuildTab{
    reading:GuildTabReading;
    items:Array<LootItem>;
}

/** Tiempo durante el que un mismo ID, en un mapa abierto, se considera el mismo cofre */
const SAME_CHEST_MAXIMUM_MS = 30 * 60 * 1000;
const STATUS_ORDER:Readonly<Record<LootStatus, number>> = { missing: 0, pending: 1, present: 2 };

/** Un objeto agrupado y la última vez que se vio en un cofre */
interface LootedItem extends LootCheckItem{
    lastSeenAt:number;
}

/**
 * Comprueba si todo lo que ha salido en los cofres está en una pestaña del cofre del gremio
 * @param records Las zonas cuyos cofres se comprueban
 * @param guildTab La pestaña leída o undefined si no se ha abierto ninguna
 * @returns Cada objeto con la cantidad encontrada, primero los que faltan, y lo que no se ha podido comprobar
 */
export function compareLoot(records:Array<ZoneRecord>, guildTab:GuildTab|undefined):LootCheck{
    const chests:Array<LocatedChest> = collectChests(records);
    const depositedQuantities:Map<string, number> = countItems(guildTab?.items ?? []);
    const check:LootCheck = {
        guildTab: guildTab?.reading,
        items: [],
        missingItems: 0,
        pendingItems: 0,
        unseenChests: 0,
        unknownItems: 0,
        hasSurplus: false,
    };

    for(const { chest } of chests){
        if(chest.isOpened && chest.items == undefined) check.unseenChests++;
        check.unknownItems += chest.unknownItems ?? 0;
    }
    for(const [key, { lastSeenAt, ...item }] of groupLootedItems(chests)){
        item.foundQuantity = depositedQuantities.get(key) ?? 0;
        item.status = findStatus(item, lastSeenAt, guildTab?.reading);
        if(item.status == "missing") check.missingItems++;
        if(item.status == "pending") check.pendingItems++;
        if(item.foundQuantity > item.quantity) check.hasSurplus = true;
        check.items.push(item);
    }
    check.items.sort(compareCheckItems);
    return check;
}

/**
 * @param item El objeto, con la cantidad que salió y la que se ha encontrado
 * @param lastSeenAt Cuándo se vio por última vez en un cofre
 * @param reading La lectura de la pestaña, si la hay
 */
function findStatus(item:LootCheckItem, lastSeenAt:number, reading:GuildTabReading|undefined):LootStatus{
    //Si la pestaña se leyó antes de conseguir el objeto, lo que hubiera en ella no demuestra nada
    if(reading == undefined || reading.readAt < lastSeenAt) return "pending";
    if(item.foundQuantity >= item.quantity) return "present";
    //Lo que parece faltar puede ser uno de los objetos sin identificar
    return reading.unknownItems > 0 ? "pending" : "missing";
}

/**
 * @param check Una comprobación
 * @returns true si está en la pestaña todo lo que se ha visto. Si sobra algo, puede ser de otra zona y no se puede asegurar
 */
export function isEverythingDeposited({ guildTab, missingItems, pendingItems, hasSurplus }:LootCheck):boolean{
    return guildTab != undefined && missingItems == 0 && pendingItems == 0 && !hasSurplus;
}

/** Un cofre y el registro al que pertenece */
interface LocatedChest{
    record:ZoneRecord;
    chest:ChestRecord;
}

/**
 * Reúne los cofres de varias zonas. Un cofre puede estar en dos registros si el jugador local salió y volvió, o si la
 * aplicación se cerró a mitad: solo cuenta la mejor de las veces que se vio
 * @param records Las zonas
 */
function collectChests(records:Array<ZoneRecord>):Array<LocatedChest>{
    const chests:Array<LocatedChest> = [];
    for(const record of records){
        for(const chest of record.chests){
            const newChest:LocatedChest = { record, chest };
            const knownChest:LocatedChest|undefined = findSameChest(chests, newChest);
            if(knownChest == undefined) chests.push(newChest);
            else if(isBetterReading(chest, knownChest.chest)) Object.assign(knownChest, newChest);
        }
    }
    return chests;
}

function findSameChest(chests:Array<LocatedChest>, searchedChest:LocatedChest):LocatedChest|undefined{
    for(const candidate of chests){
        if(candidate.record != searchedChest.record && isSameChest(candidate, searchedChest)) return candidate;
    }
    return undefined;
}

/** En una instancia, el ID de un cofre no se repite. En los demás mapas solo es fiable durante un rato */
function isSameChest(first:LocatedChest, second:LocatedChest):boolean{
    if(first.chest.chestKey == undefined || first.chest.chestKey != second.chest.chestKey) return false;
    if(first.record.kind != "openWorld" && first.record.kind != "staticDungeon") return true;
    return Math.abs(getSeenTime(first) - getSeenTime(second)) < SAME_CHEST_MAXIMUM_MS;
}

function getSeenTime({ record, chest }:LocatedChest):number{
    return chest.readAt ?? record.startedAt;
}

/** Es mejor haber visto el contenido, haber identificado más objetos y haberlo visto antes, cuando estaba más lleno */
function isBetterReading(newChest:ChestRecord, knownChest:ChestRecord):boolean{
    if(newChest.items == undefined) return false;
    if(knownChest.items == undefined) return true;
    if(newChest.unknownItems != knownChest.unknownItems) return newChest.unknownItems < knownChest.unknownItems;
    return (newChest.readAt ?? 0) < (knownChest.readAt ?? 0);
}

/** Dos objetos son el mismo si coinciden el tipo, que incluye el encantamiento, y la calidad */
function createItemKey(item:LootItem):string{
    return `${item.itemId}|${item.quality ?? 0}`;
}

function groupLootedItems(chests:Array<LocatedChest>):Map<string, LootedItem>{
    const groupedItems:Map<string, LootedItem> = new Map();
    for(const locatedChest of chests){
        addChestItems(groupedItems, locatedChest);
    }
    return groupedItems;
}

function addChestItems(groupedItems:Map<string, LootedItem>, { record, chest }:LocatedChest):void{
    for(const item of chest.items ?? []){
        const key:string = createItemKey(item);
        const groupedItem:LootedItem = groupedItems.get(key)
            ?? { ...item, quantity: 0, foundQuantity: 0, status: "pending", sources: [], lastSeenAt: 0 };
        groupedItem.quantity += item.quantity;
        groupedItem.lastSeenAt = Math.max(groupedItem.lastSeenAt, chest.readAt ?? 0);

        const lastSource = groupedItem.sources.at(-1);
        const isSameChest:boolean = lastSource?.recordId == record.id && lastSource.chestNumber == chest.number;
        if(!isSameChest) groupedItem.sources.push({ recordId: record.id, chestNumber: chest.number, rarity: chest.rarity });
        groupedItems.set(key, groupedItem);
    }
}

function countItems(items:Array<LootItem>):Map<string, number>{
    const quantities:Map<string, number> = new Map();
    for(const item of items){
        const key:string = createItemKey(item);
        quantities.set(key, (quantities.get(key) ?? 0) + item.quantity);
    }
    return quantities;
}

/** Primero lo que falta y, dentro de cada estado, lo más valioso */
function compareCheckItems(firstItem:LootCheckItem, secondItem:LootCheckItem):number{
    const statusDifference:number = STATUS_ORDER[firstItem.status] - STATUS_ORDER[secondItem.status];
    if(statusDifference != 0) return statusDifference;
    return getStackValue(secondItem) - getStackValue(firstItem);
}

function getStackValue(item:LootItem):number{
    return (item.estimatedValue ?? 0) * item.quantity;
}

/**
 * @param chests Los cofres de una zona
 * @returns El valor aproximado de lo que se ha visto dentro
 */
export function calculateLootValue(chests:Array<ChestRecord>):LootValue{
    const value:LootValue = { silver: 0, unvaluedItems: 0 };
    for(const chest of chests){
        for(const item of chest.items ?? []){
            value.silver += getStackValue(item);
            if(!item.estimatedValue) value.unvaluedItems++;
        }
    }
    return value;
}
