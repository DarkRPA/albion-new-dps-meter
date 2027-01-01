/* eslint-disable @typescript-eslint/explicit-function-return-type -- Módulo JavaScript vanilla; no admite anotaciones de retorno TypeScript. */
// Pantalla Mazmorras y textos de las zonas que comparte con Botín. Solo presenta lo que calcula main.
import { clock, esc, exact, fmt, percent, png } from './format.mjs'

export const rarityLabels = {
  common: 'común',
  uncommon: 'poco común',
  rare: 'raro',
  legendary: 'legendario',
  unknown: 'rareza desconocida'
}
const rarityPlurals = {
  common: 'comunes',
  uncommon: 'poco comunes',
  rare: 'raros',
  legendary: 'legendarios',
  unknown: 'de rareza desconocida'
}
const kindLabels = {
  staticDungeon: 'Mazmorra estática',
  corruptedDungeon: 'Mazmorra corrupta',
  hellgate: 'Hellgate',
  expedition: 'Expedición',
  mists: 'Mists',
  mistsDungeon: 'Mazmorra de las Mists',
  abyssalDepths: 'Abyssal Depths',
  dragonArea: 'Zona de dragón',
  openWorld: 'Mapa sin identificar'
}
const modeLabels = {
  solo: 'Mazmorra en solitario',
  group: 'Mazmorra de grupo',
  avalonian: 'Mazmorra avaloniana',
  unknown: 'Mazmorra aleatoria'
}
const qualityLabels = { 1: 'Normal', 2: 'Bueno', 3: 'Notable', 4: 'Excelente', 5: 'Obra maestra' }

export function zoneTitle({ kind, mode, zoneName }) {
  if (kind === 'openWorld' && zoneName) return zoneName
  const label = kind === 'randomDungeon' ? modeLabels[mode] : kindLabels[kind]
  return zoneName ? `${label} · ${zoneName}` : label
}

export function zoneDate({ startedAt }) {
  const date = new Date(startedAt)
  const isThisYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: isThisYear ? undefined : 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

// detailPlaceholder se muestra mientras no haya detalle: cargando o con un error.
export function dungeonsHtml(dungeons, openId, detail, detailPlaceholder) {
  let html = ''
  for (const dungeon of dungeons) {
    html += dungeonRecord(dungeon, dungeon.id === openId, detail ? dungeonDetail(detail) : detailPlaceholder)
  }
  return html
}

function dungeonRecord(dungeon, isOpen, detailHtml) {
  const state = dungeon.isActive ? '<span class="green">En curso</span> · ' : ''
  const floors = dungeon.floors > 1 ? ` · ${dungeon.floors} pisos` : ''
  return `<section class="boss-record"><div class="heading"><h3><button class="boss-title" data-dungeon="${esc(dungeon.id)}" aria-expanded="${isOpen}">${esc(zoneTitle(dungeon))}</button></h3><span class="muted small">${state}${esc(zoneDate(dungeon))}${floors}</span></div>${dungeonFacts(dungeon)}${isOpen ? detailHtml : ''}</section>`
}

function dungeonFacts(dungeon) {
  const { durationMs, fame, crediFame, totalChests, openedChests, value } = dungeon
  const chests = totalChests ? `${openedChests} de ${totalChests} abiertos` : 'ninguno'
  return `<div class="record-facts"><span>Tiempo<b>${clock(durationMs)}</b></span><span>Fama<b class="red">${fmt(fame)}</b></span><span>Credifama<b class="gold">${fmt(crediFame)}</b></span><span>Cofres<b>${chests}</b></span><span title="Suma del valor estimado por Albion para lo que había en los cofres que has abierto">Valor aprox.<b class="gold">${fmt(value.silver)}</b>${unvaluedNote(value)}</span></div>${rarityLine(dungeon.chestsByRarity)}`
}

// Sin este aviso, el total parecería completo.
function unvaluedNote({ unvaluedItems }) {
  if (!unvaluedItems) return ''
  return ` (${unvaluedItems} ${unvaluedItems === 1 ? 'objeto' : 'objetos'} sin valor conocido)`
}

function rarityLine(chestsByRarity) {
  let html = ''
  for (const [rarity, count] of Object.entries(chestsByRarity)) {
    if (!count) continue
    html += `<span data-rarity="${rarity}"><i class="rarity-dot"></i>${chestCount(rarity, count)}</span>`
  }
  return html ? `<div class="record-facts">${html}</div>` : ''
}

function chestCount(rarity, count) {
  return `${count} ${count === 1 ? rarityLabels[rarity] : rarityPlurals[rarity]}`
}

function dungeonDetail(detail) {
  return `<div class="record-tools"><button class="tool" data-action="export-dungeon">Exportar a JSON</button><button class="tool" data-action="copy-dungeon">Copiar para Discord</button></div>${partySection(detail.players)}${eventSection(detail)}${chestSection(detail)}`
}

function totalOf(players, field) {
  let total = 0
  for (const player of players) {
    total += player[field]
  }
  return total
}

function partySection(players) {
  if (!players.length) return recordSection('Party', '', '<p class="skills-empty">Nadie de la party ha peleado.</p>')
  const totalDamage = totalOf(players, 'damage')
  let rows = ''
  for (const player of players) {
    const share = totalDamage > 0 ? (player.damage / totalDamage) * 100 : 0
    rows += `<tr><td>${esc(player.name)}</td><td class="gold">${fmt(player.damage)}</td><td class="muted">${percent(share)}</td><td>${fmt(player.combatDps)}/s</td><td class="green">${fmt(Math.abs(player.healing))}</td><td>${fmt(player.damageTaken)}</td><td><span class="red">${exact(player.deaths)}</span></td></tr>`
  }
  const note = `${fmt(totalOf(players, 'combatDps'))}/s entre todos`
  return recordSection('DPS de la party', note, `<div class="table-scroll"><table class="boss-table" aria-label="DPS de la party"><thead><tr><th>JUGADOR</th><th>DAÑO</th><th>APORTE</th><th title="Daño entre el tiempo en que peleó alguien del grupo">DPS COMB.</th><th>CURACIÓN</th><th>RECIBIDO</th><th>MUERTES</th></tr></thead><tbody>${rows}</tbody></table></div>`)
}

export function recordSection(title, note, content) {
  return `<section class="record-section"><div class="heading"><h3>${esc(title)}</h3><span class="muted small">${esc(note)}</span></div>${content}</section>`
}

function eventSection({ events, chests }) {
  let items = ''
  for (const event of events) {
    const { text, color } = describeEvent(event, chests)
    items += `<li><time>${clock(event.timeMs)}</time><span class="${color}">${esc(text)}</span></li>`
  }
  return recordSection('Eventos', '', `<ol class="event-list">${items}</ol>`)
}

function describeEvent({ type, name, attackerName, floor, chestNumber }, chests) {
  const bossName = name ?? 'Boss desconocido'
  switch (type) {
    case 'entered':
      return { text: 'Entrada', color: 'muted' }
    case 'left':
      return { text: 'Salida', color: 'muted' }
    case 'floorChanged':
      return { text: `Piso ${floor}`, color: '' }
    case 'chestOpened':
      return { text: `Cofre ${chestNumber} abierto (${rarityLabels[chests[chestNumber - 1]?.rarity ?? 'unknown']})`, color: 'gold' }
    case 'bossStarted':
      return { text: `Empieza ${bossName}`, color: '' }
    case 'bossDefeated':
      return { text: `${bossName}, derrotado`, color: 'green' }
    case 'bossUnfinished':
      return { text: `${bossName}, sin derrotar`, color: 'red' }
    case 'death':
      return { text: `Muerte de ${name}${attackerName ? ` por ${attackerName}` : ''}`, color: 'red' }
    default:
      return { text: type, color: 'muted' }
  }
}

function chestSection({ chests }) {
  if (!chests.length) return ''
  return recordSection('Cofres', '', chestListHtml(chests))
}

export function chestListHtml(chests) {
  let html = ''
  for (const chest of chests) {
    html += `<article class="chest" data-rarity="${chest.rarity}"><h4>Cofre ${chest.number} <span class="muted">· ${rarityLabels[chest.rarity]}</span></h4>${chestContent(chest)}</article>`
  }
  return `<div class="chest-list">${html}</div>`
}

function chestContent({ isOpened, items, unknownItems }) {
  if (!items) {
    return `<p class="muted">${isOpened ? 'Abierto, pero no has visto su contenido.' : 'Sin abrir.'}</p>`
  }
  let rows = ''
  for (const item of items) {
    rows += `<li>${itemImage(item)}<span>${esc(itemLabel(item))}</span><b>×${exact(item.quantity)}</b></li>`
  }
  const warning = unknownItems ? `<p class="red">${unidentifiedItems(unknownItems)}</p>` : ''
  return `${rows ? `<ul>${rows}</ul>` : '<p class="muted">Sin objetos que registrar.</p>'}${warning}`
}

export function unidentifiedItems(count) {
  return count === 1 ? '1 objeto sin identificar' : `${count} objetos sin identificar`
}

export function itemImage(item) {
  return png(item.imageUrl, '', item.tier || '?', 'item-portrait')
}

// El nombre ya indica el tier con palabras; la etiqueta añade además el encantamiento.
export function itemLabel({ name, tier, quality }) {
  const details = []
  if (tier) details.push(tier)
  if (quality > 1) details.push(qualityLabels[quality])
  return details.length ? `${name} (${details.join(', ')})` : name
}

// Resumen para pegar en Discord, que da formato al texto entre asteriscos.
export function discordSummary(detail) {
  const { durationMs, fame, crediFame, floors, chests, players, events, value } = detail
  let openedChests = 0
  const counts = { common: 0, uncommon: 0, rare: 0, legendary: 0, unknown: 0 }
  for (const chest of chests) {
    counts[chest.rarity]++
    if (chest.isOpened) openedChests++
  }
  const rarities = []
  for (const [rarity, count] of Object.entries(counts)) {
    if (count) rarities.push(chestCount(rarity, count))
  }

  const lines = [
    `**${zoneTitle(detail)}** · ${zoneDate(detail)}`,
    `Tiempo: ${clock(durationMs)}${floors > 1 ? ` · ${floors} pisos` : ''}`,
    `Fama: ${fmt(fame)} · Credifama: ${fmt(crediFame)}`,
    `Cofres: ${openedChests} de ${chests.length} abiertos${rarities.length ? ` (${rarities.join(', ')})` : ''}`,
    `Valor aproximado: ${fmt(value.silver)}${unvaluedNote(value)}`
  ]
  const defeatedBosses = []
  for (const { type, name } of events) {
    if (type === 'bossDefeated') defeatedBosses.push(name ?? 'Boss desconocido')
  }
  if (defeatedBosses.length) lines.push(`Bosses: ${defeatedBosses.join(', ')}`)
  if (players.length) lines.push('', `**DPS de la party** · ${fmt(totalOf(players, 'combatDps'))}/s entre todos`)
  for (const { name, damage, combatDps, deaths } of players) {
    const deathText = deaths ? ` · ${deaths} ${deaths === 1 ? 'muerte' : 'muertes'}` : ''
    lines.push(`${name}: ${fmt(combatDps)}/s · ${fmt(damage)} de daño${deathText}`)
  }
  return lines.join('\n')
}
