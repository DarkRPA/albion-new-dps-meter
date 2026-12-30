/* eslint-disable prefer-const */
import { Snapshot, SnapshotType } from "../models/Snapshot";
import { ProgramTime } from "../models/ProgramTime";
import { BossHistoryController } from "./BossHistoryController";
import { PARTY_CONTROLLER, reloadEverything } from "./MainController";

/**
 * Clase Snapshot controller, la clase encargada de gestionar todo lo relacionado con las snapshots
 * en el futuro también, junto con el FileSystemController
 * TODO añadir el FileSystemController para funcionalidad con archivos
 */
export class SnapshotController{
  public readonly bossHistory:BossHistoryController = new BossHistoryController();
  private snapshots:Array<Snapshot> = [];
  private bossStartedAt:number = 0;

  /**
   * Método encargado de buscar la snapshot de tipo NORMAL más reciente, usado para la funcionalidad del modo boss
   * y poder restaurar los datos después del boss
   * @returns La última snapshot normal
   */
  public getLastNormalTypedSnapshot():Snapshot|null{
    if(this.snapshots.length == 0){
      return null;
    }

    for(let i = (this.snapshots.length); i > 0; i--){
      let snap:Snapshot = this.snapshots[i - 1];
      if(snap.getType() == SnapshotType.NORMAL){
        return snap;
      }
    }

    return null;
  }

  /**
   * Metodo encargado de crear una snapshot desde cero, al contrario que otros funcionamientos parecidos a los shards
   * la forma en la que se crean las snapshots es similar a la de una instantanea, se hace un clonado profundo del 
   * estado de la aplicación y se guarda en memoria hasta que se utilice o se exporte
   * @param type El tipo de la snapshot {@link SnapshotType}
   * @param restartData Si el hacer la snapshot debería o no reiniciar el meter
   * @param shallow Aunque sea shallow, la copia internamente será profunda, osea, se copiara todo
   * pero a la hora de reiniciar los datos, en vez de ser un reinicio completo, simplemente reiniciará los daños. Todo lo demás se quedará intacto.
   * @returns El objeto snapshot recien creado
   */
  public startSnapshot(type:SnapshotType, restartData:boolean = true, shallow = false):Snapshot{
    let result = new Snapshot(type);
    this.snapshots.push(result);
    if(restartData){
      this.restartData(shallow);
    }

    return result;
  }


  /* /-------------------------------------/
   *  SISTEMA DE SNAPSHOTS PARA EL MODO BOSS
   *  Cuando hagamos el sistema de snapshots
   *  para archivos JSON utilizaremos
   *  metodos especificos para ello.
   * /-------------------------------------/ 
   */

  /**
   * Empieza el modo boss: guarda los daños actuales y los pone a cero. No hace nada si ya estaba activo
   */
  public startBossMode():void{
    if(this.isBossModeActive()) return;
    this.bossStartedAt = ProgramTime.getInstance().elapsedTime();
    this.startSnapshot(SnapshotType.NORMAL, true, true);
  }

  /**
   * El modo boss está activo mientras haya unos daños guardados pendientes de restaurar
   * @returns true si está activo
   */
  public isBossModeActive():boolean{
    return this.getLastNormalTypedSnapshot() != null;
  }

  /**
   * Termina el modo boss: guarda el resumen del boss en el historial y recupera los daños anteriores. La snapshot utilizada se elimina, pues
   * ya no volverá a hacer falta y contiene una copia de todos los paquetes
   */
  public finishBossMode():void{
    const lastSnapshot:Snapshot|null = this.getLastNormalTypedSnapshot();
    if(lastSnapshot == null) return;

    this.bossHistory.addRecord(PARTY_CONTROLLER.getAllPlayers(), this.bossStartedAt, ProgramTime.getInstance().elapsedTime());

    this.restartData(true);
    lastSnapshot.restore(true);
    this.removeSnapshot(lastSnapshot);
  }

  private removeSnapshot(snapshot:Snapshot):void{
    const position:number = this.snapshots.indexOf(snapshot);
    if(position != -1) this.snapshots.splice(position, 1);
  }

  /**
   * Metodo para reiniciarlo todo
   * 
   * @param shallow Sí está true reiniciará TODOS los valores, sino, solo los daños de la party
   */
  public restartData(shallow:boolean):void{
    reloadEverything(shallow)
  }
}
