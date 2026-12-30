/* eslint-disable @typescript-eslint/no-empty-function */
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
export const windowState = { isDestroyed: false }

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
    }
  }

  public isDestroyed(): boolean {
    return windowState.isDestroyed
  }
  public setIcon(): void {}
  public setMenu(): void {}
  public show(): void {}
  public on(): void {}
  public loadFile(): void {}
}

export const dialog = {
  showErrorBox(title: string, content: string): void {
    shownErrors.push(`${title}\n${content}`)
  }
}

function ignorePromiseCallbacks(): void {}

export const app = {
  commandLine: { appendSwitch(): void {} },
  disableHardwareAcceleration(): void {},
  on(): void {},
  quit(): void {},
  /** Nunca se completa: cada prueba arranca solo las partes que necesita */
  whenReady(): Promise<void> {
    return new Promise(ignorePromiseCallbacks)
  }
}
