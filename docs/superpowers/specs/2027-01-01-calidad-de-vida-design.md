# Calidad de vida (5.0.2)

**Estado: aprobado por el usuario e implementado el 2027-01-01, con las seis mejoras (enfoque A).**

## Objetivo

Quitar molestias del uso diario sin añadir pantallas ni datos que dependan de mensajes de Albion sin comprobar.

Fuera de alcance: overlay o ventana siempre encima del juego (decisión previa), plata por hora y quién se llevó cada objeto
(necesitan una prueba en el juego), sesiones guardadas en disco (es un proyecto propio) y atajos globales de teclado.

## Mejoras

### Q1. Saber si el medidor recibe datos

**Hoy:** el pie dice "Activo" aunque no llegue nada de Albion, y la pantalla de espera no distingue "falta cambiar de mapa" de "no se
captura".

- El pie muestra "Recibiendo datos" o "Sin datos de Albion" (20 s sin ningún mensaje). En pausa sigue diciendo "Pausado".
- La pantalla de espera dice "Albion detectado, cambia de mapa" o "No llega nada de Albion: comprueba que el juego está abierto".

**Cómo:** `CaptureStatus` anota el momento del último mensaje con `onAnyMessage`, que ao-network ya ofrece (se añade también a
`RecordedGame`). Consulta `get-capture-status`; `ViewController` avisa con el área `controls` solo cuando cambia el estado. Esa consulta
debe funcionar también antes del primer mapa, cuando `data-controller` todavía no pide nada.

### Q2. Deshacer el reinicio

**Hoy:** un clic en "Reiniciar" borra la sesión para siempre, al lado de "Modo Boss" y "Pausar".

- Tras reiniciar, el botón pasa a ser "Deshacer" durante 10 s. Recupera daño, muertes, fama, credifama y reloj.
- Lo que ocurra entre el reinicio y deshacerlo se descarta. El reloj sigue como si no se hubiera reiniciado.

**Cómo:** `SessionController.restart` guarda el `Encounter`, los totales de fama y los tiempos anteriores; `undoRestart` los restaura si no
han pasado 10 s. Canal `undo-reset`.

### Q3. Dar por comprobado un botín

**Hoy:** si falta un objeto y ya está aclarado, la zona vuelve a proponerse hasta 12 h, también al reabrir la aplicación.

- Botón "Dar por comprobado" en Botín, para las zonas elegidas. Pide un segundo clic.

**Cómo:** reutiliza `ZoneController.markAsChecked`, que ya lo guarda en disco. Canal `mark-loot-as-checked`.

### Q4. Recordar la ventana y la vista

**Hoy:** siempre se abre a 800 × 600, en vista básica y en Daño.

- Se recuerdan tamaño, posición, si estaba maximizada, la vista avanzada y la métrica.
- Si la posición guardada ya no está en ningún monitor, se centra.

**Cómo:** la ventana, en `config.json` (`IConfig.window`), al cerrarla. `updateConfig` pasa a mezclar los cambios, porque hoy guardar una
preferencia borraría las demás. La vista y la métrica, en `localStorage`, como el color.

### Q5. Copiar para Discord en Combate y en Bosses

**Hoy:** solo Mazmorras tiene resumen para Discord. Combate copia una tabla con `|` y Bosses no copia nada.

- "Copiar" en Combate usa el mismo formato que Mazmorras: tiempo, fama y una línea por jugador con la métrica elegida.
- Cada boss abierto tiene "Copiar para Discord": nombre, resultado, duración y una línea por jugador.

**Cómo:** `discord-summary.mjs` reúne los tres resúmenes; sale de `dungeons-view.mjs` lo que comparten.

### Q6. Manejar una lista larga de mazmorras

**Hoy:** los registros se acumulan sin poder filtrarlos ni borrarlos.

- Filtro por tipo y resumen de lo filtrado: cuántas, tiempo, fama, fama por hora y valor.
- Cada mazmorra muestra su fama por hora.
- "Eliminar" en el detalle, con un segundo clic. No aparece en la que está en curso. Borra también su archivo y su botín.

**Cómo:** `RecordStorage.remove`, `ZoneController.removeRecord` y canal `remove-dungeon`. El filtro y el resumen se calculan en la interfaz
con los datos que ya recibe.

## Enfoques

| | Qué supone |
|---|---|
| **A. Las seis, sobre las pantallas actuales (recomendado)** | Cada una es independiente y se puede probar por separado |
| B. Solo Q1, Q2 y Q3 | Lo que hoy hace perder datos o confunde. Menos cambios en la interfaz |
| C. Empezar por sesiones guardadas en disco | Sustituiría a Q2 y ampliaría Q6, pero es mucho mayor y no cabe en una 5.0.2 |

## Orden y comprobación

1. Q4 (cambia la configuración), Q2, Q3, Q1, Q5 y Q6, con un commit cada una.
2. En cada una, primero la prueba que falla. Casos clave: deshacer pasados 10 s no hace nada; guardar una preferencia no borra la
   ventana; eliminar la mazmorra en curso se rechaza; el estado pasa a "Sin datos" a los 20 s y vuelve solo.
3. `npm test`, `typecheck`, `lint` y `build`, y revisión de la aplicación compilada con las grabaciones.
4. Sin funciones lambda, JSDoc en español y bitácora al día.

En el juego hay que confirmar Q1: que una pantalla de carga larga no haga saltar "Sin datos de Albion".
