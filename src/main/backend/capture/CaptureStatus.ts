/** Silencio a partir del cual se considera que no llegan datos. Una pantalla de carga puede durar varios segundos */
const MAXIMUM_SILENCE_MS = 20000;

/**
 * Clase CaptureStatus, recuerda cuándo llegó el último mensaje de Albion para que el usuario sepa si la captura funciona
 */
export class CaptureStatus{
    private lastMessageAt:number|undefined;

    public registerMessage():void{
        this.lastMessageAt = performance.now();
    }

    /**
     * @returns true si ha llegado algún mensaje hace poco
     */
    public isReceiving():boolean{
        return this.lastMessageAt != undefined && performance.now() - this.lastMessageAt <= MAXIMUM_SILENCE_MS;
    }

    /** Olvida el último mensaje, igual que al abrir la aplicación */
    public reset():void{
        this.lastMessageAt = undefined;
    }
}
