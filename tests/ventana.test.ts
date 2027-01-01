import { beforeEach, describe, expect, it } from 'vitest'
import { ConfigController } from '../src/main/backend/controllers/ConfigController'
import type { WindowState } from '../src/main/backend/models/config/IConfig'
import { chooseWindowBounds } from '../src/main/backend/view/WindowPlacement'
import { ViewController } from '../src/main/backend/view/ViewController'
import { windowListeners, windowState } from './apoyo/electronSimulado'
import { invokeChannel, startApplication } from './apoyo/sesion'

const SCREEN = { x: 0, y: 0, width: 1920, height: 1080 }
const SAVED: WindowState = { x: 100, y: 50, width: 1000, height: 700, isMaximized: false }

describe('Colocación de la ventana', function () {
  it('recupera el tamaño y la posición', function () {
    expect(chooseWindowBounds(SAVED, [SCREEN])).toEqual({ x: 100, y: 50, width: 1000, height: 700 })
  })

  it('usa el tamaño inicial la primera vez', function () {
    expect(chooseWindowBounds(undefined, [SCREEN])).toEqual({ width: 800, height: 600 })
  })

  it('se centra si estaba en un monitor que ya no existe', function () {
    expect(chooseWindowBounds({ ...SAVED, x: 2500 }, [SCREEN])).toEqual({ width: 1000, height: 700 })
  })

  it('se centra si su barra de título queda por encima de la pantalla', function () {
    expect(chooseWindowBounds({ ...SAVED, y: -300 }, [SCREEN])).toEqual({ width: 1000, height: 700 })
  })
})

describe('Ventana guardada', function () {
  beforeEach(startApplication)

  it('se guarda al cerrarla y no se pierde al cambiar otra preferencia', function () {
    ViewController.getInstance()
    windowState.bounds = { x: 10, y: 20, width: 900, height: 650 }
    windowState.isMaximized = true
    windowListeners.get('close')!()
    invokeChannel('update-config', { checkForUpdates: false })

    expect(ConfigController.getInstance().getConfig()).toEqual({
      checkForUpdates: false,
      window: { x: 10, y: 20, width: 900, height: 650, isMaximized: true }
    })
  })

  it('ignora unos valores incorrectos', function () {
    ConfigController.getInstance().updateConfig({
      window: { ...SAVED, width: 'ancho' } as unknown as WindowState
    })
    expect(ConfigController.getInstance().getConfig().window).toBeUndefined()
  })
})
