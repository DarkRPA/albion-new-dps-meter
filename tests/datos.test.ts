import { beforeEach, describe, expect, it } from 'vitest'
import { reduceItems, reduceSpells } from '../scripts/reducirDatosEstaticos'
import { Spell } from '../src/main/backend/models/damage/Spell'
import { Item } from '../src/main/backend/models/inventory/Item'
import {
  AXE_ITEM_ID,
  dealDamage,
  FIRST_MAP,
  FIRST_SPELL_ID,
  invokeChannel,
  joinMap,
  LOCAL_PLAYER,
  startApplication
} from './apoyo/sesion'

const BASIC_ATTACK_ID = -1

describe('Reducción de los datos estáticos', function () {
  it('deja en los objetos solo lo que utiliza la aplicación', function () {
    const fullItem = {
      UniqueName: 'T3_MAIN_AXE',
      Index: '8406',
      LocalizedNames: { 'ES-ES': 'Hacha', 'EN-US': 'Axe' },
      LocalizedDescriptions: { 'ES-ES': 'Texto largo' }
    }

    expect(reduceItems([fullItem, { UniqueName: 'SIN_NOMBRE', LocalizedNames: null }])).toEqual([
      { UniqueName: 'T3_MAIN_AXE', LocalizedNames: { 'ES-ES': 'Hacha' } },
      { UniqueName: 'SIN_NOMBRE', LocalizedNames: null }
    ])
  })

  it('deja en los hechizos solo lo que utiliza la aplicación y conserva sus ID', function () {
    const fullSpell = {
      uniqueName: 'BOLA',
      iconUrl: 'https://icono',
      localizations: { es: 'Bola', en: 'Ball', de: 'Kugel' },
      definition: { '@uniquename': 'BOLA' }
    }

    const fullFile = { format: 'v3', spells: { '7': fullSpell } }

    expect(reduceSpells(fullFile)).toEqual({
      spells: {
        '7': {
          uniqueName: 'BOLA',
          iconUrl: 'https://icono',
          localizations: { es: 'Bola', en: 'Ball' }
        }
      }
    })
  })
})

describe('Reutilización de datos', function () {
  it('devuelve el mismo hechizo para el mismo ID', function () {
    const spell: Spell = Spell.getSpellFromID(FIRST_SPELL_ID)

    expect(Spell.getSpellFromID(FIRST_SPELL_ID)).toBe(spell)
    expect(spell.clone()).toBe(spell)
  })

  it('devuelve el mismo objeto para el mismo ID', function () {
    const item: Item = Item.getItem(AXE_ITEM_ID)

    expect(Item.getItem(AXE_ITEM_ID)).toBe(item)
    expect(item.clone()).toBe(item)
  })
})

describe('Ataques básicos', function () {
  beforeEach(function prepareSession() {
    startApplication()
    joinMap(FIRST_MAP)
  })

  it('aparecen en el desglose por habilidad', function () {
    dealDamage(LOCAL_PLAYER.worldId, 300, BASIC_ATTACK_ID)

    const abilities = invokeChannel<Record<string, unknown>>(
      'get-player-abilities',
      LOCAL_PLAYER.name
    )
    expect(Object.values(abilities)).toMatchObject([
      { localization: 'Ataque básico', ticks: 1, damage: 300 }
    ])
  })
})
