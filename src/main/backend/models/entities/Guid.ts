
/**
 * Clase wrapper para los GUID de los usuarios
 */
export class Guid{
    /**
     * El array de numeros (guid) que nos proporciona Albion
     */
    private guid:Array<number> = [];
    private initialized:boolean = true;

    static PLACEHOLDER_GUID = new Guid([]);
    static {
        Guid.PLACEHOLDER_GUID.initialized = false;
    }
    constructor(guid:Array<number>){
        this.guid = guid;
    }

    /**
     * Comprueba que el GUID proporcionado sea el mismo que este objeto
     * @param anotherGuid el otro guid que usaremos para comprobar
     * @returns si son el mismo o no
     */
    equal(anotherGuid:Guid):boolean{
        if(this.guid.length != anotherGuid.guid.length) return false;
        for(let i = 0; i < this.guid.length; i++){
            if(anotherGuid.guid[i] != this.guid[i]) return false;
        }
        return true;
    }

    /**
     * @returns Un texto distinto para cada GUID, útil para usarlo como clave
     */
    toString():string{
        return this.guid.join("-");
    }

    isInitialized():boolean{
        return this.initialized;
    }

    /**
     * Comprueba si el GUID sirve para distinguir a un jugador. Uno vacío o lleno de ceros no identifica a nadie
     * @returns true si identifica a un jugador
     */
    isIdentifying():boolean{
        for(const byte of this.guid){
            if(byte != 0) return true;
        }
        return false;
    }
}