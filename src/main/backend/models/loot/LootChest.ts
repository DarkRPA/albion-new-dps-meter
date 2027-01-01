import type { ChestRarity, ChestRecord } from "../../../../preload/dungeon.types";
import { ContainerContent } from "./ContainerContent";

/** Lo que contiene el nombre de un cofre según su rareza, por si Albion no la indica. UNCOMMON va antes que COMMON */
const RARITY_MARKS:ReadonlyArray<[string, ChestRarity]> = [
    ["LEGENDARY", "legendary"],
    ["RARE", "rare"],
    ["UNCOMMON", "uncommon"],
    ["COMMON", "common"],
    ["STANDARD", "common"],
];

/**
 * Clase LootChest, un cofre de una zona
 */
export class LootChest{
    private opened:boolean = false;
    private content:ContainerContent|undefined;
    private readAt:number|undefined;

    /**
     * @param number El orden en el que ha aparecido, desde 1
     * @param uniqueName Su nombre interno
     * @param rarity Su rareza. Si no se conoce, se deduce del nombre
     * @param instanceKey Lo que lo identifica entre todas las visitas o undefined si su zona no es una instancia propia
     */
    public constructor(public readonly number:number, private readonly uniqueName:string, private rarity:ChestRarity, private readonly instanceKey:string|undefined){
        if(rarity == "unknown") this.rarity = findRarityInName(uniqueName);
    }

    public isOpened():boolean{
        return this.opened;
    }

    public open():void{
        this.opened = true;
    }

    public setRarity(rarity:ChestRarity):void{
        if(rarity != "unknown") this.rarity = rarity;
    }

    public hasContent():boolean{
        return this.content != undefined;
    }

    /**
     * Guarda lo que hay dentro la primera vez que se ve. Después ya puede faltar lo que alguien haya sacado
     * @param content El contenido
     * @returns true si se ha guardado, false si ya se conocía o está vacío
     */
    public setContent(content:ContainerContent):boolean{
        if(this.content != undefined || content.isEmpty()) return false;
        this.content = content;
        this.readAt = Date.now();
        return true;
    }

    public createRecord():ChestRecord{
        return {
            number: this.number,
            uniqueName: this.uniqueName,
            rarity: this.rarity,
            isOpened: this.opened,
            items: this.content?.getItems(),
            unknownItems: this.content?.getUnknownWorldIds().length ?? 0,
            readAt: this.readAt,
            instanceKey: this.instanceKey,
        };
    }
}

function findRarityInName(uniqueName:string):ChestRarity{
    for(const [mark, rarity] of RARITY_MARKS){
        if(uniqueName.toUpperCase().includes(mark)) return rarity;
    }
    return "unknown";
}
