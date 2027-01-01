import type { ChestRecord, GuildTabReading, LootCheck, LootCheckItem, LootCheckSource, LootItem, LootPickup, LootStatus, LootValue, PickupSource, ZoneRecord } from "../../../../preload/dungeon.types";
import { getPartyPickups } from "./LootPickups";

/** La calidad de los objetos que no la tienen y de los recogidos del suelo, de los que Albion no la indica */
const UNKNOWN_QUALITY = 0;

/** Lo último que se ha leído del cofre del gremio */
export interface GuildTab{
    reading:GuildTabReading;
    items:Array<LootItem>;
}

/** Tiempo durante el que un mismo ID, en un mapa abierto, se considera el mismo cofre */
const SAME_CHEST_MAXIMUM_MS = 30 * 60 * 1000;
const STATUS_ORDER:Readonly<Record<LootStatus, number>> = { missing: 0, pending: 1, present: 2 };

/** Un objeto agrupado y la última vez que se vio en un cofre o se recogió */
interface LootedItem extends LootCheckItem{
    lastSeenAt:number;
}

/**
 * Comprueba si todo lo que ha salido en los cofres, o ha recogido la party del suelo, está en una pestaña del cofre del gremio
 * @param records Las zonas cuyo botín se comprueba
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
    const lootedItems:Map<string, LootedItem> = groupLootedItems(chests);
    addPickups(lootedItems, records);
    assignDepositedItems(lootedItems, depositedQuantities);

    for(const { lastSeenAt, ...item } of lootedItems.values()){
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
 * @param lastSeenAt Cuándo se vio por última vez en un cofre o se recogió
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
    return `${item.itemId}|${item.quality ?? UNKNOWN_QUALITY}`;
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

        const lastSource:LootCheckSource|undefined = groupedItem.sources.at(-1);
        const isSameChest:boolean = lastSource != undefined && "chestNumber" in lastSource
            && lastSource.recordId == record.id && lastSource.chestNumber == chest.number;
        if(!isSameChest) groupedItem.sources.push({ recordId: record.id, chestNumber: chest.number, rarity: chest.rarity });
        groupedItems.set(key, groupedItem);
    }
}

/** Añade lo que ha recogido la party del suelo. Se suma a lo de los cofres si el objeto no tiene calidad */
function addPickups(groupedItems:Map<string, LootedItem>, records:Array<ZoneRecord>):void{
    for(const record of records){
        for(const pickup of getPartyPickups(record)){
            addPickup(groupedItems, pickup, record.id);
        }
    }
}

function addPickup(groupedItems:Map<string, LootedItem>, pickup:LootPickup, recordId:string):void{
    const { itemId, uniqueName, name, tier, imageUrl, playerName, quantity, pickedAt } = pickup;
    const key:string = createItemKey(pickup);
    const groupedItem:LootedItem = groupedItems.get(key) ?? {
        itemId, uniqueName, name, tier, imageUrl,
        quantity: 0, foundQuantity: 0, status: "pending", sources: [], lastSeenAt: 0,
    };
    groupedItem.quantity += quantity;
    groupedItem.lastSeenAt = Math.max(groupedItem.lastSeenAt, pickedAt);
    addPickupSource(groupedItem.sources, { recordId, playerName, quantity });
    groupedItems.set(key, groupedItem);
}

/** Un jugador puede haber recogido lo mismo de varios sitios */
function addPickupSource(sources:Array<LootCheckSource>, newSource:PickupSource):void{
    for(const source of sources){
        if(!("playerName" in source)) continue;
        if(source.recordId != newSource.recordId || source.playerName != newSource.playerName) continue;
        source.quantity += newSource.quantity;
        return;
    }
    sources.push(newSource);
}

/**
 * Reparte lo que hay en la pestaña. Cada objeto de un cofre necesita su misma calidad. Lo del suelo, cuya calidad no se conoce,
 * acepta cualquiera que no haga falta para los cofres
 * @param lootedItems Los objetos que deberían estar, a los que se anota la cantidad encontrada
 * @param depositedQuantities La cantidad de cada objeto y calidad que hay en la pestaña
 */
function assignDepositedItems(lootedItems:Map<string, LootedItem>, depositedQuantities:Map<string, number>):void{
    for(const [key, lootedItem] of lootedItems){
        lootedItem.foundQuantity = depositedQuantities.get(key) ?? 0;
    }
    for(const pickedItem of lootedItems.values()){
        if(!includesPickups(pickedItem)) continue;
        pickedItem.foundQuantity = countAnyQuality(pickedItem.itemId, depositedQuantities);
        for(const chestItem of lootedItems.values()){
            if(chestItem == pickedItem || chestItem.itemId != pickedItem.itemId) continue;
            chestItem.foundQuantity = Math.min(chestItem.foundQuantity, chestItem.quantity);
            pickedItem.foundQuantity -= chestItem.foundQuantity;
        }
    }
}

/** Si es así, no se conoce la calidad de todo lo que se ha sumado */
function includesPickups(item:LootedItem):boolean{
    for(const source of item.sources){
        if("playerName" in source) return true;
    }
    return false;
}

function countAnyQuality(itemId:number, depositedQuantities:Map<string, number>):number{
    let totalQuantity:number = 0;
    for(const [key, quantity] of depositedQuantities){
        if(key.startsWith(`${itemId}|`)) totalQuantity += quantity;
    }
    return totalQuantity;
}

function countItems(items:Array<LootItem>):Map<string, number>{
    const quantities:Map<string, number> = new Map();
    for(const item of items){
        const key:string = createItemKey(item);
        quantities.set(key, (quantities.get(key) ?? 0) + item.quantity);
    }
    return quantities;
}

/** Primero lo que falta, empezando por lo que más valor ha perdido, y dentro de los demás estados, lo más valioso */
function compareCheckItems(firstItem:LootCheckItem, secondItem:LootCheckItem):number{
    const statusDifference:number = STATUS_ORDER[firstItem.status] - STATUS_ORDER[secondItem.status];
    if(statusDifference != 0) return statusDifference;
    return getComparedValue(secondItem) - getComparedValue(firstItem);
}

function getComparedValue(item:LootCheckItem):number{
    if(item.status != "missing") return getStackValue(item);
    return (item.estimatedValue ?? 0) * (item.quantity - item.foundQuantity);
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
