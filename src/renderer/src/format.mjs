/* eslint-disable @typescript-eslint/explicit-function-return-type -- Módulo JavaScript vanilla; no admite anotaciones de retorno TypeScript. */
// Formatos comunes a todas las pantallas. Solo convierten valores en texto o HTML.

export function finite(n) {
  return typeof n === 'number' && Number.isFinite(n)
}

export function exact(n) {
  return finite(n) ? Math.round(n).toLocaleString('es-ES') : '—'
}

export function fmt(n) {
  if (!finite(n)) return '—'
  if (Math.abs(n) >= 1000000)
    return (n / 1000000).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' M'
  if (Math.abs(n) >= 1000)
    return (n / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' k'
  return exact(n)
}
// Formato exclusivamente visual: convierte los milisegundos recibidos a HH:MM:SS.
// No guarda tiempo, no consulta el reloj del equipo y no incrementa el valor.
export function clock(ms) {
  if (!finite(ms) || ms < 0) return '—'
  const s = Math.floor(ms / 1000)
  return [
    twoDigits(Math.floor(s / 3600)),
    twoDigits(Math.floor(s / 60) % 60),
    twoDigits(s % 60)
  ].join(':')
}

function twoDigits(number) {
  return String(number).padStart(2, '0')
}

// El tiempo llega en milisegundos; con él se calcula la tasa sin pedir otro valor a main.
export function famePerHour(fame, elapsedMs) {
  return finite(fame) && finite(elapsedMs) && elapsedMs > 0
    ? (fame * 3_600_000) / elapsedMs
    : null
}

export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function percent(value) {
  return finite(value)
    ? value.toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' %'
    : '—'
}

export function png(url, label, placeholder, className = 'player-portrait') {
  let source = ''
  if (typeof url === 'string' && url.trim()) {
    try {
      const parsed = new URL(url, window.location.href)
      if (
        ['http:', 'https:', 'file:'].includes(parsed.protocol) ||
        /^data:image\/(png|jpeg|webp|gif);base64,/i.test(url)
      )
        source = parsed.href
    } catch {
      /* URL ausente o inválida: mostrar marcador. */
    }
  }
  return `<span class="${className}"><span class="image-placeholder" aria-hidden="true">${esc(placeholder)}</span>${source ? `<img src="${esc(source)}" alt="${esc(label)}" />` : ''}</span>`
}

// Botón de una acción que no se puede deshacer: el primer clic pide confirmación y el segundo la ejecuta.
export function confirmButton(action, label, confirmLabel, isConfirming) {
  return `<button class="tool${isConfirming ? ' danger' : ''}" data-action="${action}">${esc(isConfirming ? confirmLabel : label)}</button>`
}
