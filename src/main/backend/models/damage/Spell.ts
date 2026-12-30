import { Clonable } from "../Clonable";
import { Localization, Translations } from "../Localization";
import SPELLS from "../static/spells.json"

const LOCALIZACION_BASICOS:Translations = {
    es: "Básico",
    en: "Basic Attack",
};

/** ID que utilizamos cuando el servidor no indica el hechizo causante */
export const UNKNOWN_SPELL_ID = -2;

export class Spell implements Clonable<Spell>{
    private _spellId!:number;
    private _spellLocalization!:Localization;
    private _uniqueName!:string;
    private _spellIcon!:string;

    private constructor(){}
    clone(): Spell {
        return Spell.getSpellFromID(this._spellId);
    }

    static getSpellFromID(id:number):Spell{
        let foundSpell = SPELLS["spells"][id];
        let objectSpell = new Spell();

        if(id == -1){
            objectSpell._spellId = id;
            objectSpell._spellLocalization = new Localization(LOCALIZACION_BASICOS);
            objectSpell._uniqueName = "Basico";
            objectSpell._spellIcon = "";

            return objectSpell;
        }

        if(!foundSpell) return Spell.createUnknownSpell(id);

        objectSpell._spellId = id;
        objectSpell._uniqueName = foundSpell["uniqueName"];
        objectSpell._spellIcon = foundSpell["iconUrl"];
        objectSpell._spellLocalization = new Localization(foundSpell["localizations"]);

        return objectSpell;
    }

    /**
     * Crea un hechizo para un ID que no está en spells.json, normalmente porque el archivo es anterior a la última
     * actualización de Albion. Así no perdemos el daño y el ID queda a la vista
     * @param id El ID recibido desde Albion Online
     * @returns Un hechizo sin icono con el ID en su nombre
     */
    private static createUnknownSpell(id:number):Spell{
        const isIdKnown:boolean = id != UNKNOWN_SPELL_ID;
        const unknownSpell:Spell = new Spell();

        unknownSpell._spellId = id;
        unknownSpell._uniqueName = `UNKNOWN_${id}`;
        unknownSpell._spellIcon = "";
        unknownSpell._spellLocalization = new Localization({
            es: isIdKnown ? `Habilidad desconocida (${id})` : "Habilidad desconocida",
            en: isIdKnown ? `Unknown ability (${id})` : "Unknown ability",
        });

        return unknownSpell;
    }

    public get spellId():number{
        return this._spellId;
    }

    public get spellLocalizations():Localization{
        return this._spellLocalization;
    }

    public get uniqueName():string{
        return this._uniqueName;
    }

    public get spellIcon():string{
        return this._spellIcon;
    }

}