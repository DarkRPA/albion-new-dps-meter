import type { ChestRecord, GuildTabReading, LootCheck, LootCheckItem, LootItem, LootStatus, LootValue, ZoneRecord } from "../../../../preload/dungeon.types";

/** Lo último que se ha leído del cofre del gremio */
export interface GuildTab{
    reading:GuildTabReading;
    items:Array<LootItem>;
}

const STATUS_ORDER:Readonly<Record<LootStatus, number>> = { missing: 0, pending: 1, present: 2 };

/**
 * Comprueba si todo lo que ha salido en los cofres está en una pestaña del cofre del gremio
 * @param records Las zonas cuyos cofres se comprueban
 * @param guildTab La pestaña leída o undefined si no se ha abierto ninguna
 * @returns Cada objeto con la cantidad encontrada, primero los que faltan
 */
export function compareLoot(records:Array<ZoneRecord>, guildTab:GuildTab|undefined):LootCheck{
    const lootedItems:Map<string, LootCheckItem> = groupLootedItems(records);
    const depositedQuantities:Map<string, number> = countItems(guildTab?.items ?? []);

    let missingItems:number = 0;
    for(const [key, item] of lootedItems){
        item.foundQuantity = depositedQuantities.get(key) ?? 0;
        if(guildTab == undefined) continue;
        item.status = item.foundQuantity >= item.quantity ? "present" : "missing";
        if(item.status == "missing") missingItems++;
    }

    return {
        guildTab: guildTab?.reading,
        items: [...lootedItems.values()].sort(compareCheckItems),
        missingItems,
    };
}

/** Dos objetos son el mismo si coinciden el tipo, que incluye el encantamiento, y la calidad */
function createItemKey(item:LootItem):string{
    return `${item.itemId}|${item.quality ?? 0}`;
}

function groupLootedItems(records:Array<ZoneRecord>):Map<string, LootCheckItem>{
    const groupedItems:Map<string, LootCheckItem> = new Map();
    for(const record of records){
        for(const chest of record.chests){
            addChestItems(groupedItems, record.id, chest);
        }
    }
    return groupedItems;
}

function addChestItems(groupedItems:Map<string, LootCheckItem>, recordId:string, chest:ChestRecord):void{
    for(const item of chest.items ?? []){
        const key:string = createItemKey(item);
        const groupedItem:LootCheckItem = groupedItems.get(key) ?? { ...item, quantity: 0, foundQuantity: 0, status: "pending", sources: [] };
        groupedItem.quantity += item.quantity;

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
