import { describe, expect, it } from 'vitest'
import { bossDiscordSummary, sessionDiscordSummary } from '../src/renderer/src/discord-summary.mjs'
import { dungeonsHtml, dungeonTypes, filterDungeons } from '../src/renderer/src/dungeons-view.mjs'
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

describe('Lista de mazmorras', function () {
  const base = {
    durationMs: 1800000,
    fame: 1000,
    crediFame: 0,
    startedAt: 0,
    floors: 1,
    chestsByRarity: {},
    value: { silver: 500, unvaluedItems: 0 }
  }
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
    const html: string = dungeonsHtml(filterDungeons(dungeons, 'Mazmorra en solitario'), null, undefined, '', false)
    expect(html).toContain('<span>Mazmorras<b>2</b></span>')
    expect(html).toContain('01:00:00')
    expect(html).toContain('<span>Fama/h<b class="red">2 k</b></span>')
  })
})
