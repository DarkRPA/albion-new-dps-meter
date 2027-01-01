import { beforeEach, describe, expect, it } from 'vitest'
import { ViewController } from '../src/main/backend/view/ViewController'
import { createCombatDataController } from '../src/renderer/src/data-controller.mjs'
import { sentMessages } from './apoyo/electronSimulado'
import { advanceTime, invokeChannel, startApplication } from './apoyo/sesion'
import { receiveAnyMessage } from './apoyo/snifferSimulado'

beforeEach(startApplication)

describe('Estado de la captura', function () {
  it('pasa a "sin datos" a los 20 s de silencio y vuelve solo', function () {
    expect(invokeChannel('is-receiving-data')).toBe(false)
    receiveAnyMessage()
    expect(invokeChannel('is-receiving-data')).toBe(true)
    advanceTime(20000)
    expect(invokeChannel('is-receiving-data')).toBe(true)
    advanceTime(1)
    expect(invokeChannel('is-receiving-data')).toBe(false)
    receiveAnyMessage()
    expect(invokeChannel('is-receiving-data')).toBe(true)
  })

  it('solo avisa a la interfaz cuando cambia, también sin haber entrado en un mapa', function () {
    ViewController.instance.sendPendingChanges()
    sentMessages.length = 0
    receiveAnyMessage()
    ViewController.instance.sendPendingChanges()
    receiveAnyMessage()
    ViewController.instance.sendPendingChanges()

    expect(sentMessages).toHaveLength(1)
    expect(sentMessages[0].data).toMatchObject({ areas: ['controls'] })
  })

  it('la interfaz lo consulta antes del primer mapa, sin pedir nada más', async function () {
    const requests: Array<string> = []
    const controller = createCombatDataController({
      async isReceivingData(): Promise<boolean> {
        requests.push('captura')
        return true
      },
      async getPlayers(): Promise<Array<string>> {
        requests.push('jugadores')
        return []
      }
    })
    controller.start()
    await controller.invalidate({ areas: ['controls'] })

    expect(controller.read('receiving')).toBe(true)
    expect(requests).not.toContain('jugadores')
  })
})
