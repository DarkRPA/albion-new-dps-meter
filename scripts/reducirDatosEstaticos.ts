import type { Plugin } from 'vite'

/** Un objeto de items.json. Su posición en la lista es su ID, por eso no se puede eliminar ninguno */
interface StaticItem {
  UniqueName: string
  LocalizedNames: Record<string, string> | null
}

interface StaticSpell {
  uniqueName: string
  iconUrl: string
  localizations: Record<string, string>
}

interface StaticSpells {
  spells: Record<string, StaticSpell>
}

const ITEM_LANGUAGES: Array<string> = ['ES-ES']
const SPELL_LANGUAGES: Array<string> = ['es', 'en']

/**
 * Conserva únicamente los idiomas indicados
 * @param translations Todas las traducciones disponibles
 * @param languages Los códigos de los idiomas que utiliza la aplicación
 * @returns Las traducciones de esos idiomas, sin los que falten
 */
function keepLanguages(
  translations: Record<string, string>,
  languages: Array<string>
): Record<string, string> {
  const keptTranslations: Record<string, string> = {}
  for (const language of languages) {
    if (translations[language] != undefined) keptTranslations[language] = translations[language]
  }
  return keptTranslations
}

/**
 * Elimina de los objetos los campos que no utiliza la clase Item
 * @param items El contenido completo de items.json
 * @returns Los mismos objetos y en el mismo orden, solo con lo necesario
 */
export function reduceItems(items: Array<StaticItem>): Array<StaticItem> {
  const reducedItems: Array<StaticItem> = []
  for (const item of items) {
    reducedItems.push({
      UniqueName: item.UniqueName,
      LocalizedNames: item.LocalizedNames
        ? keepLanguages(item.LocalizedNames, ITEM_LANGUAGES)
        : null
    })
  }
  return reducedItems
}

/**
 * Elimina de los hechizos los campos que no utiliza la clase Spell
 * @param spellFile El contenido completo de spells.json
 * @returns Los mismos hechizos, indexados por su ID, solo con lo necesario
 */
export function reduceSpells(spellFile: StaticSpells): StaticSpells {
  const reducedSpells: Record<string, StaticSpell> = {}
  for (const [spellId, spell] of Object.entries(spellFile.spells)) {
    reducedSpells[spellId] = {
      uniqueName: spell.uniqueName,
      iconUrl: spell.iconUrl,
      localizations: keepLanguages(spell.localizations, SPELL_LANGUAGES)
    }
  }
  return { spells: reducedSpells }
}

/**
 * Reduce los datos estáticos al compilar. Los archivos originales no se modifican, así que se pueden seguir
 * actualizando igual que antes
 * @param code El contenido del archivo que Vite está procesando
 * @param filePath La ruta del archivo
 * @returns El contenido reducido o undefined si es otro archivo
 */
function reduceStaticFile(code: string, filePath: string): string | undefined {
  if (filePath.endsWith('/static/items.json')) return JSON.stringify(reduceItems(JSON.parse(code)))
  if (filePath.endsWith('/static/spells.json'))
    return JSON.stringify(reduceSpells(JSON.parse(code)))
  return undefined
}

/** Plugin de Vite que aplica {@link reduceStaticFile} antes de que Vite convierta el JSON en código */
export function createStaticDataPlugin(): Plugin {
  return {
    name: 'reducir-datos-estaticos',
    enforce: 'pre',
    transform: reduceStaticFile
  }
}
