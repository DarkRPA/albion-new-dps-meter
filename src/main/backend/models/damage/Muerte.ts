import type { DeathRecapEvent } from "../../../../preload/combat.types";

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
}
