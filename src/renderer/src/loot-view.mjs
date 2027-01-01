/* eslint-disable @typescript-eslint/explicit-function-return-type -- Módulo JavaScript vanilla; no admite anotaciones de retorno TypeScript. */
// Pantalla de comparación: si lo que ha salido en los registros elegidos está en el cofre del gremio.
import { itemLabel, itemSlot, unidentifiedItems, zoneTitle } from './dungeons-view.mjs'
import { confirmButton, esc, exact, fmt } from './format.mjs'

// En el orden en que se muestran. El estado se lee también en el texto, para no depender de distinguir el rojo del verde.
const statusLabels = { missing: '✗ Falta', pending: 'Sin comprobar', present: '✓ Está' }

export function comparisonHtml(records, selectedIds, check) {
  const selectedRecords = []
  let forgottenRecords = 0
  for (const record of records) {
    if (selectedIds.includes(record.id)) selectedRecords.push(record)
    else if (record.isAwaitingCheck) forgottenRecords++
  }
  return guildTabNotice(check, selectedRecords, forgottenRecords) + itemGroups(check.items, selectedRecords)
}

// Si ya se sabe qué ha pasado con lo que falta, evita que el registro siga pendiente.
// isConfirming indica que se espera el segundo clic.
export function acceptButtonHtml(records, selectedIds, isConfirming) {
  for (const record of records) {
    if (record.isChecked || !selectedIds.includes(record.id)) continue
    return confirmButton('mark-loot-as-checked', 'Dar por comprobado', 'Pulsa otra vez para confirmar', isConfirming)
  }
  return ''
}

function itemGroups(items, selectedRecords) {
  if (!items.length) return '<p class="skills-empty">Estos registros no tienen objetos que comparar.</p>'
  let groups = ''
  for (const status of Object.keys(statusLabels)) groups += itemGroup(status, items, selectedRecords)
  return groups
}

function itemGroup(status, items, selectedRecords) {
  let slots = ''
  let count = 0
  for (const item of items) {
    if (item.status !== status) continue
    slots += itemSlot(item, exact(shownQuantity(item)), describeItem(item, selectedRecords))
    count++
  }
  if (!count) return ''
  return `<section class="check-group ${status}"><h3>${statusLabels[status]} <span class="muted">· ${exact(count)} ${count === 1 ? 'tipo' : 'tipos'}</span></h3><ul class="item-grid">${slots}</ul></section>`
}

// En lo que falta interesa cuánto se ha perdido, no cuánto salió.
function shownQuantity({ status, quantity, foundQuantity }) {
  return status === 'missing' ? quantity - foundQuantity : quantity
}

// Texto de ayuda de un objeto, con un dato por línea.
function describeItem(item, selectedRecords) {
  const lines = [itemLabel(item), describeQuantity(item)]
  if (item.estimatedValue) {
    const valueLabel = item.status === 'missing' ? 'Valor de lo que falta' : 'Valor'
    lines.push(`${valueLabel}: ${fmt(item.estimatedValue * shownQuantity(item))}`)
  }
  lines.push(describeSources(item.sources, selectedRecords))
  return lines.join('\n')
}

function describeQuantity(item) {
  const { status, quantity, foundQuantity } = item
  if (status === 'pending') return `Sin comprobar · Salieron ${exact(quantity)}`
  const found = `En el gremio: ${exact(foundQuantity)} de ${exact(quantity)}`
  if (status !== 'missing') return found
  const missingQuantity = shownQuantity(item)
  return `${found} · ${missingQuantity === 1 ? 'Falta' : 'Faltan'} ${exact(missingQuantity)}`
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

// Con varios registros elegidos, el número del cofre no basta para saber cuál es: cada registro ocupa una línea.
function describeSources(sources, selectedRecords) {
  const descriptions = []
  for (const record of selectedRecords) {
    const places = describePlaces(sources, record.id)
    if (!places) continue
    descriptions.push(selectedRecords.length > 1 ? `${zoneTitle(record)}: ${places}` : places)
  }
  const separator = selectedRecords.length > 1 ? '\n' : ' '
  return `Salió en:${separator}${descriptions.join('\n')}`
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
