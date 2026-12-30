import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  readRecordedMessages,
  type RecordedMessage
} from '../../src/main/backend/capture/RecordedGame'
import { advanceTime, emitEvent } from './sesion'
import { eventListeners, Events, Operations, responseListeners } from './snifferSimulado'

/** Totales calculados por el simulador, con los que se comparan los del medidor */
export interface ExpectedResult {
  durationMs: number
  players: Array<ExpectedPlayer>
  bosses: Array<ExpectedBoss>
}

export interface ExpectedPlayer {
  name: string
  damage: number
  healing: number
  damageTaken: number
  deaths: Array<{ timeMs: number; attackerName: string }>
}

export interface ExpectedBoss {
  name: string
  startedMs: number
  finishedMs: number
  damage: number
}

const RECORDINGS_FOLDER: string = path.join(__dirname, '../datos')
const EVENT_CODES: Record<string, number> = Events
const OPERATION_CODES: Record<string, number> = Operations

function emitMessage(message: RecordedMessage): void {
  if (message.kind == 'event') {
    const code: number = EVENT_CODES[message.name]
    // La aplicación no escucha todos los eventos, igual que con la red real
    if (eventListeners.has(code)) emitEvent(code, message.properties)
    return
  }
  const listener = responseListeners.get(OPERATION_CODES[message.name])!
  listener({ properties: message.properties, parameters: new Map() })
}

/**
 * Reproduce una grabación con el reloj de la prueba, sin esperar
 * @param fileName El archivo, dentro de tests/datos
 * @param untilMs El momento en el que detenerse. Si se omite, se reproduce entera
 */
export function playRecording(fileName: string, untilMs: number = Infinity): void {
  let elapsedMs: number = 0
  for (const message of readRecordedMessages(path.join(RECORDINGS_FOLDER, fileName))) {
    if (message.timeMs > untilMs) return

    advanceTime(message.timeMs - elapsedMs)
    elapsedMs = message.timeMs
    emitMessage(message)
  }
}

export function readExpectedResult(fileName: string): ExpectedResult {
  const lines: Array<string> = readFileSync(path.join(RECORDINGS_FOLDER, fileName), 'utf8')
    .trim()
    .split('\n')
  return JSON.parse(lines[lines.length - 1]).expected
}
