import type { CombatDataArea, CombatDataChanged } from "../../../preload/combat.types";

/**
 * Clase encargada de recordar qué datos han cambiado desde el último aviso a la interfaz, para que solo vuelva a pedir esos
 */
export class ChangeController{
    private changedAreas:Set<CombatDataArea> = new Set();
    private changedPlayerNames:Set<string> = new Set();
    private areAllPlayersChanged:boolean = false;

    /**
     * Anota un cambio en los datos de la sesión
     * @param areas Los tipos de datos que han cambiado
     */
    public registerSessionChange(...areas:Array<CombatDataArea>):void{
        for(const area of areas){
            this.changedAreas.add(area);
        }
    }

    /**
     * Anota un cambio en los datos de un jugador
     * @param playerName El nombre del jugador
     * @param areas Los tipos de datos que han cambiado
     */
    public registerPlayerChange(playerName:string, ...areas:Array<CombatDataArea>):void{
        this.changedPlayerNames.add(playerName);
        this.registerSessionChange(...areas);
    }

    /**
     * Anota que ha empezado o terminado un boss. Los datos visibles de todos los jugadores pasan a ser los del otro tramo
     */
    public registerEncounterChange():void{
        this.areAllPlayersChanged = true;
        this.registerSessionChange("damage", "taken", "history", "abilities", "deaths", "controls", "bossHistory");
    }

    /**
     * Devuelve los cambios anotados y los olvida
     * @returns Los cambios o undefined si no hay ninguno
     */
    public takeChanges():CombatDataChanged|undefined{
        if(this.changedAreas.size == 0) return undefined;

        const changes:CombatDataChanged = {
            areas: [...this.changedAreas],
            playerNames: this.areAllPlayersChanged ? undefined : [...this.changedPlayerNames],
        };
        this.areAllPlayersChanged = false;
        this.changedAreas.clear();
        this.changedPlayerNames.clear();
        return changes;
    }
}
