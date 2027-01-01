import { app } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { IConfig, WindowState } from "../models/config/IConfig";

const CONFIG_FILE_NAME = "config.json";
const DEFAULT_CONFIG:Readonly<IConfig> = { checkForUpdates: true };

/**
 * Clase encargada de leer y guardar las preferencias del usuario
 */
export class ConfigController{
    private static instance:ConfigController|undefined;
    private readonly filePath:string;
    private config:IConfig;

    /**
     * @param filePath La ruta del archivo de configuración. Si no existe, se utilizan los valores predeterminados
     */
    public constructor(filePath:string){
        this.filePath = filePath;
        this.config = this.loadConfigFile();
    }

    /**
     * El archivo está en la carpeta de datos de la aplicación, pues la del ejecutable puede no admitir escritura
     * @returns La configuración compartida por toda la aplicación
     */
    public static getInstance():ConfigController{
        if(ConfigController.instance == undefined){
            ConfigController.instance = new ConfigController(path.join(app.getPath("userData"), CONFIG_FILE_NAME));
        }
        return ConfigController.instance;
    }

    public getConfig():IConfig{
        return { ...this.config };
    }

    /**
     * Cambia la configuración y la guarda
     * @param newConfig Las preferencias que cambian, las demás se conservan. Los valores incorrectos se sustituyen por los predeterminados
     * @throws Error si no se puede escribir el archivo
     */
    public updateConfig(newConfig:Partial<IConfig>):void{
        this.config = this.completeConfig({ ...this.config, ...newConfig });
        writeFileSync(this.filePath, JSON.stringify(this.config, null, 2));
    }

    private loadConfigFile():IConfig{
        try{
            return this.completeConfig(JSON.parse(readFileSync(this.filePath, "utf8")));
        }catch(error){
            const isFileMissing:boolean = (error as NodeJS.ErrnoException).code == "ENOENT";
            if(!isFileMissing) console.error("No se pudo leer la configuración, se usa la predeterminada:", error);
            return { ...DEFAULT_CONFIG };
        }
    }

    private completeConfig(savedConfig:Partial<IConfig>|null):IConfig{
        const checkForUpdates:unknown = savedConfig?.checkForUpdates;
        return {
            checkForUpdates: typeof checkForUpdates == "boolean" ? checkForUpdates : DEFAULT_CONFIG.checkForUpdates,
            window: isWindowState(savedConfig?.window) ? savedConfig.window : undefined,
        };
    }
}

function isWindowState(value:unknown):value is WindowState{
    if(typeof value != "object" || value == null) return false;
    const { x, y, width, height, isMaximized } = value as Partial<WindowState>;
    for(const measure of [x, y, width, height]){
        if(!Number.isInteger(measure)) return false;
    }
    return typeof isMaximized == "boolean";
}
