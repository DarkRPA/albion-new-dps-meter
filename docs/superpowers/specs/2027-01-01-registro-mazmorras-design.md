# Registro de mazmorras y control del botín

## Contexto

El medidor solo guarda la sesión en curso y los bosses, y todo se pierde al cerrar. Se piden dos apartados nuevos en el menú lateral:

1. **Mazmorras**: historial con fama, credifama, tiempo, cofres, rarezas y valor. Al pulsar una, su detalle: DPS de la party y eventos. Exportable.
2. **Botín**: contenido de cada cofre, registrado al abrirlo, y comprobación posterior en el cofre del gremio. Rojo si falta, verde si está. El fin es evitar robos.

**Decidido por ti**
- Crean registro todas las instancias: aleatorias, avalonianas, estáticas, corruptas, hellgates, expediciones, Mists y Abyssal Depths.
- Los cofres de fuera (caminos de Ávalon, mundo abierto) también se registran, agrupados por mapa y solo en Botín.
- La comparación no descuenta nada: el cofre del gremio está vacío antes de depositar.
- El loot se deposita en una sola pestaña, así que se compara con una sola.
- Exportación en JSON y como texto para Discord.
- **Sin mapa de la mazmorra**: descartado por completo.

## Qué ofrece Albion

Según `ao-network-revitalized` y el código de AlbionOnline-StatisticsAnalysis (SA). **Nada está confirmado con tráfico real**: la propia librería lo advierte.

| Dato | Mensaje |
|---|---|
| Entrada y salida | `Join.clusterId`: `@RANDOMDUNGEON@<guid>`, `@MISTS@…`. Las estáticas no llevan prefijo y necesitan un listado de zonas |
| Cofres y rareza | `NewLootChest` (`rarity` 0–3; `staticDungeonRarity` si empieza por `STATIC_`) y `UpdateLootChest` (estado 7 = abierto) |
| Contenido | `AttachItemContainer`: su `objectId` es el del cofre y `slotObjectIds`, sus objetos |
| Objeto, cantidad, calidad y valor | `New*Item`, con `estimatedMarketValue` por unidad |
| Cofre del gremio | `GuildVaultInfo` (nombres de las pestañas) y `AttachItemContainer.privateContainerGuid` (pestaña abierta) |

**Límites que conviene conocer**
- **Solo se ve lo que hay al abrir el cofre en tu pantalla.** Lo que otro saque antes no queda registrado.
- **Se compara con la última pestaña del gremio que hayas abierto.** La pantalla muestra su nombre y la hora de lectura. Si se deposita más después, hay que volver a abrirla para actualizar.
- **Rojo significa "no está en esa pestaña"**, no quién lo tiene.
- **La fama en avalonianas sigue pendiente (M1)** y afecta a este registro. SA suma además `satchelFame`, que aquí se ignora: es la causa probable. No cambio la fórmula sin una captura que lo confirme.

## Enfoque

| Opción | Valoración |
|---|---|
| **Registro propio, alimentado por `SessionController` (elegida)** | La mazmorra tiene su reloj y su `Encounter`. "Reiniciar" y el modo Boss no la alteran |
| Calcularla restando totales de la sesión | Menos código, pero "Reiniciar" la rompe y el daño de los bosses va aparte |
| Guardar todos los mensajes y recalcular | Muy flexible, pero con archivos enormes |

## Bloques

Un commit por bloque. En cada uno: prueba que falla, código, prueba que pasa.

### 0. Preparación
- Commit de lo pendiente (daño recibido y repaso de muertes; las 107 pruebas pasan), por nombre de archivo y sin `AGENTS.md` ni `.codegraph/`.
- Rama `registro-mazmorras` desde `registro-combate`. Este plan se copia en `docs/superpowers/specs/2027-01-01-registro-mazmorras-design.md`.
- `capture/DungeonRecorder.ts`: con `ALBION_RECORD_DUNGEON=1` guarda los mensajes de la tabla con todos sus parámetros. Sigue el modelo de `FameRecorder`, cuya conversión a JSON se reutiliza. Servirá para confirmar los datos en el juego.

### 1. Registro de mazmorras (main)
- `scripts/generarDatosZonas.mts` → `static/zonas.json` (id, nombre y tipo), desde ao-bin-dumps, igual que `generarDatosMobs.mts`.
- `models/dungeon/Zone.ts`: clasifica el `clusterId`. El subtipo (solitario, grupo, avaloniana) se deduce del nombre de los cofres.
- `models/dungeon/DungeonRun.ts`: pisos, tiempo dentro, fama, credifama, cofres, eventos y un `Encounter` propio con tiempos desde la entrada.
- `controllers/DungeonController.ts`, con estas reglas:

| Situación | Resultado |
|---|---|
| Otra zona del mismo tipo justo después, en aleatorias, expediciones y Abyssal Depths | Nuevo piso de la misma mazmorra |
| Salir a una zona normal | Termina |
| Volver a la misma (mismo guid, sin cerrar la aplicación) | Se reabre; el tiempo fuera no cuenta |
| "Reiniciar" la sesión | No la afecta |
| Pausa | El tiempo sigue; los golpes se ignoran, como hoy |

- `SessionController` le reenvía lo que ya gestiona: `enterMap`, `addFame`, `addCrediFame`, `registerPartyHit`, `registerReceivedChange`, `registerDeath` y los bosses. `EncounterController.registerDeath` pasará a indicar si la muerte era nueva, para no duplicar el margen de 10 s.
- El resumen por jugador reutiliza `BossEncounter.summarizeCombatant`, que sube a `Encounter`.
- **Eventos**: entrada, cambio de piso, cofre abierto, comienzo y final de cada boss, muertes y salida.
- `controllers/RecordStorage.ts`: un JSON por registro en `userData/mazmorras/`. Se guarda al cambiar de zona, al leer un cofre, al caer un boss y al cerrar, para no perder el botín si la aplicación falla. Un archivo dañado se omite con un aviso.

### 2. Cofres y botín (main)
- `models/loot/LootChest.ts`: nombre, rareza, abierto o no, y contenido. El contenido se fija en la primera apertura; volver a abrirlo no quita ni duplica nada.
- `controllers/LootController.ts`: relaciona objetos, contenedores y cofres, aunque el objeto llegue después del contenedor. Olvida los ID en cada cambio de zona.
- Las bolsas de plata (`_SILVERBAG_`) se descartan al registrar: ni se listan, ni se comparan, ni suman valor.
- **Valor aproximado** = suma de valor estimado × cantidad en los cofres que has abierto. Se indica cuántos objetos no tienen valor.
- `models/loot/LootComparison.ts`: agrupa por objeto y calidad, y compara con la última pestaña del gremio abierta; abrir otra la sustituye. Verde si está toda la cantidad; rojo si falta algo, con "7 de 10". El banco personal no cuenta.

### 3. Interfaz
- `index.html`: botones **Mazmorras** y **Botín**, con sus iconos en `icons.mjs`.
- Las pantallas van en archivos propios, `dungeons-view.mjs` y `loot-view.mjs`, para no ampliar `renderer.js` (985 líneas). Los formatos comunes (`fmt`, `clock`, `esc`, `png`…) pasan a `format.mjs`.
- `data-controller.mjs`: nuevas secciones y áreas `dungeons` y `loot`. Ambas se podrán consultar antes de entrar en una zona, porque leen del disco.
- Consultas en `view/DungeonQueries.ts`, canales en `ViewController` y `preload/index.ts`, tipos en `preload/dungeon.types.ts`.
- **JSON** con el diálogo ya usado en `exportBossHistory`. **Discord** reutiliza el copiado de `copyData`, con su alternativa manual.

```
MAZMORRAS
▾ Avaloniana · 1 ene 21:14 · 00:42:10        [JSON] [Discord]
  Fama 1,2 M   Credifama 240 k   Cofres 5 de 6   Valor ≈ 8,4 M
  Rarezas: 2 comunes · 2 poco comunes · 1 raro · 1 legendario
  Party    daño · DPS de combate · curación · recibido · muertes
  Eventos  00:06:18 Basilisco derrotado · 00:09:02 Muerte de Falce

BOTÍN
  [x] Avaloniana 21:14   [ ] Camino de Ávalon 20:02
  Pestaña del gremio: Loot · leída a las 21:58 · Falta 1 de 14
  ■ ROJO   Bastón T8.3 (Excelente)   0 de 1    Cofre 4, legendario
  ■ VERDE  Runa T7                  10 de 10   Cofres 1 y 2
```
*(Datos de ejemplo.)* Sin haber abierto la pestaña, los objetos salen en gris: aún no se ha comprobado nada. El estado se indica también con texto, no solo con el color.

### 4. Simulación de una mazmorra completa
- Se amplía `scripts/grabarMazmorra.py` con una tercera grabación, `tests/datos/avaloniana-botin.jsonl`, hecha con `entorno/`, que no se modifica.
- **Sin red neuronal**: ni `mazmorra/red.py`, ni `entrenar.py`, ni `evolucion.py`, ni sus modelos. Se usa la `Tactica` por reglas con jugadores inmortales, como en la grabación del boss ya existente.
- Del simulador salen el combate, los bosses y los cambios de piso (`ir_a_piso`). Si la partida no llega a otro piso en un tiempo razonable, el script lo cambia con ese mismo método.
- El simulador no tiene fama, objetos ni cofre del gremio. El script los añade: fama por criatura muerta, un cofre de cada rareza, una bolsa de plata, la salida, una pestaña del gremio con **un robo y una cantidad incompleta**, y un cofre en un camino de Ávalon. Los totales esperados van en la última línea, como en las demás.
- La generación se lanza en segundo plano y con tiempo límite, para no bloquear el trabajo.

### 5. Revisión por un subagente y arreglos
- Antes, abro la aplicación compilada con `ALBION_REPLAY` y hago capturas de las dos pantallas: vacía, mazmorra en curso, terminada con el detalle abierto, botín sin comprobar y comprobado, tanto a 800×600 como en grande. Si Electron no puede abrirse en el sandbox, se carga la interfaz en un navegador con un `mainApi` que sirve los datos de la grabación; lo indicaré.
- **Un subagente nuevo, que no ha escrito el código**, recibe los requisitos, las capturas, los JSON exportados, los totales esperados y el diff. Solo evalúa, no modifica:
  - **Interfaz**: claridad, coherencia con Combate y Bosses, textos cortados, contraste, teclado, y rojo y verde distinguibles sin depender del color.
  - **Resultados**: cada cifra en pantalla y en las exportaciones, contra los totales esperados.
  - **Requisitos**: cada punto de los objetivos 1 y 2, cumplido o no.
- Devuelve los hallazgos por gravedad, con su prueba. Compruebo cada uno, corrijo los reales (con una prueba antes si es lógica) y anoto los descartados con su motivo.
- El mismo subagente revisa los arreglos en una segunda pasada. Lo que siga abierto se te comunica.

### 6. Cierre
- `docs/BITACORA.md`: se actualiza en cada bloque; aquí se revisan decisiones (incluido el mapa descartado), pendientes y cómo grabar una mazmorra real.

Código sin lambdas, con JSDoc en español y nombres descriptivos. Sin push.

## Verificación

1. `npm test`, `npm run typecheck`, `npm run lint` y `npm run build` en cada bloque.
2. **Mazmorras** (`tests/mazmorras.test.ts`): cada regla de la tabla, totales, doble aviso de muerte, guardado y recarga, archivo dañado.
3. **Botín** (`tests/botin.test.ts`): objeto antes y después del contenedor, segunda apertura, bolsa de plata, calidades distintas, cantidad parcial, pestaña sin abrir, cambio de pestaña, banco personal y cofre fuera de mazmorra.
4. **Interfaz**: `data-controller` con las secciones nuevas y sin zona cargada; texto de Discord.
5. **Simulación completa**: `avaloniana-botin.jsonl` debe dar exactamente los totales esperados: daño por jugador, pisos, bosses, fama, cofres, valor y objetos que faltan. No demuestra que Albion envíe los mensajes igual.
6. **Revisión del subagente** (bloque 5) sin hallazgos graves abiertos.
7. **Te toca a ti, en Albion**, con `ALBION_RECORD_DUNGEON=1`: una mazmorra de varios pisos, abrir cofres y abrir la pestaña del gremio. Confirma rarezas, contenido y lectura de la pestaña. Hasta entonces quedará anotado como pendiente, y **conviene no acusar a nadie basándose solo en el rojo**.

## Fuera de este plan

- Quién se llevó cada objeto: Albion envía `OtherGrabbedLoot` con el nombre del jugador. Sería el siguiente paso natural contra los robos.
- Borrar registros, estadísticas entre mazmorras y corregir M1.
