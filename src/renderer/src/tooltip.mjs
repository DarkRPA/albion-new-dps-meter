/* eslint-disable @typescript-eslint/explicit-function-return-type -- Módulo JavaScript vanilla; no admite anotaciones de retorno TypeScript. */
// Texto de ayuda inmediato de los elementos con data-tooltip. El atributo title tarda en aparecer.
const MARGIN_PX = 8

let tooltip
// Última posición del ratón. Al redibujar se sustituyen los elementos, y con ella se encuentra el nuevo.
let pointerPosition = null

export function installTooltip(container, tooltipElement) {
  tooltip = tooltipElement
  container.addEventListener('pointermove', followPointer)
  container.addEventListener('pointerleave', forgetPointer)
  container.addEventListener('scroll', refreshTooltip, true)
}

function followPointer(event) {
  pointerPosition = { x: event.clientX, y: event.clientY }
  showTooltipOf(event.target)
}

function forgetPointer() {
  pointerPosition = null
  tooltip.hidden = true
}

// Se llama después de redibujar o desplazar la pantalla, cuando puede haber otro elemento bajo el ratón.
export function refreshTooltip() {
  if (pointerPosition) showTooltipOf(document.elementFromPoint(pointerPosition.x, pointerPosition.y))
}

function showTooltipOf(element) {
  const owner = element?.closest('[data-tooltip]')
  tooltip.hidden = !owner
  if (!owner) return
  if (tooltip.textContent !== owner.dataset.tooltip) tooltip.textContent = owner.dataset.tooltip
  placeTooltip(owner.getBoundingClientRect())
}

// Encima del elemento y centrado o, si no cabe, debajo. Nunca se sale de la ventana.
function placeTooltip(ownerBounds) {
  const { offsetWidth: width, offsetHeight: height } = tooltip
  const centeredLeft = ownerBounds.left + ownerBounds.width / 2 - width / 2
  const maximumLeft = window.innerWidth - width - MARGIN_PX
  const topAbove = ownerBounds.top - height - MARGIN_PX
  const maximumTop = window.innerHeight - height - MARGIN_PX
  const top = topAbove >= MARGIN_PX ? topAbove : Math.min(ownerBounds.bottom + MARGIN_PX, maximumTop)
  tooltip.style.left = `${Math.max(MARGIN_PX, Math.min(centeredLeft, maximumLeft))}px`
  tooltip.style.top = `${Math.max(MARGIN_PX, top)}px`
}
