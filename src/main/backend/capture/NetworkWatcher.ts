import { networkInterfaces } from "node:os";

/** Cada cuánto se comprueba si ha cambiado la red */
const CHECK_INTERVAL_MS = 5000;

/** Una captura que se puede volver a abrir sin perder las funciones registradas */
export interface RestartableSource{
    start():void;
    stop():void;
}

interface AddressReader{
    ():Array<string>;
}

/**
 * Clase NetworkWatcher, vuelve a abrir la captura cuando cambia la red. ao-network solo escucha las interfaces que hay al
 * empezar, así que al conectar una VPN o cambiar de red el medidor dejaría de recibir datos sin avisar
 */
export class NetworkWatcher{
    private lastAddresses:string;

    /**
     * @param source La captura que se vuelve a abrir
     * @param readAddresses Cómo se consultan las direcciones del equipo
     */
    public constructor(private readonly source:RestartableSource, private readonly readAddresses:AddressReader = readExternalAddresses){
        this.lastAddresses = this.describeAddresses();
    }

    public start():void{
        setInterval(this.check.bind(this), CHECK_INTERVAL_MS);
    }

    /** Vuelve a abrir la captura si las direcciones no son las de la última comprobación */
    public check():void{
        const currentAddresses:string = this.describeAddresses();
        if(currentAddresses == this.lastAddresses) return;

        this.lastAddresses = currentAddresses;
        try{
            this.source.stop();
            this.source.start();
        }catch(error){
            //Sin red no hay nada que abrir. Se volverá a intentar cuando cambien las direcciones
            console.error("No se pudo reabrir la captura después de un cambio de red:", error);
        }
    }

    private describeAddresses():string{
        return this.readAddresses().sort().join("\n");
    }
}

/**
 * @returns Las direcciones en las que escucha ao-network, con el nombre de su interfaz
 */
function readExternalAddresses():Array<string>{
    const descriptions:Array<string> = [];
    for(const [interfaceName, addresses] of Object.entries(networkInterfaces())){
        for(const { address, family, internal } of addresses ?? []){
            if(family == "IPv4" && !internal) descriptions.push(`${interfaceName} ${address}`);
        }
    }
    return descriptions;
}
