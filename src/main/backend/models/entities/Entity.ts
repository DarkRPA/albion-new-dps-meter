/**
 * Clase Abstracta Entity, representa una entidad cualquiera en el juego, ya sea un mob, un player, un item... etc
 */
export abstract class Entity{
    protected worldId:number = -1;
    //El mapa en el que se encontró esta entidad.
    protected map:string = "";
    //Es posible que la entidad no este en el mundo, por ejemplo, un usuario de la party que no está en el mapa, en ese
    //caso tanto el worldId como el mapa serán nulos
    public entityFound:boolean = false;

    constructor(worldId:number = -1, map:string = ""){
        this.worldId = worldId;
        this.map = map;
    }

    isWorldId(id:number):boolean{
        return this.worldId == id;
    }

    getWorldId():number{
        return this.worldId;
    }

    getWorldMap():string{
        return this.map;
    }

    setWorldId(id:number):void{
        this.worldId = id;
    }

    setWorldMap(map:string):void{
        this.map = map;
    }
}