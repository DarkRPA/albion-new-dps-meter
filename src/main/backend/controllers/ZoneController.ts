import { randomUUID } from "node:crypto";
import type { ZoneRecord } from "../../../preload/dungeon.types";
import { Zone } from "../models/zone/Zone";
import { ZoneVisit } from "../models/zone/ZoneVisit";
import { ChangeController } from "./ChangeController";
import { RecordStorage } from "./RecordStorage";

/** Cada cuánto se guarda la zona actual, para no perderla entera si la aplicación falla */
const AUTOSAVE_INTERVAL_MS = 30000;

/**
 * Clase encargada de saber en qué mazmorra está el jugador local y de conservar el registro de todas las anteriores. El mundo
 * abierto también tiene visitas, pero solo se conservan si se ha abierto algún cofre
 */
export class ZoneController{
    private currentVisit:ZoneVisit|undefined;
    /** Las visitas desde que se abrió la aplicación, a las que se puede volver */
    private visits:Array<ZoneVisit> = [];
    private storedRecords:Array<ZoneRecord>;
    private lastSavedAt:number = 0;

    /**
     * @param changes Donde se anotan los cambios, para avisar a la interfaz
     * @param storage Donde se guardan los registros
     */
    public constructor(private readonly changes:ChangeController, private readonly storage:RecordStorage){
        this.storedRecords = storage.loadAll();
    }

    /**
     * @returns La visita a la zona en la que está el jugador local o undefined si aún no ha entrado en ninguna
     */
    public getCurrentVisit():ZoneVisit|undefined{
        return this.currentVisit;
    }

    /**
     * @returns true si la zona actual aparece entre los registros, así que su tiempo sigue avanzando en la lista
     */
    public isCurrentVisitRecorded():boolean{
        return this.currentVisit != undefined && isWorthKeeping(this.currentVisit);
    }

    /**
     * Coloca al jugador local en una zona y termina la visita anterior, salvo que sea la misma
     * @param mapId El ID del mapa que envía Albion
     */
    public enterZone(mapId:string):void{
        const zone:Zone = Zone.fromMapId(mapId);
        const previousVisit:ZoneVisit|undefined = this.currentVisit;
        const nextVisit:ZoneVisit = this.findVisitToContinue(zone) ?? this.createVisit(zone);

        if(previousVisit != nextVisit) previousVisit?.leave();
        else previousVisit.abandonBosses();
        if(previousVisit != undefined) this.save(previousVisit);
        if(previousVisit != nextVisit) this.forgetVisitWithoutRecord(previousVisit);

        nextVisit.enter(zone);
        this.currentVisit = nextVisit;
        this.saveCurrentVisit();
        this.changes.registerSessionChange("dungeons", "loot");
    }

    /**
     * @param zone La zona en la que entra el jugador local
     * @returns La visita de la que forma parte o undefined si es una nueva
     */
    private findVisitToContinue(zone:Zone):ZoneVisit|undefined{
        const currentVisit:ZoneVisit|undefined = this.currentVisit;
        //Reconectarse en la misma zona no es salir de ella
        if(currentVisit?.getZone().id == zone.id) return currentVisit;

        if(zone.isInstance()){
            for(const visit of this.visits){
                if(visit.hasVisited(zone)) return visit;
            }
        }
        return currentVisit?.getZone().isContinuedBy(zone) ? currentVisit : undefined;
    }

    private createVisit(zone:Zone):ZoneVisit{
        const visit:ZoneVisit = new ZoneVisit(randomUUID(), zone);
        this.visits.push(visit);
        return visit;
    }

    /**
     * A un mapa abierto no se puede volver, así que sin botín ya no sirve. Conservarlo acumularía memoria en cada viaje
     * @param finishedVisit La visita que acaba de terminar, si la hay
     */
    private forgetVisitWithoutRecord(finishedVisit:ZoneVisit|undefined):void{
        if(finishedVisit == undefined || isWorthKeeping(finishedVisit)) return;
        this.visits.splice(this.visits.indexOf(finishedVisit), 1);
    }

    public addFame(fame:number):void{
        this.currentVisit?.addFame(fame);
        this.registerChange();
    }

    public addCrediFame(crediFame:number):void{
        this.currentVisit?.addCrediFame(crediFame);
        this.registerChange();
    }

    /** Anota que han cambiado los datos de la zona actual */
    public registerChange():void{
        this.changes.registerSessionChange("dungeons");
    }

    /** Guarda en disco la visita actual. Hace falta al cerrar la aplicación y cuando ocurre algo que no se debe perder */
    public saveCurrentVisit():void{
        if(this.currentVisit == undefined) return;
        this.save(this.currentVisit);
        this.lastSavedAt = performance.now();
    }

    /** Guarda la visita actual si hace tiempo que no se guarda. Debe llamarse con frecuencia */
    public saveCurrentVisitPeriodically():void{
        if(performance.now() - this.lastSavedAt >= AUTOSAVE_INTERVAL_MS) this.saveCurrentVisit();
    }

    private save(visit:ZoneVisit):void{
        if(isWorthKeeping(visit)) this.storage.save(visit.createRecord());
    }

    /**
     * @returns Todos los registros, también los de sesiones anteriores, primero el más reciente
     */
    public getRecords():Array<ZoneRecord>{
        const records:Array<ZoneRecord> = [...this.storedRecords];
        for(const visit of this.visits){
            if(isWorthKeeping(visit)) records.push(visit.createRecord());
        }
        return records.sort(compareByStart);
    }

    /**
     * Anota y guarda que el botín de una zona estaba en el cofre del gremio
     * @param recordId El identificador del registro
     * @param checkedAt La fecha de la comprobación, en milisegundos desde 1970
     */
    public markAsChecked(recordId:string, checkedAt:number):void{
        for(const visit of this.visits){
            if(visit.id != recordId) continue;
            visit.markAsChecked(checkedAt);
            this.save(visit);
        }
        for(const record of this.storedRecords){
            if(record.id != recordId) continue;
            record.checkedAt = checkedAt;
            this.storage.save(record);
        }
    }

    /**
     * @param recordId El identificador del registro
     * @returns El registro o undefined si no existe
     */
    public findRecord(recordId:string):ZoneRecord|undefined{
        for(const record of this.getRecords()){
            if(record.id == recordId) return record;
        }
        return undefined;
    }

    /**
     * Elimina un registro, también del disco. El de la zona actual no se puede eliminar, pues sigue cambiando
     * @param recordId El identificador del registro
     * @returns true si se ha eliminado
     * @throws Error si no se puede borrar su archivo
     */
    public removeRecord(recordId:string):boolean{
        if(this.currentVisit?.id == recordId || this.findRecord(recordId) == undefined) return false;
        this.storage.remove(recordId);

        const remainingVisits:Array<ZoneVisit> = [];
        for(const visit of this.visits){
            if(visit.id != recordId) remainingVisits.push(visit);
        }
        const remainingRecords:Array<ZoneRecord> = [];
        for(const record of this.storedRecords){
            if(record.id != recordId) remainingRecords.push(record);
        }
        this.visits = remainingVisits;
        this.storedRecords = remainingRecords;
        this.changes.registerSessionChange("dungeons", "loot");
        return true;
    }

    /** Olvida todas las visitas y vuelve a leer las guardadas, igual que al abrir la aplicación */
    public reload():void{
        this.currentVisit = undefined;
        this.visits = [];
        this.storedRecords = this.storage.loadAll();
    }
}

function isWorthKeeping(visit:ZoneVisit):boolean{
    return visit.isDungeon() || visit.hasLoot();
}

function compareByStart(firstRecord:ZoneRecord, secondRecord:ZoneRecord):number{
    return secondRecord.startedAt - firstRecord.startedAt;
}
