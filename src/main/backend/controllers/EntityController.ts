import { ItemEntity } from "../models/entities/ItemEntity";
import { Mob } from "../models/entities/Mob";
import { RawPlayer } from "../models/entities/RawPlayer";

/** Cuántos jugadores y objetos se recuerdan al cambiar de mapa. Sin un límite, una sesión larga los acumularía todos */
const MAXIMUM_KNOWN_PLAYERS = 2000;
const MAXIMUM_KNOWN_ITEMS = 5000;

/**
 * Clase encargada de gestionar eventos relacionados con entidades
 */
export class EntityController{
    /** Todos los jugadores vistos, aunque ya no estén cerca, del más antiguo al más reciente. Consulta {@link createPlayerKey} */
    private readonly knownPlayers:Map<string, RawPlayer> = new Map();
    /** El último jugador que ha tenido cada ID de mundo */
    private readonly playersByWorldId:Map<number, RawPlayer> = new Map();
    /** Los objetos de equipamiento por su ID de mundo, del más antiguo al más reciente */
    private readonly equipment:Map<number, ItemEntity> = new Map();
    /** Las criaturas del mapa actual, por su ID de mundo */
    private readonly mobs:Map<number, Mob> = new Map();

    /**
     * Registra a un jugador que podría entrar en la party en un futuro. Sustituye cualquier registro anterior del mismo
     * jugador o de quien tuviera antes su ID, pues Albion asigna un ID distinto en cada mapa
     * @param player El jugador que ha aparecido
     */
    public addRawPlayer(player:RawPlayer):void{
        const playerKey:string = createPlayerKey(player);
        const previousRecord:RawPlayer|undefined = this.knownPlayers.get(playerKey);
        if(previousRecord != undefined) this.forgetPlayer(playerKey, previousRecord);

        const previousOwner:RawPlayer|undefined = this.playersByWorldId.get(player.getWorldId());
        if(previousOwner != undefined) this.forgetPlayer(createPlayerKey(previousOwner), previousOwner);

        this.knownPlayers.set(playerKey, player);
        this.playersByWorldId.set(player.getWorldId(), player);
    }

    private forgetPlayer(playerKey:string, player:RawPlayer):void{
        this.knownPlayers.delete(playerKey);
        //Su ID puede ser ahora de otro
        if(this.playersByWorldId.get(player.getWorldId()) == player) this.playersByWorldId.delete(player.getWorldId());
    }

    /**
     * Registra un objeto de equipamiento. Si su ID ya estaba en uso, sustituye al objeto anterior
     * @param item El objeto que ha aparecido
     */
    public addItemEntity(item:ItemEntity):void{
        //Al borrarlo antes, pasa a ser el más reciente
        this.equipment.delete(item.getWorldId());
        this.equipment.set(item.getWorldId(), item);
    }

    /**
     * @param id El ID de mundo de un jugador, sea o no de la party
     * @returns El jugador o undefined si no se conoce
     */
    public getRawPlayerById(id:number):RawPlayer|undefined{
        return this.playersByWorldId.get(id);
    }

    /**
     * @param name El nombre de un jugador, sea o no de la party
     * @returns El jugador o undefined si no se ha visto
     */
    public getRawPlayerByName(name:string):RawPlayer|undefined{
        for(const player of this.knownPlayers.values()){
            if(player.getName() == name) return player;
        }
        return undefined;
    }

    /**
     * @param id El ID de mundo de un objeto de equipamiento
     * @returns El objeto o undefined si no se conoce
     */
    public getEquipmentById(id:number):ItemEntity|undefined{
        return this.equipment.get(id);
    }

    /**
     * Registra una criatura. Si su ID era de otra criatura o de un jugador de otro mapa, lo sustituye: de lo contrario, el
     * daño de la criatura se sumaría a ese jugador
     * @param mob La criatura que ha aparecido
     */
    public addMob(mob:Mob):void{
        this.playersByWorldId.delete(mob.getWorldId());
        this.mobs.set(mob.getWorldId(), mob);
    }

    public getMobById(id:number):Mob|undefined{
        return this.mobs.get(id);
    }

    /**
     * Olvida a las criaturas, pues Albion vuelve a repartir los ID's en cada mapa, y lo más antiguo de lo demás. Debe llamarse
     * antes de registrar al jugador local en el mapa nuevo
     */
    public changeMap():void{
        this.mobs.clear();

        for(const [playerKey, player] of this.knownPlayers){
            if(this.knownPlayers.size <= MAXIMUM_KNOWN_PLAYERS) break;
            this.forgetPlayer(playerKey, player);
        }
        for(const worldId of this.equipment.keys()){
            if(this.equipment.size <= MAXIMUM_KNOWN_ITEMS) break;
            this.equipment.delete(worldId);
        }
    }

    public reset():void{
        this.knownPlayers.clear();
        this.playersByWorldId.clear();
        this.equipment.clear();
        this.mobs.clear();
    }
}

/**
 * @param player Un jugador
 * @returns Lo que lo distingue de los demás. Los anónimos comparten un GUID a ceros, así que se distinguen por su nombre
 */
function createPlayerKey(player:RawPlayer):string{
    return player.getGuid().isIdentifying() ? player.getGuid().toString() : player.getName();
}
