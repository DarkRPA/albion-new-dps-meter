import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfigController } from '../src/main/backend/controllers/ConfigController'
import { FameRecorder } from '../src/main/backend/controllers/FameRecorder'
import { NetworkController } from '../src/main/backend/controllers/NetworkController'

let temporaryDirectory: string
let configPath: string

beforeEach(function createTemporaryDirectory() {
  temporaryDirectory = mkdtempSync(path.join(tmpdir(), 'albion-'))
  configPath = path.join(temporaryDirectory, 'config.json')
})

afterEach(function cleanUp() {
  rmSync(temporaryDirectory, { recursive: true })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function simulateLatestRelease(version: string): void {
  vi.stubGlobal('fetch', async function simulatedFetch() {
    return new Response(JSON.stringify({ tag_name: version }))
  })
}

describe('Configuración', function () {
  it('usa los valores predeterminados si no hay archivo', function () {
    expect(new ConfigController(configPath).getConfig()).toEqual({ checkForUpdates: true })
  })

  it('recuerda los cambios', function () {
    new ConfigController(configPath).updateConfig({ checkForUpdates: false })

    expect(new ConfigController(configPath).getConfig()).toEqual({ checkForUpdates: false })
  })

  it('ignora un archivo dañado o con valores incorrectos', function () {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    writeFileSync(configPath, '{ esto no es JSON')
    expect(new ConfigController(configPath).getConfig()).toEqual({ checkForUpdates: true })

    writeFileSync(configPath, '{ "checkForUpdates": "quizas" }')
    expect(new ConfigController(configPath).getConfig()).toEqual({ checkForUpdates: true })
  })
})

describe('Aviso de versión', function () {
  it('detecta una versión más reciente', async function () {
    simulateLatestRelease('v4.10.0')

    expect(await new NetworkController('4.9.3').getUpdateStatus()).toEqual({
      currentVersion: '4.9.3',
      latestVersion: '4.10.0',
      isUpdateAvailable: true
    })
  })

  it('no avisa con la misma versión ni con una anterior', async function () {
    simulateLatestRelease('v4.2.0')

    expect((await new NetworkController('4.2.0').getUpdateStatus()).isUpdateAvailable).toBe(false)
    expect((await new NetworkController('4.3.0').getUpdateStatus()).isUpdateAvailable).toBe(false)
  })

  it('no falla sin conexión', async function () {
    vi.spyOn(console, 'error').mockReturnValue(undefined)
    vi.stubGlobal('fetch', async function failedFetch() {
      throw new Error('sin conexión')
    })

    expect(await new NetworkController('4.2.0').getUpdateStatus()).toEqual({
      currentVersion: '4.2.0',
      latestVersion: undefined,
      isUpdateAvailable: false
    })
  })
})

describe('Grabadora de fama', function () {
  it('guarda una línea por evento, incluidos los números de 64 bits', function () {
    const recordPath: string = path.join(temporaryDirectory, 'fama.jsonl')
    const recorder = new FameRecorder(recordPath)
    recorder.record({ gainedFame: 10 }, new Map([[1, 25n]]))
    recorder.record({ gainedFame: 20 }, new Map())

    const lines: Array<string> = readFileSync(recordPath, 'utf8').trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0])).toMatchObject({
      properties: { gainedFame: 10 },
      parameters: { '1': '25' }
    })
  })

  it('no crea ningún archivo si no está activada', function () {
    new FameRecorder(undefined).record({ gainedFame: 10 }, new Map())

    expect(existsSync(path.join(temporaryDirectory, 'fama.jsonl'))).toBe(false)
  })
})
