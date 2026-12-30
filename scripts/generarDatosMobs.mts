import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Genera mobs.json, el catálogo de criaturas que utiliza la aplicación para reconocer a los bosses.
 *
 * Uso: node scripts/generarDatosMobs.mts CARPETA
 * La carpeta debe tener mobs.json y localization.json de https://github.com/ao-data/ao-bin-dumps
 */

interface DumpedMob {
  '@uniquename': string
  '@mobtypecategory'?: string
  '@hitpointsmax': string
  '@namelocatag'?: string
}

interface DumpedTranslation {
  '@xml:lang': string
  seg?: string
}

interface DumpedText {
  '@tuid': string
  tuv?: DumpedTranslation | Array<DumpedTranslation>
}

/** Una criatura. Su posición en la lista es su ID, por eso no se puede eliminar ninguna */
interface StaticMob {
  uniqueName: string
  category: string
  maxHitPoints: number
  localizations: Record<string, string>
}

const OUTPUT_FILE: string = path.join(
  import.meta.dirname,
  '../src/main/backend/models/static/mobs.json'
)
/** Código de cada idioma en Albion y en la aplicación */
const LANGUAGES: Record<string, string> = { 'ES-ES': 'es', 'EN-US': 'en' }

function readJson(filePath: string): unknown {
  return JSON.parse(readFileSync(filePath, 'utf8'))
}

/**
 * Se queda con los idiomas que utiliza la aplicación
 * @param text Un texto con todas sus traducciones
 * @returns Las traducciones, indexadas por el código de idioma de la aplicación
 */
function selectTranslations(text: DumpedText): Record<string, string> {
  const translations: Record<string, string> = {}
  const dumpedTranslations = Array.isArray(text.tuv) ? text.tuv : [text.tuv]
  for (const translation of dumpedTranslations) {
    if (translation?.seg == undefined) continue

    const language: string | undefined = LANGUAGES[translation['@xml:lang']]
    if (language != undefined) translations[language] = translation.seg
  }
  return translations
}

function readTextsByTag(filePath: string): Map<string, DumpedText> {
  const dump = readJson(filePath) as { tmx: { body: { tu: Array<DumpedText> } } }
  const textsByTag: Map<string, DumpedText> = new Map()
  for (const text of dump.tmx.body.tu) {
    textsByTag.set(text['@tuid'], text)
  }
  return textsByTag
}

/**
 * Busca el nombre de una criatura. Algunas no indican su etiqueta y usan la que corresponde a su identificador
 * @param mob La criatura
 * @param textsByTag Todos los textos del juego
 * @returns Las traducciones del nombre, vacías si no tiene
 */
function findMobName(
  mob: DumpedMob,
  textsByTag: Map<string, DumpedText>
): Record<string, string> {
  for (const tag of [mob['@namelocatag'], `@MOB_${mob['@uniquename']}`]) {
    const text: DumpedText | undefined = tag == undefined ? undefined : textsByTag.get(tag)
    if (text != undefined) return selectTranslations(text)
  }
  return {}
}

function createStaticMobs(dumpFolder: string): Array<StaticMob> {
  const dump = readJson(path.join(dumpFolder, 'mobs.json')) as { Mobs: { Mob: Array<DumpedMob> } }
  const textsByTag = readTextsByTag(path.join(dumpFolder, 'localization.json'))

  const staticMobs: Array<StaticMob> = []
  for (const mob of dump.Mobs.Mob) {
    staticMobs.push({
      uniqueName: mob['@uniquename'],
      category: mob['@mobtypecategory'] ?? '',
      maxHitPoints: Number(mob['@hitpointsmax']),
      localizations: findMobName(mob, textsByTag)
    })
  }
  return staticMobs
}

/** Escribe una criatura por línea, para que git muestre qué cambia en cada actualización del juego */
function writeStaticMobs(staticMobs: Array<StaticMob>): void {
  const lines: Array<string> = []
  for (const mob of staticMobs) {
    lines.push(JSON.stringify(mob))
  }
  writeFileSync(OUTPUT_FILE, `[\n${lines.join(',\n')}\n]\n`)
}

const dumpFolder: string | undefined = process.argv[2]
if (dumpFolder == undefined) {
  console.error('Uso: node scripts/generarDatosMobs.mts CARPETA')
  process.exitCode = 1
} else {
  const staticMobs: Array<StaticMob> = createStaticMobs(dumpFolder)
  writeStaticMobs(staticMobs)
  console.log(`${staticMobs.length} criaturas guardadas en ${OUTPUT_FILE}`)
}
