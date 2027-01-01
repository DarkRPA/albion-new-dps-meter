import { GameEventListener } from './backend/capture/GameEventListener.js'
import { ViewController } from './backend/view/ViewController.js'
import { SESSION } from './backend/session.js'
import { app, dialog } from 'electron'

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
    new GameEventListener().start();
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

/** Guarda la mazmorra en curso, que de otro modo perdería lo ocurrido desde el último cofre */
function saveCurrentDungeon(): void {
  SESSION.zones.saveCurrentVisit();
}

/** Dos medidores abiertos a la vez guardarían la misma mazmorra por duplicado. El segundo solo muestra la ventana del primero */
function focusOpenWindow(): void {
  ViewController.instance?.focusWindow();
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', focusOpenWindow);
  app.on('before-quit', saveCurrentDungeon);
  app.whenReady().then(startApplication);
} else {
  app.quit();
}
