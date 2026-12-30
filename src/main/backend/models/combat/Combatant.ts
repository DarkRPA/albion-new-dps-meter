import type { PlayerAbilities, PlayerAbility, PlayerDpsHistory } from "../../../../preload/combat.types";
import { Muerte } from "../damage/Muerte";
import { Spell } from "../damage/Spell";
import { DamageTimeline } from "./DamageTimeline";
import { PullList } from "./PullList";

/**
 * Clase Combatant, lo que ha hecho un jugador en un tramo de la sesión. Los totales se actualizan con cada golpe y los golpes
 * no se guardan, para que una sesión larga no acumule memoria.
 * La curación se representa con signo negativo, igual que en el resto de main
 */
export class Combatant{
    private readonly timeline:DamageTimeline;
    public readonly pulls:PullList = new PullList();
    public readonly deaths:Array<Muerte> = [];
    private readonly abilities:Map<string, PlayerAbility> = new Map();
    private totalDamage:number = 0;
    private totalHealing:number = 0;
    private bossDamage:number = 0;

    /**
     * @param name El nombre del jugador
     * @param encounterStartedAt El momento de la sesión en el que empieza el tramo, en milisegundos
     */
    public constructor(public readonly name:string, encounterStartedAt:number){
        this.timeline = new DamageTimeline(encounterStartedAt);
    }

    /**
     * Suma un golpe o una curación
     * @param amount El daño, o la curación con signo negativo
     * @param spell El hechizo utilizado
     * @param timestamp El momento de la sesión, en milisegundos
     * @param isAgainstBoss Si la víctima es un boss
     */
    public addHit(amount:number, spell:Spell, timestamp:number, isAgainstBoss:boolean):void{
        const isHealing:boolean = amount < 0;
        const ability:PlayerAbility = this.getAbility(spell);

        if(isHealing){
            this.totalHealing += amount;
            ability.healing += amount;
            ability.healingTicks++;
        }else{
            this.totalDamage += amount;
            if(isAgainstBoss) this.bossDamage += amount;
            ability.damage += amount;
            ability.ticks++;
        }
        this.pulls.addHit(isHealing ? 0 : amount, timestamp);
        this.timeline.addHit(isHealing ? 0 : amount, timestamp);
    }

    /**
     * @returns true si ha hecho daño o ha curado
     */
    public hasActed():boolean{
        return this.pulls.getPulls().length > 0;
    }

    public getTotalDamage():number{
        return this.totalDamage;
    }

    /**
     * @returns El daño a los bosses, sin contar el que se ha hecho a sus acompañantes
     */
    public getBossDamage():number{
        return this.bossDamage;
    }

    public getTotalHealing():number{
        return this.totalHealing;
    }

    /**
     * @returns El daño por segundo mientras estaba en combate
     */
    public getDps():number{
        return this.divideByActiveTime(this.totalDamage);
    }

    /**
     * @returns La curación por segundo mientras estaba en combate, con signo negativo
     */
    public getHps():number{
        return this.divideByActiveTime(this.totalHealing);
    }

    /**
     * @returns El DPS de cada pull, adecuado para un tramo con descansos como la sesión
     */
    public getDpsByPull():PlayerDpsHistory["points"]{
        const points:PlayerDpsHistory["points"] = [];
        for(const pull of this.pulls.getPulls()){
            points.push({ elapsedMs: pull.startedAt, averageDps: pull.getDps() });
        }
        return points;
    }

    /**
     * @returns El DPS por intervalos, adecuado para un combate seguido como el de un boss
     */
    public getDpsByInterval():PlayerDpsHistory["points"]{
        return this.timeline.getPoints();
    }

    /**
     * @returns El resumen de cada habilidad, indexado por su nombre único
     */
    public getAbilities():PlayerAbilities{
        return Object.fromEntries(this.abilities);
    }

    private divideByActiveTime(amount:number):number{
        if(!this.hasActed()) return 0;
        return amount / this.pulls.getActiveSeconds();
    }

    private getAbility(spell:Spell):PlayerAbility{
        const knownAbility:PlayerAbility|undefined = this.abilities.get(spell.uniqueName);
        if(knownAbility != undefined) return knownAbility;

        const newAbility:PlayerAbility = {
            localization: spell.spellLocalizations.getTranslation(),
            urlIcon: spell.spellIcon,
            ticks: 0,
            damage: 0,
            healingTicks: 0,
            healing: 0,
        };
        this.abilities.set(spell.uniqueName, newAbility);
        return newAbility;
    }
}
