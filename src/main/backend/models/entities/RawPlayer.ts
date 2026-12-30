/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Inventory } from "../inventory/Inventory";
import { Entity } from "./Entity";
import { Guid } from "./Guid";

/**
 * Clase RawPlayer, es una abstracción de un jugador que no nos interesa en el contexto del programa
 * pero que almacenamos por si en el futuro entra en la party tener su información
 */
export class RawPlayer extends Entity{
    protected name:string = "";
    protected guid:Guid = Guid.PLACEHOLDER_GUID;
    //TODO: Pilares para la incorporación de un lootlogger
    protected lootedItems = [];
    public inventory:Inventory = new Inventory();

    constructor(worldId:number = -1, map:string = "", name:string, guid:Guid){
        super(worldId, map);
        this.name = name;
        this.guid = guid;
    }

    getName(){
        return this.name;
    }

    getGuid(){
        return this.guid;
    }

    setGuid(guid:Guid){
        this.guid = guid;
    }
}
