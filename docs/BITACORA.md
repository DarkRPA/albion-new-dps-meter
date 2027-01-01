# Bitácora de desarrollo

Documento de traspaso: resume qué se ha hecho y por dónde continuar.

## Estado actual (2027-01-01)

- **Ramas:** `main` es la versión 5.X.X y posteriores. `4.x` sale de `v4.2.0`, el último commit anterior al desarrollo con IA, y es
  independiente: **no llevar a ella código ni commits hechos con IA**. Ambas están en GitHub desde el 2027-01-01.
- **Licencia:** GPL-3.0-only desde la 5.0.1, la misma que `ao-network-revitalized`. La rama `4.x` y las versiones anteriores siguen con MIT por decisión del usuario (2027-01-01): no cambiarla.
- **Hechos: registro de mazmorras y control del botín** (pantalla Registros). Diseño aprobado en
  `docs/superpowers/specs/2027-01-01-registro-mazmorras-design.md`.
- **Hechos: botín dentro de Registros, comparación con el cofre del gremio y recogidas del suelo.** La pantalla Botín ya no existe. Diseño
  aprobado en `docs/superpowers/specs/2027-01-01-botin-en-registros-design.md`. Visto en Firefox con los datos de la simulación, no en
  Electron, y **sin probar en Albion**.
- **Hechos: bosses automáticos, daño recibido, repaso de muertes, DPS de combate y rediseño del registro de combate.** El
  diseño aprobado está en `docs/superpowers/specs/2026-12-30-registro-combate-design.md`.
- **Versión 5.0.3, en la rama `version-5.0.2`.** Añade a la 5.0.2 el botín en Registros y la comparación con el cofre del gremio. De la 5.0.2: Hechas la optimización, la estabilidad y las seis mejoras de calidad de vida (apartados
  propios, más abajo). Unida a `main`; falta publicar la release. Diseño en `docs/superpowers/specs/2027-01-01-calidad-de-vida-design.md`.
- **Hechos los arreglos F1–F20 y las mejoras M2–M7, M9 y M10.** El detalle de cada código está en el plan, más abajo.
- Comprobado con `npm test`, `npm run typecheck`, `npm run lint` y `npm run build`, y abriendo la aplicación compilada con
  las grabaciones de la mazmorra simulada. **Falta probarla dentro de Albion.**

## Pendiente

| Qué | Qué hace falta |
|---|---|
| Prueba en el juego | Cambio de mapa con party, mists o dragón, modo Boss, reinicio, doble clic en pausa y tabla de habilidades en ambas métricas |
| **Bosses automáticos en el juego** | Pelear con un boss conocido y comprobar que el nombre es correcto (`MOB_INDEX_OFFSET`, 16) y que termina como "Derrotado" al morir. Solo está probado con la mazmorra simulada |
| **Repaso de muertes en el juego** | Comprobar que incluye el golpe mortal. Si Albion avisa de la muerte antes que del golpe, faltaría |
| **Mazmorras y botín en el juego** | Abrir la aplicación con `ALBION_RECORD_DUNGEON=1`, hacer una mazmorra de varios pisos, abrir cofres y la pestaña del gremio. Revisar `mazmorra.jsonl`, en la carpeta de datos: rarezas, que el `objectId` de `AttachItemContainer` sea el del cofre, que `privateContainerGuid` sea el de la pestaña y que la cantidad y el valor sean correctos. Solo está probado con la simulación |
| **5.0.2 en el juego** | Cambiar de red o conectar una VPN con el medidor abierto; abrirlo dos veces; y que una carga larga no muestre "Sin datos de Albion" (`MAXIMUM_SILENCE_MS`, 20 s) |
| **Recogidas del propio jugador** | Grabación real de dos avalonianas (2027-01-01): las 3162 recogidas de objetos venían de enemigos (`lootedFromName` = `@MOB_…`), ninguna de un cofre, así que no se cuenta doble. Cofres más suelo coincide con lo depositado (T5_RELIC: 1084 + 246 = 1330). El jugador local no aparece en ningún aviso: falta saber si no recogió nada o si Albion no avisa de lo suyo |
| Sesiones guardadas | Guardar resúmenes en disco, compararlos y consultar a quien salió de la party. Sus datos ya se conservan en `Encounter` |
| Dividir `renderer.js` | Un archivo por pantalla |
| Plata y botín por hora | `ao-network-revitalized` ya da nombre a esos eventos |
| M1, fama en avalonianas | También afecta al registro de mazmorras. AlbionOnline-StatisticsAnalysis suma `satchelFame`, que aquí se ignora: es la causa probable. Abrir la aplicación con `ALBION_RECORD_FAME=1`, hacer una mazmorra y revisar `fama.jsonl`, en la carpeta de datos de la aplicación. Comparar `gainedFame`, `satchelFame` y `bonusFactor` con la variación de `totalFame` |
| M8, tiempo medio entre pulls | Que el usuario defina la regla. Hoy sigue siendo la constante `PULL_SECONDS`, en `PullList` |
| Releases 4.X.X | Publicarlas en GitHub sin marcarlas como `latest`: el aviso de actualización de la 5 consulta `releases/latest` |
| Versión | `package.json` dice 5.0.3, mayor que la última release publicada (4.2.0), así que el aviso de actualización ya no sale siempre. Queda publicarla |
| `AGENTS.md` | No está en git |

## Cómo está organizado lo nuevo

- `tests/`: pruebas con Vitest. `tests/apoyo/` sustituye a Electron y al sniffer; `sesion.ts` tiene las acciones comunes.
- `scripts/reducirDatosEstaticos.ts`: plugin de Vite que reduce `items.json` y `spells.json` al compilar. Los originales no
  se modifican. **Si se empieza a usar un campo nuevo de esos JSON, hay que añadirlo ahí.**
- `capture/GameEventListener`: traduce los mensajes de Albion a sucesos de la sesión. Es lo único que conoce su formato.
- `session.ts`: la única instancia compartida, `SESSION`. `SessionController` reúne party, entidades, fama, tramos y avisos.
- `EncounterController`: decide en qué tramo (`Encounter`) se guarda cada golpe, la sesión o el boss activo. `Combatant` es
  lo que hace un jugador en un tramo y `PullList` calcula el tiempo en combate. **No se guardan los golpes, solo sus
  totales**: todo dato nuevo por golpe se acumula en `Combatant`.
- `SessionQueries`: las consultas de la interfaz. `ViewController` se queda con la ventana, los avisos y las acciones.
- `ChangeController`: anota qué datos cambian y `ViewController` avisa a la interfaz cada segundo. **Todo dato nuevo que
  cambie debe anotarse**, porque la interfaz ya no consulta periódicamente.
- `Mob`: reconoce a los bosses con `mobs.json`. Si la vida no encaja con el catálogo, no lo trata como boss.
- Historial de bosses: en `EncounterController`, solo en memoria. "Reiniciar" no lo borra. Se exporta a JSON desde la vista.
- `ConfigController`: preferencias en `config.json`, en la carpeta de datos de la aplicación.
- `NetworkController`: consulta la última release en GitHub. Se puede desactivar en Ajustes.
- `ZoneController`: en qué zona está el jugador y todas las visitas. `ZoneVisit` es una visita, con su propio reloj y su propio
  `Encounter`, así que "Reiniciar" y el modo Boss no la afectan. `Zone` reconoce el tipo de mapa.
- `LootController`: relaciona cofres, contenedores y objetos, y guarda la última pestaña del gremio. `compareLoot` compara.
- `RecordStorage`: un JSON por registro en `mazmorras/`, en la carpeta de datos. El mundo abierto solo se guarda si se ha visto
  el contenido de un cofre o si alguien ha recogido algo del suelo.
- `LootPickups`: qué recogidas de la party deben estar en el gremio. Llegan por `SessionController.registerPickup` y las agrupa `ZoneVisit`.
- `dungeons-view.mjs`: la pantalla Registros. `loot-view.mjs`: la comparación, que ocupa el lugar de la lista. `tooltip.mjs`: texto de ayuda inmediato
  (`data-tooltip`). `format.mjs`: formatos comunes.
- `DungeonRecorder`: grabadora de diagnóstico de mazmorras y botín.
- `FameRecorder`: grabadora de diagnóstico para M1.

## Optimización y estabilidad (5.0.2)

- `EntityController` guarda jugadores y objetos en mapas indexados, no en listas. Al cambiar de mapa olvida lo más antiguo a partir de
  2000 jugadores y 5000 objetos. Con 5000 jugadores vistos, un golpe pasa de 15 a 1,4 µs y registrar a un jugador, de 51 a 5 µs.
- **Arreglado:** el daño de una criatura que recibía el ID que había tenido un jugador en otro mapa se sumaba a ese jugador.
- El contenido de un cofre se guarda al abrirlo y al llegar su último objeto, no con cada uno: 2 escrituras en vez de 31 en uno de 30.
- La zona actual se guarda cada 30 s (`saveCurrentVisitPeriodically`), por si la aplicación falla.
- Los mapas abiertos sin botín se liberan al salir. Antes se acumulaba uno por cada viaje.
- `NetworkWatcher`: vuelve a abrir la captura si cambian las direcciones IPv4, por ejemplo al conectar una VPN. ao-network solo escucha
  las interfaces que hay al empezar. **Falta probarlo con una red real.**
- Solo se permite un medidor abierto; el segundo muestra la ventana del primero. Si falla el proceso de la interfaz, se recarga.
- Con la ventana minimizada no se envían avisos; los cambios se acumulan y llegan al restaurarla.
- Medido y descartado: las consultas de Mazmorras y Botín tardan 1 ms con 500 registros.

## Calidad de vida (5.0.2)

- `CaptureStatus`: si llegan mensajes de Albion. Se ve en el pie y en la pantalla de espera, que es lo único que se consulta antes del
  primer mapa.
- `SessionController.undoRestart`: deshace el reinicio durante 10 s y descarta lo ocurrido después. No funciona con un boss activo.
- `LootController.acceptLoot`: da por comprobado un botín aunque falte algo.
- `WindowPlacement`: dónde se abre la ventana. Se guarda en `config.json` al cerrarla. `updateConfig` conserva lo que no cambia.
- La métrica y la vista avanzada se guardan en `localStorage`.
- `discord-summary.mjs`: los resúmenes de la sesión, de un boss y de una mazmorra. Sustituye a la tabla con `|` de Combate.
- Mazmorras: filtro por tipo, totales, fama por hora y eliminar (`ZoneController.removeRecord`), salvo la que está en curso.
- Lo que no se puede deshacer pide un segundo clic (`confirmAction`, en `renderer.js`).

## Mazmorra simulada

- `tests/datos/*.jsonl`: grabaciones de una avaloniana simulada. Cada línea es un mensaje de Albion y la última contiene los
  totales del simulador, que son los que debe obtener el medidor.
- `ALBION_REPLAY=tests/datos/avaloniana-boss.jsonl` abre la aplicación con esa grabación en vez de escuchar la red. Se
  reproduce a velocidad real: el boss empieza en el minuto 1 y cae en el 6:18. En la otra, la primera muerte es en el 1:08.
- `avaloniana-botin.jsonl`: mazmorra de dos pisos con cofres, un camino de Ávalon y el cofre del gremio, donde faltan un bastón y
  20 runas. El combate es del simulador; la fama y el botín los añade el script.
- `python3 scripts/grabarMazmorra.py` las vuelve a crear. Necesita `numpy` y el simulador en `entorno/`, que no está en git.
  Usa la táctica por reglas. **No se utiliza la red neuronal**: no consiguió completar la mazmorra (decisión del usuario).
- El simulador no genera fama ni demuestra que los paquetes reales lleguen igual.
- `node scripts/generarDatosZonas.mts ARCHIVO` actualiza `zonas.json` desde `cluster/world.json` del mismo repositorio.
- `node scripts/generarDatosMobs.mts CARPETA` actualiza `mobs.json`. La carpeta debe tener `mobs.json` y `localization.json`
  de https://github.com/ao-data/ao-bin-dumps. Hay que repetirlo cuando Albion se actualice, y después volver a grabar.

## Decisiones

- El daño de cada boss se guarda aparte y no suma en la sesión (decisión del usuario).
- Un boss detectado termina al morir, al cambiar de mapa o tras 60 s sin golpes. El que empieza el usuario con el botón solo
  lo termina él. Los `miniboss` no se detectan solos, para no llenar el historial.
- **Albion no envía la vida restante en el golpe que mata**; no envía un 0. Lo resuelve `readRemainingHealth`.
- El repaso de una muerte (`RecentHealthLog`) abarca 10 s y se muestra con lo más reciente primero. Los golpes absorbidos por
  completo no aparecen.
- "DPS promedio" divide entre el tiempo en que peleó ese jugador; "DPS de combate", entre el tiempo en que peleó alguien del
  grupo. El segundo es el que sirve para comparar jugadores.
- No se hará un overlay sobre el juego: no tenerlo es una de las condiciones que cita AlbionOnline-StatisticsAnalysis para
  estar permitida.
- La gráfica de un boss va por intervalos de 5 s, pues un boss suele ser un único pull.

- **Sin mapa de la mazmorra** (decisión del usuario).
- El botín se compara solo con la última pestaña abierta del gremio, sin descontar lo que hubiera: está vacía antes de depositar
  (decisión del usuario). Las bolsas de plata (`_SILVERBAG_`) se ignoran por completo.
- El rojo y el verde solo se usan cuando son seguros. Un objeto queda "Sin comprobar" si la pestaña se leyó antes de abrir el cofre
  o si tiene objetos sin identificar, y "Está todo" solo aparece si se ha visto el contenido de todos los cofres abiertos.
- El usuario elige en la lista qué registros compara, de mazmorras o de mundo abierto (decisión del usuario). Ya no se proponen solos; la
  comparación avisa de los de las últimas 12 h sin comprobar que no se han elegido (`LootProposal`). Un registro queda comprobado cuando
  se ve que todo está y no sobra nada, o cuando lo decide el usuario.
- La comparación es una pantalla, no un modal, y cada objeto es solo icono y cantidad (decisión del usuario, tras verla con 282 tipos). En
  «Falta», el número y el orden son los de lo que falta, no los de lo que salió. El resto está en el texto de ayuda.
  Encima, una sección por jugador con lo que recogió del suelo. Se repite en los totales a propósito: si el objeto salió también en
  cofres, no se sabe de quién es lo que falta. No se separa lo barato que se tira al llenarse el inventario (decisión del usuario).
- Lo recogido del suelo se guarda de todos los jugadores y siempre cuenta al comparar (decisión del usuario), pero solo se exige lo de la
  party y el jugador local. Albion no indica su calidad: acepta cualquiera que no haga falta para los cofres. Tampoco su valor.
- Cada viaje a un mapa abierto es un registro distinto: sus ID's de cofre pueden repetirse. Durante 30 min, el mismo ID es el mismo cofre.
- La curación se exporta en positivo en las mazmorras; `bosses.json` conserva el signo negativo de main.
- El contenido de un cofre es el de la primera vez que se ve. Lo que otro saque antes no queda registrado.
- Otro mapa del mismo tipo es otro piso solo en aleatorias, expediciones y Abyssal Depths; en las demás es otra mazmorra.
- Volver a una mazmorra la reabre, salvo que se haya cerrado la aplicación: entonces empieza otro registro. Un cofre que
  aparezca en los dos solo cuenta una vez al comparar (`chestKey`).
- Muertes: una por caída. Dos avisos en menos de 10 s de sesión cuentan como la misma (`DEATH_GROUPING_TIME_MS`, en `EncounterController`).
- Tabla de habilidades: daño o curación según la métrica elegida. La curación sigue siendo negativa en `main`.
- El DPS de un pull se reparte en 4 s como mínimo, también mientras el pull sigue abierto.
- Los miembros de la party se identifican por GUID y después por nombre. El ID de mundo cambia en cada mapa.
- En el código no se usan funciones lambda (`AGENTS.md`).

## Ver la interfaz sin pantalla

- Electron se abre sin pantalla con `--ozone-platform=headless` y ventanas con `offscreen: true`, y `capturePage` guarda la imagen.
  Hay que apuntar `XDG_CONFIG_HOME`, `XDG_CACHE_HOME` y `XDG_RUNTIME_DIR` a una carpeta con escritura, o se queda colgado.
- En el sandbox de Claude Code, `requestSingleInstanceLock` cierra la aplicación porque no puede crear su socket: hay que sustituirlo
  en el script de prueba.
- Acelerar `performance.now` y `setTimeout` desde un script externo permite reproducir una grabación larga en segundos.

## Comandos

- `npm ci` instala todo; `cap` necesita las cabeceras de libpcap para compilar.
- `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.

---

# Plan original (histórico)

Las rutas y líneas corresponden al código anterior a los arreglos.

## Contexto

Has pedido analizar el proyecto, planificar los arreglos, listar las mejoras e implementar los arreglos cuando los aceptes. He leído todo el código propio y la parte de `ao-network-revitalized` 4.0.0 que se utiliza (eventos, tipos y errores).

**Este plan implementa solo los arreglos (F1–F20).** Las mejoras (M1–M10) quedan listadas para que elijas después.

Cómo se ha comprobado:
- **[R]** reproducido en memoria con una copia de la lógica actual.
- **[C]** deducido leyendo el código. Cada uno tendrá su prueba antes del arreglo, salvo los del front-end y el arranque.

No he ejecutado la aplicación ni el typecheck: no hay `node_modules`.

## Errores encontrados

### Graves: datos de combate incorrectos

| # | Fallo | Dónde |
|---|---|---|
| F1 [R] | El DPS se dispara al empezar un pull: 2 golpes de 1000 a 50 ms dan 40.000 DPS, y en el mismo instante, infinito. El mínimo de 4 s solo se aplica a shards ya cerrados | `Shard.ts:118` |
| F2 [C] | Un hechizo que no está en `spells.json` lanza una excepción y se pierde el golpe. En `HealthUpdates` se pierde también el resto del grupo. Si falta el índice del hechizo, el golpe se descarta | `Spell.ts:34`, `MainController.ts:275,286` |
| F3 [C] | Cuando cambia el ID de un miembro, su primer golpe se atribuye al hechizo 0 ("Viajero") | `MainController.ts:311` |
| F4 [R] | `addEntityToEntityList` busca siempre en la lista de jugadores, aunque guarde objetos. Los objetos se duplican, se devuelve el más antiguo y puede sobrescribirse otro | `EntityController.ts:56` |
| F5 [C] | Un jugador visto en varios mapas se acumula con cada ID y se devuelve el más antiguo. Quien entra en la party recibe un ID caducado | `EntityController.ts:93`, `MainController.ts:231` |
| F6 [C] | Al recibir un golpe, el miembro se busca por ID (que puede ser de otro mapa) y después solo por nombre, nunca por GUID. Encaja con el TODO de las mists y dragones, sin confirmar que sea su única causa | `MainController.ts:299-313` |
| F7 [R] | En el cambio de mapa, un objeto desconocido o un hueco vacío desplaza los siguientes: el casco puede acabar como arma principal | `MainController.ts:398-402` |
| F8 [C] | Las curaciones salen como daño negativo en "Daño por habilidad" | `ViewController.ts:132-134` |

### Medios: sesión, party y rendimiento

| # | Fallo | Dónde |
|---|---|---|
| F9 [C] | "Reiniciar" no borra la credifama ni las muertes | `MainController.ts:175`, `Player.ts:182` |
| F10 [R] | Pausar dos veces cuenta la pausa como tiempo activo, y reanudar dos veces descuenta tiempo de más. Basta un doble clic | `ProgramTime.ts:27-36` |
| F11 [C] | `get-damage` envía el jugador local completo, con todos sus paquetes, cada segundo y solo para saber si existe. Empeora cuanto más dura la sesión | `ViewController.ts:84` |
| F12 [C] | El aviso "no está en tu mapa actual" no vuelve a salir para alguien ya visto una vez | `ViewController.ts:84` |
| F13 [C] | `partyDisbanded` deja `isInParty` a true, y `PartyJoined` no retira a quienes ya no están | `MainController.ts:144,340` |
| F14 [C] | Modo Boss: la party se clona entera por cada miembro al restaurar y las snapshots nunca se liberan. Además, el shard activo restaurado no es el de la lista: si el combate sigue antes de 4 s, ese daño no se suma | `MainController.ts:455-495`, `Player.ts:50` |
| F15 [C] | Los clones pierden las muertes y la credifama | `Player.ts:34`, `StatisticController.ts:16` |
| F16 [C] | Derribo e inconsciencia pueden contar dos muertes por una misma caída | `MainController.ts:414-449` |

### Interfaz, arranque y menores

| # | Fallo | Dónde |
|---|---|---|
| F17 [C] | Sin permisos de captura o sin libpcap, la aplicación se queda en "cambia de mapa" sin explicar nada | `index.ts:22-26` |
| F18 [C] | `is-map-loaded` e `is-boss-mode` usan `ipcMain.on`, que no responde a `invoke`. Si el mapa carga antes que la ventana, se queda bloqueada hasta el siguiente cambio | `ViewController.ts:179-185` |
| F19 [C] | La tabla se reconstruye en cada refresco porque `innerHTML` nunca coincide con el texto original. Puede perder clics y volver a pedir imágenes rotas | `renderer.js:54` |
| F20 [C] | Fama/hora mal calculada en el back-end (×1000 y fama/ms; la interfaz usa su propio cálculo). `Localization` lee un `Map` como si fuera un objeto. Hay un `6` suelto. Se compila para Node 24 y Electron 39 trae Node 22 | `StatisticController.ts:30`, `ViewController.ts:67`, `Localization.ts:10`, `PartyController.ts:64`, `electron.vite.config.ts` |

## Arreglos

Trabajo en la rama `arreglos-revision`, creada desde `main`, con un commit por bloque y sin push. En cada bloque: prueba que falla, arreglo, prueba que pasa. El código nuevo no lleva lambdas, usa nombres descriptivos y JSDoc en español. Las lambdas existentes solo se cambian en las funciones que toque.

**0. Preparación**
- Vitest como `devDependency`, script `test` con `vitest run` (termina solo) y pruebas en `tests/`.
- `docs/BITACORA.md`: estado, decisiones, pendientes y cómo continuar. Se actualiza en cada bloque.

**1. Cálculo de combate (F1, F2, F3, F8, F16)**
- `Shard.getElapsedTime`: mínimo de `averageTimePerPull` también con el shard abierto. `getDPS` deja de devolver 0 con un solo golpe.
- `Spell.getSpellFromID`: si no existe, devuelve "Habilidad desconocida" con su ID, útil para detectar un `spells.json` anticuado. Desaparece `SpellNotFoundException`.
- `get-player-abilities` separa daño, curación e impactos de cada uno, manteniendo la curación en negativo como hasta ahora. La tabla sigue la métrica elegida y usa `healingMagnitude`. Se actualiza `combat.types.ts`.
- `Player.registrarMuerte`: ignora una segunda caída en menos de 10 s de sesión. El margen es decisión mía y queda en una constante.

**2. Entidades y party (F4, F5, F6, F7, F13)**
- `EntityController`: busca en la lista correcta y sustituye al jugador que tenga el mismo ID o GUID. Un GUID a ceros no identifica a nadie, por si llegan jugadores anónimos.
- `hitEnemy`: parte del `RawPlayer` con ese ID, localiza al miembro por GUID y después por nombre, y le actualiza el ID. Elimina la recursión.
- `onMapChange`: conserva la posición de cada hueco con un 0. `Equipment` vacía el hueco si el servidor confirma que no hay objeto; en el cambio de mapa, un objeto desconocido conserva el anterior.
- `enterToParty` sincroniza la lista sin perder el daño de quien sigue. `partyDisbanded` reutiliza `localPlayerLeftParty()` y avisa a la vista.

**3. Sesión y modo Boss (F9, F10, F14, F15)**
- El reinicio completo borra fama, credifama y muertes. El del modo Boss sigue borrando solo daños.
- `ProgramTime`: `pause` y `unpause` se ignoran si ya están en ese estado; `resetTimings` quita la pausa.
- `restoreSnapshot`: un solo clon por restauración y el shard activo es el mismo objeto de la lista. Al salir del Boss se liberan las dos snapshots, porque hoy ninguna pantalla consulta la del Boss.
- Clones completos en `Player` y `StatisticController`.

**4. Vista y arranque (F11, F12, F17, F18, F19, F20)**
- `idFound` pasa a ser un booleano: visto en el mapa actual del jugador local.
- `is-map-loaded` e `is-boss-mode` pasan a `ipcMain.handle`, con el estado del Boss en main. `data-controller.mjs` consulta el mapa al arrancar y quita `isBossMode` de `missingMethods`.
- Si falla `init()`, `dialog.showErrorBox` explica qué revisar (permisos, libpcap/Npcap). No se envían avisos a una ventana ya cerrada.
- `put()` y las marcas de muerte comparan con el último HTML escrito.
- Correcciones de F20; el objetivo de compilación pasa a `node22`.

## Verificación

1. `npm ci`. Si `cap` no compila aquí, uso `--ignore-scripts`: basta para el resto, pero no para abrir la aplicación.
2. `npm test`: una prueba por fallo del back-end, simulando `electron` y `AlbionSniffer` para lanzar los eventos.
3. `npm run typecheck`, `npm run lint` y `npm run build`, comparados con el resultado previo a los cambios.
4. **Te toca a ti, dentro del juego:** cambio de mapa con party, mists o dragón, entrar y salir del modo Boss, reiniciar, doble clic en pausa, tabla de habilidades en ambas métricas y arranque sin permisos.

## Mejoras propuestas (fuera de este plan)

Por orden de prioridad:

| # | Mejora | Cómo |
|---|---|---|
| M1 | Fama en avalonianas (tu TODO) | Grabar los `UpdateFame` de una mazmorra y comparar `gainedFame`, `satchelFame` y `bonusFactor` con la variación de `totalFame`. Sin esa captura sería adivinar |
| M2 | Menos memoria y arranque más rápido | Script que reduzca los JSON a los campos usados: `spells.json` pasaría de unos 14 MB a 1,5 MB. Reducir igual `items.json` (24 MB) |
| M3 | Menos memoria por golpe | Reutilizar los objetos `Spell` e `Item`, que no cambian, en vez de crear uno por paquete |
| M4 | Avisos en vez de sondeo cada segundo | Emitir `combat-data-changed`, ya definido en el preload |
| M5 | Ataques básicos en la tabla de habilidades | Hoy se omiten (`spellId == -1`) y la tabla no suma el total. Falta un icono propio |
| M6 | Historial de bosses | Guardar las snapshots del Boss y mostrarlas o exportarlas a JSON |
| M7 | Terminar `ConfigController` y el aviso de versión | `getInstace` no es estático, así que hoy no se puede usar. Guardar en `app.getPath('userData')` y consultar las releases de GitHub |
| M8 | Tiempo medio entre pulls (tu FIXME) | Definir primero la regla; después calcularlo con los shards cerrados |
| M9 | Limpieza | CSS e imágenes sin uso (`Map.css`, `main.css`, `base.css`), dependencias `@electron-toolkit/preload` y `utils`, código de `status/`, nombres `SnapshopController` y `NetworkListerner`, URLs de ejemplo |
| M10 | Quitar las lambdas restantes | Por archivos y con las pruebas ya hechas; el front-end concentra la mayoría |

## Pendiente de tu decisión

- **Licencia:** resuelta el 2027-01-01: el proyecto pasa a GPL-3.0-only.
- **`AGENTS.md`** no está en git. No lo incluiré en los commits salvo que me lo pidas.
