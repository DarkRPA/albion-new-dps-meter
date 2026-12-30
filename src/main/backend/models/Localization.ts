/** Traducciones de un texto, indexadas por el código de su idioma */
export type Translations = Record<string, string>;

export class Localization{
    static selectedLanguage:string = "es";
    private translations:Translations;

    public constructor(localizations:Translations){
        this.translations = localizations;
    }

    /**
     * @returns El texto en el idioma seleccionado o undefined si no está traducido
     */
    public getTranslation():string|undefined{
        return this.translations[Localization.selectedLanguage];
    }
}
