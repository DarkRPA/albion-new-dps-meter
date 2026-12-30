/* eslint-disable prefer-const */
import { Clonable } from "../models/Clonable";
import { Guid } from "../models/entities/Guid";
import { Player } from "../models/entities/Player";
import { RawPlayer } from "../models/entities/RawPlayer";
import { ENTITY_CONTROLLER } from "./MainController";

/**
 * Controlador encargado de gestionar todo lo relacionado con la party
 */
export class PartyController implements Clonable<PartyController>{
    public localPlayer:Player|undefined;
    /**
     * Indica si el usuario local está en una party o no
     */
    isInParty:boolean = false;
    /**
     * Array de miembros de la party
     */
    membersInParty:Array<Player> = [];

    clone(): PartyController {
      let p = new PartyController();
      if(this.localPlayer){
        p.localPlayer = this.localPlayer.clone();
      }
      p.isInParty = this.isInParty;
      for(let i in this.membersInParty){
        p.membersInParty.push(this.membersInParty[i].clone());
      }

      return p;
    }

    /**
     * Comprueba si un player está en la party actualmente
     * @param guid El {@link Guid} del jugador que vamos a buscar en la party
     * @returns true o false dependiendo de si está o no
     */
    public isPlayerInParty(guid:Guid):boolean{
        for(let i = 0; i < this.membersInParty.length; i++){
            if(this.membersInParty[i].getGuid().equal(guid)){
                return true;
            }
        }
        return false;
    }

    /**
     * Actualiza la informacion de un player con el RawPlayer que recibimos por Albion Online, utilizado para actualizar la información
     * del player en la party directamente
     * @param rawPlayer Un objeto RAW de un player
     * @returns 
     */
    public updatePlayerFromRawData(rawPlayer:RawPlayer):void{
        const player:Player|undefined = this.getPartyMemberFromRawPlayer(rawPlayer);
        if(player == undefined) return;

        //Actualizamos sus datos
        player.setWorldMap(rawPlayer.getWorldMap());
        player.setWorldId(rawPlayer.getWorldId());
        player.inventory.setEquipment(rawPlayer.inventory.getEquipment());
    }

    /**
     * Busca al miembro de la party que corresponde a un jugador del mapa. El GUID es lo más fiable, pues el nombre puede
     * llegar cambiado en algunos mapas y el ID cambia en cada uno
     * @param rawPlayer El jugador visto en el mapa
     * @returns El miembro de la party o undefined si no está en ella
     */
    public getPartyMemberFromRawPlayer(rawPlayer:RawPlayer):Player|undefined{
        return this.getPlayerFromGuid(rawPlayer.getGuid()) ?? this.getPartyMemberFromName(rawPlayer.getName())[0];
    }

    /**
     * Metodo encargado de buscar al player proporcionado en los miembros de la party del jugador local
     * @param guid El {@link Guid} del player
     * @returns Un objeto de tipo {@link Player} si está en la party o undefined si no
     */
    public getPlayerFromGuid(guid:Guid):Player|undefined{
        if(this.localPlayer)
            if(this.localPlayer.getGuid().equal(guid)) return this.localPlayer;
        for(let i = 0; i < this.membersInParty.length; i++){
            if(this.membersInParty[i].getGuid().equal(guid)){
                return this.membersInParty[i];
            }
        }
        return undefined;
    }

    /**
     * Reúne al jugador local y a los miembros de la party. Albion incluye al jugador local entre los miembros, pero sus
     * daños solo se guardan en {@link localPlayer}
     * @returns Los jugadores, sin repetir al jugador local
     */
    public getAllPlayers():Array<Player>{
        if(this.localPlayer == undefined) return [...this.membersInParty];

        const players:Array<Player> = [this.localPlayer];
        for(const member of this.membersInParty){
            if(!member.getGuid().equal(this.localPlayer.getGuid())) players.push(member);
        }
        return players;
    }

    /**
     * Método encargado de reiniciar el PartyController en caso de que el jugador local se salga de la party
     */
    public localPlayerLeftParty():void{
        this.isInParty = false;
        this.membersInParty = [];
    }

    /**
     * Añade un jugador a la lista de la party
     * @param player El player a añadir
     * @returns void
     */
    public addPlayerToParty(player:Player):void{
        if(this.isPlayerInParty(player.getGuid())){
            return;
        }

        this.membersInParty.push(player);
    }

    /**
     * 
     * @param player El jugador a eliminar
     * @returns boolean Intenta borrar el jugador de la party, si no está o se borra, devuelve true, si ocurre cualquier otra cosa, false
     */
    public removePlayerFromParty(player:Player):boolean{
        if(!this.isPlayerInParty(player.getGuid())) return true;

        for(let i = 0; i < this.membersInParty.length; i++){
            if(this.membersInParty[i].getGuid().equal(player.getGuid())){
                this.membersInParty.splice(i, 1);
                return true;
            }
        }

        return false;
    }

    /**
     * Comprueba si un miembro de la party se ha visto en el mapa en el que está el jugador local
     * @param player El miembro de la party
     * @returns true si están en el mismo mapa
     */
    public isInLocalPlayerMap(player:Player):boolean{
        if(this.localPlayer == undefined) return false;
        return player.getWorldMap() == this.localPlayer.getWorldMap();
    }

    /**
     * Retira de la party a los miembros que no estén en la lista proporcionada
     * @param currentGuids Los {@link Guid} de los miembros actuales
     * @returns Los jugadores retirados
     */
    public removeMissingMembers(currentGuids:Array<Guid>):Array<Player>{
        const remainingMembers:Array<Player> = [];
        const removedMembers:Array<Player> = [];

        for(const member of this.membersInParty){
            if(this.isGuidInList(member.getGuid(), currentGuids)) remainingMembers.push(member);
            else removedMembers.push(member);
        }

        this.membersInParty = remainingMembers;
        return removedMembers;
    }

    private isGuidInList(searchedGuid:Guid, guids:Array<Guid>):boolean{
        for(const guid of guids){
            if(guid.equal(searchedGuid)) return true;
        }
        return false;
    }

    /**
     * Busca un usuario por su nombre
     * @param name El nombre del usuario
     * @returns Un array de longitud 1 con el usuario que tenga ese nombre o longitud 0 si no encontró nada
     */
    public getPartyMemberFromName(name:string):Array<Player>{
        if(this.localPlayer)
            if(this.localPlayer?.getName() == name) return [this.localPlayer];

        const foundMembers:Array<Player> = [];
        for(const member of this.membersInParty){
            if(member.getName() == name) foundMembers.push(member);
        }
        return foundMembers;
    }

    /**
     * Metodo encargado de reiniciar el daño de todos los miembros de la party
     */
    public restartDamage():void{
        if(this.localPlayer)
            this.localPlayer?.restartDmg();

        for(let i = 0; i < this.membersInParty.length; i++){
            this.membersInParty[i].restartDmg();
        }
    }

    /**
     * Metodo encargado de recuperar los daños guardados. Quien no estuviera entonces en la party conserva los suyos
     * @param savedPartyController La party guardada. Sus shards pasan a esta, por lo que no debe reutilizarse
     */
    public restoreDamageFrom(savedPartyController:PartyController):void{
        for(const player of this.getAllPlayers()){
            const savedPlayer:Player|undefined = savedPartyController.getPlayerFromGuid(player.getGuid());
            if(savedPlayer != undefined) player.restoreDamageFrom(savedPlayer);
        }
    }

    /**
     * Metodo encargado de borrar todo lo registrado de los miembros de la party, tanto daños como muertes
     */
    public restartCombatHistory():void{
        this.restartDamage();
        this.localPlayer?.restartDeaths();

        for(const member of this.membersInParty){
            member.restartDeaths();
        }
    }

    /**
     * Metodo encargada de forzar un recheck de los inventarios de los members de la party pues puede ocurrir que por X o por Y se desfase
     */
    public forceRecheckPartyInventory():void{
        for(let i = 0; i < this.membersInParty.length; i++){
            const player = this.membersInParty[i];
            if(player.inventory.getEquipment().mainWeapon == undefined){
                const rawPlayer:Array<RawPlayer> = ENTITY_CONTROLLER.getRawPlayerByName(player.getName());
                if(rawPlayer.length == 0) continue;
                player.inventory = rawPlayer[0].inventory;
            }
        }
    }

    /**
     * Actualiza el usuario local
     * @param player El usuario local
     */
    public loadLocalPlayer(player:Player):void{
        this.localPlayer = player;
    }
}
