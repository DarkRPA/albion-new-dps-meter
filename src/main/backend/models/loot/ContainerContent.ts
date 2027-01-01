import type { LootItem } from "../../../../preload/dungeon.types";

const EMPTY_SLOT = 0;

/**
 * Clase ContainerContent, lo que había en un contenedor al abrirlo. Albion envía por separado los huecos y los objetos, y
 * no siempre en el mismo orden
 */
export class ContainerContent{
    /** Los objetos por su ID de mundo, undefined los que aún no se conocen */
    private readonly items:Map<number, LootItem|undefined> = new Map();

    /**
     * @param slotWorldIds Los ID's de mundo de los objetos de cada hueco, 0 en los vacíos
     */
    public constructor(slotWorldIds:ReadonlyArray<number>){
        for(const worldId of slotWorldIds){
            if(worldId != EMPTY_SLOT) this.items.set(worldId, undefined);
        }
    }

    public isEmpty():boolean{
        return this.items.size == 0;
    }

    public hasItem(worldId:number):boolean{
        return this.items.has(worldId);
    }

    /**
     * @returns Los ID's de mundo de los objetos que aún no se conocen
     */
    public getUnknownWorldIds():Array<number>{
        const unknownWorldIds:Array<number> = [];
        for(const [worldId, item] of this.items){
            if(item == undefined) unknownWorldIds.push(worldId);
        }
        return unknownWorldIds;
    }

    /**
     * @returns true si se conocen todos sus objetos
     */
    public isComplete():boolean{
        return this.getUnknownWorldIds().length == 0;
    }

    /**
     * Completa un objeto de este contenedor
     * @param worldId Su ID de mundo
     * @param item Sus datos
     * @returns true si el objeto es de este contenedor
     */
    public resolveItem(worldId:number, item:LootItem):boolean{
        if(!this.items.has(worldId)) return false;
        this.items.set(worldId, item);
        return true;
    }

    /**
     * @returns Los objetos conocidos, sin las bolsas de plata, que no se reparten ni se depositan
     */
    public getItems():Array<LootItem>{
        const knownItems:Array<LootItem> = [];
        for(const item of this.items.values()){
            if(item != undefined && !isSilverBag(item)) knownItems.push(item);
        }
        return knownItems;
    }
}

/** Las bolsas de plata no se reparten ni se depositan */
export function isSilverBag(item:LootItem):boolean{
    return item.uniqueName.includes("_SILVERBAG_");
}
