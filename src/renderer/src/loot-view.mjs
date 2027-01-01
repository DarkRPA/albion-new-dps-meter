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
import { confirmButton, esc, exact, fmt } from './format.mjs'

// El estado se lee también en el texto, para no depender de distinguir el rojo del verde.
const statusLabels = { missing: '✗ Falta', present: '✓ Está', pending: 'Sin comprobar' }

// checkPlaceholder se muestra mientras no haya comprobación: cargando o con un error.
// isConfirming indica que se espera el segundo clic para dar el botín por comprobado.
export function lootHtml(zones, selectedIds, details, check, checkPlaceholder, isConfirming) {
  if (!selectedIds.length) {
    return `${zonePicker(zones, selectedIds)}<p class="skills-empty">Elige al menos una zona.</p>`
  }
  const checkHtml = check ? checkSection(check, details, zones, selectedIds) : checkPlaceholder
  return `${zonePicker(zones, selectedIds)}${checkHtml}${acceptButton(zones, selectedIds, isConfirming)}${chestSections(details)}`
}

// Si ya se sabe qué ha pasado con lo que falta, evita que la zona se siga proponiendo.
function acceptButton(zones, selectedIds, isConfirming) {
  for (const zone of zones) {
    if (!selectedIds.includes(zone.id) || zone.isChecked) continue
    return `<div class="record-tools">${confirmButton('mark-loot-as-checked', 'Dar por comprobado', 'Pulsa otra vez para confirmar', isConfirming)}</div>`
  }
  return ''
}

function zonePicker(zones, selectedIds) {
  let buttons = ''
  for (const zone of zones) {
    const isSelected = selectedIds.includes(zone.id)
    buttons += `<button class="tool${isSelected ? ' active' : ''}" data-loot-zone="${esc(zone.id)}" aria-pressed="${isSelected}">${isSelected ? '✓ ' : ''}${esc(zoneTitle(zone))} <span class="muted">${esc(zoneDate(zone))}${zone.isChecked ? ' · comprobada' : ''}</span></button>`
  }
  return `<div class="zone-picker" role="group" aria-label="Zonas cuyo botín se comprueba">${buttons}</div>`
}

function checkSection(check, details, zones, selectedIds) {
  let rows = ''
  for (const item of check.items) {
    rows += checkRow(item, details)
  }
  const table = rows
    ? `<div class="table-scroll"><table class="loot-table" aria-label="Comprobación del botín"><thead><tr><th>ESTADO</th><th>OBJETO</th><th>EN EL GREMIO</th><th title="De lo que falta o, si está todo, del total">VALOR</th><th>SALIÓ EN</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '<p class="skills-empty">Estos cofres no tenían objetos que registrar.</p>'
  return `${guildTabNotice(check, zones, selectedIds)}${table}`
}

function guildTabNotice(check, zones, selectedIds) {
  const { guildTab } = check
  if (!guildTab) {
    return '<p class="guild-tab">Abre en el cofre del gremio la pestaña donde se ha depositado el botín. La comprobación es automática.</p>'
  }
  const readTime = new Date(guildTab.readAt).toLocaleTimeString('es-ES', { timeStyle: 'short' })
  const { text, color, status } = checkVerdict(check)
  let scope = `${selectedIds.length} zonas`
  let forgottenZones = 0
  for (const zone of zones) {
    const isSelected = selectedIds.includes(zone.id)
    if (isSelected && selectedIds.length === 1) scope = zoneTitle(zone)
    if (!isSelected && zone.isAwaitingCheck) forgottenZones++
  }
  let warnings = ''
  for (const warning of checkWarnings(check, forgottenZones)) {
    warnings += `<li>${esc(warning)}</li>`
  }
  return `<div class="guild-tab ${status}"><p><b class="${color}">${esc(text)}</b> · ${esc(scope)} · Pestaña «${esc(guildTab.name)}», leída a las ${readTime}. <span class="muted">Si se deposita algo más, vuelve a abrirla.</span></p>${warnings ? `<ul>${warnings}</ul>` : ''}</div>`
}

// Solo dice que está todo si no queda ninguna duda.
export function checkVerdict({ items, missingItems, pendingItems, unseenChests, unknownItems }) {
  const total = `${items.length} ${items.length === 1 ? 'tipo' : 'tipos'} de objeto`
  if (missingItems) {
    return { text: `${missingItems === 1 ? 'Falta' : 'Faltan'} ${missingItems} de ${total}`, color: 'red', status: 'missing' }
  }
  if (pendingItems) return { text: `Sin comprobar ${pendingItems} de ${total}`, color: 'gold', status: '' }
  if (unseenChests || unknownItems) return { text: 'Está todo lo que se pudo ver', color: 'gold', status: '' }
  return { text: 'Está todo', color: 'green', status: 'present' }
}

function checkWarnings({ guildTab, pendingItems, unseenChests, unknownItems, hasSurplus }, forgottenZones) {
  const warnings = []
  if (forgottenZones) {
    const zones = forgottenZones === 1 ? '1 zona reciente' : `${forgottenZones} zonas recientes`
    warnings.push(`No has elegido ${zones} con botín sin comprobar.`)
  }
  if (guildTab.unknownItems) {
    warnings.push(`La pestaña tiene ${unidentifiedItems(guildTab.unknownItems)}. Vuelve a abrirla.`)
  } else if (pendingItems) {
    warnings.push('La pestaña se leyó antes de abrir algunos cofres. Vuelve a abrirla.')
  }
  if (unseenChests) {
    const chests = unseenChests === 1 ? '1 cofre abierto' : `${unseenChests} cofres abiertos`
    warnings.push(`No has visto el contenido de ${chests}.`)
  }
  if (unknownItems) warnings.push(`En los cofres había ${unidentifiedItems(unknownItems)}.`)
  if (hasSurplus) {
    warnings.push('Hay más cantidad de la que salió en las zonas elegidas. Si se ha depositado botín de otra, elígela también.')
  }
  return warnings
}

function checkRow(item, details) {
  const { status, quantity, foundQuantity, estimatedValue, sources } = item
  const quantityText = status === 'pending' ? `— de ${exact(quantity)}` : `${exact(foundQuantity)} de ${exact(quantity)}`
  // En lo que falta interesa cuánto se ha perdido, no cuánto valía todo.
  const missingQuantity = quantity - foundQuantity
  const valuedQuantity = status === 'missing' ? missingQuantity : quantity
  const value = estimatedValue ? fmt(estimatedValue * valuedQuantity) : '—'
  const missingText = status === 'missing' ? `<small class="red">${missingQuantity === 1 ? 'Falta' : 'Faltan'} ${exact(missingQuantity)}</small>` : ''
  return `<tr class="${status}"><td><span class="item-status">${statusLabels[status]}</span></td><td><div class="item-cell">${itemImage(item)}<span class="item-name">${esc(itemLabel(item))}</span></div></td><td>${quantityText}${missingText}</td><td>${value}</td><td>${esc(describeSources(sources, details))}</td></tr>`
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
