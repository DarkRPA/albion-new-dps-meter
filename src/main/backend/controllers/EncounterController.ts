import type { BossRecord } from "../../../preload/combat.types";
import { BossEncounter } from "../models/combat/BossEncounter";
import { Combatant } from "../models/combat/Combatant";
import { Encounter } from "../models/combat/Encounter";
import { Muerte } from "../models/damage/Muerte";
import { Spell } from "../models/damage/Spell";
import { Player } from "../models/entities/Player";

/**
 * Albion puede avisar dos veces de una misma caída, al derribar al jugador y al quedar inconsciente. Los avisos que
 * lleguen en este margen se consideran la misma muerte
 */
const DEATH_GROUPING_TIME_MS = 10000;

/**
 * Clase encargada de decidir en qué tramo se guarda cada golpe. El daño de un boss se guarda aparte y no suma en la sesión
 */
export class EncounterController{
    private session:Encounter = new Encounter(0);
    private activeBoss:BossEncounter|undefined;
    private finishedBosses:Array<BossEncounter> = [];
    private lastBossId:number = 0;

    /**
     * Suma un golpe en el boss activo o, si no hay ninguno, en la sesión
     * @param player El causante
     * @param amount El daño, o la curación con signo negativo
     * @param spell El hechizo utilizado
     * @param timestamp El momento de la sesión, en milisegundos
     */
    public registerHit(player:Player, amount:number, spell:Spell, timestamp:number):void{
        this.getVisibleCombatant(player).addHit(amount, spell, timestamp);
    }

    /**
     * Registra una muerte, salvo que sea otro aviso de la última caída. Las muertes en un boss cuentan también en la sesión
     * @param player La víctima
     * @param death La muerte
     */
    public registerDeath(player:Player, death:Muerte):void{
        const sessionDeaths:Array<Muerte> = this.getSessionDeaths(player);
        const lastDeath:Muerte|undefined = sessionDeaths.at(-1);
        if(lastDeath != undefined && death.momento - lastDeath.momento < DEATH_GROUPING_TIME_MS) return;

        sessionDeaths.push(death);
        this.activeBoss?.getCombatant(player).deaths.push(death);
    }

    /**
     * @param player El jugador
     * @returns Lo que ha hecho en el boss activo o, si no hay ninguno, en la sesión
     */
    public getVisibleCombatant(player:Player):Combatant{
        const visibleEncounter:Encounter = this.activeBoss ?? this.session;
        return visibleEncounter.getCombatant(player);
    }

    public getSessionDeaths(player:Player):Array<Muerte>{
        return this.session.getCombatant(player).deaths;
    }

    public isBossActive():boolean{
        return this.activeBoss != undefined;
    }

    /**
     * Empieza a guardar aparte los golpes. No hace nada si ya había un boss activo
     * @param timestamp El momento de la sesión, en milisegundos
     */
    public startBoss(timestamp:number):void{
        if(this.activeBoss != undefined) return;
        this.activeBoss = new BossEncounter(this.lastBossId + 1, timestamp);
    }

    /**
     * Termina el boss activo y lo guarda en el historial, salvo que nadie haya hecho nada
     * @param timestamp El momento de la sesión, en milisegundos
     */
    public finishBoss(timestamp:number):void{
        const finishedBoss:BossEncounter|undefined = this.activeBoss;
        if(finishedBoss == undefined) return;

        this.activeBoss = undefined;
        if(finishedBoss.getActiveCombatants().length == 0) return;

        finishedBoss.finish(timestamp);
        this.lastBossId = finishedBoss.id;
        this.finishedBosses.unshift(finishedBoss);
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
