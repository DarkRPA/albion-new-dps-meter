/** Un golpe o una curación, tal y como lo describe Albion */
export interface HealthChange{
    causerWorldId:number;
    /** Ausente si el servidor no lo indica */
    victimWorldId:number|undefined;
    /** Negativo si es daño, positivo si es curación */
    amount:number;
    /** La vida de la víctima después del cambio. Ausente si no se conoce */
    remainingHealth:number|undefined;
    spellId:number;
}
