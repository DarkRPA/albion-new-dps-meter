/** Lo necesario para continuar una cuenta que se había puesto a cero */
export interface SavedTiming{
    startingTime:number;
    totalTimePaused:number;
}

export class ProgramTime{
    private static instance:ProgramTime;

    public programStarted:boolean = false;
    public startingTime:number = -1;
    public paused:boolean = false;
    public pausedAt:number = 0;
    public unpausedAt:number = 0;
    public totalTimePaused:number = 0;

    static {
        this.instance = new ProgramTime();
    }

    static getInstance():ProgramTime{
        return this.instance;
    }

    /**
     * Detiene el tiempo de sesión. No hace nada si ya estaba en pausa
     */
    pause():void{
        if(this.paused) return;
        this.pausedAt = performance.now();
        this.paused = true;
    }

    /**
     * Reanuda el tiempo de sesión. No hace nada si no estaba en pausa
     */
    unpause():void{
        if(!this.paused) return;
        this.unpausedAt = performance.now();
        this.totalTimePaused += this.unpausedAt - this.pausedAt;
        this.paused = false;
    }

    /**
     * Tiempo de sesión sin contar las pausas
     * @returns Los milisegundos transcurridos, 0 si la sesión no ha empezado
     */
    elapsedTime():number{
        if(!this.programStarted) return 0;
        const now = this.paused ? this.pausedAt : performance.now();
        return (now - this.startingTime) - this.totalTimePaused;
    }

    /**
     * @returns La cuenta en curso, sin una pausa a medias
     */
    saveTiming():SavedTiming{
        this.unpause();
        return { startingTime: this.startingTime, totalTimePaused: this.totalTimePaused };
    }

    /**
     * Continúa una cuenta anterior. Las pausas posteriores a guardarla tampoco cuentan
     * @param savedTiming La cuenta anterior
     */
    restoreTiming({ startingTime, totalTimePaused }:SavedTiming):void{
        this.startingTime = startingTime;
        this.totalTimePaused += totalTimePaused;
    }

    /**
     * Empieza a contar de cero y deja el tiempo en marcha
     */
    resetTimings():void{
        this.startingTime = performance.now();
        this.totalTimePaused = 0;
        this.pausedAt = 0;
        this.unpausedAt = 0;
        this.paused = false;
    }
}