import type { BossPlayer, BossRecord } from "../../../../preload/combat.types";
import { Combatant } from "./Combatant";
import { Encounter } from "./Encounter";

/**
 * Clase BossEncounter, el tramo de un boss
 */
export class BossEncounter extends Encounter{
    /** Fecha en la que terminó, en milisegundos desde 1970 */
    private finishedDate:number = 0;
    private durationMs:number = 0;

    public constructor(public readonly id:number, startedAt:number){
        super(startedAt);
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
        for(const combatant of this.getActiveCombatants()){
            players.push(summarizeCombatant(combatant));
        }

        return {
            id: this.id,
            finishedAt: this.finishedDate,
            durationMs: this.durationMs,
            players,
        };
    }
}

function summarizeCombatant(combatant:Combatant):BossPlayer{
    return {
        name: combatant.name,
        damage: combatant.getTotalDamage(),
        dps: combatant.getDps(),
        healing: combatant.getTotalHealing(),
        hps: combatant.getHps(),
        deaths: combatant.deaths.length,
    };
}
