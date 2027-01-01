import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ZoneRecord } from "../../../preload/dungeon.types";

const RECORD_EXTENSION = ".json";
const TEMPORARY_EXTENSION = ".tmp";

/**
 * Clase encargada de guardar en disco los registros de las zonas, uno por archivo
 */
export class RecordStorage{
    /**
     * @param folder La carpeta de los registros. Se crea al guardar el primero
     */
    public constructor(private readonly folder:string){}

    /**
     * Guarda un registro y sustituye su versión anterior. Un fallo no interrumpe la sesión, solo se muestra en la consola
     * @param record El registro
     */
    public save(record:ZoneRecord):void{
        const filePath:string = this.getFilePath(record.id);
        try{
            mkdirSync(this.folder, { recursive: true });
            //Se escribe aparte para no dejar el archivo a medias si la aplicación se cierra en ese momento
            writeFileSync(filePath + TEMPORARY_EXTENSION, JSON.stringify(record, null, 2));
            renameSync(filePath + TEMPORARY_EXTENSION, filePath);
        }catch(error){
            console.error("No se pudo guardar el registro de la zona:", error);
        }
    }

    /**
     * Elimina un registro. No hace nada si no está guardado
     * @param recordId El identificador del registro
     * @throws Error si no se puede borrar el archivo
     */
    public remove(recordId:string):void{
        rmSync(this.getFilePath(recordId), { force: true });
    }

    private getFilePath(recordId:string):string{
        return path.join(this.folder, recordId + RECORD_EXTENSION);
    }

    /**
     * @returns Los registros guardados. Los archivos dañados se omiten
     */
    public loadAll():Array<ZoneRecord>{
        const records:Array<ZoneRecord> = [];
        for(const fileName of this.listFileNames()){
            const record:ZoneRecord|undefined = this.load(path.join(this.folder, fileName));
            //Si la aplicación se cerró dentro de la zona, el registro quedó como activo
            if(record != undefined) records.push({ ...record, isActive: false });
        }
        return records;
    }

    private listFileNames():Array<string>{
        try{
            const recordNames:Array<string> = [];
            for(const fileName of readdirSync(this.folder)){
                if(fileName.endsWith(RECORD_EXTENSION)) recordNames.push(fileName);
            }
            return recordNames;
        }catch(error){
            const isFolderMissing:boolean = (error as NodeJS.ErrnoException).code == "ENOENT";
            if(!isFolderMissing) console.error("No se pudieron leer los registros de las zonas:", error);
            return [];
        }
    }

    private load(filePath:string):ZoneRecord|undefined{
        try{
            const record:unknown = JSON.parse(readFileSync(filePath, "utf8"));
            if(isZoneRecord(record)) return record;
            console.error("Se omite un registro con un formato incorrecto:", filePath);
        }catch(error){
            console.error("Se omite un registro dañado:", filePath, error);
        }
        return undefined;
    }
}

function areObjects(values:Array<unknown>):boolean{
    for(const value of values){
        if(typeof value != "object" || value == null) return false;
    }
    return true;
}

function isZoneRecord(value:unknown):value is ZoneRecord{
    if(typeof value != "object" || value == null) return false;
    const { id, startedAt, chests, events, players, pickups = [] } = value as Partial<ZoneRecord>;
    if(typeof id != "string" || typeof startedAt != "number") return false;
    if(!Array.isArray(chests) || !Array.isArray(events) || !Array.isArray(players) || !Array.isArray(pickups)) return false;
    return areObjects([...chests, ...events, ...players, ...pickups]);
}
