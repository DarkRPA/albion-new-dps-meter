/* eslint-disable @typescript-eslint/explicit-function-return-type -- Módulo JavaScript vanilla; no admite anotaciones de retorno TypeScript. */
import { createCombatDataController } from './data-controller.mjs'
import { bossDiscordSummary, dungeonDiscordSummary, sessionDiscordSummary } from './discord-summary.mjs'
import { dungeonFilterOptions, dungeonTypes, filterDungeons, filterRecordsByTab, recordsHtml } from './dungeons-view.mjs'
import { clock, esc, exact, famePerHour, finite, fmt, percent, png } from './format.mjs'
import { fillIcons, icon } from './icons.mjs'
import { acceptButtonHtml, checkVerdict, comparisonHtml } from './loot-view.mjs'
import { installTooltip, refreshTooltip } from './tooltip.mjs'

// Este archivo presenta los datos y envía acciones del usuario.
// data-controller.mjs se encarga de pedir y guardar las respuestas del back-end.
const root = document.getElementById('albion-nexus')
const api = window.mainApi
const data = createCombatDataController(api || {}, {
  onChange: handleDataChange,
  onError: handleDataError
})

function node(id) {
  return document.getElementById(id)
}

// get-players devuelve string[]; get-localplayer devuelve string | undefined.
function roster() {
  return data.getPlayerNames()
}

function key(area, name) {
  return data.playerKey(area, name)
}

function valueFor(area, name) {
  return data.read(key(area, name))
}

// Textos y valores de cada métrica. Main representa la curación con signo negativo.
const metrics = {
  damage: {
    label: 'Daño',
    rateLabel: 'DPS',
    color: 'gold',
    amountOf(stats) {
      return stats?.damage
    },
    rateOf(stats) {
      return stats?.dps
    }
  },
  healing: {
    label: 'Curación',
    rateLabel: 'HPS',
    color: 'green',
    amountOf(stats) {
      return healingMagnitude(stats?.healing)
    },
    rateOf(stats) {
      return healingMagnitude(stats?.hps)
    }
  },
  taken: {
    label: 'Daño recibido',
    rateLabel: 'Por segundo',
    color: 'red',
    amountOf(stats) {
      return stats?.damageTaken
    },
    rateOf(stats) {
      return stats?.damageTakenPerSecond
    }
  }
}

// Preferencias visuales locales. Si no se pueden leer o guardar, solo duran esta sesión.
const metricStorageKey = 'albion-nexus-metric'
const advancedStorageKey = 'albion-nexus-advanced'

function readPreference(storageKey) {
  try { return localStorage.getItem(storageKey) } catch { return null }
}

function savePreference(storageKey, value) {
  try { localStorage.setItem(storageKey, value) } catch { /* Preferencia disponible durante esta sesión. */ }
}

const savedMetric = readPreference(metricStorageKey)
let metric = Object.hasOwn(metrics, savedMetric) ? savedMetric : 'damage'
// Muerte cuyo repaso está abierto. Incluye a quién pertenece, para cerrarlo al cambiar de jugador o de boss.
let openDeath = null
let legacyBossRequested = false // Estado visual del último comando mientras main no responde a isBossMode.
let copiedSection = null // Pantalla a la que pertenece el resumen que se muestra para copiar a mano.
let scheduled = false
let isComparisonVisible = false // Si la comparación ocupa el lugar de la lista de registros.
let recordListScroll = 0 // Posición de la lista al abrir la comparación, para recuperarla al volver.
let dungeonFilter = '' // Tipo de mazmorra elegido en la lista. Vacío para mostrarlos todos.
// Momento del último reinicio que aún se puede deshacer. Main tiene la última palabra sobre el plazo.
let resetAt = null
let undoTimer
const undoDurationMs = 10000
// Un doble clic no debe contar como dos decisiones distintas.
const doubleClickMs = 500
let noticeTimer
let observedPlot
const graphObserver = new ResizeObserver(drawGraph)

// Último HTML escrito en cada elemento. No sirve comparar con innerHTML: el navegador
// lo normaliza y nunca coincide, así que se reconstruiría todo en cada refresco.
const lastWrittenHtml = new WeakMap()

function writeHtml(element, html) {
  if (lastWrittenHtml.get(element) === html) return
  element.innerHTML = html
  lastWrittenHtml.set(element, html)
}

function put(id, html) {
  const element = node(id)
  if (element) writeHtml(element, html)
}

function feedback(text) {
  clearTimeout(noticeTimer)
  node('feedback').textContent = text
  node('feedback').hidden = !text
  if (text) noticeTimer = setTimeout(hideFeedback, 5000)
}

function hideFeedback() {
  node('feedback').hidden = true
}

function chooseDefaultPlayer() {
  const ui = data.getView()
  if (!ui.advanced || ui.player) return
  const players = roster()
  const local = data.read('localPlayer')
  const candidate = players.includes(local) ? local : players[0]
  if (candidate) data.selectPlayer(candidate)
}

function offerUndo() {
  clearTimeout(undoTimer)
  resetAt = performance.now()
  undoTimer = setTimeout(withdrawUndo, undoDurationMs)
}

function withdrawUndo() {
  clearTimeout(undoTimer)
  resetAt = null
  scheduleRender()
}

async function undoReset() {
  if (performance.now() - resetAt < doubleClickMs) return
  withdrawUndo()
  const isRestored = await api.undoReset()
  feedback(isRestored ? 'Sesión recuperada' : 'Ya no se puede deshacer el reinicio.')
  if (isRestored) data.invalidate({ reset: true })
}

// Acción que espera un segundo clic. Incluye sobre qué actúa, para no confirmarla en otro registro.
let pendingConfirmation = null
let confirmationTimer
const confirmationMs = 5000

function confirmationKey(action, ids) {
  return JSON.stringify([action, ids])
}

function isConfirming(action, ids) {
  return pendingConfirmation?.key === confirmationKey(action, ids)
}

// Devuelve true con el segundo clic. Con el primero, pide confirmación.
function confirmAction(action, ids) {
  if (isConfirming(action, ids)) {
    if (performance.now() - pendingConfirmation.requestedAt < doubleClickMs) return false
    clearConfirmation()
    return true
  }
  clearTimeout(confirmationTimer)
  pendingConfirmation = { key: confirmationKey(action, ids), requestedAt: performance.now() }
  confirmationTimer = setTimeout(clearConfirmation, confirmationMs)
  scheduleRender()
  return false
}

function clearConfirmation() {
  clearTimeout(confirmationTimer)
  pendingConfirmation = null
  scheduleRender()
}

async function markLootAsChecked() {
  const selectedIds = data.getSelectedRecordIds()
  if (!confirmAction('mark-loot-as-checked', selectedIds)) return
  try {
    await api.markLootAsChecked(selectedIds)
    data.closeComparison()
    feedback('Botín dado por comprobado')
    data.invalidate({ areas: ['dungeons', 'loot'] })
  } catch (error) {
    console.error(error)
    data.closeComparison()
    feedback('No se ha podido guardar la comprobación.')
  }
}

// Agrupar respuestas que llegan juntas en un único repintado del navegador.
// requestAnimationFrame no es un reloj de sesión ni solicita nuevos datos.
function scheduleRender() {
  if (scheduled) return
  scheduled = true
  requestAnimationFrame(renderScheduled)
}

function renderScheduled() {
  scheduled = false
  render()
}

function handleDataChange(resource) {
  // Política de selección tras recibir datos; render() solo dibuja.
  if (['players', 'localPlayer'].includes(resource)) chooseDefaultPlayer()
  scheduleRender()
}

function handleDataError(resource, error) {
  const message = error instanceof Error ? error.message : String(error)
  if (/No handler registered|API_METHOD_UNAVAILABLE/.test(message)) return
  console.error(`No se pudo leer ${resource}:`, error)
  feedback('No se han podido actualizar algunos datos. Se conservan los últimos recibidos.')
}

function emptyResource(resource, text) {
  const status = data.status(resource)
  const message =
    status === 'error'
      ? 'No se pudieron cargar estos datos.'
      : status === 'unavailable'
        ? text
        : 'Cargando…'
  return `<p class="skills-empty">${esc(message)}</p>`
}

// Orden y aporte visual calculados con los últimos totales recibidos de main.
// Los jugadores sin datos quedan al final y muestran un aporte no disponible.
// Main representa la curación con signo negativo. Solo para mostrarla usamos
// su magnitud; la caché y los valores originales del back-end no se modifican.
function healingMagnitude(value) {
  return finite(value) ? Math.abs(value) : null
}

function rankedPlayers() {
  const players = []
  let total = 0
  for (const name of roster()) {
    const stats = valueFor('damage', name)
    const amount = metrics[metric].amountOf(stats)
    const rate = metrics[metric].rateOf(stats)
    players.push({ name, stats, amount: finite(amount) ? amount : null, rate })
    total += finite(amount) ? amount : 0
  }
  players.sort(comparePlayersByAmount)

  for (const player of players) {
    player.share = shareOfTotal(player.amount, total)
  }
  return players
}

function comparePlayersByAmount(firstPlayer, secondPlayer) {
  if (firstPlayer.amount === null) return secondPlayer.amount === null ? 0 : 1
  if (secondPlayer.amount === null) return -1
  return secondPlayer.amount - firstPlayer.amount
}

function shareOfTotal(amount, total) {
  if (amount === null) return undefined
  return total > 0 ? (amount / total) * 100 : 0
}

function playerTable(ui) {
  const players = rankedPlayers()
  if (!players.length) {
    return data.status('players') === 'ready'
      ? '<p class="skills-empty">Esperando jugadores…</p>'
      : emptyResource('players', 'La lista de jugadores no está disponible.')
  }
  let rows = ''
  for (const player of players) {
    rows += playerRow(player, ui)
  }
  return `<div class="table-scroll"><table aria-label="Estadísticas del grupo"><thead><tr><th>JUGADOR / ARMA</th><th>${metrics[metric].label.toUpperCase()}</th><th>APORTE</th><th>${metrics[metric].rateLabel.toUpperCase()}</th></tr></thead><tbody>${rows}</tbody></table></div>`
}

function playerRow({ name, stats, amount, rate, share }, ui) {
  const local = data.read('localPlayer')
  const bar = metric === 'damage' ? stats?.damageBarPercent : stats?.healingBarPercent
  const button = ui.advanced ? 'button' : 'span'
  const attrs = ui.advanced
    ? `data-player="${esc(name)}" aria-pressed="${ui.player === name}"`
    : ''
  const weapon = stats?.weaponName
  const missingMapId = name !== local && stats && !stats.idFound
  const mapWarning = missingMapId
    ? '<span class="player-warning" role="img" aria-label="El jugador no está en tu mapa actual" title="El jugador no está en tu mapa actual">' + icon('warning') + '</span>'
    : ''
  return `<tr class="${ui.advanced && ui.player === name ? 'selected' : ''}"><td>${finite(bar) ? `<span class="damage-bar" style="width:${Math.max(0, Math.min(100, bar))}%"></span>` : ''}<div class="player-name">${png(stats?.weaponImage, `Arma de ${name}`, name.slice(0, 2).toUpperCase())}<${button} ${attrs}>${esc(name)}${mapWarning}${name === local ? '<span class="muted small"> · Tú</span>' : ''}${ui.advanced && weapon ? `<small class="weapon-label muted">${esc(weapon)}</small>` : ''}</${button}></div></td><td>${fmt(amount)}</td><td class="muted">${percent(share)}</td><td>${fmt(rate)}${finite(rate) ? '/s' : ''}</td></tr>`
}

function inspector(ui) {
  if (!ui.player) return '<p class="skills-empty">Selecciona un jugador.</p>'
  const p = valueFor('damage', ui.player)
  const deaths = valueFor('deaths', ui.player)
  return `<span class="eyebrow">Detalle del jugador</span>${png(p?.weaponImage, `Arma de ${ui.player}`, ui.player.slice(0, 2).toUpperCase())}<h2>${esc(ui.player)}</h2>${p?.weaponName ? `<p class="muted small">${esc(p.weaponName)}</p>` : ''}<div class="detail-stat"><span>Daño infligido</span><strong class="gold">${fmt(p?.damage)}</strong></div><div class="detail-stat"><span>Curación total</span><strong class="green">${fmt(healingMagnitude(p?.healing))}</strong></div><div class="detail-stat"><span>Daño recibido</span><strong class="red">${fmt(p?.damageTaken)}</strong></div><div class="detail-stat" title="Daño entre el tiempo en que peleó este jugador"><span>DPS promedio</span><strong>${exact(p?.dps)}</strong></div><div class="detail-stat" title="Daño entre el tiempo en que peleó alguien del grupo. Sirve para comparar jugadores"><span>DPS de combate</span><strong>${exact(p?.combatDps)}</strong></div><div class="detail-stat death-count"><span>Muertes</span><strong class="red">${exact(deaths?.length)}</strong></div>${deaths ? `<p class="death-times">${deathTimes(deaths)}</p>` : '<p class="muted small">Datos de muertes no disponibles.</p>'}`
}

function deathTimes(deaths) {
  if (!deaths.length) return 'Sin muertes registradas'
  const times = []
  for (let i = 0; i < deaths.length; i++) {
    times.push(`<button data-death="${i}" title="Ver qué ocurrió">${clock(deaths[i].timestamp)}</button>`)
  }
  return times.join(' · ')
}

function abilityTable(result, resource) {
  if (!result) return emptyResource(resource, 'Datos de habilidades no disponibles.')
  const { label, color } = metrics[metric]
  const abilities = metric === 'taken' ? takenAbilityRows(result) : usedAbilityRows(result)
  if (!abilities.length)
    return `<p class="skills-empty">Sin ${label.toLowerCase()} por habilidades.</p>`
  abilities.sort(compareAbilitiesByAmount)

  let rows = ''
  for (const { name, attackerName, urlIcon, ticks, amount } of abilities) {
    const attacker = attackerName ? `<small class="muted"> · ${esc(attackerName)}</small>` : ''
    rows += `<tr><td>${png(urlIcon, name, name.slice(0, 1).toUpperCase(), 'skill-portrait')}</td><td>${esc(name)}${attacker}</td><td>${exact(ticks)}</td><td class="${color}">${exact(amount)}</td></tr>`
  }
  return `<div class="table-scroll"><table class="ability-table" aria-label="${label} por habilidad"><thead><tr><th><span class="sr-label">Icono</span></th><th>Habilidad</th><th>Impactos</th><th>${label} total</th></tr></thead><tbody>${rows}</tbody></table></div>`
}

// Main devuelve un diccionario por uniqueName, no un array ni una clase Spell.
// La métrica elegida decide si se muestran los impactos de daño o los de curación.
function usedAbilityRows(result) {
  const isHealing = metric === 'healing'
  const abilities = []
  for (const [uniqueName, ability] of Object.entries(result)) {
    const ticks = isHealing ? ability.healingTicks : ability.ticks
    const amount = isHealing ? healingMagnitude(ability.healing) : ability.damage
    if (!ticks) continue
    abilities.push({ name: ability.localization || uniqueName, urlIcon: ability.urlIcon, ticks, amount })
  }
  return abilities
}

function takenAbilityRows(result) {
  const abilities = []
  for (const { localization, attackerName, urlIcon, ticks, damage } of result) {
    abilities.push({ name: localization, attackerName, urlIcon, ticks, amount: damage })
  }
  return abilities
}

function compareAbilitiesByAmount(firstAbility, secondAbility) {
  return secondAbility.amount - firstAbility.amount
}

function evolution(playerName, resource, history, deaths) {
  if (!history) return emptyResource(resource, 'Historial de DPS no disponible.')
  if (!history.points.length) return '<p class="skills-empty">Aún no hay muestras de DPS.</p>'
  return `<div class="evolution" role="group" aria-label="Evolución de ${esc(playerName)}"><div class="evolution-plot"><svg class="dps-line" role="img" aria-label="Gráfico de barras del DPS promedio"></svg><div class="y-labels" aria-hidden="true"></div><div class="graph-targets"></div></div><div class="evolution-axis"></div></div><div class="chart-legend"><span><i class="legend-gold"></i>DPS promedio</span><span class="red">${icon('skull')}Muerte${deaths ? '' : ' · sin datos'}</span><span class="muted">Tiempo desde el comienzo</span></div>`
}

function breakdown(ui) {
  if (!ui.player) return ''
  const history = valueFor('history', ui.player)
  const deaths = valueFor('deaths', ui.player)
  const abilitiesResource = metric === 'taken' ? 'taken' : 'abilities'
  const skills = valueFor(abilitiesResource, ui.player)
  const isBossActive = data.read('bossMode')
  return playerDetail({
    playerName: ui.player,
    scope: isBossActive ? 'Boss activo' : 'Sesión, sin contar los bosses',
    evolutionHtml: evolution(ui.player, key('history', ui.player), history, deaths),
    deaths,
    abilitiesHtml: abilityTable(skills, key(abilitiesResource, ui.player))
  })
}

// Gráfica y habilidades de un jugador, en la sesión o en un boss terminado.
function playerDetail({ playerName, scope, evolutionHtml, deaths, abilitiesHtml }) {
  const metricName = metrics[metric].label
  return `<div class="session-strip"><h3>Evolución · ${esc(playerName)}</h3><span>DPS promedio</span></div>${evolutionHtml}${deathRecap(playerName, deaths)}<section class="global-skills"><div class="heading"><div><span class="eyebrow">Detalle del jugador / ${esc(playerName)}</span><h3>${esc(metricName)} por habilidad <span class="muted small">· ${esc(scope)}</span></h3></div></div>${abilitiesHtml}<p class="skills-note">Impactos corresponde a los ticks de ${metricName.toLowerCase()} registrados por el back-end.</p></section>`
}

// Datos del jugador cuyo detalle está en pantalla: el de la sesión o el de un boss terminado.
function visibleDetail() {
  const ui = data.getView()
  if (ui.section === 'Bosses') return visibleBossDetail(ui)
  if (ui.section !== 'Combate' || !ui.advanced || !ui.player) return undefined
  return {
    container: node('player-breakdown'),
    playerName: ui.player,
    history: valueFor('history', ui.player),
    deaths: valueFor('deaths', ui.player) || [],
    // El contador y el eje comparten exclusivamente el reloj recibido de main.
    endMs: data.read('time')
  }
}

function visibleBossDetail(ui) {
  const boss = findBoss(ui.bossId)
  const detail = data.read(data.bossDetailKey(ui.bossId, ui.bossPlayer))
  if (!boss || !detail) return undefined
  return {
    container: node('boss-history'),
    playerName: ui.bossPlayer,
    history: detail.history,
    deaths: detail.deaths,
    endMs: boss.durationMs
  }
}

function findBoss(bossId) {
  for (const boss of data.read('bossHistory') ?? []) {
    if (boss.id === bossId) return boss
  }
  return undefined
}

// Traducir muestras a coordenadas SVG. Las divisiones calculan posiciones y tamaños
// de barras; no recalculan DPS ni tiempo de juego. elapsedMs y averageDps vienen de main.
function drawGraph() {
  const detail = visibleDetail()
  const plot = detail?.container.querySelector('.evolution-plot')
  if (!plot || !detail.history?.points.length) return
  const { playerName, history, deaths, endMs } = detail
  // Solo geometría de presentación: cada barra representa una muestra de main.
  const width = plot.clientWidth,
    height = 150
  if (!width) return
  const svg = plot.querySelector('svg')
  if (!finite(endMs) || endMs < 0) {
    writeHtml(svg, '')
    writeHtml(plot.querySelector('.y-labels'), '')
    writeHtml(plot.querySelector('.graph-targets'), '')
    writeHtml(plot.parentElement.querySelector('.evolution-axis'), 'Esperando tiempo de sesión…')
    return
  }
  const scaleMs = endMs || 1 // Evitar división por cero sin alterar el tiempo mostrado.
  const points = visiblePoints(history.points, endMs)
  const ceiling = highestDps(points) * 1.1
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)

  let bars = ''
  for (let i = 0; i < points.length; i++) {
    bars += dpsBar(points, i, { width, height, scaleMs, ceiling })
  }
  let grid = ''
  for (const fraction of [0, 0.5, 1]) {
    grid += `<line x1="0" x2="${width}" y1="${height * fraction}" y2="${height * fraction}" class="evolution-grid"/>`
  }
  writeHtml(svg, `<title>DPS promedio por muestra de ${esc(playerName)}</title>${grid}${bars}`)

  const yLabels = `<span style="top:28px">${fmt(ceiling)}</span><span style="top:${28 + height / 2}px">${fmt(ceiling / 2)}</span><span style="top:${28 + height}px">${fmt(0)}</span>`
  writeHtml(plot.querySelector('.y-labels'), yLabels)
  writeHtml(plot.querySelector('.graph-targets'), deathMarks(deaths, endMs, scaleMs))

  let axis = ''
  for (const instant of [0, endMs / 3, (endMs * 2) / 3, endMs]) {
    axis += `<span>${clock(instant)}</span>`
  }
  writeHtml(plot.parentElement.querySelector('.evolution-axis'), axis)
}

// Muestras que caben en el eje de tiempo, ordenadas de la más antigua a la más reciente.
function visiblePoints(points, endMs) {
  const visible = []
  for (const point of points) {
    const isInRange = finite(point.elapsedMs) && point.elapsedMs >= 0 && point.elapsedMs <= endMs
    if (isInRange && finite(point.averageDps)) visible.push(point)
  }
  return visible.sort(comparePointsByTime)
}

function comparePointsByTime(firstPoint, secondPoint) {
  return firstPoint.elapsedMs - secondPoint.elapsedMs
}

function highestDps(points) {
  let highest = 1
  for (const point of points) {
    highest = Math.max(highest, point.averageDps)
  }
  return highest
}

function dpsBar(points, index, { width, height, scaleMs, ceiling }) {
  const point = points[index]
  const previousPoint = points[index - 1]
  const nextPoint = points[index + 1]
  const x = (point.elapsedMs / scaleMs) * width
  const previousGap = previousPoint
    ? ((point.elapsedMs - previousPoint.elapsedMs) / scaleMs) * width
    : Infinity
  const nextGap = nextPoint
    ? ((nextPoint.elapsedMs - point.elapsedMs) / scaleMs) * width
    : Infinity
  // El ancho es visual; no representa un intervalo de daño.
  const barWidth = Math.min(width, 18, Math.max(0.5, Math.min(previousGap, nextGap) * 0.8))
  const barHeight = Math.max(0, (point.averageDps / ceiling) * height)
  const left = Math.max(0, Math.min(width - barWidth, x - barWidth / 2))
  return `<rect x="${left}" y="${height - barHeight}" width="${barWidth}" height="${barHeight}" fill="var(--gold)"><title>${esc(clock(point.elapsedMs))} (${point.elapsedMs} ms) · ${esc(exact(point.averageDps))} DPS</title></rect>`
}

// Cada marca guarda la posición de su muerte en la lista recibida de main.
function deathMarks(deaths, endMs, scaleMs) {
  let marks = ''
  for (let i = 0; i < deaths.length; i++) {
    const { timestamp } = deaths[i]
    if (!finite(timestamp) || timestamp < 0 || timestamp > endMs) continue
    marks += `<span class="death-mark" style="left:${(timestamp / scaleMs) * 100}%"><button data-death="${i}" aria-label="Muerte en ${clock(timestamp)}.">${icon('skull')}</button></span>`
  }
  return marks
}

// Leer los últimos valores de la caché y escribirlos en el DOM.
// Si main devuelve el mismo tiempo, el contador muestra el mismo tiempo.
const scrollPanelIds = {
  Combate: 'combat-scroll',
  Bosses: 'bosses-view',
  Registros: 'records-scroll',
  Ajustes: 'settings-view'
}

function render() {
  const ui = data.getView()
  node('no-map-screen').hidden = ui.mapReady || ui.section !== 'Combate'
  if (ui.section !== copiedSection) node('copy-fallback').hidden = true
  const main = root.querySelector('main')
  const isComparing = ui.section === 'Registros' && ui.isComparing
  const scrollPanel = node(isComparing ? 'comparison-view' : scrollPanelIds[ui.section])
  const scroll = scrollPanel.scrollTop
  const focused = document.activeElement
  const focusKey = main.contains(focused) ? focusableAttribute(focused) : undefined
  const focusValue = focusKey && focused.getAttribute(focusKey)
  node('combat-view').hidden = ui.section !== 'Combate' || !ui.mapReady
  node('bosses-view').hidden = ui.section !== 'Bosses'
  node('settings-view').hidden = ui.section !== 'Ajustes'
  node('records-view').hidden = ui.section !== 'Registros'
  if (ui.section === 'Bosses') renderBossHistory()
  if (ui.section === 'Registros') renderRecords(ui)
  markPressedButton('section', ui.section)
  const advanced = root.querySelector('[data-action="advanced"]')
  advanced.classList.toggle('active', ui.advanced)
  advanced.setAttribute('aria-pressed', ui.advanced)
  node('players-layout').classList.toggle('basic-grid', !ui.advanced)
  node('player-inspector').hidden = !ui.advanced
  node('player-breakdown').hidden = !ui.advanced
  if (ui.section === 'Combate' && ui.mapReady) {
    const elapsedMs = data.read('time')
    const totalFame = data.read('fame')
    node('el-timer').textContent = clock(elapsedMs)
    node('el-fame').textContent = fmt(totalFame)
    node('el-fame-per-hour').textContent = fmt(famePerHour(totalFame, elapsedMs))
    node('el-credit').textContent = fmt(data.read('creditFame'))
    node('el-count').textContent = roster().length ? `/ ${roster().length} jugadores` : ''
    put('players-table', playerTable(ui))
    if (ui.advanced) {
      put('player-inspector', inspector(ui))
      put('player-breakdown', breakdown(ui))
    }
    put('boss-aside', bossAside())
  }
  showGraph()
  const boss = data.read('bossMode') ?? legacyBossRequested
  const bossName = data.read('bossName')
  const paused = data.read('paused')
  node('boss-banner').hidden = !boss
  node('boss-banner').textContent = `${bossName ? `Boss: ${bossName}` : 'Modo Boss activo'} · Se guarda aparte de la sesión`
  root.querySelector('[data-action="boss"]').setAttribute('aria-pressed', boss)
  root.querySelector('[data-action="reset"]').disabled = boss
  root.querySelector('[data-action="pause"]').disabled = boss || typeof paused !== 'boolean'
  root.querySelector('[data-action="copy"]').disabled = !roster().length
  node('reset-label').textContent = resetAt === null ? 'Reiniciar' : 'Deshacer'
  node('pause-label').textContent = paused ? 'Reanudar' : 'Pausar'
  root.querySelector('[data-action="pause"] [data-icon]').innerHTML = icon(
    paused ? 'play' : 'pause'
  )
  renderCaptureStatus(paused, data.read('receiving'))
  if (focusKey && !document.contains(focused)) {
    const selector = `[${focusKey}="${CSS.escape(focusValue)}"]`
    main.querySelector(selector)?.focus({ preventScroll: true })
  }
  scrollPanel.scrollTop = scroll
  if (ui.section === 'Registros') settleRecordsScreen(isComparing)
  refreshTooltip()
}

function renderCaptureStatus(paused, receiving) {
  const isSilent = receiving === false
  let text = 'Cargando…'
  if (paused) text = 'Pausado'
  else if (typeof receiving === 'boolean') text = isSilent ? 'Sin datos de Albion' : 'Recibiendo datos'
  node('el-status').textContent = text
  node('el-status').classList.toggle('red', !paused && isSilent)

  if (typeof receiving !== 'boolean') return
  node('waiting-status').textContent = isSilent
    ? 'No llega nada de Albion: comprueba que el juego está abierto'
    : 'Albion detectado: cambia de mapa'
}

function showGraph() {
  drawGraph()
  const plot = visibleDetail()?.container.querySelector('.evolution-plot')
  // Empezar a observar dibuja otra vez la gráfica: solo hace falta si se ha creado de nuevo.
  if (plot === observedPlot) return
  graphObserver.disconnect()
  observedPlot = plot
  if (plot) graphObserver.observe(plot)
}

// Recuerda, bajo la tabla de la sesión, el daño que no está sumado en ella.
function bossAside() {
  const summary = data.read('bossSummary')
  if (!summary?.count || data.read('bossMode')) return ''
  return `<button class="tool boss-aside" data-action="open-bosses">${icon('skull')}Bosses aparte: ${exact(summary.count)} · ${fmt(summary.damage)} de daño</button>`
}

// Atributo que permite volver a encontrar un botón después de redibujarlo.
function focusableAttribute(element) {
  for (const attribute of ['data-record', 'data-record-selection', 'data-player', 'data-boss-player', 'data-boss', 'data-death', 'data-action']) {
    if (element.hasAttribute(attribute)) return attribute
  }
  return undefined
}

// Marca como activo el botón del grupo que tiene el valor elegido.
function markPressedButton(group, selectedValue) {
  for (const button of root.querySelectorAll(`[data-${group}]`)) {
    const isSelected = button.getAttribute(`data-${group}`) === selectedValue
    button.classList.toggle('active', isSelected)
    button.setAttribute('aria-pressed', isSelected)
  }
}

const emptyRecordMessages = {
  dungeons: 'Todavía no hay mazmorras. Se registran solas al entrar en una.',
  openWorld: 'Todavía no hay mapas con botín. Se registran solos al abrir un cofre fuera de las mazmorras o cuando alguien recoge algo del suelo.'
}

function renderRecords(ui) {
  const records = visibleRecords(ui.recordTab)
  const selectedIds = data.getSelectedRecordIds()
  const detailKey = data.zoneDetailKey(ui.openRecordId)
  const html = records.length
    ? recordsHtml(records, {
        openId: ui.openRecordId,
        detail: data.read(detailKey),
        detailPlaceholder: emptyResource(detailKey, 'Este registro ya no está disponible.'),
        isConfirming: isConfirming('remove-record', [ui.openRecordId]),
        selectedIds
      })
    : emptyList('records', emptyRecordMessages[ui.recordTab])
  put('record-list', html)
  markPressedButton('record-tab', ui.recordTab)
  announce('selection-status', selectionText(selectedIds.length))
  root.querySelector('[data-action="compare"]').disabled = !selectedIds.length
  renderComparison(ui.isComparing, selectedIds)
}

// Escribir el mismo texto haría que los lectores de pantalla lo repitieran.
function announce(id, text) {
  if (node(id).textContent !== text) node(id).textContent = text
}

function selectionText(count) {
  if (!count) return 'Elige los registros cuyo botín quieras comparar'
  return count === 1 ? '1 registro elegido' : `${count} registros elegidos`
}

// Registros de la pestaña. En la de mazmorras actualiza las opciones del filtro y aplica la elegida.
// Si su tipo desaparece, vuelve a mostrarlo todo.
function visibleRecords(tab) {
  const records = filterRecordsByTab(data.read('records') ?? [], tab)
  const filter = node('dungeon-filter')
  if (tab !== 'dungeons') {
    filter.hidden = true
    return records
  }
  const types = dungeonTypes(records)
  if (!types.includes(dungeonFilter)) dungeonFilter = ''
  put('dungeon-filter', dungeonFilterOptions(types))
  filter.hidden = types.length < 2
  filter.value = dungeonFilter
  return filterDungeons(records, dungeonFilter)
}

function handleDungeonFilter(event) {
  dungeonFilter = event.target.value
  scheduleRender()
}

function handleRecordSelection(event) {
  const { recordSelection } = event.target.dataset
  if (recordSelection) data.toggleRecord(recordSelection)
}

function renderComparison(isComparing, selectedIds) {
  node('records-scroll').hidden = isComparing
  node('record-commands').hidden = isComparing
  node('comparison-view').hidden = !isComparing
  if (!isComparing) return
  const checkKey = data.lootCheckKey(selectedIds)
  const check = data.read(checkKey)
  const records = data.read('records') ?? []
  const html = check
    ? comparisonHtml(records, selectedIds, check)
    : emptyResource(checkKey, 'La comprobación no está disponible.')
  put('comparison-content', html)
  put('comparison-tools', check ? acceptButtonHtml(records, selectedIds, isConfirming('mark-loot-as-checked', selectedIds)) : '')
  // Región fija para los lectores de pantalla: el aviso visible se vuelve a crear en cada cambio.
  announce('comparison-status', check?.guildTab ? checkVerdict(check).text : '')
}

// Al pasar de la lista a la comparación, o al revés, lleva el foco a la pantalla nueva. La lista vuelve a donde estaba.
function settleRecordsScreen(isComparing) {
  if (isComparing === isComparisonVisible) return
  isComparisonVisible = isComparing
  if (!isComparing) node('records-scroll').scrollTop = recordListScroll
  const action = isComparing ? 'close-comparison' : 'compare'
  root.querySelector(`[data-action="${action}"]`).focus({ preventScroll: true })
}

// Una lista vacía es un resultado correcto; que no haya llegado todavía, o que falle, no.
function emptyList(resource, message) {
  if (data.status(resource) === 'ready') return `<p class="skills-empty">${esc(message)}</p>`
  return emptyResource(resource, 'Datos no disponibles.')
}

function renderBossHistory() {
  const bosses = data.read('bossHistory') ?? []
  root.querySelector('[data-action="export-bosses"]').disabled = !bosses.length
  if (!bosses.length) {
    put('boss-history', '<p class="skills-empty">Todavía no hay bosses. Se guardan solos cuando la party pelea con uno. Para otras criaturas, usa el botón Modo Boss.</p>')
    return
  }

  let html = ''
  for (const boss of bosses) {
    html += bossSummary(boss)
  }
  put('boss-history', html)
}

const bossResultLabels = {
  defeated: '<span class="green">Derrotado</span> · ',
  unfinished: '<span class="red">Sin derrotar</span> · ',
  unknown: ''
}

function bossTitle({ id, name }) {
  return name ? `${id}. ${name}` : `Boss ${id}`
}

function bossSummary(boss) {
  const ui = data.getView()
  const isOpen = ui.bossId === boss.id
  let rows = ''
  for (const player of boss.players) {
    rows += bossPlayerRow(player, isOpen, ui.bossPlayer)
  }
  const title = esc(bossTitle(boss))
  const finishTime = new Date(boss.finishedAt).toLocaleTimeString('es-ES', { timeStyle: 'short' })
  return `<section class="boss-record"><div class="heading"><h3><button class="boss-title" data-boss="${boss.id}" aria-expanded="${isOpen}">${title}</button></h3><span class="muted small">${bossResultLabels[boss.result]}${finishTime} · Duración ${clock(boss.durationMs)}</span></div><div class="table-scroll"><table class="boss-table" aria-label="Resumen de ${title}"><thead><tr><th>JUGADOR</th><th>DAÑO</th><th>AL BOSS</th><th>DPS</th><th title="Daño entre el tiempo en que peleó alguien del grupo">DPS COMB.</th><th>CURACIÓN</th><th>HPS</th><th>RECIBIDO</th><th>MUERTES</th></tr></thead><tbody>${rows}</tbody></table></div>${isOpen ? bossBreakdown(ui) : ''}</section>`
}

function bossPlayerRow(player, isOpen, selectedPlayer) {
  const { name, damage, bossDamage, dps, combatDps, healing, hps, damageTaken, deaths } = player
  const isSelected = isOpen && name === selectedPlayer
  const nameHtml = isOpen
    ? `<button data-boss-player="${esc(name)}" aria-pressed="${isSelected}">${esc(name)}</button>`
    : `<span>${esc(name)}</span>`
  return `<tr class="${isSelected ? 'selected' : ''}"><td><div class="player-name">${nameHtml}</div></td><td class="gold">${fmt(damage)}</td><td>${fmt(bossDamage)}</td><td>${fmt(dps)}/s</td><td>${fmt(combatDps)}/s</td><td class="green">${fmt(healingMagnitude(healing))}</td><td>${fmt(healingMagnitude(hps))}/s</td><td>${fmt(damageTaken)}</td><td><span class="red">${exact(deaths)}</span></td></tr>`
}

function bossBreakdown({ bossId, bossPlayer }) {
  const resource = data.bossDetailKey(bossId, bossPlayer)
  const detail = data.read(resource)
  return `<div class="record-tools"><button class="tool" data-action="copy-boss">Copiar para Discord</button></div><div class="player-breakdown">${playerDetail({
    playerName: bossPlayer,
    scope: 'Solo este boss',
    evolutionHtml: evolution(bossPlayer, resource, detail?.history, detail?.deaths),
    deaths: detail?.deaths,
    abilitiesHtml: abilityTable(metric === 'taken' ? detail?.takenAbilities : detail?.abilities, resource)
  })}</div>`
}

// Pulsar el boss abierto lo cierra. Al abrir otro se muestra a quien más daño ha hecho.
function toggleBoss(bossId) {
  if (data.getView().bossId === bossId) {
    data.selectBoss(null, null)
    return
  }
  data.selectBoss(bossId, findBoss(bossId)?.players[0]?.name ?? null)
}

async function exportBossHistory() {
  try {
    if (await api.exportBossHistory()) feedback('Historial de bosses exportado')
  } catch (error) {
    console.error(error)
    feedback('No se ha podido exportar el historial de bosses.')
  }
}

// Pulsar el registro abierto lo cierra.
function toggleRecordDetail(recordId) {
  data.openRecord(data.getView().openRecordId === recordId ? null : recordId)
}

async function exportRecord() {
  try {
    if (await api.exportDungeon(data.getView().openRecordId)) feedback('Registro exportado')
  } catch (error) {
    console.error(error)
    feedback('No se ha podido exportar el registro.')
  }
}

async function removeRecord() {
  const { openRecordId } = data.getView()
  if (!confirmAction('remove-record', [openRecordId])) return
  try {
    const isRemoved = await api.removeDungeon(openRecordId)
    feedback(isRemoved ? 'Registro eliminado' : 'Ese registro no se puede eliminar.')
    if (!isRemoved) return
    data.openRecord(null)
    data.invalidate({ areas: ['dungeons', 'loot'] })
  } catch (error) {
    console.error(error)
    feedback('No se ha podido eliminar el registro.')
  }
}

async function copyRecord() {
  const detail = data.read(data.zoneDetailKey(data.getView().openRecordId))
  if (detail) await copyText(dungeonDiscordSummary(detail))
}

async function openReleasePage() {
  try {
    await api.openReleasePage()
  } catch (error) {
    console.error(error)
    feedback('No se ha podido abrir la página de descarga.')
  }
}

async function loadUpdatePreference() {
  try {
    const config = await api.getConfig()
    node('check-updates').checked = config.checkForUpdates
  } catch (error) {
    console.error(error)
  }
}

async function saveUpdatePreference(event) {
  try {
    await api.updateConfig({ checkForUpdates: event.target.checked })
    await showUpdateStatus()
  } catch (error) {
    console.error(error)
    feedback('No se ha podido guardar la preferencia.')
  }
}

// Main consulta la última versión publicada; aquí solo se muestra el resultado.
async function showUpdateStatus() {
  const updateStatus = await api.getUpdateStatus()
  node('open-release').hidden = !updateStatus?.isUpdateAvailable
  node('update-status').textContent = updateMessage(updateStatus)
  if (updateStatus?.isUpdateAvailable) {
    feedback(`Hay una versión nueva: ${updateStatus.latestVersion}. Puedes descargarla desde Ajustes.`)
  }
}

function updateMessage(updateStatus) {
  if (!updateStatus) return 'La comprobación está desactivada.'
  const { currentVersion, latestVersion, isUpdateAvailable } = updateStatus
  if (!latestVersion) return `Versión ${currentVersion}. No se ha podido comprobar si hay otra más reciente.`
  if (isUpdateAvailable) return `Versión ${currentVersion}. Disponible la ${latestVersion}.`
  return `Versión ${currentVersion}. Es la más reciente.`
}

async function copyData() {
  const title = data.read('bossMode') ? `Boss: ${data.read('bossName') ?? 'sin identificar'} (sesión en curso)` : 'Sesión'
  await copyText(sessionDiscordSummary({
    title,
    elapsedMs: data.read('time'),
    fame: data.read('fame'),
    crediFame: data.read('creditFame'),
    metric: metrics[metric],
    players: rankedPlayers()
  }))
}

async function copyBoss() {
  const boss = findBoss(data.getView().bossId)
  if (boss) await copyText(bossDiscordSummary(boss))
}

// Si el portapapeles no está disponible, muestra el texto para copiarlo a mano.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    feedback('Resumen copiado')
  } catch {
    copiedSection = data.getView().section
    node('copy-fallback').hidden = false
    node('copy-text').value = text
    node('copy-text').focus()
    node('copy-text').select()
  }
}

// Identifica una muerte con el jugador y la pantalla a los que pertenece.
function deathKey(position) {
  const { section, bossId, player, bossPlayer } = data.getView()
  return JSON.stringify(section === 'Bosses' ? ['boss', bossId, bossPlayer, position] : ['session', player, position])
}

// Pulsar la muerte abierta la cierra.
function toggleDeath(position) {
  const selectedKey = deathKey(position)
  openDeath = openDeath === selectedKey ? null : selectedKey
  render()
  root.querySelector('main section:not([hidden]) .death-recap')?.scrollIntoView({ block: 'nearest' })
}

// Golpes y curaciones de los segundos anteriores a la muerte elegida.
function deathRecap(playerName, deaths) {
  for (let i = 0; i < (deaths?.length ?? 0); i++) {
    if (deathKey(i) === openDeath) return deathRecapTable(playerName, deaths[i])
  }
  return ''
}

function deathRecapTable(playerName, { timestamp, causanteNombre, recap }) {
  const cause = causanteNombre ? ` · ${esc(causanteNombre)}` : ''
  let rows = ''
  // Lo más reciente primero: el golpe mortal es lo que se busca y puede haber decenas de filas.
  for (let i = recap.length - 1; i >= 0; i--) {
    rows += deathRecapRow(recap[i])
  }
  const content = rows
    ? `<div class="table-scroll"><table class="recap-table" aria-label="Últimos golpes y curaciones"><thead><tr><th>Antes</th><th>Causante</th><th>Habilidad</th><th>Cantidad</th><th>Vida</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '<p class="skills-empty">No se registraron golpes en los 10 s anteriores.</p>'
  return `<section class="death-recap"><div class="heading"><h3>${icon('skull')} Muerte de ${esc(playerName)} · ${clock(timestamp)}<span class="muted small">${cause}</span></h3></div>${content}</section>`
}

function deathRecapRow({ beforeDeathMs, sourceName, abilityName, amount, remainingHealth }) {
  const isHealing = amount > 0
  const seconds = (Math.round(beforeDeathMs / 100) / 10).toLocaleString('es-ES', { minimumFractionDigits: 1 })
  const sign = isHealing ? '+' : '−'
  return `<tr><td>${seconds === '0,0' ? '' : '−'}${seconds} s</td><td>${esc(sourceName ?? 'Desconocido')}</td><td>${esc(abilityName)}</td><td class="${isHealing ? 'green' : 'red'}">${sign}${exact(Math.abs(amount))}</td><td>${exact(remainingHealth)}</td></tr>`
}

root.addEventListener('click', handleClick)

async function handleClick(event) {
  const button = event.target.closest('button')
  if (!button || !root.contains(button) || button.disabled) return
  if (button.dataset.section) {
    data.setSection(button.dataset.section)
    return
  }
  if (button.dataset.action === 'export-bosses') {
    await exportBossHistory()
    return
  }
  if (button.dataset.action === 'open-release') {
    await openReleasePage()
    return
  }
  if (button.dataset.action === 'open-bosses') {
    data.setSection('Bosses')
    return
  }
  if (button.dataset.record) {
    toggleRecordDetail(button.dataset.record)
    return
  }
  if (button.dataset.recordTab) {
    data.setRecordTab(button.dataset.recordTab)
    return
  }
  if (button.dataset.action === 'compare') {
    recordListScroll = node('records-scroll').scrollTop
    data.openComparison()
    return
  }
  if (button.dataset.action === 'close-comparison') {
    data.closeComparison()
    return
  }
  if (button.dataset.action === 'mark-loot-as-checked') {
    await markLootAsChecked()
    return
  }
  if (button.dataset.action === 'export-record') {
    await exportRecord()
    return
  }
  if (button.dataset.action === 'remove-record') {
    await removeRecord()
    return
  }
  if (button.dataset.action === 'copy-record') {
    await copyRecord()
    return
  }
  if (button.dataset.action === 'copy-boss') {
    await copyBoss()
    return
  }
  if (button.dataset.action === 'close-copy') {
    node('copy-fallback').hidden = true
    return
  }
  if (button.dataset.boss) {
    toggleBoss(Number(button.dataset.boss))
    return
  }
  if (button.dataset.bossPlayer) {
    data.selectBoss(data.getView().bossId, button.dataset.bossPlayer)
    return
  }
  if (button.dataset.metric) {
    metric = button.dataset.metric
    savePreference(metricStorageKey, metric)
    markPressedButton('metric', metric)
    scheduleRender()
    return
  }
  if (button.hasAttribute('data-death')) {
    toggleDeath(Number(button.dataset.death))
    return
  }
  if (!data.getView().mapReady || data.getView().section !== 'Combate') return
  if (button.dataset.player) {
    data.selectPlayer(button.dataset.player)
    return
  }
  try {
    switch (button.dataset.action) {
      case 'advanced':
        data.setAdvanced(!data.getView().advanced)
        savePreference(advancedStorageKey, data.getView().advanced)
        chooseDefaultPlayer()
        break
      case 'pause':
        if (data.read('paused')) api.sendUnpause()
        else api.sendPause()
        data.invalidate({ areas: ['controls', 'time', 'damage'] })
        break
      case 'boss':
        legacyBossRequested = !(data.read('bossMode') ?? legacyBossRequested)
        if (data.read('paused')) api.sendUnpause()
        api.sendBossMode(legacyBossRequested)
        data.invalidate({ reset: true })
        break
      case 'reset':
        if (resetAt !== null) {
          await undoReset()
          break
        }
        if (data.read('paused')) api.sendUnpause()
        api.sendReset()
        offerUndo()
        data.invalidate({ reset: true })
        break
      case 'copy':
        await copyData()
        break
    }
  } catch (error) {
    console.error(error)
    feedback('No se ha podido enviar la acción al back-end.')
  }
}

// Preferencia visual local: no modifica los datos ni consulta el back-end.
const defaultAccent = '#d2ae56'
const accentStorageKey = 'albion-nexus-accent'
const rgbChannels = ['r', 'g', 'b']

function applyAccent(hex, persist = true) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return
  const rgb = [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16)
  ]
  root.style.setProperty('--gold', hex)
  root.style.setProperty('--accent-rgb', rgb.join(', '))
  node('accent-color').value = hex
  node('accent-hex').value = hex.toUpperCase()
  node('accent-hex').setCustomValidity('')
  for (let i = 0; i < rgbChannels.length; i++) {
    node(`accent-${rgbChannels[i]}`).value = rgb[i]
  }
  for (const button of root.querySelectorAll('[data-accent]')) {
    button.setAttribute('aria-pressed', String(button.dataset.accent === hex.toLowerCase()))
  }
  if (persist) {
    try { localStorage.setItem(accentStorageKey, hex) } catch { /* Preferencia disponible durante esta sesión. */ }
  }
}

function applyColorPicker(event) {
  applyAccent(event.target.value)
}

function applyHexField(event) {
  const hex = event.target.value.trim()
  if (/^#[0-9a-f]{6}$/i.test(hex)) applyAccent(hex)
  else {
    event.target.setCustomValidity('Introduce un color HEX de seis cifras, por ejemplo #69A9FF.')
    event.target.reportValidity()
  }
}

function applyRgbFields() {
  let hex = '#'
  for (const channel of rgbChannels) {
    const field = node(`accent-${channel}`)
    if (field.value === '' || !field.validity.valid) return
    hex += Number(field.value).toString(16).padStart(2, '0')
  }
  applyAccent(hex)
}

function applySuggestedAccent(event) {
  applyAccent(event.currentTarget.dataset.accent)
}

function resetAccent() {
  applyAccent(defaultAccent)
}

node('accent-color').addEventListener('input', applyColorPicker)
node('accent-hex').addEventListener('change', applyHexField)
for (const channel of rgbChannels) {
  node(`accent-${channel}`).addEventListener('input', applyRgbFields)
}
for (const button of root.querySelectorAll('[data-accent]')) {
  button.addEventListener('click', applySuggestedAccent)
}
node('reset-accent').addEventListener('click', resetAccent)
let savedAccent = defaultAccent
try { savedAccent = localStorage.getItem(accentStorageKey) || defaultAccent } catch { /* Usar el color inicial. */ }
applyAccent(/^#[0-9a-f]{6}$/i.test(savedAccent) ? savedAccent : defaultAccent, false)
scheduleRender()

// Preferencia visual local: solo cambia el alto de las filas de jugadores.
// Se valida al leer y escribir para que un valor corrupto no rompa la interfaz.
const defaultRowSize = 'normal'
const rowSizeStorageKey = 'albion-nexus-row-size'
const rowSizes = new Set(['compact', 'normal', 'large'])
function applyRowSize(size, persist = true) {
  const value = rowSizes.has(size) ? size : defaultRowSize
  root.dataset.rowSize = value
  node('row-size').value = value
  if (persist) {
    try { localStorage.setItem(rowSizeStorageKey, value) } catch { /* Preferencia disponible durante esta sesión. */ }
  }
}
let savedRowSize = defaultRowSize
try { savedRowSize = localStorage.getItem(rowSizeStorageKey) || defaultRowSize } catch { /* Usar el tamaño inicial. */ }
applyRowSize(savedRowSize, false)
node('row-size').addEventListener('change', handleRowSizeChange)
node('dungeon-filter').addEventListener('change', handleDungeonFilter)
node('record-list').addEventListener('change', handleRecordSelection)
installTooltip(root, node('item-tooltip'))
node('check-updates').addEventListener('change', saveUpdatePreference)
root.addEventListener('error', removeBrokenImage, true)

function handleRowSizeChange(event) {
  applyRowSize(event.target.value)
}

function removeBrokenImage(event) {
  if (event.target.tagName === 'IMG') event.target.remove()
}

fillIcons(root)
if (!api) {
  node('connection-error').hidden = false
  node('connection-error').textContent =
    'No se ha podido conectar con la aplicación. Abre el medidor desde Electron.'
} else {
  markPressedButton('metric', metric)
  data.setAdvanced(readPreference(advancedStorageKey) === 'true')
  // Main avisa cada segundo de lo que ha cambiado, incluido el tiempo de sesión.
  // La pausa y el reinicio del tiempo son responsabilidad del back-end.
  data.start()
  loadUpdatePreference()
  showUpdateStatus()
}
window.addEventListener('beforeunload', releaseResources)

function releaseResources() {
  clearTimeout(noticeTimer)
  clearTimeout(undoTimer)
  clearTimeout(confirmationTimer)
  graphObserver.disconnect()
  data.dispose()
}
