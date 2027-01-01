import { describe, expect, it } from 'vitest'
import { bossDiscordSummary, sessionDiscordSummary } from '../src/renderer/src/discord-summary.mjs'
import { chestListHtml, dungeonTypes, filterDungeons, filterRecordsByTab, recordsHtml } from '../src/renderer/src/dungeons-view.mjs'
import { confirmButton } from '../src/renderer/src/format.mjs'
import { acceptButtonHtml, comparisonHtml } from '../src/renderer/src/loot-view.mjs'

const ZONE = { id: 'a', kind: 'randomDungeon', mode: 'solo', startedAt: 0, isChecked: false }
const CHECK = { items: [], missingItems: 0, pendingItems: 0, unseenChests: 0, unknownItems: 0 }

describe('Botones que piden confirmación', function () {
  it('cambian de texto al esperar el segundo clic', function () {
    expect(confirmButton('borrar', 'Eliminar', '¿Seguro?', false)).toContain('Eliminar')
    expect(confirmButton('borrar', 'Eliminar', '¿Seguro?', true)).toContain('¿Seguro?')
  })
})

describe('Pantalla de comparación', function () {
  const RUNE = {
    name: 'Runa',
    tier: 'T5',
    quantity: 4186,
    foundQuantity: 1200,
    estimatedValue: 10,
    status: 'missing',
    sources: [
      { recordId: 'b', chestNumber: 2, rarity: 'rare' },
      { recordId: 'b', playerName: 'Pepe', quantity: 74 }
    ]
  }
  const ROAD = { ...ZONE, id: 'b', kind: 'openWorld', zoneName: 'Camino' }

  it('ofrece dar por comprobados los registros elegidos solo si alguno no lo está', function () {
    expect(acceptButtonHtml([ZONE], ['a'], false)).toContain('mark-loot-as-checked')
    const checkedZone = { ...ZONE, isChecked: true }
    expect(acceptButtonHtml([checkedZone, ROAD], ['a'], false)).toBe('')
  })

  it('muestra icono y la cantidad que falta, con el resto en el texto de ayuda', function () {
    const html: string = comparisonHtml([ROAD], ['b'], { ...CHECK, items: [RUNE], missingItems: 1 })
    const description = [
      'Runa (T5)',
      'En el gremio: 1200 de 4186 · Faltan 2986',
      'Valor de lo que falta: 29,9 k',
      'Salió en: Cofre 2 · Suelo: Pepe (74)'
    ].join('\n')
    expect(html).toContain('<b class="item-quantity" aria-hidden="true">2986</b>')
    expect(html).toContain(`data-tooltip="${description}"`)
    expect(html).toContain(`aria-label="${description}"`)
    expect(html.split(`data-tooltip="${description}"`)).toHaveLength(2)
  })

  it('separa por jugador lo que ha recogido cada uno, sin quitarlo de los totales', function () {
    const sources = [
      { recordId: 'b', chestNumber: 2, rarity: 'rare' },
      { recordId: 'b', playerName: 'Ana', quantity: 1 },
      { recordId: 'b', playerName: 'Pepe', quantity: 74 },
      { recordId: 'a', playerName: 'Pepe', quantity: 6 }
    ]
    const bag = { ...RUNE, name: 'Bolsa', status: 'present', sources: [{ recordId: 'b', playerName: 'Pepe', quantity: 2 }] }
    const items = [{ ...RUNE, sources }, bag]
    const html: string = comparisonHtml([ZONE, ROAD], ['a', 'b'], { ...CHECK, items, missingItems: 1 })
    expect(html).toContain('Pepe <span class="muted">· 2 tipos del suelo</span>')
    expect(html).toContain('Ana <span class="muted">· 1 tipo del suelo</span>')
    expect(html.indexOf('Pepe <span')).toBeLessThan(html.indexOf('Ana <span'))
    expect(html.indexOf('Ana <span')).toBeLessThan(html.indexOf('✗ Falta'))
    expect(html).toContain('<li class="item-slot missing" data-tooltip="Runa (T5)\nPepe recogió 80 del suelo\n')
    expect(html).toContain('<b class="item-quantity" aria-hidden="true">80</b>')
    expect(html).toContain('<b class="item-quantity" aria-hidden="true">2986</b>')
  })

  it('no muestra secciones de jugadores si nadie ha recogido nada', function () {
    const chestItem = { ...RUNE, sources: [{ recordId: 'b', chestNumber: 2, rarity: 'rare' }] }
    const html: string = comparisonHtml([ROAD], ['b'], { ...CHECK, items: [chestItem], missingItems: 1 })
    expect(html).not.toContain('looter-group')
  })

  it('agrupa por estado y no muestra los grupos vacíos', function () {
    const presentItem = { ...RUNE, status: 'present', foundQuantity: 4186 }
    const items = [RUNE, presentItem, presentItem]
    const html: string = comparisonHtml([ROAD], ['b'], { ...CHECK, items, missingItems: 1 })
    expect(html).toContain('✗ Falta <span class="muted">· 1 tipo</span>')
    expect(html).toContain('✓ Está <span class="muted">· 2 tipos</span>')
    expect(html).not.toContain('Sin comprobar')
    expect(html).toContain('<b class="item-quantity" aria-hidden="true">4186</b>')
  })

  it('no afirma cuántos hay en el gremio si no se ha podido comprobar', function () {
    const pendingItem = { ...RUNE, status: 'pending', foundQuantity: 0 }
    const html: string = comparisonHtml([ROAD], ['b'], { ...CHECK, items: [pendingItem], pendingItems: 1 })
    expect(html).toContain('Sin comprobar · Salieron 4186')
    expect(html).not.toContain('En el gremio')
  })

  it('indica de qué registro es cada cofre cuando se comparan varios', function () {
    const html: string = comparisonHtml([ZONE, ROAD], ['a', 'b'], { ...CHECK, items: [RUNE], missingItems: 1 })
    expect(html).toContain('Salió en:\nCamino: Cofre 2 · Suelo: Pepe (74)')
  })
})

describe('Cofres de un registro', function () {
  const item = { name: 'Runa del gran maestro', tier: 'T7', quantity: 1500 }
  const chest = { number: 1, rarity: 'legendary', isOpened: true, items: [item], unknownItems: 0 }

  it('muestran icono y cantidad, con el nombre solo en el texto de ayuda', function () {
    const html: string = chestListHtml([chest])
    const description = 'Runa del gran maestro (T7) · 1500 unidades'
    expect(html).toContain('data-rarity="legendary"')
    expect(html).toContain(`data-tooltip="${description}"`)
    expect(html).toContain(`aria-label="${description}"`)
    expect(html).toContain('<b class="item-quantity" aria-hidden="true">1,5 k</b>')
    expect(html.split('Runa del gran maestro')).toHaveLength(3)
  })
})

describe('Resúmenes para Discord', function () {
  it('resume la sesión con la métrica elegida', function () {
    const text: string = sessionDiscordSummary({
      title: 'Sesión',
      elapsedMs: 3600000,
      fame: 2000,
      crediFame: 10,
      metric: { label: 'Curación', rateLabel: 'HPS' },
      players: [
        { name: 'Sanador', amount: 1500, rate: 30, share: 100 },
        { name: 'Ausente', amount: null, rate: null, share: undefined }
      ]
    })
    expect(text.split('\n')).toEqual([
      '**Sesión** · 01:00:00',
      'Fama: 2 k (2 k/h) · Credifama: 10',
      '',
      '**Curación** · HPS y aporte',
      'Sanador: 1,5 k · 30/s · 100 %'
    ])
  })

  it('resume un boss con su resultado', function () {
    const player = { name: 'Local', damage: 1000, combatDps: 50, deaths: 1 }
    const text: string = bossDiscordSummary({
      id: 1,
      name: 'Basilisco',
      result: 'defeated',
      durationMs: 20000,
      players: [player, { ...player, name: 'Aliado', deaths: 0 }]
    })
    expect(text.split('\n')).toEqual([
      '**Basilisco** · Derrotado · 00:00:20',
      '**DPS de la party** · 100/s entre todos',
      'Local: 50/s · 1 k de daño · 1 muerte',
      'Aliado: 50/s · 1 k de daño'
    ])
  })
})

describe('Lista de registros', function () {
  const base = {
    durationMs: 1800000,
    fame: 1000,
    crediFame: 0,
    startedAt: 0,
    floors: 1,
    chestsByRarity: {},
    value: { silver: 500, unvaluedItems: 0 }
  }
  const LIST_STATE = { openId: null, selectedIds: [], detailPlaceholder: '', isConfirming: false }
  const dungeons = [
    { ...base, id: 'a', kind: 'randomDungeon', mode: 'solo' },
    { ...base, id: 'b', kind: 'staticDungeon', mode: 'unknown', zoneName: 'Cueva' },
    { ...base, id: 'c', kind: 'randomDungeon', mode: 'solo' }
  ]

  it('se filtra por tipo, sin distinguir el nombre de la zona', function () {
    expect(dungeonTypes(dungeons)).toEqual(['Mazmorra en solitario', 'Mazmorra estática'])
    expect(filterDungeons(dungeons, 'Mazmorra estática')).toEqual([dungeons[1]])
    expect(filterDungeons(dungeons, '')).toHaveLength(3)
  })

  it('muestra la fama por hora y los totales de lo filtrado', function () {
    const html: string = recordsHtml(filterDungeons(dungeons, 'Mazmorra en solitario'), LIST_STATE)
    expect(html).toContain('<span>Mazmorras<b>2</b></span>')
    expect(html).toContain('01:00:00')
    expect(html).toContain('<span>Fama/h<b class="red">2 k</b></span>')
  })

  it('separa las mazmorras del mundo abierto', function () {
    const road = { ...base, id: 'd', kind: 'openWorld', mode: 'unknown', zoneName: 'Camino' }
    expect(filterRecordsByTab([...dungeons, road], 'dungeons')).toEqual(dungeons)
    expect(filterRecordsByTab([...dungeons, road], 'openWorld')).toEqual([road])
    expect(recordsHtml([road], LIST_STATE)).toContain('<span>Mapas<b>1</b></span>')
  })

  it('solo se pueden elegir los registros con botín', function () {
    const records = [{ ...dungeons[0], hasLoot: true }, { ...dungeons[1], hasLoot: false }]
    const html: string = recordsHtml(records, { ...LIST_STATE, selectedIds: ['a'] })
    expect(html).toContain('data-record-selection="a"')
    expect(html).toContain(' checked ')
    expect(html).not.toContain('data-record-selection="b"')
  })
})
