/* eslint-disable prefer-const */
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Clonable } from "../models/Clonable";
import { ItemEntity } from "../models/entities/ItemEntity";
import { RawPlayer } from "../models/entities/RawPlayer";

/**
 * Clase encargada de gestionar eventos relacionados con entidades
 */
export class EntityController implements Clonable<EntityController>{

    
    public playerEntityList:Array<RawPlayer> = [];
    public equipmentEntityList:Array<ItemEntity> = [];

    clone(): EntityController {
      let e = new EntityController();

      for(let i in this.playerEntityList){
        e.playerEntityList.push(this.playerEntityList[i].clone());
      }

      for(let i in this.equipmentEntityList){
        e.equipmentEntityList.push(this.equipmentEntityList[i].clone());
      }

      return e;
    }

    /**
     * Registra a un jugador que podría entrar en la party en un futuro. Sustituye cualquier registro anterior del mismo
     * jugador o de quien tuviera antes su ID, pues Albion asigna un ID distinto en cada mapa
     * @param player El jugador que ha aparecido
     */
    public addRawPlayer(player:RawPlayer):void{
        const otherPlayers:Array<RawPlayer> = [];
        for(const registeredPlayer of this.playerEntityList){
            if(!this.isSameRawPlayer(registeredPlayer, player)) otherPlayers.push(registeredPlayer);
        }

        otherPlayers.push(player);
        this.playerEntityList = otherPlayers;
    }

    /**
     * Comprueba si dos registros no pueden convivir por tener el mismo ID de mundo o el mismo GUID
     * @param registeredPlayer El jugador ya registrado
     * @param newPlayer El jugador que se va a registrar
     * @returns true si el nuevo registro debe sustituir al anterior
     */
    private isSameRawPlayer(registeredPlayer:RawPlayer, newPlayer:RawPlayer):boolean{
        if(registeredPlayer.isWorldId(newPlayer.getWorldId())) return true;
        return newPlayer.getGuid().isIdentifying() && registeredPlayer.getGuid().equal(newPlayer.getGuid());
    }

    /**
     * Registra un objeto de equipamiento. Si su ID ya estaba en uso, sustituye al objeto anterior
     * @param item El objeto que ha aparecido
     */
    public addItemEntity(item:ItemEntity):void{
        for(let i = 0; i < this.equipmentEntityList.length; i++){
            if(this.equipmentEntityList[i].isWorldId(item.getWorldId())){
                this.equipmentEntityList[i] = item;
                return;
            }
        }

        this.equipmentEntityList.push(item);
    }

    /**
     * Dado un ID itera la lista de usuario no relevantes hasta encontrar con el correcto, si no hay ninguno
     * la lista estará vacia
     * @param id El id del usuario no relevante
     * @returns Una lista con todas las coincidencias, puede estar vacia
     */
    public getRawPlayerById(id:number):Array<RawPlayer>{
        const foundPlayers:Array<RawPlayer> = [];
        for(const rawPlayer of this.playerEntityList){
            if(rawPlayer.isWorldId(id)) foundPlayers.push(rawPlayer);
        }
        return foundPlayers;
    }

    /**
     * Dado un nombre itera la lista de usuario no relevantes hasta encontrar con el correcto, si no hay ninguno
     * la lista estará vacia
     * @param name El nombre del usuario no relevante
     * @returns Una lista con todas las coincidencias, puede estar vacia
     */
    public getRawPlayerByName(name:string):Array<RawPlayer>{
        const foundPlayers:Array<RawPlayer> = [];
        for(const rawPlayer of this.playerEntityList){
            if(rawPlayer.getName() == name) foundPlayers.push(rawPlayer);
        }
        return foundPlayers;
    }

    /**
     * Dado un ID busca el objeto de equipamiento que lo tiene, si no hay ninguno la lista estará vacia
     * @param id El ID del mundo del objeto
     * @returns Una lista con todas las coincidencias, puede estar vacia
     */
    public getEquipmentById(id:number):Array<ItemEntity>{
        const foundItems:Array<ItemEntity> = [];
        for(const item of this.equipmentEntityList){
            if(item.isWorldId(id)) foundItems.push(item);
        }
        return foundItems;
    }

    public reset(){
        this.playerEntityList = [];
        this.equipmentEntityList = [];
    }
}
