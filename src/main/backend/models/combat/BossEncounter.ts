import type { BossPlayer, BossRecord, BossResult } from "../../../../preload/combat.types";
import { Mob } from "../entities/Mob";
import { Combatant } from "./Combatant";
import { Encounter } from "./Encounter";

/** Quién ha empezado a guardar el boss aparte: el usuario con el botón o la aplicación al reconocerlo */
export enum BossTrigger{
    MANUAL, AUTOMATIC
}

/**
 * Clase BossEncounter, el tramo de un boss
 */
export class BossEncounter extends Encounter{
    private readonly aliveBosses:Set<Mob> = new Set();
    private readonly bossNames:Set<string> = new Set();
    private lastContactAt:number;
    /** Fecha en la que terminó, en milisegundos desde 1970 */
    private finishedDate:number = 0;
    private durationMs:number = 0;

    public constructor(public readonly id:number, startedAt:number, public readonly trigger:BossTrigger){
        super(startedAt);
        this.lastContactAt = startedAt;
    }

    /**
     * Anota un golpe entre un boss y un miembro de la party
     * @param boss El boss
     * @param timestamp El momento de la sesión, en milisegundos
     */
    public registerContact(boss:Mob, timestamp:number):void{
        this.aliveBosses.add(boss);
        const bossName:string|undefined = boss.getName();
        if(bossName != undefined) this.bossNames.add(bossName);
        this.lastContactAt = timestamp;
    }

    public registerDefeat(boss:Mob):void{
        this.aliveBosses.delete(boss);
    }

    /**
     * @returns true si se ha reconocido algún boss y todos han caído
     */
    public isDefeated():boolean{
        return this.bossNames.size > 0 && this.aliveBosses.size == 0;
    }

    public getLastContact():number{
        return this.lastContactAt;
    }

    public getAliveBosses():ReadonlySet<Mob>{
        return this.aliveBosses;
    }

    /**
     * @returns El nombre del boss, o los de todos si son varios. Undefined si no se ha reconocido ninguno
     */
    public getName():string|undefined{
        if(this.bossNames.size == 0) return undefined;
        return [...this.bossNames].join(", ");
    }

    /**
     * @param finishedAt El momento de la sesión en el que termina, en milisegundos
     */
    public finish(finishedAt:number):void{
        this.finishedDate = Date.now();
        this.durationMs = finishedAt - this.startedAt;
    }

    public createRecord():BossRecord{
        const players:Array<BossPlayer> = [];
        for(const combatant of this.getParticipants()){
            players.push(this.summarizeCombatant(combatant));
        }

        return {
            id: this.id,
            name: this.getName(),
            result: this.getResult(),
            finishedAt: this.finishedDate,
            durationMs: this.durationMs,
            players,
        };
    }

    private getResult():BossResult{
        if(this.bossNames.size == 0) return "unknown";
        return this.isDefeated() ? "defeated" : "unfinished";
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
