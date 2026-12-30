import { NetworkListerner } from './backend/controllers/MainController.js'
import { ViewController } from './backend/view/ViewController.js'
import { app, dialog } from 'electron'
import { version } from "../../package.json";


//Clase principal, encargada de gestionar el arranque de la aplicacion
export class Main {}
export const APP_VERSION = version;

//Deshabilitamos todas la caracteristicas que no son necesarias
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('disable-gpu-rasterization');
app.commandLine.appendSwitch('disable-gpu-sandbox');

/**
 * Empieza a escuchar la red. Si no se puede, explica al usuario qué debe revisar, pues sin captura el medidor
 * se quedaría esperando un cambio de mapa que nunca llegaría
 */
export function startNetworkCapture(): void {
  try {
    new NetworkListerner().init();
  } catch (error) {
    console.error(error);
    const reason: string = error instanceof Error ? error.message : String(error);
    dialog.showErrorBox(
      'No se puede escuchar la red',
      'Comprueba que libpcap (Linux) o Npcap (Windows) está instalado y que la aplicación tiene permisos de captura.\n\n' +
      `Detalle: ${reason}`
    );
  }
}

function startApplication(): void {
  ViewController.getInstance();
  startNetworkCapture();
}

app.whenReady().then(startApplication);
