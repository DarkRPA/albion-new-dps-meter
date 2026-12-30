import type { PlayerDpsHistory } from "../../../../preload/combat.types";

const INTERVAL_SECONDS = 5;
const INTERVAL_MS = INTERVAL_SECONDS * 1000;

/**
 * Clase DamageTimeline, reparte el daño en intervalos iguales. Sirve para dibujar un combate seguido, como el de un boss, que
 * al repartirlo en pulls quedaría en un único punto
 */
export class DamageTimeline{
    /** El daño de cada intervalo, por su posición desde el comienzo */
    private readonly damageByInterval:Map<number, number> = new Map();

    /**
     * @param startedAt El momento de la sesión en el que empieza el primer intervalo, en milisegundos
     */
    public constructor(private readonly startedAt:number){}

    public addHit(damage:number, timestamp:number):void{
        const interval:number = Math.floor((timestamp - this.startedAt) / INTERVAL_MS);
        this.damageByInterval.set(interval, (this.damageByInterval.get(interval) ?? 0) + damage);
    }

    /**
     * @returns El DPS de cada intervalo con actividad, en momentos de la sesión
     */
    public getPoints():PlayerDpsHistory["points"]{
        const points:PlayerDpsHistory["points"] = [];
        for(const [interval, damage] of this.damageByInterval){
            points.push({ elapsedMs: this.startedAt + interval * INTERVAL_MS, averageDps: damage / INTERVAL_SECONDS });
        }
        return points;
    }
}
