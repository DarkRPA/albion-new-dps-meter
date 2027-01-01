import type { BossRecord, BossSummary } from "../../../preload/combat.types";
import { ChangeController } from "./ChangeController";
import { BossEncounter, BossTrigger } from "../models/combat/BossEncounter";
import { Combatant } from "../models/combat/Combatant";
import { Encounter } from "../models/combat/Encounter";
import { Muerte } from "../models/damage/Muerte";
import { Spell } from "../models/damage/Spell";
import { Mob } from "../models/entities/Mob";
import { Player } from "../models/entities/Player";

/**
 * Albion puede avisar dos veces de una misma caída, al derribar al jugador y al quedar inconsciente. Los avisos que
 * lleguen en este margen se consideran la misma muerte
 */
const DEATH_GROUPING_TIME_MS = 10000;

/**
 * Tiempo sin golpes entre la party y el boss que se considera un abandono. Un combate puede tener pausas largas, por ejemplo
 * mientras el boss es invulnerable: en la mazmorra simulada llegan a 45 s
 */
const BOSS_INACTIVITY_MS = 60000;

/**
 * Clase encargada de decidir en qué tramo se guarda cada golpe. El daño de un boss se guarda aparte y no suma en la sesión
 */
export class EncounterController{
    private session:Encounter = new Encounter(0);
    private activeBoss:BossEncounter|undefined;
    private finishedBosses:Array<BossEncounter> = [];
    private lastBossId:number = 0;

    /**
     * @param changes Donde se anotan los comienzos y finales de los bosses, para avisar a la interfaz
     */
    public constructor(private readonly changes:ChangeController){}

    /**
     * Suma un golpe en el boss activo o, si no hay ninguno, en la sesión
     * @param player El causante
     * @param amount El daño, o la curación con signo negativo
     * @param spell El hechizo utilizado
     * @param timestamp El momento de la sesión, en milisegundos
     * @param isAgainstBoss Si la víctima es un boss
     */
    public registerHit(player:Player, amount:number, spell:Spell, timestamp:number, isAgainstBoss:boolean):void{
        this.getVisibleEncounter().registerHit(player, amount, spell, timestamp, isAgainstBoss);
    }

    /**
     * Suma un golpe recibido en el boss activo o, si no hay ninguno, en la sesión
     * @param player La víctima
     * @param damage El daño recibido
     * @param spell El hechizo que lo ha causado
     * @param attackerName El nombre del causante, si se conoce
     */
    public registerDamageTaken(player:Player, damage:number, spell:Spell, attackerName:string|undefined):void{
        this.getVisibleCombatant(player).addDamageTaken(damage, spell, attackerName);
    }

    /**
     * Registra una muerte, salvo que sea otro aviso de la última caída. Las muertes en un boss cuentan también en la sesión
     * @param player La víctima
     * @param death La muerte
     * @returns true si se ha registrado, false si era otro aviso de la última caída
     */
    public registerDeath(player:Player, death:Muerte):boolean{
        const sessionDeaths:Array<Muerte> = this.getSessionDeaths(player);
        const lastDeath:Muerte|undefined = sessionDeaths.at(-1);
        if(lastDeath != undefined && death.momento - lastDeath.momento < DEATH_GROUPING_TIME_MS) return false;

        sessionDeaths.push(death);
        this.activeBoss?.getCombatant(player).deaths.push(death);
        return true;
    }

    /**
     * @param player El jugador
     * @returns Lo que ha hecho en el boss activo o, si no hay ninguno, en la sesión
     */
    public getVisibleCombatant(player:Player):Combatant{
        return this.getVisibleEncounter().getCombatant(player);
    }

    /**
     * @returns El boss activo o, si no hay ninguno, la sesión
     */
    public getVisibleEncounter():Encounter{
        return this.activeBoss ?? this.session;
    }

    public getSessionDeaths(player:Player):Array<Muerte>{
        return this.session.getCombatant(player).deaths;
    }

    public isBossActive():boolean{
        return this.activeBoss != undefined;
    }

    /**
     * @returns El nombre del boss activo o undefined si no hay ninguno o no se ha reconocido
     */
    public getActiveBossName():string|undefined{
        return this.activeBoss?.getName();
    }

    /**
     * Empieza a guardar aparte los golpes porque lo pide el usuario. No hace nada si ya había un boss activo
     * @param timestamp El momento de la sesión, en milisegundos
     */
    public startBoss(timestamp:number):void{
        if(this.activeBoss == undefined) this.openBoss(timestamp, BossTrigger.MANUAL);
    }

    /**
     * Termina el boss activo porque lo pide el usuario. Si alguno sigue vivo, sus próximos golpes ya no empiezan otro
     * @param timestamp El momento de la sesión, en milisegundos
     */
    public finishBoss(timestamp:number):void{
        if(this.activeBoss == undefined) return;
        for(const aliveBoss of this.activeBoss.getAliveBosses()){
            aliveBoss.stopTracking();
        }
        this.closeBoss(this.activeBoss, timestamp);
    }

    /**
     * Anota un golpe entre un boss y un miembro de la party. Si no había ningún boss activo, empieza uno
     * @param boss El boss
     * @param timestamp El momento de la sesión, en milisegundos
     */
    public registerBossContact(boss:Mob, timestamp:number):void{
        const activeBoss:BossEncounter = this.activeBoss ?? this.openBoss(timestamp, BossTrigger.AUTOMATIC);
        activeBoss.registerContact(boss, timestamp);
    }

    /**
     * Anota la muerte de un boss. Cuando han caído todos, el combate termina, salvo que lo haya empezado el usuario
     * @param boss El boss
     * @param timestamp El momento de la sesión, en milisegundos
     */
    public registerBossDefeat(boss:Mob, timestamp:number):void{
        boss.stopTracking();
        this.activeBoss?.registerDefeat(boss);
        if(this.isActiveBossAutomatic() && this.activeBoss?.isDefeated()) this.closeBoss(this.activeBoss, timestamp);
    }

    /**
     * Da por abandonado el boss activo, salvo que lo haya empezado el usuario. Termina en su último golpe
     */
    public abandonBoss():void{
        if(this.activeBoss != undefined && this.isActiveBossAutomatic()){
            this.closeBoss(this.activeBoss, this.activeBoss.getLastContact());
        }
    }

    /**
     * Da por abandonado el boss activo si hace demasiado tiempo que nadie pelea con él
     * @param timestamp El momento actual de la sesión, en milisegundos
     */
    public abandonInactiveBoss(timestamp:number):void{
        if(this.activeBoss == undefined) return;
        if(timestamp - this.activeBoss.getLastContact() > BOSS_INACTIVITY_MS) this.abandonBoss();
    }

    private isActiveBossAutomatic():boolean{
        return this.activeBoss?.trigger == BossTrigger.AUTOMATIC;
    }

    private openBoss(timestamp:number, trigger:BossTrigger):BossEncounter{
        const newBoss:BossEncounter = new BossEncounter(this.lastBossId + 1, timestamp, trigger);
        this.activeBoss = newBoss;
        this.changes.registerEncounterChange();
        return newBoss;
    }

    /** Guarda el boss en el historial, salvo que nadie de la party haya hecho nada */
    private closeBoss(finishedBoss:BossEncounter, timestamp:number):void{
        this.activeBoss = undefined;
        this.changes.registerEncounterChange();
        if(!finishedBoss.hasActivity()) return;

        finishedBoss.finish(timestamp);
        this.lastBossId = finishedBoss.id;
        this.finishedBosses.unshift(finishedBoss);
    }

    /**
     * @param bossId El ID de un boss terminado
     * @returns El boss o undefined si no está en el historial
     */
    public findFinishedBoss(bossId:number):BossEncounter|undefined{
        for(const boss of this.finishedBosses){
            if(boss.id == bossId) return boss;
        }
        return undefined;
    }

    /**
     * @returns Cuántos bosses hay en el historial y el daño de la party en todos ellos
     */
    public getBossSummary():BossSummary{
        const summary:BossSummary = { count: this.finishedBosses.length, damage: 0 };
        for(const boss of this.finishedBosses){
            for(const combatant of boss.getParticipants()){
                summary.damage += combatant.getTotalDamage();
            }
        }
        return summary;
    }

    /**
     * @returns Los resúmenes de los bosses terminados, primero el más reciente
     */
    public getBossRecords():Array<BossRecord>{
        const records:Array<BossRecord> = [];
        for(const boss of this.finishedBosses){
            records.push(boss.createRecord());
        }
        return records;
    }

    /**
     * Olvida lo ocurrido en la sesión. El historial de bosses se conserva
     */
    public restartSession():void{
        this.session = new Encounter(0);
    }

    public clearBossHistory():void{
        this.finishedBosses = [];
    }
}
