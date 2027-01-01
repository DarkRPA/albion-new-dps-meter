/**
 * Segundos sin actividad que separan un pull del siguiente. También es lo mínimo que dura un pull, pues dos golpes casi
 * simultáneos darían un DPS disparatado
 */
export const PULL_SECONDS = 4;
const MILLISECONDS_PER_SECOND = 1000;

/**
 * Clase Pull, un rato de combate seguido. Permite calcular un DPS realista, que no cuenta el tiempo entre una pelea y otra
 */
export class Pull{
    private damage:number = 0;
    private lastHitAt:number;

    /**
     * @param startedAt El momento de la sesión del primer golpe, en milisegundos
     */
    public constructor(public readonly startedAt:number){
        this.lastHitAt = startedAt;
    }

    public isActiveAt(timestamp:number):boolean{
        return (timestamp - this.lastHitAt) / MILLISECONDS_PER_SECOND <= PULL_SECONDS;
    }

    public addHit(damage:number, timestamp:number):void{
        this.damage += damage;
        this.lastHitAt = timestamp;
    }

    public getActiveSeconds():number{
        return Math.max((this.lastHitAt - this.startedAt) / MILLISECONDS_PER_SECOND, PULL_SECONDS);
    }

    public getDps():number{
        return this.damage / this.getActiveSeconds();
    }
}

/**
 * Clase PullList, reparte los golpes en pulls. Solo guarda los totales de cada uno, no los golpes
 */
export class PullList{
    private readonly pulls:Array<Pull> = [];
    /** Los segundos de los pulls terminados, para no volver a sumarlos todos en cada consulta */
    private finishedSeconds:number = 0;

    /**
     * Suma un golpe al pull en curso o empieza uno nuevo si ha pasado demasiado tiempo
     * @param damage El daño del golpe, 0 si es una curación, que también cuenta como actividad
     * @param timestamp El momento de la sesión, en milisegundos
     */
    public addHit(damage:number, timestamp:number):void{
        let currentPull:Pull|undefined = this.pulls.at(-1);
        if(currentPull == undefined || !currentPull.isActiveAt(timestamp)){
            this.finishedSeconds += currentPull?.getActiveSeconds() ?? 0;
            currentPull = new Pull(timestamp);
            this.pulls.push(currentPull);
        }
        currentPull.addHit(damage, timestamp);
    }

    public getPulls():ReadonlyArray<Pull>{
        return this.pulls;
    }

    /**
     * @returns Los segundos en combate, sin contar el tiempo entre pulls
     */
    public getActiveSeconds():number{
        return this.finishedSeconds + (this.pulls.at(-1)?.getActiveSeconds() ?? 0);
    }
}
