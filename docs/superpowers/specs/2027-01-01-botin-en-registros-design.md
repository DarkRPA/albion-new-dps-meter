# Botín en Registros, comparación en ventana y recogidas del suelo

> La ventana modal y su tabla se sustituyeron el mismo día por una pantalla solo con iconos. Ver «Cambio: comparación a pantalla completa», al final.

Aprobado por el usuario el 2027-01-01. Sustituye a la pantalla Botín descrita en `2027-01-01-registro-mazmorras-design.md`.

## Contexto

Hoy el botín vive en una pantalla propia, separada de la mazmorra de la que salió. Se quiere ver por registro, de forma compacta (icono y cantidad), y comparar con el cofre del gremio solo cuando se pida. Además se quiere saber **quién coge qué** de las bolsas del suelo, sobre todo en mundo abierto. El fin sigue siendo detectar robos.

Decisiones del usuario:
- «Comparar» está **fuera** de los registros: se marcan en la lista los que se quieren comparar juntos.
- Mazmorras y mundo abierto, separados.
- Se compara solo con la **última pestaña del gremio abierta** (como ahora).
- Recogidas del suelo: se guardan las de **todos los jugadores, con la party primero**, y **siempre cuentan** en la comparación.

## Resultado

```
Combate · Bosses · Registros · Ajustes          (desaparece Botín)

REGISTROS   [Mazmorras] [Mundo abierto]         [Filtro por tipo]
☑ ▾ Mazmorra avaloniana        1 ene 21:14
    …party, eventos…
    Cofres
    ┃Cofre 1 · común      ┃Cofre 2 · legendario    (borde y título de su color)
    ┃[ico 40][ico 25]     ┃[ico 1][ico 15]         (cantidad en la esquina; tooltip con el nombre)
    Recogido del suelo
    Pepe  [ico 3][ico 1]      Otros jugadores: Ana [ico 2]
☐ ▸ Mazmorra en solitario      1 ene 18:02
──────────────────────────────────────────
2 registros elegidos              [Comparar]     (barra inferior, siempre visible)
```

«Comparar» abre una ventana modal dentro de la aplicación (`<dialog>`) con el veredicto, la pestaña leída, los avisos, la tabla actual y «Dar por comprobado». Se actualiza sola al abrir una pestaña en el juego. Esc o «Cerrar» la cierran.

Mis decisiones (corregibles):
- La selección empieza vacía y se conserva al cambiar de pestaña, así que se pueden mezclar mazmorras y mundo abierto. Solo tienen casilla los registros con algún cofre abierto o recogidas de la party. Sin selección, «Comparar» está desactivado.
- El filtro por tipo solo se muestra en Mazmorras.
- El tooltip es propio (inmediato): «Runa del gran maestro (T7) · 40 unidades». En la tabla de la ventana se mantiene el nombre completo.
- Solo se exige en el gremio lo recogido por la **party y el jugador local**; lo de otros jugadores es informativo.
- Se ignora la plata. Un mapa abierto se guarda ahora también si alguien ha recogido algún objeto.

## Límites conocidos

- `OtherGrabbedLoot` **no trae la calidad ni el valor**: en la comparación esos objetos casan por tipo, con cualquier calidad, y su valor sale «—».
- Sin confirmar en el juego: si Albion avisa de lo que recoge el **propio jugador**, y si avisa también de lo que se saca de los **cofres** (se contaría dos veces y daría robos falsos). Mitigación: no cuentan las recogidas cuyo origen coincida con el nombre interno de un cofre del registro. Se anota como prueba pendiente con `ALBION_RECORD_DUNGEON=1`, que ya graba este evento.

## Fase 1 · Registros y ventana de comparación

Antes de programar: escribir el diseño en `docs/superpowers/specs/2027-01-01-botin-en-registros-design.md`. Pruebas primero en cada paso. Sin funciones lambda.

**Main y preload**
- `view/DungeonQueries.ts`: `getRecords()` sustituye a `getDungeons` y `getLootZones`; devuelve todos los registros con `isChecked` e `isAwaitingCheck`. Canal `get-records` en `ViewController.ts` y `src/preload/index.ts`.
- `preload/dungeon.types.ts`: un único resumen `RecordSummary`; desaparece `isProposed`.
- `models/loot/LootProposal.ts`: eliminar `proposeZones`, que queda sin uso. `isLootChecked` e `isAwaitingCheck` se conservan.
- `LootController.markAsChecked`: avisar también al área `dungeons`, de la que dependerá la lista.

**Interfaz** (`src/renderer`)
- `index.html`: quitar el botón y la vista Botín; «Mazmorras» pasa a «Registros», con las dos pestañas, la barra inferior y el `<dialog id="comparison-dialog">`, dentro de `main` para conservar el foco al redibujar.
- `data-controller.mjs`: sección `Registros`; estado `recordTab`, `selectedRecordIds` e `isComparing`; `getSelectedRecords()` descarta los eliminados. `getLootCheck` solo se pide con la ventana abierta.
- `dungeons-view.mjs`: casilla por registro; `chestContent` pasa a cuadrícula con una función nueva `itemSlot(item)`, que reutiliza `itemImage` e `itemLabel` y lleva `aria-label`.
- `loot-view.mjs`: queda como contenido de la ventana. Se reutilizan `checkVerdict`, `checkWarnings`, `checkRow` y `acceptButton`; se eliminan `zonePicker` y `chestSections`. `describeSources` usa los resúmenes, sin pedir detalles.
- `renderer.js`: abrir, cerrar y dibujar la ventana; tooltip único posicionado junto al icono sin salirse de la ventana; selección y pestañas. Al dar por comprobado se cierra la ventana, para que se vea el aviso.
- `nexus.css`: huecos de 44 px con la cantidad abajo a la derecha, color de rareza, barra inferior, ventana y tooltip. Borrar los estilos sin uso.

## Fase 2 · Recogido del suelo

- `dungeon.types.ts`: `LootPickup` (jugador, `isPartyMember`, origen, objeto, cantidad, `pickedAt`). `ZoneRecord.pickups` es **opcional**, para seguir leyendo los registros antiguos.
- `GameEventListener.ts`: `onOtherGrabbedLoot` descarta plata y mensajes incompletos.
- `SessionController`: comprueba si el jugador es local o de la party (`party.localPlayer`, `getPartyMemberFromName`) en ese momento y lo pasa a `LootController.registerPickup`, que reutiliza `createLootItem` e ignora las bolsas de plata (`isSilverBag`, a exportar desde `ContainerContent.ts`).
- `ZoneVisit`: agrupa por jugador, objeto y origen sumando cantidades, e incluye `pickups` en `createRecord`. `ZoneController.isWorthKeeping` los tiene en cuenta. Se guardan con el autoguardado de 30 s y al cambiar de mapa.
- `LootComparison.ts`: primero se reparte lo depositado entre los objetos de cofres, por tipo y calidad; lo que sobra de ese tipo cubre las recogidas de la party. `LootCheckSource` distingue cofre y suelo, y la columna «Salió en» muestra «Suelo: Pepe (3), Ana (1)».
- `dungeons-view.mjs`: sección «Recogido del suelo» con `itemSlot`, party primero y después «Otros jugadores».
- `createDungeonExport` incluye las recogidas en el JSON.

## Cierre

- `docs/BITACORA.md`: estado, decisiones nuevas, retirada de la propuesta automática de zonas y pruebas pendientes en el juego.
- Commits en `version-5.0.2`: diseño, fase 1, fase 2 y bitácora. Se añaden archivos por nombre; `.codegraph/` y `AGENTS.md` siguen sin incluirse.

## Verificación

1. `npm test`, `npm run typecheck`, `npm run lint` y `npm run build`.
2. Pruebas adaptadas: `botin`, `mazmorras`, `mazmorraCompleta`, `controladorDatos` e `interfaz`. La simulación completa debe seguir dando «Faltan 2 de 6 tipos de objeto».
3. Pruebas nuevas:
   - Selección: empieza vacía, combina pestañas y descarta registros eliminados; sin ventana abierta no se pide la comparación.
   - Cuadrícula: muestra cantidad y texto accesible, no el nombre visible.
   - Recogidas: party y ajenos, plata ignorada, suma de cantidades, mundo abierto conservado, registro antiguo sin `pickups`.
   - Comparación: recogida que falta, calidad distinta, objeto en cofre y suelo a la vez, recogida ajena no exigida, origen que es un cofre.
4. Abrir la aplicación compilada con `ALBION_REPLAY` y `avaloniana-botin.jsonl`, y capturar a 800×600 y en grande: las dos pestañas, registro abierto, tooltip en los bordes y ventana con robo. Si Electron no abre en el sandbox, cargar la interfaz en un navegador con un `mainApi` simulado.
5. **Del usuario, en Albion**, con `ALBION_RECORD_DUNGEON=1`: recoger una bolsa del suelo, que lo haga un compañero, y sacar algo de un cofre. Resuelve los dos puntos sin confirmar; hasta entonces, no acusar a nadie basándose solo en el rojo.

## Cambio: comparación a pantalla completa

Aprobado por el usuario el 2027-01-01, tras verla con 282 tipos de objeto: una fila alta por objeto costaba de leer y la columna «Salió en» quedaba cortada.

Decisiones del usuario: pantalla propia dentro de la aplicación, en lugar de la lista; cada objeto, solo icono y cantidad, agrupados por estado; el resto de datos, al pasar el ratón.

```
[← Volver a registros]  Comparar con el cofre del gremio    [Dar por comprobado]
┃ Faltan 46 de 282 tipos de objeto · Mazmorra avaloniana · Pestaña «…»
✗ Falta · 46 tipos            [ico 1][ico 2986]…   borde rojo; número = lo que falta
Sin comprobar · N tipos       [ico 3]…             borde gris; número = lo que salió
✓ Está · 236 tipos            [ico 4][ico 12]…     borde verde; número = lo que salió

Tooltip:  Runa del experto (T5)
          En el gremio: 1200 de 4186 · Faltan 2986
          Valor de lo que falta: 103,4 k
          Salió en: Cofres 1, 3, 4 · Suelo: Pepe (74)
```

- Huecos de 64 px con la cantidad exacta. Los grupos vacíos no se muestran.
- «Falta» se ordena por el valor de lo que falta, porque el valor ya no está a la vista.
- Con varios registros elegidos, el tooltip lleva una línea de origen por registro.
- Al cambiar de sección y volver, la comparación sigue abierta. «Volver a registros» conserva la selección y la posición de la lista.
