import type { ZoneKind } from "../../../../preload/dungeon.types";
import ZONES from "../static/zonas.json";

interface StaticZone{
    id:string;
    name:string;
    type:string;
}

/**
 * Lo que contiene el ID de mapa de cada tipo de zona con instancias propias, por ejemplo @RANDOMDUNGEON@guid.
 * El orden importa: MISTSDUNGEON también contiene MISTS
 */
const INSTANCE_MARKS:ReadonlyArray<[string, ZoneKind]> = [
    ["HELLCLUSTER", "hellgate"],
    ["RANDOMDUNGEON", "randomDungeon"],
    ["CORRUPTEDDUNGEON", "corruptedDungeon"],
    ["EXPEDITION", "expedition"],
    ["MISTSDUNGEON", "mistsDungeon"],
    ["MISTS", "mists"],
    ["HELLDUNGEON", "abyssalDepths"],
    ["DRAGONAREA", "dragonArea"],
];
/** Zonas en las que otro mapa del mismo tipo es un piso más y no otra mazmorra */
const KINDS_WITH_FLOORS:ReadonlySet<ZoneKind> = new Set<ZoneKind>(["randomDungeon", "expedition", "abyssalDepths"]);
const INSTANCE_SEPARATOR = "@";
const STATIC_DUNGEON_TYPE = /^DUNGEON_(SAFEAREA|YELLOW|RED|BLACK_\d)$/;
const MISTS_DUNGEON_ID_PREFIX = "DNG-MISTS-";

/**
 * Clase Zone, el tipo de mapa en el que está el jugador local
 */
export class Zone{
    private static readonly staticZones:Map<string, StaticZone> = Zone.indexStaticZones();

    /**
     * @param id El ID del mapa que envía Albion
     * @param kind El tipo de zona
     * @param name Su nombre o undefined si no tiene
     */
    private constructor(public readonly id:string, public readonly kind:ZoneKind, public readonly name:string|undefined){}

    private static indexStaticZones():Map<string, StaticZone>{
        const zonesById:Map<string, StaticZone> = new Map();
        for(const zone of ZONES){
            zonesById.set(zone.id, zone);
        }
        return zonesById;
    }

    /**
     * @param mapId El ID del mapa que envía Albion
     * @returns La zona. Si no se reconoce, se trata como mundo abierto
     */
    public static fromMapId(mapId:string):Zone{
        if(mapId.includes(INSTANCE_SEPARATOR)) return new Zone(mapId, Zone.findInstanceKind(mapId), undefined);

        const staticZone:StaticZone|undefined = Zone.staticZones.get(mapId);
        if(staticZone == undefined) return new Zone(mapId, "openWorld", undefined);

        const isStaticDungeon:boolean = STATIC_DUNGEON_TYPE.test(staticZone.type) && !mapId.startsWith(MISTS_DUNGEON_ID_PREFIX);
        return new Zone(mapId, isStaticDungeon ? "staticDungeon" : "openWorld", staticZone.name);
    }

    private static findInstanceKind(mapId:string):ZoneKind{
        const upperCaseId:string = mapId.toUpperCase();
        for(const [mark, kind] of INSTANCE_MARKS){
            if(upperCaseId.includes(mark)) return kind;
        }
        return "openWorld";
    }

    public isDungeon():boolean{
        return this.kind != "openWorld";
    }

    /**
     * @param nextZone La zona a la que pasa el jugador directamente desde esta
     * @returns true si es otro piso de la misma mazmorra
     */
    public isContinuedBy(nextZone:Zone):boolean{
        return this.kind == nextZone.kind && KINDS_WITH_FLOORS.has(this.kind);
    }

    /**
     * El ID de una instancia no se repite. El de un mapa normal o el de una mazmorra estática es siempre el mismo, así que
     * volver más tarde es otra visita, con otros cofres
     * @returns true si volver al mismo ID significa volver a la misma visita
     */
    public isInstance():boolean{
        return this.isDungeon() && this.id.includes(INSTANCE_SEPARATOR);
    }
}
