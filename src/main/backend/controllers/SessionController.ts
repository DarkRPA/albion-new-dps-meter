import type { DeathRecapEvent } from "../../../preload/combat.types";
import { HealthChange } from "../models/combat/HealthChange";
import { Muerte } from "../models/damage/Muerte";
import { Spell } from "../models/damage/Spell";
import { Guid } from "../models/entities/Guid";
import { ItemEntity } from "../models/entities/ItemEntity";
import { Mob } from "../models/entities/Mob";
import { Player } from "../models/entities/Player";
import { RawPlayer } from "../models/entities/RawPlayer";
import { ProgramTime, type SavedTiming } from "../models/ProgramTime";
import { Encounter } from "../models/combat/Encounter";
import { ZoneVisit } from "../models/zone/ZoneVisit";
import { app } from "electron";
import { CaptureStatus } from "../capture/CaptureStatus";
import path from "node:path";
import { ChangeController } from "./ChangeController";
import { EncounterController } from "./EncounterController";
import { EntityController } from "./EntityController";
import { LootController } from "./LootController";
import { PartyController } from "./PartyController";
import { RecordStorage } from "./RecordStorage";
import { StatisticController } from "./StatisticController";
import { ZoneController } from "./ZoneController";

/** Carpeta de los registros de las mazmorras, dentro de la de datos de la aplicación */
const RECORDS_FOLDER_NAME = "mazmorras";

/** Cuánto tiempo se puede deshacer un reinicio */
const UNDO_RESTART_MS = 10000;

/** La sesión que había antes de un reinicio */
interface PreviousSession{
    restartedAt:number;
    encounter:Encounter;
    fame:number;
    crediFame:number;
    timing:SavedTiming;
}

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
    public readonly capture:CaptureStatus = new CaptureStatus();
    public readonly party:PartyController = new PartyController();
    public readonly entities:EntityController = new EntityController();
    public readonly statistics:StatisticController = new StatisticController();
    public readonly changes:ChangeController = new ChangeController();
    public readonly encounters:EncounterController = new EncounterController(this.changes);
    public readonly zones:ZoneController = new ZoneController(
        this.changes,
        new RecordStorage(path.join(app.getPath("userData"), RECORDS_FOLDER_NAME)),
    );
    public readonly loot:LootController = new LootController(this.zones, this.changes);
    private readonly programTime:ProgramTime = ProgramTime.getInstance();
    private previousSession:PreviousSession|undefined;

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

        this.encounters.abandonBoss();
        this.entities.changeMap();
        this.loot.changeMap();
        this.zones.enterZone(mapId);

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
            itemIds.push(worldId == 0 ? 0 : this.entities.getEquipmentById(worldId)?.itemId);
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

        const rawPlayer:RawPlayer|undefined = this.entities.getRawPlayerByName(identity.name);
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

    /**
     * Registra una criatura que aparece cerca del jugador local
     * @param worldId El ID que tiene en este mapa
     * @param mobIndex El ID del tipo de criatura
     * @param maxHitPoints Su vida máxima, si se conoce
     */
    public registerMob(worldId:number, mobIndex:number, maxHitPoints:number|undefined):void{
        this.entities.addMob(Mob.create(worldId, this.getCurrentMap(), mobIndex, maxHitPoints));
    }

    public changeEquipment(worldId:number, equipmentIds:Array<number>):void{
        const rawPlayer:RawPlayer|undefined = this.entities.getRawPlayerById(worldId);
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
     * Registra un golpe o una curación. Se ignora si la sesión está en pausa
     * @param change El golpe o la curación
     */
    public registerHealthChange(change:HealthChange):void{
        if(!this.programTime.programStarted || this.programTime.paused || Number.isNaN(change.amount)) return;

        const timestamp:number = this.programTime.elapsedTime();
        this.encounters.abandonInactiveBoss(timestamp);

        const causer:Player|undefined = this.findPartyMemberByWorldId(change.causerWorldId);
        const victim:Player|undefined = this.findPartyMemberByWorldId(change.victimWorldId);
        const victimBoss:Mob|undefined = this.findBossByWorldId(change.victimWorldId);
        const isDamage:boolean = change.amount < 0;

        if(isDamage && causer != undefined && victimBoss != undefined) this.encounters.registerBossContact(victimBoss, timestamp);
        if(isDamage && victim != undefined) this.registerBossAttack(change.causerWorldId, timestamp);
        if(causer != undefined) this.registerPartyHit(causer, change, timestamp, victimBoss != undefined);
        if(victim != undefined) this.registerReceivedChange(victim, change, timestamp);
        this.registerZoneBoss(change, causer, victim);

        const isVictimDead:boolean = isDamage && change.remainingHealth != undefined && change.remainingHealth <= 0;
        if(victimBoss != undefined && isVictimDead) this.encounters.registerBossDefeat(victimBoss, timestamp);
    }

    private registerBossAttack(attackerWorldId:number, timestamp:number):void{
        const attackingBoss:Mob|undefined = this.findBossByWorldId(attackerWorldId);
        if(attackingBoss != undefined) this.encounters.registerBossContact(attackingBoss, timestamp);
    }

    /**
     * Anota en la mazmorra el combate con un boss. No depende de que el usuario haya terminado antes el modo boss
     * @param change El golpe o la curación
     * @param causer El causante, si es de la party
     * @param victim La víctima, si es de la party
     */
    private registerZoneBoss(change:HealthChange, causer:Player|undefined, victim:Player|undefined):void{
        const visit:ZoneVisit|undefined = this.zones.getCurrentVisit();
        if(visit == undefined || change.amount >= 0) return;

        const attackingMob:Mob|undefined = this.findMobByWorldId(change.causerWorldId);
        if(victim != undefined && attackingMob?.isBoss()) visit.registerBossContact(attackingMob);

        const victimMob:Mob|undefined = this.findMobByWorldId(change.victimWorldId);
        if(victimMob == undefined || !victimMob.isBoss()) return;
        if(causer != undefined) visit.registerBossContact(victimMob);

        const isDead:boolean = change.remainingHealth != undefined && change.remainingHealth <= 0;
        if(isDead && visit.registerBossDefeat(victimMob)) this.zones.saveCurrentVisit();
    }

    private findMobByWorldId(worldId:number|undefined):Mob|undefined{
        return worldId == undefined ? undefined : this.entities.getMobById(worldId);
    }

    private registerPartyHit(causer:Player, change:HealthChange, timestamp:number, isAgainstBoss:boolean):void{
        const spell:Spell = Spell.getSpellFromID(change.spellId);
        this.encounters.registerHit(causer, -change.amount, spell, timestamp, isAgainstBoss);

        const visit:ZoneVisit|undefined = this.zones.getCurrentVisit();
        const isAgainstAnyBoss:boolean = this.findMobByWorldId(change.victimWorldId)?.isBoss() ?? false;
        visit?.encounter.registerHit(causer, -change.amount, spell, visit.getElapsedTime(), isAgainstAnyBoss);
        this.zones.registerChange();
        this.changes.registerPlayerChange(causer.getName(), "damage", "history", "abilities");
    }

    /**
     * Registra lo que recibe un miembro de la party. Tanto los golpes como las curaciones sirven para explicar su muerte
     * @param victim Quien lo recibe
     * @param change El golpe o la curación
     * @param timestamp El momento de la sesión, en milisegundos
     */
    private registerReceivedChange(victim:Player, change:HealthChange, timestamp:number):void{
        //Un escudo ha absorbido todo el golpe
        if(change.amount == 0) return;

        const spell:Spell = Spell.getSpellFromID(change.spellId);
        const sourceName:string|undefined = this.findNameByWorldId(change.causerWorldId);
        victim.recentHealth.addChange({
            timestamp,
            sourceName,
            abilityName: spell.getName(),
            amount: change.amount,
            remainingHealth: change.remainingHealth,
        });

        if(change.amount > 0) return;
        this.encounters.registerDamageTaken(victim, -change.amount, spell, sourceName);
        this.zones.getCurrentVisit()?.encounter.getCombatant(victim).addDamageTaken(-change.amount, spell, sourceName);
        this.zones.registerChange();
        this.changes.registerPlayerChange(victim.getName(), "damage", "taken");
    }

    /**
     * @param worldId El ID del mundo de un jugador, sea o no de la party, o de una criatura
     * @returns Su nombre o undefined si no se conoce
     */
    private findNameByWorldId(worldId:number):string|undefined{
        return this.entities.getRawPlayerById(worldId)?.getName() ?? this.entities.getMobById(worldId)?.getName();
    }

    /**
     * Comprueba lo que depende del paso del tiempo y no de un mensaje de Albion. Debe llamarse periódicamente
     */
    public update():void{
        this.encounters.abandonInactiveBoss(this.programTime.elapsedTime());
        this.zones.saveCurrentVisitPeriodically();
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

        const timestamp:number = this.programTime.elapsedTime();
        const recap:Array<DeathRecapEvent> = victim.recentHealth.createRecap(timestamp);
        const death:Muerte = new Muerte(timestamp, attackerWorldId, attackerName, recap);
        this.encounters.registerDeath(victim, death);
        this.zones.getCurrentVisit()?.registerDeath(victim, death);
        this.zones.registerChange();
        this.changes.registerPlayerChange(victim.getName(), "deaths");
    }

    /**
     * Busca al miembro de la party que tiene un ID en el mapa actual y le actualiza el ID si ha cambiado. No basta con el ID
     * guardado en la party: si el miembro está en otro mapa, ese ID puede ser ahora de otro jugador
     * @param worldId El ID del mundo recibido en un evento
     * @returns El miembro de la party o undefined si ese ID no es de ninguno
     */
    private findPartyMemberByWorldId(worldId:number|undefined):Player|undefined{
        if(worldId == undefined) return undefined;
        const rawPlayer:RawPlayer|undefined = this.entities.getRawPlayerById(worldId);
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

    /**
     * @param worldId El ID del mundo recibido en un evento
     * @returns El boss que tiene ese ID o undefined si no es de ninguno o ya no hay que guardar aparte su combate
     */
    private findBossByWorldId(worldId:number|undefined):Mob|undefined{
        if(worldId == undefined) return undefined;
        const mob:Mob|undefined = this.entities.getMobById(worldId);
        return mob?.isTrackableBoss() ? mob : undefined;
    }

    public addFame(fame:number):void{
        this.statistics.addFame(fame);
        this.zones.addFame(fame);
        this.changes.registerSessionChange("fame");
    }

    public addCrediFame(crediFame:number):void{
        this.statistics.addCrediFame(crediFame);
        this.zones.addCrediFame(crediFame);
        this.changes.registerSessionChange("creditFame");
    }

    /**
     * Registra que un jugador ha recogido algo del suelo
     * @param playerName El nombre del jugador, que puede no ser de la party
     * @param sourceName De quién era, si se conoce
     * @param itemId El objeto
     * @param quantity Cuántos ha recogido
     */
    public registerPickup(playerName:string, sourceName:string|undefined, itemId:number, quantity:number):void{
        const isPartyMember:boolean = this.party.getPartyMemberFromName(playerName).length > 0;
        this.loot.registerPickup({ playerName, isPartyMember, sourceName, itemId, quantity });
    }

    /**
     * Activa o termina el modo boss
     * @param isActive Si el modo boss debe quedar activo
     */
    public changeBossMode(isActive:boolean):void{
        if(isActive) this.encounters.startBoss(this.programTime.elapsedTime());
        else this.encounters.finishBoss(this.programTime.elapsedTime());
    }

    /**
     * Empieza la sesión de cero. Si había un boss activo, antes lo guarda en el historial, que se conserva. Durante unos
     * segundos se puede deshacer con {@link undoRestart}
     */
    public restart():void{
        this.encounters.finishBoss(this.programTime.elapsedTime());
        this.previousSession = {
            restartedAt: performance.now(),
            encounter: this.encounters.restartSession(),
            fame: this.statistics.totalFame,
            crediFame: this.statistics.totalCrediFame,
            timing: this.programTime.saveTiming(),
        };
        this.statistics.restart();
        this.party.clearRecentHealth();
        this.programTime.resetTimings();
    }

    /**
     * Recupera la sesión anterior al último reinicio y descarta lo ocurrido después. Con un boss activo no es posible, pues sus
     * tiempos pertenecen al reloj nuevo
     * @returns true si se ha recuperado
     */
    public undoRestart():boolean{
        const previousSession:PreviousSession|undefined = this.previousSession;
        if(previousSession == undefined || this.encounters.isBossActive()) return false;
        if(performance.now() - previousSession.restartedAt > UNDO_RESTART_MS) return false;

        this.previousSession = undefined;
        this.statistics.totalFame = previousSession.fame;
        this.statistics.totalCrediFame = previousSession.crediFame;
        this.party.clearRecentHealth();
        this.programTime.restoreTiming(previousSession.timing);
        this.encounters.restoreSession(previousSession.encounter);
        this.changes.registerSessionChange("time", "fame", "creditFame");
        return true;
    }

    private getCurrentMap():string{
        return this.party.localPlayer?.getWorldMap() ?? "";
    }
}
