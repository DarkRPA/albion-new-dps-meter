import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Genera zonas.json, el listado de zonas que utiliza la aplicación para dar nombre a los mapas y reconocer las mazmorras
 * estáticas.
 *
 * Uso: node scripts/generarDatosZonas.mts ARCHIVO
 * El archivo es cluster/world.json de https://github.com/ao-data/ao-bin-dumps
 */

interface DumpedZone {
  '@id': string
  '@displayname': string
  '@type': string
}

interface StaticZone {
  id: string
  name: string
  type: string
}

const OUTPUT_FILE: string = path.join(
  import.meta.dirname,
  '../src/main/backend/models/static/zonas.json'
)

function createStaticZones(dumpFile: string): Array<StaticZone> {
  const dump = JSON.parse(readFileSync(dumpFile, 'utf8')) as {
    world: { clusters: { cluster: Array<DumpedZone> } }
  }

  const staticZones: Array<StaticZone> = []
  for (const zone of dump.world.clusters.cluster) {
    staticZones.push({ id: zone['@id'], name: zone['@displayname'], type: zone['@type'] })
  }
  return staticZones
}

/** Escribe una zona por línea, para que git muestre qué cambia en cada actualización del juego */
function writeStaticZones(staticZones: Array<StaticZone>): void {
  const lines: Array<string> = []
  for (const zone of staticZones) {
    lines.push(JSON.stringify(zone))
  }
  writeFileSync(OUTPUT_FILE, `[\n${lines.join(',\n')}\n]\n`)
}

const dumpFile: string | undefined = process.argv[2]
if (dumpFile == undefined) {
  console.error('Uso: node scripts/generarDatosZonas.mts ARCHIVO')
  process.exitCode = 1
} else {
  const staticZones: Array<StaticZone> = createStaticZones(dumpFile)
  writeStaticZones(staticZones)
  console.log(`${staticZones.length} zonas guardadas en ${OUTPUT_FILE}`)
}
