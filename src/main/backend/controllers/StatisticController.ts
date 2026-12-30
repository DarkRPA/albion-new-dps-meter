import { Clonable } from "../models/Clonable";
import { ProgramTime } from "../models/ProgramTime";
const PROGRAM_TIME = ProgramTime.getInstance();
const MILLISECONDS_PER_HOUR = 3600000;

/**
 * Controlador de las estadisticas, es el componente encargado de registrar y manejar las estadisticas de los players
 * actualmente solo la fama.
 */
export class StatisticController implements Clonable<StatisticController>{


    totalFame:number = 0;
    totalCrediFame:number = 0;

    clone(): StatisticController {
      const copy:StatisticController = new StatisticController();

      copy.totalFame = this.totalFame;
      copy.totalCrediFame = this.totalCrediFame;

      return copy;
    }

    /**
     * Pone a cero todas las estadisticas
     */
    public restart():void{
        this.totalFame = 0;
        this.totalCrediFame = 0;
    }

    /**
     * Devuelve la fama por hora desde el inicio de la sesión.
     * @returns La fama por hora, 0 si todavía no ha pasado tiempo
     */
    public getFamePerHour():number{
        const elapsedMilliseconds:number = PROGRAM_TIME.elapsedTime();
        if(elapsedMilliseconds <= 0) return 0;
        return this.totalFame * MILLISECONDS_PER_HOUR / elapsedMilliseconds;
    }

    /**
     * Añade la cantidad de fama especificada
     * @param fame La cantidad de fama a añadir
     */
    public addFame(fame:number):void{
        this.totalFame += fame;
    }

    public addCrediFame(crediFame:number):void{
        this.totalCrediFame += crediFame;
    }
}
