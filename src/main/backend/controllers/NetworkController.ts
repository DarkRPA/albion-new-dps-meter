import type { UpdateStatus } from "../../../preload/combat.types";

const LATEST_RELEASE_API_URL = "https://api.github.com/repos/DarkRPA/albion-new-dps-meter/releases/latest";
const REQUEST_TIMEOUT_MS = 10000;

/** Página en la que el usuario puede descargar la última versión */
export const RELEASE_PAGE_URL = "https://github.com/DarkRPA/albion-new-dps-meter/releases/latest";

/**
 * Clase encargada de las funcionalidades relacionadas con llamadas de red, verificaciones de versiones, subida de datos
 * y demás caracteristicas.
 */
export class NetworkController{
    private readonly currentVersion:string;

    /**
     * @param currentVersion La versión de la aplicación, por ejemplo 4.2.0
     */
    public constructor(currentVersion:string){
        this.currentVersion = currentVersion;
    }

    /**
     * Consulta en GitHub si hay una versión más reciente. No envía ningún dato del usuario
     * @returns El resultado. Sin conexión, la última versión queda como undefined
     */
    public async getUpdateStatus():Promise<UpdateStatus>{
        const latestVersion:string|undefined = await this.fetchLatestVersion();
        return {
            currentVersion: this.currentVersion,
            latestVersion: latestVersion,
            isUpdateAvailable: latestVersion != undefined && this.isNewerThanCurrent(latestVersion),
        };
    }

    private async fetchLatestVersion():Promise<string|undefined>{
        try{
            const response:Response = await fetch(LATEST_RELEASE_API_URL, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
            if(!response.ok) throw new Error(`GitHub ha respondido con el código ${response.status}`);

            const release = await response.json() as { tag_name:string };
            return release.tag_name.replace(/^v/, "");
        }catch(error){
            console.error("No se pudo comprobar la última versión:", error);
            return undefined;
        }
    }

    /**
     * Compara las versiones número a número, pues como texto 4.10.0 sería anterior a 4.9.0
     * @param latestVersion La última versión publicada
     * @returns true si es posterior a la versión de la aplicación
     */
    private isNewerThanCurrent(latestVersion:string):boolean{
        const latestNumbers:Array<string> = latestVersion.split(".");
        const currentNumbers:Array<string> = this.currentVersion.split(".");

        for(let i = 0; i < latestNumbers.length; i++){
            const difference:number = parseInt(latestNumbers[i]) - parseInt(currentNumbers[i] ?? "0");
            if(difference != 0) return difference > 0;
        }
        return false;
    }
}
