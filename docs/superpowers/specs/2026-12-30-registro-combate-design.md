# Bosses automáticos, daño recibido y rediseño del registro de combate

## Contexto

Has preguntado qué funciones añadiría, qué módulos rediseñaría y cómo. El límite actual está en la base:

- Cada golpe llega con su víctima y la vida que le queda (`affectedObjectId`, `newHealthValue`), pero se descartan (`MainController.ts:314`).
- El Modo Boss clona toda la sesión y después la restaura. Del boss solo quedan los totales: se pierden sus habilidades, su gráfica y el detalle de sus muertes.

**Resultado esperado:** el medidor detecta los bosses solo, guarda cada uno aparte con todo su detalle y explica cada muerte.

**Decidido por ti**
- El daño de los bosses se mantiene **aparte** del total de la sesión y se puede consultar después.
- Se utiliza la avaloniana simulada de `entorno/`, **sin la red neuronal**.

**Interpretación mía:** empezamos por los bosses automáticos y el simulador sustituye a la captura en el juego durante el desarrollo.

## Qué aporta el simulador (comprobado con un ensayo desechable)

- Juega solo y permite registrar causante, víctima, hechizo, daño, vida restante, curación y muertes. El daño registrado por jugador coincide con sus totales.
- Los 6 jefes coinciden con los datos públicos de Albion en identificador, vida y categoría `boss`. Los 359 hechizos de sus mobs están en nuestro `spells.json`.
- El grupo automático cae antes del primer jefe. Hacen falta dos grabaciones: una mortal, para las muertes, y otra con jugadores inmortales, para el boss (semilla 7, Basilisco).
- Hubo un silencio de 45 s con un boss aún vivo. Por eso el cierre por inactividad será de 60 s.

**No demuestra:** que los paquetes reales lleguen igual. Tampoco genera fama, así que M1 sigue pendiente.

## Enfoque

| Opción | Valoración |
|---|---|
| **Por bloques, cambiando primero la base (elegida)** | Cada bloque deja la aplicación funcionando y con pruebas |
| Añadir funciones sobre las snapshots | Menos trabajo inicial, pero cada función nueva tendría que clonarse y restaurarse |
| Reescribir la aplicación | Retrasa las mejoras y arriesga los arreglos F1–F20 |

## Bloque 0. Grabaciones de la mazmorra

- `scripts/grabarMazmorra.py`: extiende `Recorrido` (`entorno/mazmorra/recorrido.py`), intercepta `danar`, `herir`, `curar` y `morir_jugador`, y lo juega con `jugar` y la táctica por reglas (`Tactica`, en `mazmorra/tactica.py`). No utiliza `TacticaRed`, ni los modelos `.npz`, ni `mazmorra/entrenar.py`. No modifica `entorno/`.
- Genera `tests/datos/avaloniana-boss.jsonl` y `avaloniana-caidas.jsonl` con los nombres y signos de `ao-network-revitalized`: `Join`, `PartyJoined`, `NewCharacter`, `NewMob`, `HealthUpdate` y `KnockedDown`.
- Cada grabación se recorta a lo necesario y termina con los totales del simulador: son el resultado esperado de las pruebas.
- `tests/apoyo/reproductor.ts`: lanza la grabación con `emitEvent` y `advanceTime`, ya existentes en `tests/apoyo/sesion.ts`.
- `ALBION_REPLAY=<archivo>` abre la aplicación con una grabación en lugar de la red, igual que hoy `ALBION_RECORD_FAME` activa `FameRecorder`. Podrás ver el resultado sin entrar en Albion.
- `entorno/` ocupa 30 MB: se excluye de git y del ejecutable (`.gitignore`, `electron-builder.yml`). Las pruebas no lo necesitan.

## Bloque 1. Base: tramos en lugar de snapshots

- **`CombatStats`** (nuevo): acumulado de un jugador, con daño, curación, pulls y habilidades. Se suma al llegar cada golpe, sin guardar todos los paquetes. Conserva las reglas actuales de DPS (pulls de 4 s como mínimo).
- **`Encounter`** (nuevo): un tramo con inicio, fin y `CombatStats` por GUID.
- **`EncounterController`** (nuevo): cada golpe suma en un único sitio, el tramo del boss si hay uno abierto o la sesión si no. Sustituye a `SnapshotController` y absorbe `BossHistoryController`.
- **`MainController` (515 líneas)** se divide en:
  - `capture/GameEventListener.ts`: traduce los mensajes de Albion.
  - `controllers/SessionController.ts`: golpes, muertes, fama y reinicio.
  - `session.ts`: instancias compartidas, que ya no se reasignan. Desaparecen las importaciones circulares.
- **`ViewController`** queda para ventana y avisos; las consultas pasan a `view/SessionQueries.ts`.
- **Se eliminan** `Snapshot`, `Shard`, `Clonable`, `SpellInstant`, los `clone()` y `forceRecheckPartyInventory`, que no usa nadie.

El comportamiento visible no cambia: durante el boss, la tabla muestra solo ese combate; al terminar, vuelve a la sesión sin su daño. La fama, el tiempo y las muertes siguen contando en la sesión, y "Reiniciar" no borra el historial.

Solo se retiran las pruebas de clonado y de snapshots, que dejan de existir. Las demás deben pasar con los mismos valores, incluida la que separa el daño del boss.

## Bloque 2. Bosses automáticos

- `scripts/generarDatosMobs.ts` crea `static/mobs.json` con identificador, categoría, vida y nombre en español e inglés, a partir de [ao-bin-dumps](https://github.com/ao-data/ao-bin-dumps). Se ejecuta a mano cuando Albion se actualice.
- `MobCatalog` traduce el `mobIndex` de `NewMob`. La [herramienta de referencia](https://github.com/Triky313/AlbionOnline-StatisticsAnalysis) resta 16 a ese número; será una constante. Solo se usa el dato, no su código.
- Si la vida recibida no está entre 0,5 y 3 veces la del catálogo, la criatura se trata como desconocida. Así, un catálogo anticuado no inventa bosses.

| Regla | Comportamiento |
|---|---|
| Empieza | Primer golpe entre un miembro de la party y una criatura `boss` |
| Termina, derrotado | La vida llega a 0. Con varios bosses a la vez, cuando caen todos |
| Termina, sin derrotar | Cambio de mapa o 60 s sin golpes con el boss. La duración llega hasta el último golpe |
| Botón Modo Boss | Abre un tramo manual o cierra el que esté abierto. Nunca hay dos a la vez |
| `miniboss` | No se detectan solos, para no llenar el historial. Se usa el botón |

**Consultar un boss después**
- El historial y su JSON añaden nombre, resultado y **daño al boss**, separado del daño a sus invocaciones.
- Al pulsar un boss se abre su detalle: jugadores, habilidades, gráfica y muertes, con las mismas tablas que la vista avanzada.
- Bajo la tabla de la sesión, una línea recuerda lo que no está sumado: "Bosses aparte: 3 · 1,2 M de daño". Lleva al historial.
- Como hoy, el historial dura hasta cerrar la aplicación; para conservarlo está la exportación. Guardarlo en disco queda para las sesiones guardadas.

El aviso durante el combate muestra "Boss: Basilisco de cristal avaloniano".

## Bloque 3. Daño recibido, muertes y DPS de combate

- Tercera métrica, **Recibido**, junto a Daño y Curación, con su desglose por habilidad enemiga.
- Cada muerte guarda los golpes y las curaciones de los 10 s anteriores: hora, causante, habilidad, cantidad y vida restante. Se abre desde la calavera de la gráfica, que ya existe.
- **DPS de combate**: daño dividido entre el tiempo en que alguien del grupo estuvo peleando. Aparece en el detalle del jugador y en el historial. El DPS actual no cambia.

```
Muerte de Falce · 00:02:34
-6,1 s  Guerrero avaloniano   Ataque básico    -412   1.873
-2,0 s  Main Healer           Rejuvenecer      +180   1.140
 0,0 s  Guerrero avaloniano   Ataque básico  -1.140       0
```
*(Cifras de ejemplo.)*

## Fuera de este plan, por orden

1. Sesiones guardadas en disco, comparación entre ellas y jugadores que salieron de la party.
2. Dividir `renderer.js` (778 líneas) en un archivo por pantalla.
3. Plata y botín por hora: la librería ya identifica esos eventos.

No propongo un overlay: la herramienta de referencia indica que no tenerlo es una de las condiciones por las que está permitida.

## Forma de trabajo

- Rama nueva `registro-combate` desde `arreglos-revision`. Un commit por bloque, sin push. Se añaden los archivos por su nombre, sin `AGENTS.md`.
- En cada bloque: prueba que falla, código y prueba que pasa. Sin lambdas, con JSDoc en español y nombres descriptivos.
- `docs/BITACORA.md` se actualiza en cada bloque, incluida la forma de regenerar grabaciones y datos.
- Este documento se copia en `docs/superpowers/specs/2026-12-30-registro-combate-design.md`.

## Verificación

1. `npm test`, `npm run typecheck`, `npm run lint` y `npm run build` en cada bloque.
2. **Grabación del boss:** daño y curación por jugador iguales a los del simulador, un único boss con nombre, resultado y duración correctos. El total de la sesión no incluye su daño, y sesión más boss suman el total del simulador.
3. **Grabación de caídas:** mismo número de muertes por jugador, con el agrupado actual de 10 s, y último golpe del causante correcto.
4. **Pruebas sueltas** para lo que la grabación no cubre: dos bosses a la vez, abandono a los 60 s, cambio de mapa, botón con un boss abierto, criatura desconocida y boss que no aparece en el catálogo.
5. Abrir la aplicación compilada con `ALBION_REPLAY` y revisar combate, historial y repaso de muerte.
6. **Te toca a ti, en Albion:** un boss conocido. Confirma el número 16, que la vida llega a 0 al morir y que el nombre es correcto. Hasta entonces, la detección automática quedará anotada como pendiente de confirmar.
