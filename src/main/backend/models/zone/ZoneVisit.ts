import type { BossPlayer } from "../../../../preload/combat.types";
import type { ChestRarity, ChestRecord, DungeonMode, LootPickup, ZoneEvent, ZoneRecord } from "../../../../preload/dungeon.types";
import { Muerte } from "../damage/Muerte";
import { Encounter } from "../combat/Encounter";
import { Mob } from "../entities/Mob";
import { Player } from "../entities/Player";
import { LootChest } from "../loot/LootChest";
import { Zone } from "./Zone";

/** Lo que contiene el nombre de los cofres de cada tipo de mazmorra aleatoria */
const MODE_MARKS:ReadonlyArray<[string, DungeonMode]> = [
    ["AVALON", "avalonian"],
    ["_SOLO_", "solo"],
    ["_VETERAN_", "group"],
];
const ENCOUNTER_START = 0;

/**
 * Clase ZoneVisit, todo lo que ocurre en una mazmorra, o en otra zona, mientras el jugador local está dentro. Tiene su propio
 * reloj, que se detiene al salir, así que no le afecta que se reinicie la sesión
 */
export class ZoneVisit{
    /** Incluye el daño a los bosses, que en la sesión se guarda aparte */
    public readonly encounter:Encounter = new Encounter(ENCOUNTER_START);
    private readonly zoneIds:Set<string> = new Set();
    private readonly chests:Map<string, LootChest> = new Map();
    private readonly pickups:Map<string, LootPickup> = new Map();
    private readonly events:Array<ZoneEvent> = [];
    private readonly aliveBosses:Set<Mob> = new Set();
    private readonly defeatedBosses:Set<Mob> = new Set();
    private readonly startedAt:number = Date.now();
    private mode:DungeonMode = "unknown";
    private fame:number = 0;
    private crediFame:number = 0;
    private previousStaysMs:number = 0;
    private enteredAt:number|undefined;
    private checkedAt:number|undefined;

    /**
     * @param id El identificador del registro
     * @param zone La zona en la que empieza la visita
     */
    public constructor(public readonly id:string, private zone:Zone){}

    /**
     * Entra en la zona, por primera vez o de nuevo. Si es otro piso, lo anota
     * @param zone La zona en la que entra
     */
    public enter(zone:Zone):void{
        const isFirstEntry:boolean = this.zoneIds.size == 0;
        const isNewFloor:boolean = !isFirstEntry && !this.zoneIds.has(zone.id);
        const isReturning:boolean = this.enteredAt == undefined;

        this.zone = zone;
        this.zoneIds.add(zone.id);
        if(this.enteredAt == undefined) this.enteredAt = performance.now();

        if(isNewFloor) this.addEvent({ type: "floorChanged", floor: this.zoneIds.size });
        else if(isReturning) this.addEvent({ type: "entered" });
    }

    /** Sale de la zona y detiene el reloj */
    public leave():void{
        if(this.enteredAt == undefined) return;

        this.abandonBosses();
        this.addEvent({ type: "left" });
        this.previousStaysMs = this.getElapsedTime();
        this.enteredAt = undefined;
    }

    /** Da por no derrotados a los bosses que siguen vivos, porque el jugador local deja de estar con ellos */
    public abandonBosses():void{
        for(const boss of this.aliveBosses){
            this.addEvent({ type: "bossUnfinished", name: boss.getName() });
        }
        this.aliveBosses.clear();
    }

    /**
     * @returns Los milisegundos que ha pasado dentro el jugador local
     */
    public getElapsedTime():number{
        if(this.enteredAt == undefined) return this.previousStaysMs;
        return this.previousStaysMs + performance.now() - this.enteredAt;
    }

    public isActive():boolean{
        return this.enteredAt != undefined;
    }

    public isDungeon():boolean{
        return this.zone.isDungeon();
    }

    public getZone():Zone{
        return this.zone;
    }

    /**
     * @returns true si alguna vez se ha estado en esa zona durante esta visita
     */
    public hasVisited(zone:Zone):boolean{
        return this.zoneIds.has(zone.id);
    }

    private addEvent(event:Omit<ZoneEvent, "timeMs">):void{
        this.events.push({ timeMs: this.getElapsedTime(), ...event });
    }

    public addFame(fame:number):void{
        this.fame += fame;
    }

    public addCrediFame(crediFame:number):void{
        this.crediFame += crediFame;
    }

    /**
     * Anota un golpe entre un boss y un miembro de la party
     * @param boss El boss
     */
    public registerBossContact(boss:Mob):void{
        if(this.aliveBosses.has(boss) || this.defeatedBosses.has(boss)) return;
        this.aliveBosses.add(boss);
        this.addEvent({ type: "bossStarted", name: boss.getName() });
    }

    /**
     * @param boss El boss que ha muerto
     * @returns true si es la primera vez que se avisa de su muerte
     */
    public registerBossDefeat(boss:Mob):boolean{
        if(!this.aliveBosses.delete(boss)) return false;
        this.defeatedBosses.add(boss);
        this.addEvent({ type: "bossDefeated", name: boss.getName() });
        return true;
    }

    /**
     * Registra una muerte, salvo que sea otro aviso de la última caída. Lo decide con su propio reloj, pues el de la sesión se
     * detiene en las pausas
     * @param victim El miembro de la party que ha muerto
     * @param death Su muerte, con el momento de la sesión
     */
    public registerDeath(victim:Player, death:Muerte):void{
        const deaths:Array<Muerte> = this.encounter.getCombatant(victim).deaths;
        const zoneDeath:Muerte = new Muerte(this.getElapsedTime(), death.causante, death.nombre, death.repaso);
        if(zoneDeath.isSameFallAs(deaths.at(-1))) return;

        deaths.push(zoneDeath);
        this.addEvent({ type: "death", name: victim.getName(), attackerName: death.nombre || undefined });
    }

    /**
     * Registra un cofre. Albion vuelve a avisar cada vez que se acerca el jugador, así que los repetidos se ignoran
     * @param worldId El ID que tiene en el mapa
     * @param uniqueName Su nombre interno
     * @param rarity Su rareza, si se conoce
     * @returns El cofre
     */
    public addChest(worldId:number, uniqueName:string, rarity:ChestRarity):LootChest{
        const knownChest:LootChest|undefined = this.findChest(worldId);
        if(knownChest != undefined) return knownChest;

        const chestKey:string = this.createChestKey(worldId);
        const newChest:LootChest = new LootChest(this.chests.size + 1, uniqueName, rarity, chestKey);
        this.chests.set(chestKey, newChest);
        if(this.mode == "unknown") this.mode = findMode(uniqueName);
        return newChest;
    }

    /**
     * @param worldId El ID que tiene en el mapa actual
     * @returns El cofre o undefined si no se conoce
     */
    public findChest(worldId:number):LootChest|undefined{
        return this.chests.get(this.createChestKey(worldId));
    }

    /** El ID de un cofre solo es único dentro de su mapa */
    private createChestKey(worldId:number):string{
        return `${this.zone.id}|${worldId}`;
    }

    /**
     * @param chest Un cofre de esta zona
     */
    public openChest(chest:LootChest):void{
        if(chest.isOpened()) return;
        chest.open();
        this.addEvent({ type: "chestOpened", chestNumber: chest.number });
    }

    /**
     * Registra algo recogido del suelo y lo suma a lo que ese jugador ya había recogido del mismo origen
     * @param pickup Quién ha recogido qué
     */
    public addPickup(pickup:LootPickup):void{
        const { playerName, isPartyMember, sourceName, itemId } = pickup;
        const pickupKey:string = JSON.stringify([playerName, isPartyMember, sourceName, itemId]);
        const previousQuantity:number = this.pickups.get(pickupKey)?.quantity ?? 0;
        this.pickups.set(pickupKey, { ...pickup, quantity: previousQuantity + pickup.quantity });
    }

    /**
     * @returns true si se ha visto el contenido de algún cofre o alguien ha recogido algo del suelo
     */
    public hasLoot():boolean{
        if(this.pickups.size > 0) return true;
        for(const chest of this.chests.values()){
            if(chest.hasContent()) return true;
        }
        return false;
    }

    /**
     * Anota que su botín estaba en el cofre del gremio
     * @param checkedAt La fecha de la comprobación, en milisegundos desde 1970
     */
    public markAsChecked(checkedAt:number):void{
        this.checkedAt = checkedAt;
    }

    public createRecord():ZoneRecord{
        const chests:Array<ChestRecord> = [];
        for(const chest of this.chests.values()){
            chests.push(chest.createRecord());
        }
        const players:Array<BossPlayer> = this.encounter.summarizeParticipants();

        return {
            id: this.id,
            kind: this.zone.kind,
            mode: this.mode,
            zoneName: this.zone.name,
            startedAt: this.startedAt,
            durationMs: this.getElapsedTime(),
            isActive: this.isActive(),
            floors: this.zoneIds.size,
            fame: this.fame,
            crediFame: this.crediFame,
            players,
            events: [...this.events],
            chests,
            pickups: [...this.pickups.values()],
            checkedAt: this.checkedAt,
        };
    }
}

function findMode(chestName:string):DungeonMode{
    for(const [mark, mode] of MODE_MARKS){
        if(chestName.toUpperCase().includes(mark)) return mode;
    }
    return "unknown";
}
