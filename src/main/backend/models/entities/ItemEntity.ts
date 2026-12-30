import { Entity } from "./Entity";

/**
 * Clase ItemEntity, representa una entidad de tipo Item pues los Items también tienen ID's globales.
 */
export class ItemEntity extends Entity{
    /**
     * El id del item
     */
    itemId:number = 0;

    constructor(worldId:number = 0, map:string = "", itemId:number){
        super(worldId, map);
        this.itemId = itemId;
    }
}
