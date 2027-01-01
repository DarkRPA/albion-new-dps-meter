/** Dónde estaba la ventana al cerrarla */
export interface WindowState{
    x:number;
    y:number;
    width:number;
    height:number;
    isMaximized:boolean;
}

/** Preferencias que se guardan entre sesiones */
export interface IConfig{
    /** Si se puede consultar en GitHub la última versión publicada */
    checkForUpdates:boolean;
    /** Ausente hasta que se cierra la ventana por primera vez */
    window?:WindowState;
}
