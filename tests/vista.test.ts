import { beforeEach, describe, expect, it } from 'vitest'
import { startNetworkCapture } from '../src/main/index'
import { ViewController } from '../src/main/backend/view/ViewController'
import { shownErrors, windowState } from './apoyo/electronSimulado'
import { captureState } from './apoyo/snifferSimulado'
import {
  ALLY,
  dealDamage,
  FIRST_MAP,
  invokeChannel,
  joinMap,
  joinParty,
  LOCAL_PLAYER,
  SECOND_MAP,
  sendToChannel,
  showCharacter,
  startApplication
} from './apoyo/sesion'

function isFoundInMap(name: string): unknown {
  return invokeChannel<{ idFound: unknown }>('get-damage', name).idFound
}

beforeEach(function prepareSession() {
  startApplication()
})

describe('Presencia en el mapa', function () {
  it('se envía como booleano y no como el jugador completo', function () {
    joinMap(FIRST_MAP)
    expect(isFoundInMap(LOCAL_PLAYER.name)).toBe(true)
  })

  it('reconoce a quien ya era visible al entrar en la party', function () {
    joinMap(FIRST_MAP)
    showCharacter(ALLY)
    joinParty([ALLY])

    expect(isFoundInMap(ALLY.name)).toBe(true)
  })

  it('deja de ser cierta cuando el jugador local cambia de mapa', function () {
    joinMap(FIRST_MAP)
    joinParty([ALLY])
    expect(isFoundInMap(ALLY.name)).toBe(false)

    showCharacter(ALLY)
    expect(isFoundInMap(ALLY.name)).toBe(true)

    joinMap(SECOND_MAP)
    expect(isFoundInMap(ALLY.name)).toBe(false)
  })

  it('se recupera si el miembro hace daño en el mapa actual', function () {
    joinMap(FIRST_MAP)
    joinParty([ALLY])
    showCharacter(ALLY)
    joinMap(SECOND_MAP)
    dealDamage(ALLY.worldId, 100)

    expect(isFoundInMap(ALLY.name)).toBe(true)
  })
})

describe('Estado de los controles', function () {
  it('informa de si el mapa ya se ha cargado', function () {
    expect(invokeChannel('is-map-loaded')).toBe(false)
    joinMap(FIRST_MAP)
    expect(invokeChannel('is-map-loaded')).toBe(true)
  })

  it('informa de si el modo Boss está activo', function () {
    joinMap(FIRST_MAP)
    sendToChannel('boss-mode', true)
    expect(invokeChannel('is-boss-mode')).toBe(true)

    sendToChannel('boss-mode', false)
    expect(invokeChannel('is-boss-mode')).toBe(false)
  })

  it('ignora una segunda activación del modo Boss', function () {
    joinMap(FIRST_MAP)
    dealDamage(LOCAL_PLAYER.worldId, 500)
    sendToChannel('boss-mode', true)
    sendToChannel('boss-mode', true)
    sendToChannel('boss-mode', false)

    expect(invokeChannel('is-boss-mode')).toBe(false)
    expect(invokeChannel<{ damage: number }>('get-damage', LOCAL_PLAYER.name).damage).toBe(500)
  })
})

describe('Arranque y cierre', function () {
  it('explica por qué no se puede capturar', function () {
    captureState.startError = new Error('No network interface could be opened.')
    startNetworkCapture()

    expect(shownErrors).toHaveLength(1)
    expect(shownErrors[0]).toContain('permisos')
    expect(shownErrors[0]).toContain('No network interface could be opened.')
  })

  it('no falla si llega un evento con la ventana cerrada', function () {
    windowState.isDestroyed = true
    ViewController.instance.sendMapChanged()
  })
})
