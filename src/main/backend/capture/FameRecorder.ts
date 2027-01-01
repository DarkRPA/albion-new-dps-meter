import { app } from "electron";
import { appendFileSync } from "node:fs";
import path from "node:path";

const RECORD_FILE_NAME = "fama.jsonl";

/**
 * Herramienta de diagnóstico para averiguar por qué la fama no se calcula bien en las mazmorras avalonianas. Guarda todos
 * los datos de cada evento de fama. Solo funciona si se abre la aplicación con la variable de entorno ALBION_RECORD_FAME=1
 */
export class FameRecorder{
    private readonly filePath:string|undefined;

    /**
     * @param filePath El archivo donde guardar los eventos o undefined para no guardar nada
     */
    public constructor(filePath:string|undefined){
        this.filePath = filePath;
    }

    public static createFromEnvironment():FameRecorder{
        if(process.env["ALBION_RECORD_FAME"] != "1") return new FameRecorder(undefined);
        return new FameRecorder(path.join(app.getPath("userData"), RECORD_FILE_NAME));
    }

    /**
     * Añade un evento al archivo, en una línea con formato JSON
     * @param properties Los datos a los que ao-network da nombre
     * @param parameters Todos los datos recibidos, indexados por su número
     */
    public record(properties:object, parameters:ReadonlyMap<number, unknown>):void{
        if(this.filePath == undefined) return;

        const event = { receivedAt: new Date().toISOString(), properties, parameters: Object.fromEntries(parameters) };
        appendFileSync(this.filePath, JSON.stringify(event, convertBigIntToText) + "\n");
    }
}

/** JSON no admite los números de 64 bits */
export function convertBigIntToText(_key:string, value:unknown):unknown{
    return typeof value == "bigint" ? value.toString() : value;
}
