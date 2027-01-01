/* eslint-disable @typescript-eslint/explicit-function-return-type -- Módulo JavaScript vanilla; no admite anotaciones de retorno TypeScript. */
// Pantalla Registros y textos de las zonas que comparte con la comparación. Solo presenta lo que calcula main.
import { clock, confirmButton, esc, exact, famePerHour, fmt, percent, png } from './format.mjs'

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

function dungeonType({ kind, mode }) {
  return kind === 'randomDungeon' ? modeLabels[mode] : kindLabels[kind]
}

// Tipos que aparecen en la lista, por orden alfabético.
export function dungeonTypes(dungeons) {
  const types = new Set()
  for (const dungeon of dungeons) types.add(dungeonType(dungeon))
  return [...types].sort()
}

// Un tipo vacío no filtra nada.
export function filterDungeons(dungeons, type) {
  if (!type) return dungeons
  const filteredDungeons = []
  for (const dungeon of dungeons) {
    if (dungeonType(dungeon) === type) filteredDungeons.push(dungeon)
  }
  return filteredDungeons
}

export function dungeonFilterOptions(types) {
  let options = '<option value="">Todos los tipos</option>'
  for (const type of types) options += `<option value="${esc(type)}">${esc(type)}</option>`
  return options
}

export function zoneTitle({ kind, mode, zoneName }) {
  if (kind === 'openWorld' && zoneName) return zoneName
  const label = dungeonType({ kind, mode })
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

export function filterRecordsByTab(records, tab) {
  const filteredRecords = []
  for (const record of records) {
    const isOpenWorld = record.kind === 'openWorld'
    if (isOpenWorld === (tab === 'openWorld')) filteredRecords.push(record)
  }
  return filteredRecords
}

// detailPlaceholder se muestra mientras no haya detalle: cargando o con un error.
// isConfirming indica que se espera el segundo clic para eliminar el registro abierto.
export function recordsHtml(records, { openId, detail, detailPlaceholder, isConfirming, selectedIds }) {
  let html = recordTotals(records)
  for (const record of records) {
    const isOpen = record.id === openId
    const detailHtml = detail ? recordDetail(detail, isConfirming) : detailPlaceholder
    html += recordCard(record, selectedIds.includes(record.id), isOpen, isOpen ? detailHtml : '')
  }
  return html
}

// Solo recibe registros de una misma pestaña.
function recordTotals(records) {
  const totals = { durationMs: 0, fame: 0, silver: 0, unvaluedItems: 0 }
  for (const { durationMs, fame, value } of records) {
    totals.durationMs += durationMs
    totals.fame += fame
    totals.silver += value.silver
    totals.unvaluedItems += value.unvaluedItems
  }
  const label = records[0]?.kind === 'openWorld' ? 'Mapas' : 'Mazmorras'
  return `<div class="record-facts list-totals"><span>${label}<b>${exact(records.length)}</b></span><span>Tiempo<b>${clock(totals.durationMs)}</b></span>${fameFacts(totals)}<span>Valor aprox.<b class="gold">${fmt(totals.silver)}</b>${unvaluedNote(totals)}</span></div>`
}

function fameFacts({ fame, durationMs }) {
  return `<span>Fama<b class="red">${fmt(fame)}</b></span><span>Fama/h<b class="red">${fmt(famePerHour(fame, durationMs))}</b></span>`
}

function recordCard(record, isSelected, isOpen, detailHtml) {
  const state = record.isActive ? '<span class="green">En curso</span> · ' : ''
  const floors = record.floors > 1 ? ` · ${record.floors} pisos` : ''
  const checked = record.isChecked ? ' · Botín comprobado' : ''
  return `<section class="boss-record"><div class="heading"><div class="record-title">${selectionBox(record, isSelected)}<h3><button class="boss-title" data-record="${esc(record.id)}" aria-expanded="${isOpen}">${esc(zoneTitle(record))}</button></h3></div><span class="muted small">${state}${esc(zoneDate(record))}${floors}${checked}</span></div>${recordFacts(record)}${detailHtml}</section>`
}

// Sin botín no hay nada que comparar.
function selectionBox(record, isSelected) {
  if (!record.hasLoot) return ''
  const label = `Comparar el botín de ${zoneTitle(record)}, ${zoneDate(record)}`
  return `<input type="checkbox" data-record-selection="${esc(record.id)}"${isSelected ? ' checked' : ''} aria-label="${esc(label)}" title="Elegir para comparar" />`
}

function recordFacts(record) {
  const { durationMs, crediFame, totalChests, openedChests, value } = record
  const chests = totalChests ? `${openedChests} de ${totalChests} abiertos` : 'ninguno'
  return `<div class="record-facts"><span>Tiempo<b>${clock(durationMs)}</b></span>${fameFacts(record)}<span>Credifama<b class="gold">${fmt(crediFame)}</b></span><span>Cofres<b>${chests}</b></span><span title="Suma del valor estimado por Albion para lo que había en los cofres que has abierto">Valor aprox.<b class="gold">${fmt(value.silver)}</b>${unvaluedNote(value)}</span></div>${rarityLine(record.chestsByRarity)}`
}

// Sin este aviso, el total parecería completo.
export function unvaluedNote({ unvaluedItems }) {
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

export function chestCount(rarity, count) {
  return `${count} ${count === 1 ? rarityLabels[rarity] : rarityPlurals[rarity]}`
}

function recordDetail(detail, isConfirming) {
  // El registro en curso sigue cambiando, así que no se puede eliminar.
  const removeButton = detail.isActive
    ? ''
    : confirmButton('remove-record', 'Eliminar', 'Pulsa otra vez para eliminar', isConfirming)
  return `<div class="record-tools"><button class="tool" data-action="export-record">Exportar a JSON</button><button class="tool" data-action="copy-record">Copiar para Discord</button>${removeButton}</div>${partySection(detail.players)}${eventSection(detail)}${chestSection(detail)}${pickupSectionHtml(detail.pickups)}`
}

export function totalOf(players, field) {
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
    html += `<article class="chest" data-rarity="${chest.rarity}"><h4>Cofre ${chest.number} <span class="muted">· <span class="rarity-name">${rarityLabels[chest.rarity]}</span></span></h4>${chestContent(chest)}</article>`
  }
  return `<div class="chest-list">${html}</div>`
}

function chestContent({ isOpened, items, unknownItems }) {
  if (!items) {
    return `<p class="muted">${isOpened ? 'Abierto, pero no has visto su contenido.' : 'Sin abrir.'}</p>`
  }
  const warning = unknownItems ? `<p class="red">${unidentifiedItems(unknownItems)}</p>` : ''
  return `${items.length ? itemGrid(items) : '<p class="muted">Sin objetos que registrar.</p>'}${warning}`
}

// Lo que ha recogido cada jugador: primero la party y después los demás.
export function pickupSectionHtml(pickups) {
  if (!pickups?.length) return ''
  const partyHtml = looterList(pickups, true)
  const othersHtml = looterList(pickups, false)
  const othersTitle = othersHtml ? '<h4 class="others-title muted">Otros jugadores</h4>' : ''
  return recordSection('Recogido del suelo', '', `${partyHtml}${othersTitle}${othersHtml}`)
}

function looterList(pickups, isPartyMember) {
  const itemsByPlayer = new Map()
  for (const pickup of pickups) {
    if (pickup.isPartyMember !== isPartyMember) continue
    if (!itemsByPlayer.has(pickup.playerName)) itemsByPlayer.set(pickup.playerName, new Map())
    addQuantity(itemsByPlayer.get(pickup.playerName), pickup)
  }
  let html = ''
  for (const [playerName, items] of itemsByPlayer) {
    html += `<article class="looter"><b>${esc(playerName)}</b>${itemGrid([...items.values()])}</article>`
  }
  return html
}

// Lo mismo recogido de varios sitios ocupa un solo hueco.
function addQuantity(items, pickup) {
  const quantity = (items.get(pickup.itemId)?.quantity ?? 0) + pickup.quantity
  items.set(pickup.itemId, { ...pickup, quantity })
}

function itemGrid(items) {
  let slots = ''
  for (const item of items) {
    const units = item.quantity === 1 ? 'unidad' : 'unidades'
    slots += itemSlot(item, fmt(item.quantity), `${itemLabel(item)} · ${exact(item.quantity)} ${units}`)
  }
  return `<ul class="item-grid">${slots}</ul>`
}

// Como en el juego: el icono con la cantidad en la esquina. El nombre aparece al pasar el ratón.
// className permite distinguir su estado.
export function itemSlot(item, quantityText, description, className = '') {
  const safeDescription = esc(description)
  return `<li class="${`item-slot ${className}`.trim()}" data-tooltip="${safeDescription}"><span role="img" aria-label="${safeDescription}">${itemImage(item)}</span><b class="item-quantity" aria-hidden="true">${esc(quantityText)}</b></li>`
}

export function unidentifiedItems(count) {
  return count === 1 ? '1 objeto sin identificar' : `${count} objetos sin identificar`
}

function itemImage(item) {
  return png(item.imageUrl, '', item.tier || '?', 'item-portrait')
}

// El nombre ya indica el tier con palabras; la etiqueta añade además el encantamiento.
export function itemLabel({ name, tier, quality }) {
  const details = []
  if (tier) details.push(tier)
  if (quality > 1) details.push(qualityLabels[quality])
  return details.length ? `${name} (${details.join(', ')})` : name
}
