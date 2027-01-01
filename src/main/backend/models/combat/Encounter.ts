import type { BossPlayer } from "../../../../preload/combat.types";
import { Player } from "../entities/Player";
import { Spell } from "../damage/Spell";
import { Combatant } from "./Combatant";
import { PullList } from "./PullList";

/**
 * Clase Encounter, un tramo de la sesión con lo que ha hecho cada jugador en él. Tanto la sesión como cada boss son un tramo
 */
export class Encounter{
    private readonly combatants:Map<string, Combatant> = new Map();
    /** Los golpes de todo el grupo, para saber cuánto tiempo ha estado peleando alguien */
    private readonly groupPulls:PullList = new PullList();

    /**
     * @param startedAt El momento de la sesión en el que empieza, en milisegundos
     */
    public constructor(public readonly startedAt:number){}

    /**
     * Los datos se guardan por GUID, así que se conservan aunque el jugador salga de la party y vuelva a entrar
     * @param player El jugador
     * @returns Lo que ha hecho en este tramo, vacío si todavía no ha participado
     */
    public getCombatant(player:Player):Combatant{
        const key:string = player.getGuid().toString();
        const knownCombatant:Combatant|undefined = this.combatants.get(key);
        if(knownCombatant != undefined) return knownCombatant;

        const newCombatant:Combatant = new Combatant(player.getName(), this.startedAt);
        this.combatants.set(key, newCombatant);
        return newCombatant;
    }

    /**
     * @param playerName El nombre del jugador
     * @returns Lo que ha hecho en este tramo o undefined si no ha participado
     */
    public findCombatantByName(playerName:string):Combatant|undefined{
        for(const combatant of this.combatants.values()){
            if(combatant.name == playerName) return combatant;
        }
        return undefined;
    }

    /**
     * Suma un golpe o una curación
     * @param player El causante
     * @param amount El daño, o la curación con signo negativo
     * @param spell El hechizo utilizado
     * @param timestamp El momento de la sesión, en milisegundos
     * @param isAgainstBoss Si la víctima es un boss
     */
    public registerHit(player:Player, amount:number, spell:Spell, timestamp:number, isAgainstBoss:boolean):void{
        this.getCombatant(player).addHit(amount, spell, timestamp, isAgainstBoss);
        this.groupPulls.addHit(0, timestamp);
    }

    /**
     * Calcula el DPS sobre el tiempo de combate de todo el grupo. Permite comparar a los jugadores entre sí, pues es el mismo
     * para todos: quien solo pelea unos segundos no sale beneficiado
     * @param combatant Un jugador de este tramo
     */
    public getCombatDps(combatant:Combatant):number{
        return this.divideByGroupTime(combatant.getTotalDamage());
    }

    /**
     * @param combatant Un jugador de este tramo
     * @returns El daño que ha recibido por segundo, sobre el tiempo de combate de todo el grupo
     */
    public getDamageTakenPerSecond(combatant:Combatant):number{
        return this.divideByGroupTime(combatant.getTotalDamageTaken());
    }

    private divideByGroupTime(amount:number):number{
        if(!this.hasActivity()) return 0;
        return amount / this.groupPulls.getActiveSeconds();
    }

    /**
     * @returns true si alguien ha hecho daño o ha curado
     */
    public hasActivity():boolean{
        return this.groupPulls.getPulls().length > 0;
    }

    /**
     * @returns Quienes han hecho o recibido daño, o han curado, de mayor a menor daño hecho
     */
    public getParticipants():Array<Combatant>{
        const participants:Array<Combatant> = [];
        for(const combatant of this.combatants.values()){
            if(combatant.hasParticipated()) participants.push(combatant);
        }
        return participants.sort(compareByDamage);
    }

    /**
     * @returns Los totales de cada participante, de mayor a menor daño hecho
     */
    public summarizeParticipants():Array<BossPlayer>{
        const summaries:Array<BossPlayer> = [];
        for(const combatant of this.getParticipants()){
            summaries.push(this.summarizeCombatant(combatant));
        }
        return summaries;
    }

    private summarizeCombatant(combatant:Combatant):BossPlayer{
        return {
            name: combatant.name,
            damage: combatant.getTotalDamage(),
            bossDamage: combatant.getBossDamage(),
            dps: combatant.getDps(),
            combatDps: this.getCombatDps(combatant),
            healing: combatant.getTotalHealing(),
            hps: combatant.getHps(),
            damageTaken: combatant.getTotalDamageTaken(),
            deaths: combatant.deaths.length,
        };
    }
}

function compareByDamage(firstCombatant:Combatant, secondCombatant:Combatant):number{
    return secondCombatant.getTotalDamage() - firstCombatant.getTotalDamage();
}
