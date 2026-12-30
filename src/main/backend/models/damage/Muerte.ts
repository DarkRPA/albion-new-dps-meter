import { ProgramTime } from "../ProgramTime";

export class Muerte{
    private timestamp:number;
    private causanteId:number;
    private causanteNombre:string;

    constructor(id:number, nombre:string){
        this.timestamp = ProgramTime.getInstance().elapsedTime();
        this.causanteId = id;
        this.causanteNombre = nombre;
    }

    get momento():number{
        return this.timestamp;
    }

    get causante():number{
        return this.causanteId;
    }

    get nombre():string{
        return this.causanteNombre;
    }
}
