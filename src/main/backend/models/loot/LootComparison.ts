import type { ChestRecord, GuildTabReading, LootCheck, LootCheckItem, LootItem, LootStatus, LootValue, ZoneRecord } from "../../../../preload/dungeon.types";

/** Lo último que se ha leído del cofre del gremio */
export interface GuildTab{
    reading:GuildTabReading;
    items:Array<LootItem>;
}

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

/** Un cofre y el registro al que pertenece */
interface LocatedChest{
    recordId:string;
    chest:ChestRecord;
}

/**
 * Reúne los cofres de varias zonas. Si la aplicación se cerró a mitad de una mazmorra, sus dos registros pueden tener el mismo
 * cofre: solo cuenta la primera vez que se vio, que es cuando estaba más lleno
 * @param records Las zonas
 */
function collectChests(records:Array<ZoneRecord>):Array<LocatedChest>{
    const chests:Array<LocatedChest> = [];
    const firstChests:Map<string, LocatedChest> = new Map();
    for(const record of records){
        for(const chest of record.chests){
            const locatedChest:LocatedChest = { recordId: record.id, chest };
            const firstChest:LocatedChest|undefined = chest.instanceKey == undefined ? undefined : firstChests.get(chest.instanceKey);
            if(firstChest == undefined){
                chests.push(locatedChest);
                if(chest.instanceKey != undefined) firstChests.set(chest.instanceKey, locatedChest);
            }else if(getReadTime(chest) < getReadTime(firstChest.chest)){
                Object.assign(firstChest, locatedChest);
            }
        }
    }
    return chests;
}

/** Un cofre cuyo contenido no se ha visto queda detrás de cualquiera que sí */
function getReadTime(chest:ChestRecord):number{
    return chest.items == undefined ? Infinity : chest.readAt ?? 0;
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

function addChestItems(groupedItems:Map<string, LootedItem>, { recordId, chest }:LocatedChest):void{
    for(const item of chest.items ?? []){
        const key:string = createItemKey(item);
        const groupedItem:LootedItem = groupedItems.get(key)
            ?? { ...item, quantity: 0, foundQuantity: 0, status: "pending", sources: [], lastSeenAt: 0 };
        groupedItem.quantity += item.quantity;
        groupedItem.lastSeenAt = Math.max(groupedItem.lastSeenAt, chest.readAt ?? 0);

        const lastSource = groupedItem.sources.at(-1);
        const isSameChest:boolean = lastSource?.recordId == recordId && lastSource.chestNumber == chest.number;
        if(!isSameChest) groupedItem.sources.push({ recordId, chestNumber: chest.number, rarity: chest.rarity });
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
