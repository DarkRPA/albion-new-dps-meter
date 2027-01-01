import type { DeathRecapEvent } from "../../../../preload/combat.types";

/**
 * Albion puede avisar dos veces de una misma caída, al derribar al jugador y al quedar inconsciente. Los avisos que
 * lleguen en este margen se consideran la misma muerte
 */
const DEATH_GROUPING_TIME_MS = 10000;

/**
 * Clase Muerte, la caída de un miembro de la party
 */
export class Muerte{
    /**
     * @param momento El momento de la sesión, en milisegundos
     * @param causante El ID del mundo del causante
     * @param nombre El nombre del causante
     * @param repaso Los golpes y las curaciones anteriores a la muerte
     */
    public constructor(
        public readonly momento:number,
        public readonly causante:number,
        public readonly nombre:string,
        public readonly repaso:Array<DeathRecapEvent>,
    ){}

    /**
     * @param previousDeath La muerte anterior del mismo jugador, si la hubo
     * @returns true si es otro aviso de esa misma caída
     */
    public isSameFallAs(previousDeath:Muerte|undefined):boolean{
        return previousDeath != undefined && this.momento - previousDeath.momento < DEATH_GROUPING_TIME_MS;
    }
}
