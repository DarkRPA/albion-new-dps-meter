/* eslint-disable @typescript-eslint/explicit-function-return-type -- Módulo JavaScript vanilla; no admite anotaciones de retorno TypeScript. */
// Ventana de comparación: si lo que ha salido en los registros elegidos está en el cofre del gremio.
import { itemImage, itemLabel, unidentifiedItems, zoneTitle } from './dungeons-view.mjs'
import { confirmButton, esc, exact, fmt } from './format.mjs'

// El estado se lee también en el texto, para no depender de distinguir el rojo del verde.
const statusLabels = { missing: '✗ Falta', present: '✓ Está', pending: 'Sin comprobar' }

// isConfirming indica que se espera el segundo clic para dar el botín por comprobado.
export function comparisonHtml(records, selectedIds, check, isConfirming) {
  const selectedRecords = []
  let forgottenRecords = 0
  for (const record of records) {
    if (selectedIds.includes(record.id)) selectedRecords.push(record)
    else if (record.isAwaitingCheck) forgottenRecords++
  }
  return `${guildTabNotice(check, selectedRecords, forgottenRecords)}${checkTable(check.items, selectedRecords)}${acceptButton(selectedRecords, isConfirming)}`
}

// Si ya se sabe qué ha pasado con lo que falta, evita que el registro siga pendiente.
function acceptButton(selectedRecords, isConfirming) {
  for (const record of selectedRecords) {
    if (record.isChecked) continue
    return `<div class="record-tools">${confirmButton('mark-loot-as-checked', 'Dar por comprobado', 'Pulsa otra vez para confirmar', isConfirming)}</div>`
  }
  return ''
}

function checkTable(items, selectedRecords) {
  if (!items.length) return '<p class="skills-empty">Estos registros no tienen objetos que comparar.</p>'
  let rows = ''
  for (const item of items) rows += checkRow(item, selectedRecords)
  return `<div class="table-scroll"><table class="loot-table" aria-label="Comprobación del botín"><thead><tr><th>ESTADO</th><th>OBJETO</th><th>EN EL GREMIO</th><th title="De lo que falta o, si está todo, del total">VALOR</th><th>SALIÓ EN</th></tr></thead><tbody>${rows}</tbody></table></div>`
}

function guildTabNotice(check, selectedRecords, forgottenRecords) {
  const { guildTab } = check
  const scope = selectedRecords.length === 1 ? zoneTitle(selectedRecords[0]) : `${selectedRecords.length} registros`
  if (!guildTab) {
    return `<p class="guild-tab">${esc(scope)} · Abre en el cofre del gremio la pestaña donde se ha depositado el botín. La comprobación es automática.</p>`
  }
  const readTime = new Date(guildTab.readAt).toLocaleTimeString('es-ES', { timeStyle: 'short' })
  const { text, color, status } = checkVerdict(check)
  let warnings = ''
  for (const warning of checkWarnings(check, forgottenRecords)) {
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

function checkWarnings({ guildTab, pendingItems, unseenChests, unknownItems, hasSurplus }, forgottenRecords) {
  const warnings = []
  if (forgottenRecords) {
    const records = forgottenRecords === 1 ? '1 registro reciente' : `${forgottenRecords} registros recientes`
    warnings.push(`No has elegido ${records} con botín sin comprobar.`)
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
    warnings.push('Hay más cantidad de la que salió en los registros elegidos. Si se ha depositado botín de otro, elígelo también.')
  }
  return warnings
}

function checkRow(item, selectedRecords) {
  const { status, quantity, foundQuantity, estimatedValue, sources } = item
  const quantityText = status === 'pending' ? `— de ${exact(quantity)}` : `${exact(foundQuantity)} de ${exact(quantity)}`
  // En lo que falta interesa cuánto se ha perdido, no cuánto valía todo.
  const missingQuantity = quantity - foundQuantity
  const valuedQuantity = status === 'missing' ? missingQuantity : quantity
  const value = estimatedValue ? fmt(estimatedValue * valuedQuantity) : '—'
  const missingText = status === 'missing' ? `<small class="red">${missingQuantity === 1 ? 'Falta' : 'Faltan'} ${exact(missingQuantity)}</small>` : ''
  return `<tr class="${status}"><td><span class="item-status">${statusLabels[status]}</span></td><td><div class="item-cell">${itemImage(item)}<span class="item-name">${esc(itemLabel(item))}</span></div></td><td>${quantityText}${missingText}</td><td>${value}</td><td>${esc(describeSources(sources, selectedRecords))}</td></tr>`
}

// Con varios registros elegidos, el número del cofre no basta para saber cuál es.
function describeSources(sources, selectedRecords) {
  const descriptions = []
  for (const record of selectedRecords) {
    const places = describePlaces(sources, record.id)
    if (!places) continue
    descriptions.push(selectedRecords.length > 1 ? `${zoneTitle(record)}: ${places}` : places)
  }
  return descriptions.join(' · ')
}

function describePlaces(sources, recordId) {
  const chestNumbers = []
  const looters = []
  for (const source of sources) {
    if (source.recordId !== recordId) continue
    if (source.playerName) looters.push(`${source.playerName} (${exact(source.quantity)})`)
    else chestNumbers.push(source.chestNumber)
  }
  const places = []
  if (chestNumbers.length) places.push(`${chestNumbers.length === 1 ? 'Cofre' : 'Cofres'} ${chestNumbers.join(', ')}`)
  if (looters.length) places.push(`Suelo: ${looters.join(', ')}`)
  return places.join(' · ')
}
