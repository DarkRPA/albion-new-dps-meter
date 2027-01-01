/* eslint-disable @typescript-eslint/explicit-function-return-type -- Módulo JavaScript vanilla; no admite anotaciones de retorno TypeScript. */
// Pantalla Botín: lo que ha salido en los cofres y si está en el cofre del gremio.
import {
  chestListHtml,
  itemImage,
  itemLabel,
  recordSection,
  unidentifiedItems,
  zoneDate,
  zoneTitle
} from './dungeons-view.mjs'
import { esc, exact, fmt } from './format.mjs'

// El estado se lee también en el texto, para no depender de distinguir el rojo del verde.
const statusLabels = { missing: '✗ Falta', present: '✓ Está', pending: 'Sin comprobar' }

export function lootHtml(zones, selectedIds, details, check) {
  if (!selectedIds.length) {
    return `${zonePicker(zones, selectedIds)}<p class="skills-empty">Elige al menos una zona.</p>`
  }
  const checkHtml = check ? checkSection(check, details) : '<p class="skills-empty">Cargando…</p>'
  return `${zonePicker(zones, selectedIds)}${checkHtml}${chestSections(details)}`
}

function zonePicker(zones, selectedIds) {
  let buttons = ''
  for (const zone of zones) {
    const isSelected = selectedIds.includes(zone.id)
    buttons += `<button class="tool${isSelected ? ' active' : ''}" data-loot-zone="${esc(zone.id)}" aria-pressed="${isSelected}">${isSelected ? '✓ ' : ''}${esc(zoneTitle(zone))} <span class="muted">${esc(zoneDate(zone))}</span></button>`
  }
  return `<div class="zone-picker" role="group" aria-label="Zonas cuyo botín se comprueba">${buttons}</div>`
}

function checkSection(check, details) {
  let rows = ''
  for (const item of check.items) {
    rows += checkRow(item, details)
  }
  const table = rows
    ? `<div class="table-scroll"><table class="loot-table" aria-label="Comprobación del botín"><thead><tr><th>ESTADO</th><th>OBJETO</th><th>EN EL GREMIO</th><th>VALOR</th><th>SALIÓ EN</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '<p class="skills-empty">Estos cofres no tenían objetos que registrar.</p>'
  return `${guildTabNotice(check)}${table}`
}

function guildTabNotice({ guildTab, items, missingItems }) {
  if (!guildTab) {
    return '<p class="guild-tab">Abre en el cofre del gremio la pestaña donde se ha depositado el botín. La comprobación es automática.</p>'
  }
  const readTime = new Date(guildTab.readAt).toLocaleTimeString('es-ES', { timeStyle: 'short' })
  const result = missingItems
    ? `<b class="red">Faltan ${missingItems} de ${items.length} objetos</b>`
    : '<b class="green">Está todo</b>'
  const warning = guildTab.unknownItems
    ? ` <span class="red">La pestaña tiene ${unidentifiedItems(guildTab.unknownItems)}: vuelve a abrirla antes de dar algo por perdido.</span>`
    : ''
  return `<p class="guild-tab ${missingItems ? 'missing' : 'present'}">${result} · Pestaña «${esc(guildTab.name)}», leída a las ${readTime}. <span class="muted">Si se deposita algo más, vuelve a abrirla.</span>${warning}</p>`
}

function checkRow(item, details) {
  const { status, quantity, foundQuantity, estimatedValue, sources } = item
  const quantityText = status === 'pending' ? `— de ${exact(quantity)}` : `${exact(foundQuantity)} de ${exact(quantity)}`
  const value = estimatedValue ? fmt(estimatedValue * quantity) : '—'
  return `<tr class="${status}"><td><span class="item-status">${statusLabels[status]}</span></td><td><div class="item-cell">${itemImage(item)}<span class="item-name">${esc(itemLabel(item))}</span></div></td><td>${quantityText}</td><td>${value}</td><td>${esc(describeSources(sources, details))}</td></tr>`
}

// Con varias zonas elegidas, el número del cofre no basta para saber cuál es.
function describeSources(sources, details) {
  const descriptions = []
  for (const detail of details) {
    const chestNumbers = []
    for (const { recordId, chestNumber } of sources) {
      if (recordId === detail.id) chestNumbers.push(chestNumber)
    }
    if (!chestNumbers.length) continue
    const chests = `${chestNumbers.length === 1 ? 'Cofre' : 'Cofres'} ${chestNumbers.join(', ')}`
    descriptions.push(details.length > 1 ? `${zoneTitle(detail)}: ${chests.toLowerCase()}` : chests)
  }
  return descriptions.join(' · ')
}

function chestSections(details) {
  let html = ''
  for (const detail of details) {
    html += recordSection(`Cofres de ${zoneTitle(detail)}`, zoneDate(detail), chestListHtml(detail.chests))
  }
  return html
}
