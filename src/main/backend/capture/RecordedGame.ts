import { readFileSync } from "node:fs";
import { AlbionSniffer, Events, Operations } from "ao-network-revitalized";
import { NetworkWatcher } from "./NetworkWatcher";

/** Lo que la aplicación necesita de ao-network para recibir los mensajes de Albion */
export type GameMessageSource = Pick<AlbionSniffer, "onEvent" | "onOperationResponse" | "onAnyMessage" | "onError" | "start">;

/** Un mensaje de Albion guardado en un archivo */
export interface RecordedMessage{
    /** Milisegundos desde el principio de la grabación */
    timeMs:number;
    kind:"event"|"response";
    /** El nombre del mensaje en ao-network */
    name:string;
    properties:Record<string, unknown>;
}

interface AnyMessageListener{
    ():void;
}

interface RecordedMessageListener{
    (message:{ properties:Record<string, unknown>, parameters:Map<number, unknown> }):void;
}

/**
 * Lee una grabación creada con scripts/grabarMazmorra.py
 * @param filePath La ruta del archivo, con un mensaje en cada línea
 * @returns Los mensajes, sin la última línea, que contiene los totales que se esperan en las pruebas
 */
export function readRecordedMessages(filePath:string):Array<RecordedMessage>{
    const messages:Array<RecordedMessage> = [];
    for(const line of readFileSync(filePath, "utf8").trim().split("\n")){
        const message = JSON.parse(line);
        if(message.name != undefined) messages.push(message);
    }
    return messages;
}

/**
 * Sustituye a la red por una grabación y la reproduce a velocidad real. Permite ver la aplicación en marcha sin entrar en
 * Albion ni tener permisos de captura
 */
export class RecordedGame{
    private readonly messages:Array<RecordedMessage>;
    private readonly listeners:Map<string, Array<RecordedMessageListener>> = new Map();
    private readonly anyMessageListeners:Array<AnyMessageListener> = [];
    private nextPosition:number = 0;
    private startedAt:number = 0;

    public constructor(filePath:string){
        this.messages = readRecordedMessages(filePath);
    }

    public onEvent(code:number, listener:RecordedMessageListener):void{
        this.addListener(`event-${code}`, listener);
    }

    public onOperationResponse(code:number, listener:RecordedMessageListener):void{
        this.addListener(`response-${code}`, listener);
    }

    public onAnyMessage(listener:AnyMessageListener):void{
        this.anyMessageListeners.push(listener);
    }

    /** Una grabación no produce errores de captura */
    public onError():void{
        return;
    }

    public start():void{
        this.startedAt = performance.now();
        this.playPendingMessages();
    }

    private addListener(key:string, listener:RecordedMessageListener):void{
        const listeners:Array<RecordedMessageListener> = this.listeners.get(key) ?? [];
        listeners.push(listener);
        this.listeners.set(key, listeners);
    }

    /** Lanza los mensajes cuyo momento ya ha llegado y programa el siguiente */
    private playPendingMessages():void{
        const elapsedMs:number = performance.now() - this.startedAt;
        while(this.nextPosition < this.messages.length && this.messages[this.nextPosition].timeMs <= elapsedMs){
            this.playMessage(this.messages[this.nextPosition]);
            this.nextPosition++;
        }

        if(this.nextPosition >= this.messages.length) return;
        setTimeout(this.playPendingMessages.bind(this), this.messages[this.nextPosition].timeMs - elapsedMs);
    }

    private playMessage(message:RecordedMessage):void{
        for(const listener of this.anyMessageListeners){
            listener();
        }
        const codes:Record<string, number> = message.kind == "event" ? Events : Operations;
        for(const listener of this.listeners.get(`${message.kind}-${codes[message.name]}`) ?? []){
            listener({ properties: message.properties, parameters: new Map() });
        }
    }
}

/**
 * Elige de dónde llegan los mensajes de Albion: de la red o, si se indica la variable de entorno ALBION_REPLAY, del archivo
 * que contenga
 */
export function createGameMessageSource():GameMessageSource{
    const recordingPath:string|undefined = process.env["ALBION_REPLAY"];
    if(recordingPath) return new RecordedGame(recordingPath) as unknown as GameMessageSource;

    const sniffer:AlbionSniffer = new AlbionSniffer();
    new NetworkWatcher(sniffer).start();
    return sniffer;
}
