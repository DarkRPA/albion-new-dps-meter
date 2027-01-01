import type { ChestRarity, LootCheck, LootItem, ZoneRecord } from "../../../preload/dungeon.types";
import { Item } from "../models/inventory/Item";
import { ContainerContent, isSilverBag } from "../models/loot/ContainerContent";
import { LootChest } from "../models/loot/LootChest";
import { compareLoot, isEverythingDeposited } from "../models/loot/LootComparison";
import { isLootChecked } from "../models/loot/LootProposal";
import { ZoneVisit } from "../models/zone/ZoneVisit";
import { ChangeController } from "./ChangeController";
import { ZoneController } from "./ZoneController";

/** Un montón de objetos, tal como lo describe Albion */
export interface DiscoveredItem{
    itemId:number;
    quantity:number;
    quality:number|undefined;
    estimatedValue:number|undefined;
}

/** Algo que un jugador ha recogido del suelo */
export interface GrabbedItem{
    playerName:string;
    isPartyMember:boolean;
    sourceName:string|undefined;
    itemId:number;
    quantity:number;
}

/** La última pestaña abierta del cofre del gremio */
interface OpenedGuildTab{
    name:string;
    readAt:number;
    content:ContainerContent;
}

/**
 * Clase encargada de relacionar los cofres con lo que contienen y de compararlo con el cofre del gremio
 */
export class LootController{
    /** Los objetos del mapa actual por su ID de mundo */
    private readonly discoveredItems:Map<number, LootItem> = new Map();
    /** Los contenedores que esperan a cada objeto, por el ID de mundo del objeto */
    private readonly waitingContents:Map<number, Array<ContainerContent>> = new Map();
    /** Los nombres de las pestañas del cofre del gremio, por su GUID */
    private readonly guildTabNames:Map<string, string> = new Map();
    private lastGuildTab:OpenedGuildTab|undefined;
    /** El contenido de la última pestaña mientras se siga en su mapa, donde sus ID's de mundo son válidos */
    private nearbyGuildContent:ContainerContent|undefined;

    public constructor(private readonly zones:ZoneController, private readonly changes:ChangeController){}

    /** Olvida los ID's de mundo, pues Albion vuelve a repartirlos en cada mapa. La última pestaña leída se conserva */
    public changeMap():void{
        this.discoveredItems.clear();
        this.waitingContents.clear();
        this.guildTabNames.clear();
        this.nearbyGuildContent = undefined;
    }

    /**
     * @param worldId El ID del cofre en el mapa
     * @param uniqueName Su nombre interno
     * @param rarity Su rareza, si se conoce
     */
    public registerChest(worldId:number, uniqueName:string, rarity:ChestRarity):void{
        this.zones.getCurrentVisit()?.addChest(worldId, uniqueName, rarity);
        this.zones.registerChange();
    }

    /**
     * Actualiza un cofre conocido
     * @param worldId El ID del cofre en el mapa
     * @param rarity Su rareza, si se conoce
     * @param isOpened Si alguien lo ha abierto
     */
    public updateChest(worldId:number, rarity:ChestRarity, isOpened:boolean):void{
        const visit:ZoneVisit|undefined = this.zones.getCurrentVisit();
        const chest:LootChest|undefined = visit?.findChest(worldId);
        if(visit == undefined || chest == undefined) return;

        chest.setRarity(rarity);
        if(isOpened) visit.openChest(chest);
        this.zones.registerChange();
    }

    /**
     * Registra un objeto del que Albion ha enviado los datos y completa los contenedores que lo esperaban
     * @param worldId El ID del objeto en el mapa
     * @param discoveredItem Los datos del objeto
     */
    public registerItem(worldId:number, discoveredItem:DiscoveredItem):void{
        const lootItem:LootItem = createLootItem(discoveredItem);
        this.discoveredItems.set(worldId, lootItem);

        //Al ampliar un montón depositado conserva su ID. El contenido de los cofres, en cambio, es el de la primera vez
        if(this.nearbyGuildContent?.resolveItem(worldId, lootItem)) this.changes.registerSessionChange("loot");

        const waitingContents:Array<ContainerContent>|undefined = this.waitingContents.get(worldId);
        if(waitingContents == undefined) return;

        let isAnyContentComplete:boolean = false;
        for(const content of waitingContents){
            content.resolveItem(worldId, lootItem);
            if(content.isComplete()) isAnyContentComplete = true;
        }
        this.waitingContents.delete(worldId);

        //Los objetos llegan de uno en uno. Solo se guarda con el último, para no escribir el registro entero con cada uno
        if(isAnyContentComplete) this.registerLootChange();
        else this.changes.registerSessionChange("dungeons", "loot");
    }

    /**
     * Anota en la zona actual lo que un jugador ha recogido del suelo. Se guarda en disco con el guardado periódico
     * @param grabbedItem Quién ha recogido qué
     */
    public registerPickup({ playerName, isPartyMember, sourceName, itemId, quantity }:GrabbedItem):void{
        const visit:ZoneVisit|undefined = this.zones.getCurrentVisit();
        const item:LootItem = createLootItem({ itemId, quantity, quality: undefined, estimatedValue: undefined });
        if(visit == undefined || isSilverBag(item)) return;

        visit.addPickup({ ...item, playerName, isPartyMember, sourceName, pickedAt: Date.now() });
        this.changes.registerSessionChange("dungeons", "loot");
    }

    /**
     * Gestiona la apertura de un contenedor, que puede ser un cofre, una pestaña del gremio o algo que no interesa
     * @param worldId El ID de mundo de lo que se abre
     * @param tabGuid El GUID que identifica a la pestaña, si es un cofre del gremio
     * @param slotWorldIds Los ID's de mundo de los objetos de cada hueco, 0 en los vacíos
     */
    public openContainer(worldId:number|undefined, tabGuid:string|undefined, slotWorldIds:ReadonlyArray<number>):void{
        const visit:ZoneVisit|undefined = this.zones.getCurrentVisit();
        const chest:LootChest|undefined = worldId == undefined ? undefined : visit?.findChest(worldId);
        const guildTabName:string|undefined = tabGuid == undefined ? undefined : this.guildTabNames.get(tabGuid);

        if(visit != undefined && chest != undefined){
            const content:ContainerContent = new ContainerContent(slotWorldIds);
            visit.openChest(chest);
            if(chest.setContent(content)) this.fillContent(content);
            this.registerLootChange();
        }else if(guildTabName != undefined){
            const content:ContainerContent = new ContainerContent(slotWorldIds);
            this.fillContent(content);
            this.nearbyGuildContent = content;
            this.lastGuildTab = { name: guildTabName, readAt: Date.now(), content };
            this.registerLootChange();
        }
    }

    /** Completa los objetos ya conocidos de un contenedor y deja anotado que espera a los demás */
    private fillContent(content:ContainerContent):void{
        for(const worldId of content.getUnknownWorldIds()){
            const knownItem:LootItem|undefined = this.discoveredItems.get(worldId);
            if(knownItem != undefined){
                content.resolveItem(worldId, knownItem);
                continue;
            }
            const waitingContents:Array<ContainerContent> = this.waitingContents.get(worldId) ?? [];
            waitingContents.push(content);
            this.waitingContents.set(worldId, waitingContents);
        }
    }

    /** El botín se guarda en cuanto se ve: si la aplicación fallara después, no habría con qué comprobarlo */
    private registerLootChange():void{
        this.zones.saveCurrentVisit();
        this.changes.registerSessionChange("dungeons", "loot");
    }

    /**
     * @param tabGuids Los GUID's de las pestañas del cofre del gremio
     * @param tabNames Sus nombres, en el mismo orden
     */
    public registerGuildTabs(tabGuids:ReadonlyArray<string>, tabNames:ReadonlyArray<string>):void{
        for(let i = 0; i < tabGuids.length; i++){
            this.guildTabNames.set(tabGuids[i], describeTabName(tabNames[i], i + 1));
        }
    }

    /**
     * Comprueba si lo que ha salido en los cofres está en la última pestaña abierta del gremio
     * @param recordIds Los registros cuyos cofres se comprueban
     */
    public checkLoot(recordIds:Array<string>):LootCheck{
        const selectedRecords:Array<ZoneRecord> = this.findRecords(recordIds);
        const check:LootCheck = this.compareWithGuildTab(selectedRecords);
        if(isEverythingDeposited(check)) this.markAsChecked(selectedRecords);
        return check;
    }

    /**
     * Da por comprobadas unas zonas porque lo decide el usuario, aunque falte algo
     * @param recordIds Los registros de esas zonas
     */
    public acceptLoot(recordIds:Array<string>):void{
        this.markAsChecked(this.findRecords(recordIds));
    }

    private findRecords(recordIds:Array<string>):Array<ZoneRecord>{
        const foundRecords:Array<ZoneRecord> = [];
        for(const record of this.zones.getRecords()){
            if(recordIds.includes(record.id)) foundRecords.push(record);
        }
        return foundRecords;
    }

    /**
     * Da por comprobadas unas zonas, para que no sigan pendientes cuando se vacíe la pestaña
     * @param records Las zonas cuyo botín estaba en el gremio
     */
    private markAsChecked(records:Array<ZoneRecord>):void{
        const checkedAt:number = Date.now();
        for(const record of records){
            if(isLootChecked(record)) continue;
            this.zones.markAsChecked(record.id, checkedAt);
            this.changes.registerSessionChange("dungeons", "loot");
        }
    }

    private compareWithGuildTab(selectedRecords:Array<ZoneRecord>):LootCheck{
        if(this.lastGuildTab == undefined) return compareLoot(selectedRecords, undefined);
        const { name, readAt, content } = this.lastGuildTab;
        const unknownItems:number = content.getUnknownWorldIds().length;
        return compareLoot(selectedRecords, { reading: { name, readAt, unknownItems }, items: content.getItems() });
    }

    /**
     * Si alguien retira un montón de la pestaña, lo que le ocurra después ya no dice nada de ella
     * @param worldId El ID de mundo del objeto retirado
     */
    public removeItem(worldId:number):void{
        if(this.nearbyGuildContent?.hasItem(worldId)) this.nearbyGuildContent = undefined;
    }

    /** Olvida la pestaña del gremio, igual que al abrir la aplicación */
    public reset():void{
        this.changeMap();
        this.lastGuildTab = undefined;
    }
}

function createLootItem({ itemId, quantity, quality, estimatedValue }:DiscoveredItem):LootItem{
    const item:Item = Item.getItem(itemId);
    return {
        itemId,
        uniqueName: item.getUniqueName(),
        name: item.getName(),
        tier: item.getTierLabel(),
        quality: quality || undefined,
        quantity,
        estimatedValue: estimatedValue || undefined,
        imageUrl: item.getRenderUrl(),
    };
}

/** Las pestañas sin renombrar llegan como una etiqueta de traducción, por ejemplo @BUILDINGS_T1_BANK */
function describeTabName(name:string|undefined, position:number):string{
    if(!name || name.startsWith("@")) return `Pestaña ${position}`;
    return name;
}
