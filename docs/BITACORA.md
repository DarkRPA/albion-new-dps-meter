# Bitácora de desarrollo

Documento de traspaso: resume qué se ha hecho y por dónde continuar.

## Estado actual (2026-12-29)

- Rama de trabajo: `arreglos-revision`, creada desde `main`. Sin push.
- Análisis terminado y plan **aprobado** (copia completa más abajo).
- **Todavía no se ha modificado ningún archivo de código.** Ningún arreglo F1–F20 está hecho.
- La instalación de dependencias se interrumpió: `node_modules` puede faltar o estar incompleto.

## Cómo continuar

1. `git switch arreglos-revision`
2. `npm ci --ignore-scripts` (sin `--ignore-scripts` si se quiere abrir la aplicación; necesita libpcap).
3. Anotar el resultado previo de `npm run typecheck`, `npm run lint` y `npm run build`.
4. Terminar el bloque 0 (Vitest) y seguir con los bloques 1 a 4. En cada uno: prueba que falla, arreglo, prueba que pasa, commit y actualizar esta bitácora.

## Decisiones tomadas por el usuario

- Muertes: una por caída, aunque lleguen los eventos de derribo e inconsciencia.
- Tabla de habilidades: daño o curación según la métrica elegida.
- Tests: Vitest como dependencia de desarrollo.
- Licencia (MIT frente a la GPL-3.0 de ao-network-revitalized): se decide más adelante.

---

# Revisión de albion-new-dps-meter: errores, arreglos y mejoras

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

- **Licencia:** el proyecto es MIT y la librería, GPL-3.0. No la toco; queda anotada en la bitácora. Conviene resolverla antes de publicar otro binario.
- **`AGENTS.md`** no está en git. No lo incluiré en los commits salvo que me lo pidas.
