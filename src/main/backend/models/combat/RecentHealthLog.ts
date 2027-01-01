import type { DeathRecapEvent } from "../../../../preload/combat.types";

/** Cuánto tiempo antes de una muerte se repasa */
const RECAP_DURATION_MS = 10000;

/** Un golpe o una curación que ha recibido un jugador */
export interface ReceivedHealthChange{
    /** El momento de la sesión, en milisegundos */
    timestamp:number;
    /** Ausente si no se conoce al causante */
    sourceName:string|undefined;
    abilityName:string;
    /** Negativo si es daño, positivo si es curación */
    amount:number;
    remainingHealth:number|undefined;
}

/**
 * Clase RecentHealthLog, recuerda lo último que ha cambiado la vida de un jugador para poder explicar su muerte. Lo más
 * antiguo se olvida, para no acumular memoria
 */
export class RecentHealthLog{
    private changes:Array<ReceivedHealthChange> = [];

    public addChange(change:ReceivedHealthChange):void{
        this.forgetOldChanges(change.timestamp);
        this.changes.push(change);
    }

    /**
     * @param deathTimestamp El momento de la muerte, en milisegundos
     * @returns Lo ocurrido justo antes, de lo más antiguo a lo más reciente
     */
    public createRecap(deathTimestamp:number):Array<DeathRecapEvent>{
        this.forgetOldChanges(deathTimestamp);

        const recap:Array<DeathRecapEvent> = [];
        for(const change of this.changes){
            recap.push({
                beforeDeathMs: deathTimestamp - change.timestamp,
                sourceName: change.sourceName,
                abilityName: change.abilityName,
                amount: change.amount,
                remainingHealth: change.remainingHealth,
            });
        }
        return recap;
    }

    public clear():void{
        this.changes = [];
    }

    private forgetOldChanges(currentTimestamp:number):void{
        const recentChanges:Array<ReceivedHealthChange> = [];
        for(const change of this.changes){
            if(currentTimestamp - change.timestamp <= RECAP_DURATION_MS) recentChanges.push(change);
        }
        this.changes = recentChanges;
    }
}
