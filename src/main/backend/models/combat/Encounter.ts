import { Player } from "../entities/Player";
import { Combatant } from "./Combatant";

/**
 * Clase Encounter, un tramo de la sesión con lo que ha hecho cada jugador en él. Tanto la sesión como cada boss son un tramo
 */
export class Encounter{
    private readonly combatants:Map<string, Combatant> = new Map();

    /**
     * @param startedAt El momento de la sesión en el que empieza, en milisegundos
     */
    public constructor(public readonly startedAt:number){}

    /**
     * Los datos se guardan por GUID, así que se conservan aunque el jugador salga de la party y vuelva a entrar
     * @param player El jugador
     * @returns Lo que ha hecho en este tramo, vacío si todavía no ha participado
     */
    public getCombatant(player:Player):Combatant{
        const key:string = player.getGuid().toString();
        const knownCombatant:Combatant|undefined = this.combatants.get(key);
        if(knownCombatant != undefined) return knownCombatant;

        const newCombatant:Combatant = new Combatant(player.getName(), this.startedAt);
        this.combatants.set(key, newCombatant);
        return newCombatant;
    }

    /**
     * @param playerName El nombre del jugador
     * @returns Lo que ha hecho en este tramo o undefined si no ha participado
     */
    public findCombatantByName(playerName:string):Combatant|undefined{
        for(const combatant of this.combatants.values()){
            if(combatant.name == playerName) return combatant;
        }
        return undefined;
    }

    /**
     * @returns Quienes han hecho daño o han curado, de mayor a menor daño
     */
    public getActiveCombatants():Array<Combatant>{
        const activeCombatants:Array<Combatant> = [];
        for(const combatant of this.combatants.values()){
            if(combatant.hasActed()) activeCombatants.push(combatant);
        }
        return activeCombatants.sort(compareByDamage);
    }
}

function compareByDamage(firstCombatant:Combatant, secondCombatant:Combatant):number{
    return secondCombatant.getTotalDamage() - firstCombatant.getTotalDamage();
}
