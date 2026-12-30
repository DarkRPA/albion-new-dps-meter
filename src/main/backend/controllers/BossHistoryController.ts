import type { BossPlayer, BossRecord } from "../../../preload/combat.types";
import { Player } from "../models/entities/Player";

/**
 * Clase encargada de guardar el resumen de cada boss. Solo guarda los totales, no los paquetes de daño, para que una sesión
 * larga no acumule memoria
 */
export class BossHistoryController{
    private records:Array<BossRecord> = [];
    private lastId:number = 0;

    /**
     * Guarda el resumen de un boss, salvo que nadie haya hecho daño ni curado
     * @param players Los jugadores de la party
     * @param startedAt El momento de la sesión en el que empezó el boss, en milisegundos
     * @param finishedAt El momento de la sesión en el que terminó, en milisegundos
     */
    public addRecord(players:Array<Player>, startedAt:number, finishedAt:number):void{
        const bossPlayers:Array<BossPlayer> = [];
        for(const player of players){
            if(player.shardList.length > 0) bossPlayers.push(this.summarizePlayer(player, startedAt));
        }
        if(bossPlayers.length == 0) return;

        bossPlayers.sort(compareByDamage);
        this.lastId++;
        this.records.unshift({
            id: this.lastId,
            finishedAt: Date.now(),
            durationMs: finishedAt - startedAt,
            players: bossPlayers,
        });
    }

    /**
     * @returns Los resúmenes, primero el más reciente
     */
    public getRecords():Array<BossRecord>{
        return this.records;
    }

    public clear():void{
        this.records = [];
    }

    private summarizePlayer(player:Player, bossStartedAt:number):BossPlayer{
        return {
            name: player.getName(),
            damage: player.getTotalDamage(),
            dps: player.getTotalDPS(),
            healing: player.getTotalHealing(),
            hps: player.getTotalHPS(),
            deaths: player.countDeathsSince(bossStartedAt),
        };
    }
}

function compareByDamage(firstPlayer:BossPlayer, secondPlayer:BossPlayer):number{
    return secondPlayer.damage - firstPlayer.damage;
}
