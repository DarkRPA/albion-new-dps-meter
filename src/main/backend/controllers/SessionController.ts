import { Muerte } from "../models/damage/Muerte";
import { Spell } from "../models/damage/Spell";
import { Guid } from "../models/entities/Guid";
import { ItemEntity } from "../models/entities/ItemEntity";
import { Player } from "../models/entities/Player";
import { RawPlayer } from "../models/entities/RawPlayer";
import { ProgramTime } from "../models/ProgramTime";
import { ChangeController } from "./ChangeController";
import { EncounterController } from "./EncounterController";
import { EntityController } from "./EntityController";
import { PartyController } from "./PartyController";
import { StatisticController } from "./StatisticController";

/** Quién es un jugador, sin depender del mapa en el que esté */
export interface PlayerIdentity{
    name:string;
    guid:Guid;
}

/** Los cambios en la party después de recibir la lista completa de miembros */
export interface PartyChanges{
    addedPlayers:Array<Player>;
    removedPlayers:Array<Player>;
}

/**
 * Clase SessionController, reúne el estado de la sesión y decide cómo le afecta cada suceso del juego. No conoce ni el
 * formato de los mensajes de Albion ni la interfaz
 */
export class SessionController{
    public readonly party:PartyController = new PartyController();
    public readonly entities:EntityController = new EntityController();
    public readonly statistics:StatisticController = new StatisticController();
    public readonly encounters:EncounterController = new EncounterController();
    public readonly changes:ChangeController = new ChangeController();
    private readonly programTime:ProgramTime = ProgramTime.getInstance();

    /**
     * Coloca al jugador local en un mapa. La sesión empieza la primera vez
     * @param identity El jugador local
     * @param worldId El ID que le asigna Albion en este mapa
     * @param mapId El ID del mapa
     * @param equipmentWorldIds Los ID's de mundo de su equipamiento, 0 en los huecos vacíos
     * @returns El jugador local si es la primera vez que se ve, undefined si ya se conocía
     */
    public enterMap(identity:PlayerIdentity, worldId:number, mapId:string, equipmentWorldIds:Array<number>):Player|undefined{
        if(!this.programTime.programStarted){
            this.programTime.programStarted = true;
            this.programTime.startingTime = performance.now();
        }

        const isFirstMap:boolean = this.party.localPlayer == undefined;
        const localPlayer:Player = this.party.localPlayer ?? this.createLocalPlayer(identity);
        localPlayer.setWorldId(worldId);
        localPlayer.setWorldMap(mapId);

        this.entities.addRawPlayer(localPlayer);
        localPlayer.inventory.updateEquipment(this.convertWorldIdsToItemIds(equipmentWorldIds));
        return isFirstMap ? localPlayer : undefined;
    }

    private createLocalPlayer(identity:PlayerIdentity):Player{
        const localPlayer:Player = new Player(0, "", identity.name, identity.guid);
        localPlayer.isLocalPlayer = true;
        this.party.loadLocalPlayer(localPlayer);
        return localPlayer;
    }

    /**
     * Traduce los ID's de mundo del equipamiento a ID's de objeto. Cada uno conserva su posición, que indica el hueco
     * @param equipmentWorldIds Los ID's de mundo, 0 en los huecos vacíos
     * @returns Los ID's de los objetos, 0 en los huecos vacíos y undefined en los objetos que aún no conocemos
     */
    private convertWorldIdsToItemIds(equipmentWorldIds:Array<number>):Array<number|undefined>{
        const itemIds:Array<number|undefined> = [];
        for(const worldId of equipmentWorldIds){
            const foundItems:Array<ItemEntity> = this.entities.getEquipmentById(worldId);
            itemIds.push(worldId == 0 ? 0 : foundItems[0]?.itemId);
        }
        return itemIds;
    }

    /**
     * Deja en la party exactamente a los miembros indicados
     * @param members Los miembros actuales
     */
    public synchronizeParty(members:Array<PlayerIdentity>):PartyChanges{
        if(!this.party.isInParty){
            this.party.membersInParty = [];
            this.party.isInParty = true;
        }

        const currentGuids:Array<Guid> = [];
        for(const member of members){
            currentGuids.push(member.guid);
        }
        const removedPlayers:Array<Player> = this.party.removeMissingMembers(currentGuids);

        const addedPlayers:Array<Player> = [];
        for(const member of members){
            if(!this.party.isPlayerInParty(member.guid)) addedPlayers.push(this.addPartyMember(member));
        }
        return { addedPlayers, removedPlayers };
    }

    /**
     * Añade un jugador a la party. Si ya se había visto en el mapa, aprovecha sus datos
     * @param identity El jugador
     * @returns El nuevo miembro
     */
    public addPartyMember(identity:PlayerIdentity):Player{
        const player:Player = new Player(0, "", identity.name, identity.guid);
        this.party.addPlayerToParty(player);

        const rawPlayer:RawPlayer|undefined = this.entities.getRawPlayerByName(identity.name)[0];
        if(rawPlayer != undefined) this.party.updatePlayerFromRawData(rawPlayer);
        return player;
    }

    /**
     * Registra a un jugador que aparece cerca del jugador local
     * @param identity El jugador
     * @param worldId El ID que tiene en este mapa
     * @param equipmentIds Los ID's de los objetos que lleva, si se conocen
     */
    public registerCharacter(identity:PlayerIdentity, worldId:number, equipmentIds:Array<number>|undefined):void{
        const rawPlayer:RawPlayer = new RawPlayer(worldId, this.getCurrentMap(), identity.name, identity.guid);
        if(equipmentIds != undefined) rawPlayer.inventory.updateEquipment(equipmentIds);

        this.entities.addRawPlayer(rawPlayer);
        this.party.updatePlayerFromRawData(rawPlayer);
        this.registerAppearanceChange(rawPlayer);
    }

    public registerEquipmentItem(worldId:number, itemId:number):void{
        this.entities.addItemEntity(new ItemEntity(worldId, this.getCurrentMap(), itemId));
    }

    public changeEquipment(worldId:number, equipmentIds:Array<number>):void{
        const rawPlayer:RawPlayer|undefined = this.entities.getRawPlayerById(worldId)[0];
        if(rawPlayer == undefined) return;

        rawPlayer.inventory.updateEquipment(equipmentIds);
        this.registerAppearanceChange(rawPlayer);
    }

    /**
     * Anota que han cambiado el arma o el mapa de un jugador, si es de la party
     * @param rawPlayer El jugador visto en el mapa
     */
    private registerAppearanceChange(rawPlayer:RawPlayer):void{
        const partyMember:Player|undefined = this.party.getPartyMemberFromRawPlayer(rawPlayer);
        if(partyMember != undefined) this.changes.registerPlayerChange(partyMember.getName(), "damage");
    }

    /**
     * Registra un golpe o una curación. Se ignora si la sesión está en pausa o si el causante no es de la party
     * @param causerWorldId El ID de mundo del causante
     * @param healthChange El cambio en la vida de la víctima: negativo si es daño, positivo si es curación
     * @param spellId El ID del hechizo utilizado
     */
    public registerHealthChange(causerWorldId:number, healthChange:number, spellId:number):void{
        if(!this.programTime.programStarted || this.programTime.paused || Number.isNaN(healthChange)) return;

        const causer:Player|undefined = this.findPartyMemberByWorldId(causerWorldId);
        if(causer == undefined) return;

        this.encounters.registerHit(causer, -healthChange, Spell.getSpellFromID(spellId), this.programTime.elapsedTime());
        this.changes.registerPlayerChange(causer.getName(), "damage", "history", "abilities");
    }

    /**
     * Registra la muerte de un miembro de la party, las de otros jugadores se ignoran
     * @param victimWorldId El ID de mundo de la víctima
     * @param attackerWorldId El ID de mundo del causante
     * @param attackerName El nombre del causante
     */
    public registerDeath(victimWorldId:number, attackerWorldId:number, attackerName:string):void{
        const victim:Player|undefined = this.findPartyMemberByWorldId(victimWorldId);
        if(victim == undefined) return;

        this.encounters.registerDeath(victim, new Muerte(attackerWorldId, attackerName));
        this.changes.registerPlayerChange(victim.getName(), "deaths");
    }

    /**
     * Busca al miembro de la party que tiene un ID en el mapa actual y le actualiza el ID si ha cambiado. No basta con el ID
     * guardado en la party: si el miembro está en otro mapa, ese ID puede ser ahora de otro jugador
     * @param worldId El ID del mundo recibido en un evento
     * @returns El miembro de la party o undefined si ese ID no es de ninguno
     */
    private findPartyMemberByWorldId(worldId:number):Player|undefined{
        const rawPlayer:RawPlayer|undefined = this.entities.getRawPlayerById(worldId)[0];
        if(rawPlayer == undefined) return undefined;

        const player:Player|undefined = this.party.getPartyMemberFromRawPlayer(rawPlayer);
        if(player == undefined) return undefined;

        player.setWorldId(worldId);
        // Si actúa cerca del jugador local, está en su mismo mapa
        player.setWorldMap(this.getCurrentMap());
        // Si por temas de albion el equipamiento del jugador no ha llegado se lo reiniciamos desde los datos que hemos recibido en NewCharacter
        if(player.inventory.getEquipment().mainWeapon == undefined) player.inventory = rawPlayer.inventory;
        return player;
    }

    public addFame(fame:number):void{
        this.statistics.addFame(fame);
        this.changes.registerSessionChange("fame");
    }

    public addCrediFame(crediFame:number):void{
        this.statistics.addCrediFame(crediFame);
        this.changes.registerSessionChange("creditFame");
    }

    /**
     * Activa o termina el modo boss
     * @param isActive Si el modo boss debe quedar activo
     */
    public changeBossMode(isActive:boolean):void{
        if(isActive) this.encounters.startBoss(this.programTime.elapsedTime());
        else this.encounters.finishBoss(this.programTime.elapsedTime());
        this.changes.registerSessionChange("bossHistory");
    }

    /**
     * Empieza la sesión de cero. Si había un boss activo, antes lo guarda en el historial, que se conserva
     */
    public restart():void{
        this.encounters.finishBoss(this.programTime.elapsedTime());
        this.encounters.restartSession();
        this.statistics.restart();
        this.programTime.resetTimings();
        this.changes.registerSessionChange("bossHistory");
    }

    private getCurrentMap():string{
        return this.party.localPlayer?.getWorldMap() ?? "";
    }
}
