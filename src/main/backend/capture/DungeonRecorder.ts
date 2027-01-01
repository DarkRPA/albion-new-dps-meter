import { app } from "electron";
import { Events, Operations } from "ao-network-revitalized";
import { appendFileSync } from "node:fs";
import path from "node:path";
import { convertBigIntToText } from "./FameRecorder";
import type { GameMessageSource } from "./RecordedGame";

const RECORD_FILE_NAME = "mazmorra.jsonl";

/** Los mensajes de los que depende el registro de mazmorras y botín */
const RECORDED_EVENTS:ReadonlyArray<keyof typeof Events> = [
    "NewLootChest", "UpdateLootChest", "LootChestOpened", "AttachItemContainer", "DetachItemContainer",
    "InventoryPutItem", "InventoryDeleteItem", "GuildVaultInfo", "BankVaultInfo", "OtherGrabbedLoot",
    "NewEquipmentItem", "NewSimpleItem", "NewFurnitureItem", "NewJournalItem", "NewKillTrophyItem", "NewLaborerItem",
    "NewSiegeBannerItem", "NewRandomDungeonExit", "UpdateFame", "UpdateReSpecPoints",
];
const RECORDED_RESPONSES:ReadonlyArray<keyof typeof Operations> = ["Join", "ChangeCluster"];

interface RecordableMessage{
    properties:object;
    parameters:ReadonlyMap<number, unknown>;
}

/**
 * Herramienta de diagnóstico para comprobar con el juego real que los mensajes de las mazmorras significan lo que se supone.
 * Solo funciona si se abre la aplicación con la variable de entorno ALBION_RECORD_DUNGEON=1
 */
export class DungeonRecorder{
    /**
     * @param filePath El archivo donde guardar los mensajes
     */
    public constructor(private readonly filePath:string){}

    /**
     * @returns La grabadora o undefined si no se ha pedido
     */
    public static createFromEnvironment():DungeonRecorder|undefined{
        if(process.env["ALBION_RECORD_DUNGEON"] != "1") return undefined;
        return new DungeonRecorder(path.join(app.getPath("userData"), RECORD_FILE_NAME));
    }

    /**
     * Empieza a guardar los mensajes
     * @param source El origen de los mensajes
     */
    public listen(source:GameMessageSource):void{
        for(const name of RECORDED_EVENTS){
            source.onEvent(Events[name] as number, this.record.bind(this, name));
        }
        for(const name of RECORDED_RESPONSES){
            source.onOperationResponse(Operations[name] as number, this.record.bind(this, name));
        }
    }

    /**
     * Añade un mensaje al archivo, en una línea con formato JSON
     * @param name El nombre del mensaje en ao-network
     * @param message El mensaje, con los datos que tienen nombre y con todos los recibidos
     */
    public record(name:string, message:RecordableMessage):void{
        const { properties, parameters } = message;
        const line = { receivedAt: new Date().toISOString(), name, properties, parameters: Object.fromEntries(parameters) };
        appendFileSync(this.filePath, JSON.stringify(line, convertBigIntToText) + "\n");
    }
}
