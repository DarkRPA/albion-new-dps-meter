/* eslint-disable @typescript-eslint/explicit-function-return-type -- Módulo JavaScript vanilla; no admite anotaciones de retorno TypeScript. */
/**
 * Adquisición de datos independiente del DOM, según ViewController.ts.
 * No calcula DPS, fama/h, porcentajes, medias, conteos ni tiempo de juego.
 * Recorrido de una actualización:
 * evento de main → invalidate → refresh → load → getter del preload.
 * La respuesta se guarda en resources y onChange solicita repintar la vista.
 * render() consulta esa caché mediante read(); no solicita datos al back-end.
 *
 * Ejemplo: el recurso "time" llama a getProgramTiming(). Su value es exactamente
 * la respuesta de main; aquí no se incrementa, se pausa ni se estima ese valor.
 */
function ignoreNotification() {
  // Quien crea el controlador puede no necesitar todos los avisos.
}

const SECTIONS = ['Combate', 'Bosses', 'Registros', 'Ajustes']
// Leen registros guardados en disco, así que no hace falta haber entrado en ningún mapa.
const STORED_SECTIONS = ['Registros']
const RECORD_TABS = ['dungeons', 'openWorld']

export function createCombatDataController(
  api,
  { onChange = ignoreNotification, onError = ignoreNotification } = {}
) {
  const ui = {
    mapReady: false,
    section: 'Combate',
    advanced: false,
    player: null,
    // Boss terminado que se está consultando y jugador del que se muestra el detalle.
    bossId: null,
    bossPlayer: null,
    // Registro cuyo detalle está abierto.
    openRecordId: null,
    recordTab: 'dungeons',
    // Registros elegidos para comparar su botín con el cofre del gremio, de cualquiera de las dos pestañas.
    selectedRecordIds: [],
    isComparing: false
  }
  // Una entrada por dato global o por combinación de jugador y tipo de dato.
  // value: última respuesta; status: estado de carga para la interfaz.
  // dirty: hay que volver a consultar; inFlight: ya hay una petición pendiente.
  // dirty e inFlight pueden ser true a la vez si llega un aviso mientras se consulta.
  const resources = new Map()
  const subscriptions = []
  // Consultas que el preload no ofrece; sus recursos quedan como no disponibles.
  const missingMethods = new Set()
  // Cambia al reiniciar o cerrar. Las respuestas de la generación anterior
  // se descartan para que una petición antigua no restaure datos ya reiniciados.
  let generation = 0
  let started = false
  let disposed = false

  // Una clave identifica el tipo de dato y el jugador al que pertenece.
  function playerKey(kind, name) {
    return JSON.stringify([kind, name])
  }

  function scalar(key, method) {
    return { key, method, args: [], area: key }
  }

  function perPlayer(kind, method, name) {
    return { key: playerKey(kind, name), method, args: [name], area: kind, player: name }
  }

  // El detalle de un boss no pertenece a la party actual: no lleva player, para que
  // reconcileRoster no lo elimine cuando ese jugador sale de ella.
  function bossDetailKey(bossId, name) {
    return JSON.stringify(['bossDetail', bossId, name])
  }

  function bossDetail(bossId, name) {
    return {
      key: bossDetailKey(bossId, name),
      method: 'getBossPlayerDetail',
      args: [bossId, name],
      area: 'bossHistory'
    }
  }

  function zoneDetailKey(recordId) {
    return JSON.stringify(['zoneDetail', recordId])
  }

  function zoneDetail(recordId) {
    return { key: zoneDetailKey(recordId), method: 'getZoneDetail', args: [recordId], area: 'dungeons' }
  }

  function lootCheckKey(recordIds) {
    return JSON.stringify(['lootCheck', recordIds])
  }

  function lootCheck(recordIds) {
    return { key: lootCheckKey(recordIds), method: 'getLootCheck', args: [recordIds], area: 'loot' }
  }

  // Solo los que siguen existiendo, en el orden de la lista.
  function getSelectedRecordIds() {
    const selectedIds = []
    for (const { id, hasLoot } of resources.get('records')?.value ?? []) {
      if (hasLoot && ui.selectedRecordIds.includes(id)) selectedIds.push(id)
    }
    return selectedIds
  }

  // La lista visible incluye al local aunque no esté entre los miembros del grupo.
  // Ambas fuentes proceden del back-end; esta lectura no ejecuta IPC.
  function getPlayerNames() {
    const players = resources.get('players')?.value
    const local = resources.get('localPlayer')?.value
    const names = new Set(Array.isArray(players) ? players : [])
    if (typeof local === 'string' && local.length > 0) names.add(local)
    return [...names]
  }

  // Describe qué datos necesita la pantalla actual, sin ejecutar sus getters.
  // La vista avanzada solo demanda el historial del jugador seleccionado.
  function demanded() {
    const receiving = scalar('receiving', 'isReceivingData')
    // La pantalla de espera solo necesita saber si llega algo de Albion.
    if (!ui.mapReady && !STORED_SECTIONS.includes(ui.section)) return [receiving]
    // Los controles siguen visibles en el pie incluso dentro de Ajustes.
    const controls = [
      receiving,
      scalar('paused', 'isPaused'),
      scalar('bossMode', 'isBossMode'),
      scalar('bossName', 'getActiveBossName')
    ]
    if (ui.section === 'Bosses') {
      const list = [scalar('bossHistory', 'getBossHistory'), ...controls]
      if (ui.bossId !== null && ui.bossPlayer) list.push(bossDetail(ui.bossId, ui.bossPlayer))
      return list
    }
    if (ui.section === 'Registros') {
      const list = [{ key: 'records', method: 'getRecords', args: [], area: 'dungeons' }, ...controls]
      if (ui.openRecordId !== null) list.push(zoneDetail(ui.openRecordId))
      if (ui.isComparing) list.push(lootCheck(getSelectedRecordIds()))
      return list
    }
    if (ui.section !== 'Combate') return controls
    const list = [
      scalar('players', 'getPlayers'),
      scalar('localPlayer', 'getLocalPlayer'),
      scalar('time', 'getProgramTiming'),
      scalar('fame', 'getFame'),
      scalar('creditFame', 'getCrediFame'),
      { key: 'bossSummary', method: 'getBossSummary', args: [], area: 'bossHistory' },
      ...controls
    ]
    const names = getPlayerNames()
    for (const name of names) list.push(perPlayer('damage', 'getDamageAndDPS', name))
    if (ui.advanced && ui.player && names.includes(ui.player)) {
      list.push(perPlayer('deaths', 'getPlayerDeaths', ui.player))
      list.push(perPlayer('history', 'getPlayerDpsHistory', ui.player))
      list.push(perPlayer('abilities', 'getPlayerAbilities', ui.player))
      list.push(perPlayer('taken', 'getPlayerTakenAbilities', ui.player))
    }
    return list
  }

  // Registrar recursos no ejecuta IPC: pueden existir antes del cambio de zona.
  function ensureDemandedResources() {
    const entries = []
    for (const spec of demanded()) {
      if (!resources.has(spec.key)) resources.set(spec.key, createEntry(spec))
      entries.push(resources.get(spec.key))
    }
    return entries
  }

  function createEntry(spec) {
    const missing = missingMethods.has(spec.method)
    return {
      ...spec,
      value: undefined,
      status: missing ? 'unavailable' : 'idle',
      dirty: !missing,
      inFlight: false
    }
  }

  // Cada invalidación despacha las consultas aquí, sin depender de render ni de
  // una microtarea. load marca inFlight antes del primer await para no duplicarlas.
  function refresh() {
    if (disposed || !started) return Promise.resolve([])
    const requests = []
    for (const entry of ensureDemandedResources()) {
      if (entry.dirty && !entry.inFlight && !missingMethods.has(entry.method)) {
        requests.push(load(entry))
      }
    }
    return Promise.allSettled(requests)
  }

  async function load(entry) {
    const token = generation
    const requested = entry
    entry.inFlight = true
    entry.dirty = false
    entry.status = 'loading'
    // También comprobar la identidad de la entrada: puede haberse eliminado
    // porque el jugador salió y recreado con la misma clave antes de responder.
    function isCurrent() {
      return !disposed && generation === token && resources.get(entry.key) === requested
    }
    try {
      if (typeof api[entry.method] !== 'function') throw new Error('API_METHOD_UNAVAILABLE')
      const args = entry.area === 'history' ? [entry.player, entry.value?.cursor] : entry.args
      // Único punto de consulta al preload. Por ejemplo:
      // method="getDamageAndDPS", args=["Jugador"] → api.getDamageAndDPS("Jugador").
      const incoming = await api[entry.method](...args)
      if (!isCurrent()) return
      if (entry.area === 'history' && incoming) {
        // Cada punto conserva el elapsedMs y averageDps recibidos de main.
        // No generar ni ensamblar intervalos entre muestras.
        entry.value = {
          cursor: incoming.cursor,
          replace: incoming.replace,
          points: incoming.replace || !entry.value
            ? incoming.points
            : [...entry.value.points, ...incoming.points],
        }
      } else {
        entry.value = incoming
      }
      entry.status = incoming == null ? 'unavailable' : 'ready'
      if (entry.key === 'players' || entry.key === 'localPlayer') reconcileRoster()
      onChange(entry.key)
    } catch (error) {
      if (!isCurrent()) return
      const message = error instanceof Error ? error.message : String(error)
      const missing = message === 'API_METHOD_UNAVAILABLE' || /No handler registered/i.test(message)
      // Un handler puede no estar registrado todavía al arrancar main.
      // No bloquear permanentemente un getter existente por un fallo de IPC.
      if (message === 'API_METHOD_UNAVAILABLE') missingMethods.add(entry.method)
      entry.status = missing ? 'unavailable' : 'error'
      onError(entry.key, error)
      onChange(entry.key)
    } finally {
      if (isCurrent()) {
        entry.inFlight = false
        // Al recibir players aparecen las consultas get-damage de sus miembros.
        // Si hubo otra invalidación en vuelo, dirty provoca una nueva consulta.
        refresh()
      }
    }
  }

  // Eliminar datos y selección de jugadores que ya no están en ninguna fuente.
  function reconcileRoster() {
    const names = new Set(getPlayerNames())
    for (const [key, entry] of resources) {
      if (entry.player && !names.has(entry.player)) resources.delete(key)
    }
    if (ui.player && !names.has(ui.player)) {
      ui.player = null
    }
  }

  // Invalidar conserva value: solo marca los datos para volver a solicitarlos.
  // reset=true es la excepción: vacía la caché e invalida respuestas anteriores.
  // areas selecciona tipos de datos; playerNames limita los jugadores afectados.
  // refresh carga lo visible; los datos ocultos quedan pendientes hasta mostrarse.
  function invalidate({ areas = [], playerNames, reset = false }) {
    if (disposed) return
    if (reset) {
      generation++
      resources.clear()
      onChange('reset')
    }
    // También después de reset: invalidar no depende de una carga anterior.
    ensureDemandedResources()
    for (const entry of resources.values()) {
      const isControl = ['receiving', 'paused', 'bossMode', 'bossName'].includes(entry.area)
      const area = isControl ? 'controls' : entry.area
      if (!areas.includes(area)) continue
      if (entry.player && playerNames && !playerNames.includes(entry.player)) continue
      entry.dirty = !missingMethods.has(entry.method)
    }
    return refresh()
  }

  function activateMap() {
    if (disposed || ui.mapReady) return
    ui.mapReady = true
    onChange('mapReady')
  }

  function handleMapLoaded() {
    activateMap()
    return invalidate({ areas: ['players', 'localPlayer', 'time', 'fame', 'creditFame', 'damage', 'history', 'deaths', 'abilities', 'taken', 'controls'] })
  }

  function handleMapNotice(notice) {
    if (notice?.data === true) handleMapLoaded()
  }

  function handlePlayerAdded(playerName) {
    invalidate({ areas: ['players', 'localPlayer', 'damage'], playerNames: [playerName] })
  }

  function refreshRoster() {
    invalidate({ areas: ['players', 'localPlayer'] })
  }

  // El mapa puede haberse cargado antes de que esta ventana escuchara mapa-cargado.
  async function checkIfMapIsLoaded() {
    if (typeof api.isMapLoaded !== 'function') return
    try {
      const isMapLoaded = await api.isMapLoaded()
      if (isMapLoaded && !ui.mapReady) await handleMapLoaded()
    } catch (error) {
      onError('mapReady', error)
    }
  }

  function subscribe(method, callback) {
    if (typeof api[method] !== 'function') return
    const unsubscribe = api[method](callback)
    if (typeof unsubscribe === 'function') subscriptions.push(unsubscribe)
  }

  // Instalar los avisos una sola vez. Registrar recursos no desbloquea el medidor:
  // hasta que mapa-cargado o isMapLoaded confirmen el cambio de zona, demanded solo pide
  // el estado de la captura y los registros guardados.
  function start() {
    if (started || disposed) return
    started = true
    ensureDemandedResources()
    subscribe('onMapLoad', handleMapNotice)
    subscribe('onCombatDataChanged', invalidate)
    // Los eventos envían el nombre; la lista y las estadísticas vienen de sus getters.
    subscribe('onPlayerAdded', handlePlayerAdded)
    subscribe('onPlayerRemoved', refreshRoster)
    subscribe('onLocalPlayerLeave', refreshRoster)
    checkIfMapIsLoaded()
    refresh()
  }

  return {
    start,
    getView() {
      return { ...ui }
    },
    getPlayerNames,
    // Leer para pintar nunca ejecuta IPC.
    read(key) {
      return resources.get(key)?.value
    },
    status(key) {
      return resources.get(key)?.status ?? 'idle'
    },
    playerKey,
    bossDetailKey,
    zoneDetailKey,
    lootCheckKey,
    getSelectedRecordIds,
    setSection(section) {
      if (!SECTIONS.includes(section) || ui.section === section) return
      ui.section = section
      onChange('section')
      return refresh()
    },
    setAdvanced(active) {
      if (ui.advanced === active) return
      ui.advanced = active
      onChange('advanced')
      return refresh()
    },
    selectPlayer(name) {
      if (ui.player === name) return
      ui.player = name
      onChange('selection')
      return refresh()
    },
    // bossId null cierra el detalle.
    selectBoss(bossId, playerName) {
      if (ui.bossId === bossId && ui.bossPlayer === playerName) return
      ui.bossId = bossId
      ui.bossPlayer = playerName
      onChange('selection')
      return refresh()
    },
    // null cierra el detalle.
    openRecord(recordId) {
      if (ui.openRecordId === recordId) return
      ui.openRecordId = recordId
      onChange('selection')
      return refresh()
    },
    setRecordTab(tab) {
      if (!RECORD_TABS.includes(tab) || ui.recordTab === tab) return
      ui.recordTab = tab
      onChange('selection')
    },
    // Añade o quita un registro de los que se van a comparar.
    toggleRecord(recordId) {
      const selectedIds = getSelectedRecordIds()
      const position = selectedIds.indexOf(recordId)
      if (position === -1) selectedIds.push(recordId)
      else selectedIds.splice(position, 1)
      ui.selectedRecordIds = selectedIds
      onChange('selection')
    },
    openComparison() {
      if (ui.isComparing || !getSelectedRecordIds().length) return
      ui.isComparing = true
      onChange('comparison')
      return refresh()
    },
    closeComparison() {
      if (!ui.isComparing) return
      ui.isComparing = false
      onChange('comparison')
    },
    invalidate,
    dispose() {
      if (disposed) return
      disposed = true
      generation++
      for (const unsubscribe of subscriptions) unsubscribe()
      resources.clear()
    }
  }
}
