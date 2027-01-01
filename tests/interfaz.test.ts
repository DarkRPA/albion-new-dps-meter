import { describe, expect, it } from 'vitest'
import { confirmButton } from '../src/renderer/src/format.mjs'
import { lootHtml } from '../src/renderer/src/loot-view.mjs'

const ZONE = { id: 'a', kind: 'randomDungeon', mode: 'solo', startedAt: 0, isChecked: false }
const CHECK = { items: [], missingItems: 0, pendingItems: 0, unseenChests: 0, unknownItems: 0 }

describe('Botones que piden confirmación', function () {
  it('cambian de texto al esperar el segundo clic', function () {
    expect(confirmButton('borrar', 'Eliminar', '¿Seguro?', false)).toContain('Eliminar')
    expect(confirmButton('borrar', 'Eliminar', '¿Seguro?', true)).toContain('¿Seguro?')
  })
})

describe('Pantalla Botín', function () {
  it('ofrece dar por comprobadas las zonas elegidas solo si alguna no lo está', function () {
    expect(lootHtml([ZONE], ['a'], [], CHECK, '', false)).toContain('mark-loot-as-checked')
    const checkedZone = { ...ZONE, isChecked: true }
    expect(lootHtml([checkedZone], ['a'], [], CHECK, '', false)).not.toContain('mark-loot')
  })
})
