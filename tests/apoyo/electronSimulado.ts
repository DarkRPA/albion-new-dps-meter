/* eslint-disable @typescript-eslint/no-empty-function */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

/**
 * Sustituto de Electron para las pruebas. Guarda los canales registrados y los mensajes enviados a la
 * ventana para poder consultarlos sin abrir ninguna.
 */
interface ChannelListener {
  (event: unknown, ...values: Array<unknown>): unknown
}

export interface SentMessage {
  channel: string
  data: unknown
}

export const registeredHandlers: Map<string, ChannelListener> = new Map()
export const registeredListeners: Map<string, ChannelListener> = new Map()
export const sentMessages: Array<SentMessage> = []
export const shownErrors: Array<string> = []
export const windowState = {
  isDestroyed: false,
  isMinimized: false,
  isMaximized: false,
  bounds: { x: 0, y: 0, width: 800, height: 600 }
}
/** Las funciones que atienden los sucesos de la ventana, por el nombre del suceso */
export const windowListeners: Map<string, () => void> = new Map()
/** Ruta que elige el usuario al guardar, undefined si cancela */
export const saveDialogState: { filePath: string | undefined } = { filePath: undefined }

export const ipcMain = {
  handle(channel: string, listener: ChannelListener): void {
    registeredHandlers.set(channel, listener)
  },
  on(channel: string, listener: ChannelListener): void {
    registeredListeners.set(channel, listener)
  }
}

export class BrowserWindow {
  public title: string = ''
  public readonly webContents = {
    send(channel: string, data: unknown): void {
      if (windowState.isDestroyed) throw new Error('Object has been destroyed')
      sentMessages.push({ channel, data })
    },
    on(): void {}
  }

  public isDestroyed(): boolean {
    return windowState.isDestroyed
  }
  public isMinimized(): boolean {
    return windowState.isMinimized
  }
  public isMaximized(): boolean {
    return windowState.isMaximized
  }
  public getNormalBounds(): typeof windowState.bounds {
    return windowState.bounds
  }
  public maximize(): void {}
  public setIcon(): void {}
  public setMenu(): void {}
  public show(): void {}
  public on(eventName: string, listener: () => void): void {
    windowListeners.set(eventName, listener)
  }
  public loadFile(): void {}
}

export const dialog = {
  showErrorBox(title: string, content: string): void {
    shownErrors.push(`${title}\n${content}`)
  },
  async showSaveDialog(): Promise<{ canceled: boolean; filePath: string }> {
    return {
      canceled: saveDialogState.filePath == undefined,
      filePath: saveDialogState.filePath ?? ''
    }
  }
}

export const screen = {
  getAllDisplays(): Array<{ workArea: typeof windowState.bounds }> {
    return [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }]
  }
}

export const shell = {
  async openExternal(): Promise<void> {}
}

/** Carpeta de datos propia de cada archivo de pruebas, para que no compartan registros */
const userDataFolder: string = mkdtempSync(path.join(tmpdir(), 'albion-datos-'))

function ignorePromiseCallbacks(): void {}

export const app = {
  commandLine: { appendSwitch(): void {} },
  disableHardwareAcceleration(): void {},
  on(): void {},
  requestSingleInstanceLock(): boolean {
    return true
  },
  quit(): void {},
  getPath(): string {
    return userDataFolder
  },
  /** Nunca se completa: cada prueba arranca solo las partes que necesita */
  whenReady(): Promise<void> {
    return new Promise(ignorePromiseCallbacks)
  }
}
