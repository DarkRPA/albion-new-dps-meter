import { beforeEach, describe, expect, it } from 'vitest'
import { ViewController } from '../src/main/backend/view/ViewController'
import { sentMessages } from './apoyo/electronSimulado'
import { Events } from './apoyo/snifferSimulado'
import {
  ALLY,
  AXE_ITEM_ID,
  createEquipment,
  dealDamage,
  emitEvent,
  FIRST_MAP,
  joinMap,
  joinParty,
  LOCAL_PLAYER,
  sendToChannel,
  showCharacter,
  startApplication
} from './apoyo/sesion'

interface ChangeNotice {
  areas: Array<string>
  playerNames?: Array<string>
}

/** Envía los avisos pendientes y devuelve el último, si lo hay */
function takeNotice(): ChangeNotice | undefined {
  sentMessages.length = 0
  ViewController.instance.sendPendingChanges()
  return sentMessages[0]?.data as ChangeNotice | undefined
}

beforeEach(function prepareSession() {
  startApplication()
  joinMap(FIRST_MAP)
  joinParty([ALLY])
  showCharacter(ALLY)
  takeNotice()
})

describe('Avisos de cambios', function () {
  it('solo informa del tiempo cuando no ocurre nada', function () {
    expect(takeNotice()).toEqual({ areas: ['time'], playerNames: [] })
  })

  it('no envía nada en pausa', function () {
    sendToChannel('pause')
    takeNotice()

    expect(takeNotice()).toBeUndefined()
  })

  it('indica qué jugador ha hecho daño', function () {
    dealDamage(ALLY.worldId, 100)
    const notice: ChangeNotice = takeNotice()!

    expect(notice.areas).toEqual(expect.arrayContaining(['damage', 'history', 'abilities']))
    expect(notice.playerNames).toEqual([ALLY.name])
  })

  it('informa de las muertes, la fama y la credifama', function () {
    emitEvent(Events.KnockedDown, { knockedDownObjectId: LOCAL_PLAYER.worldId })
    emitEvent(Events.UpdateFame, { gainedFame: 100 })
    emitEvent(Events.UpdateReSpecPoints, { gainedReSpecPoints: 100 })

    expect(takeNotice()!.areas).toEqual(expect.arrayContaining(['deaths', 'fame', 'creditFame']))
  })

  it('informa cuando un miembro cambia de arma o aparece en el mapa', function () {
    emitEvent(Events.CharacterEquipmentChanged, {
      objectId: ALLY.worldId,
      equipment: createEquipment(AXE_ITEM_ID + 1)
    })
    expect(takeNotice()!.areas).toContain('damage')

    showCharacter(ALLY, 201)
    expect(takeNotice()!.areas).toContain('damage')
  })
})
