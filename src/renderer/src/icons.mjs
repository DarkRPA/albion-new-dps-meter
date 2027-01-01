/* eslint-disable @typescript-eslint/explicit-function-return-type -- Módulo JavaScript vanilla; no admite anotaciones de retorno TypeScript. */
// Iconos de navegación locales. Las imágenes de jugadores y habilidades vienen de main.
const shapes = {
  // Dos hojas diagonales con guardas y empuñaduras opuestas.
  swords:
    '<path d="M3 3h4l12 12-4 4L3 7V3Zm18 0h-4l-5 5m-3 3-6 6 4 4 6-6M14 20l6-6M4 14l6 6m7-3 4 4M7 17l-4 4"/>',
  settings: '<path d="M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-6 0v6"/>',
  chart: '<path d="M3 3v18h18M6 15l4-5 4 3 6-8"/>',
  skull:
    '<path d="M7 16a8 8 0 1 1 10 0v5H7v-5Zm3 2v3m4-3v3"/><circle cx="9" cy="11" r="1.3"/><circle cx="15" cy="11" r="1.3"/><path d="m11 16 1-2 1 2"/>',
  // Arco de entrada con su reja.
  dungeon: '<path d="M4 21V11a8 8 0 0 1 16 0v10H4Zm5 0V4m6 17V4M4 13h16"/>',
  chest:
    '<path d="M3 11V9a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v2M3 11h18v9H3v-9Z"/><path d="M10 11v4h4v-4"/>',
  warning:
    '<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5m0 3h.01"/>',
  reset: '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="m7 4 13 8-13 8V4Z"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>'
}

export function icon(name) {
  return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name] || ''}</svg>`
}

export function fillIcons(root) {
  for (const node of root.querySelectorAll('[data-icon]')) {
    node.innerHTML = icon(node.dataset.icon)
  }
}
