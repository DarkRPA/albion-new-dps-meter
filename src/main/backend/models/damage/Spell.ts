import { Localization, Translations } from "../Localization";
import SPELLS from "../static/spells.json"

const LOCALIZACION_BASICOS:Translations = {
    es: "Ataque básico",
    en: "Basic Attack",
};

/** ID con el que Albion identifica los ataques básicos */
const BASIC_ATTACK_ID = -1;
/** ID que utilizamos cuando el servidor no indica el hechizo causante */
export const UNKNOWN_SPELL_ID = -2;

/**
 * Clase Spell, representa un hechizo de Albion Online. No se puede modificar, así que todos los paquetes de daño del mismo
 * hechizo comparten un único objeto
 */
export class Spell{
    private static readonly loadedSpells:Map<number, Spell> = new Map();

    private constructor(
        private readonly _spellId:number,
        private readonly _uniqueName:string,
        private readonly _spellIcon:string,
        private readonly _spellLocalization:Localization,
    ){}

    /**
     * Busca un hechizo por el ID que utiliza Albion Online
     * @param id El ID del hechizo, -1 para los ataques básicos
     * @returns El hechizo o uno desconocido si no está en spells.json
     */
    static getSpellFromID(id:number):Spell{
        const loadedSpell:Spell|undefined = Spell.loadedSpells.get(id);
        if(loadedSpell != undefined) return loadedSpell;

        const newSpell:Spell = Spell.createSpell(id);
        Spell.loadedSpells.set(id, newSpell);
        return newSpell;
    }

    private static createSpell(id:number):Spell{
        if(id == BASIC_ATTACK_ID) return new Spell(id, "Basico", "", new Localization(LOCALIZACION_BASICOS));

        const foundSpell = SPELLS["spells"][id];
        if(!foundSpell) return Spell.createUnknownSpell(id);

        return new Spell(id, foundSpell["uniqueName"], foundSpell["iconUrl"], new Localization(foundSpell["localizations"]));
    }

    /**
     * Crea un hechizo para un ID que no está en spells.json, normalmente porque el archivo es anterior a la última
     * actualización de Albion. Así no perdemos el daño y el ID queda a la vista
     * @param id El ID recibido desde Albion Online
     * @returns Un hechizo sin icono con el ID en su nombre
     */
    private static createUnknownSpell(id:number):Spell{
        const isIdKnown:boolean = id != UNKNOWN_SPELL_ID;
        const localization:Localization = new Localization({
            es: isIdKnown ? `Habilidad desconocida (${id})` : "Habilidad desconocida",
            en: isIdKnown ? `Unknown ability (${id})` : "Unknown ability",
        });

        return new Spell(id, `UNKNOWN_${id}`, "", localization);
    }

    public get spellId():number{
        return this._spellId;
    }

    public get spellLocalizations():Localization{
        return this._spellLocalization;
    }

    /**
     * @returns El nombre en el idioma seleccionado o, si no está traducido, su nombre único
     */
    public getName():string{
        return this._spellLocalization.getTranslation() ?? this._uniqueName;
    }

    public get uniqueName():string{
        return this._uniqueName;
    }

    public get spellIcon():string{
        return this._spellIcon;
    }

}