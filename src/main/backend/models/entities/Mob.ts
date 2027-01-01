import { Localization } from "../Localization";
import MOBS from "../static/mobs.json";
import { Entity } from "./Entity";

/**
 * Lo que Albion suma a la posición de cada criatura en mobs.json para obtener su ID. El dato procede de
 * AlbionOnline-StatisticsAnalysis; si cambia, los bosses aparecerán con otro nombre o dejarán de detectarse
 */
export const MOB_INDEX_OFFSET = 16;
const BOSS_CATEGORY = "boss";

/**
 * Margen entre la vida real de una criatura y la de mobs.json, que varía con el nivel de la zona. Fuera de él, lo más probable
 * es que mobs.json sea de otra versión del juego y se trate de una criatura distinta
 */
const MINIMUM_HIT_POINTS_FACTOR = 0.5;
const MAXIMUM_HIT_POINTS_FACTOR = 3;

/**
 * Clase Mob, una criatura del mapa actual
 */
export class Mob extends Entity{
    private isTrackable:boolean = true;

    private constructor(worldId:number, map:string, private readonly name:string|undefined, private readonly isBossCategory:boolean){
        super(worldId, map);
    }

    /**
     * Crea una criatura a partir de los datos que envía Albion
     * @param worldId El ID que tiene en este mapa
     * @param map El mapa en el que está
     * @param mobIndex El ID del tipo de criatura
     * @param maxHitPoints Su vida máxima, si se conoce
     * @returns La criatura, sin nombre y nunca como boss si no se reconoce su tipo
     */
    public static create(worldId:number, map:string, mobIndex:number, maxHitPoints:number|undefined):Mob{
        const staticMob = MOBS[mobIndex - MOB_INDEX_OFFSET];
        if(staticMob == undefined || !isHitPointsPlausible(maxHitPoints, staticMob.maxHitPoints)){
            return new Mob(worldId, map, undefined, false);
        }

        const name:string = new Localization(staticMob.localizations).getTranslation() ?? staticMob.uniqueName;
        return new Mob(worldId, map, name, staticMob.category == BOSS_CATEGORY);
    }

    public getName():string|undefined{
        return this.name;
    }

    /**
     * @returns true si es un boss, aunque ya no haya que guardar aparte su combate
     */
    public isBoss():boolean{
        return this.isBossCategory;
    }

    /**
     * @returns true si sus golpes deben guardarse aparte
     */
    public isTrackableBoss():boolean{
        return this.isBossCategory && this.isTrackable;
    }

    /** Deja de tratarla como boss, porque ha muerto o porque el usuario no quiere seguir guardando su combate aparte */
    public stopTracking():void{
        this.isTrackable = false;
    }
}

function isHitPointsPlausible(realHitPoints:number|undefined, staticHitPoints:number):boolean{
    if(realHitPoints == undefined) return true;
    const factor:number = realHitPoints / staticHitPoints;
    return factor >= MINIMUM_HIT_POINTS_FACTOR && factor <= MAXIMUM_HIT_POINTS_FACTOR;
}
