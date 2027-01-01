/* eslint-disable @typescript-eslint/no-empty-function */
import { Events } from '../../node_modules/ao-network-revitalized/dist/data/Events.js'
import { Operations } from '../../node_modules/ao-network-revitalized/dist/data/Operations.js'

export { Events, Operations }

export interface SimulatedMessage {
  properties: Record<string, unknown>
  parameters: Map<number, unknown>
}

interface MessageListener {
  (message: SimulatedMessage): void
}

export const eventListeners: Map<number, Set<MessageListener>> = new Map()
export const responseListeners: Map<number, MessageListener> = new Map()
export const captureState: { startError: Error | undefined } = { startError: undefined }

const anyMessageListeners: Set<() => void> = new Set()

/** Simula que llega un mensaje cualquiera de Albion */
export function receiveAnyMessage(): void {
  for (const listener of anyMessageListeners) {
    listener()
  }
}

/**
 * Sustituto de AlbionSniffer. No captura red: las pruebas lanzan los mensajes a mano.
 */
export class AlbionSniffer {
  public onEvent(code: number, listener: MessageListener): void {
    const listeners: Set<MessageListener> = eventListeners.get(code) ?? new Set()
    listeners.add(listener)
    eventListeners.set(code, listeners)
  }

  public onOperationResponse(code: number, listener: MessageListener): void {
    responseListeners.set(code, listener)
  }

  public onAnyMessage(listener: () => void): void {
    anyMessageListeners.clear()
    anyMessageListeners.add(listener)
  }

  public onError(): void {}

  public stop(): void {}

  public start(): void {
    if (captureState.startError != undefined) throw captureState.startError
  }
}
