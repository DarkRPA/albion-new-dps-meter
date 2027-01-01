/* eslint-disable @typescript-eslint/explicit-function-return-type -- Módulo JavaScript vanilla; no admite anotaciones de retorno TypeScript. */
// Resúmenes para pegar en Discord, que pone en negrita el texto entre asteriscos.
import { chestCount, totalOf, unvaluedNote, zoneDate, zoneTitle } from './dungeons-view.mjs'
import { clock, famePerHour, finite, fmt, percent } from './format.mjs'

const resultTexts = { defeated: ' · Derrotado', unfinished: ' · Sin derrotar', unknown: '' }

export function sessionDiscordSummary({ title, elapsedMs, fame, crediFame, metric, players }) {
  const lines = [
    `**${title}** · ${clock(elapsedMs)}`,
    `Fama: ${fmt(fame)} (${fmt(famePerHour(fame, elapsedMs))}/h) · Credifama: ${fmt(crediFame)}`,
    '',
    `**${metric.label}** · ${metric.rateLabel} y aporte`
  ]
  for (const { name, amount, rate, share } of players) {
    if (finite(amount)) lines.push(`${name}: ${fmt(amount)} · ${fmt(rate)}/s · ${percent(share)}`)
  }
  return lines.join('\n')
}

export function bossDiscordSummary({ id, name, result, durationMs, players }) {
  const title = `**${name ?? `Boss ${id}`}**${resultTexts[result]} · ${clock(durationMs)}`
  return [title, ...partyLines(players)].join('\n')
}

export function dungeonDiscordSummary(detail) {
  const { durationMs, fame, crediFame, floors, chests, players, events, value } = detail
  let openedChests = 0
  const counts = { common: 0, uncommon: 0, rare: 0, legendary: 0, unknown: 0 }
  for (const chest of chests) {
    counts[chest.rarity]++
    if (chest.isOpened) openedChests++
  }
  const rarities = []
  for (const [rarity, count] of Object.entries(counts)) {
    if (count) rarities.push(chestCount(rarity, count))
  }

  const lines = [
    `**${zoneTitle(detail)}** · ${zoneDate(detail)}`,
    `Tiempo: ${clock(durationMs)}${floors > 1 ? ` · ${floors} pisos` : ''}`,
    `Fama: ${fmt(fame)} · Credifama: ${fmt(crediFame)}`,
    `Cofres: ${openedChests} de ${chests.length} abiertos${rarities.length ? ` (${rarities.join(', ')})` : ''}`,
    `Valor aproximado: ${fmt(value.silver)}${unvaluedNote(value)}`
  ]
  const defeatedBosses = []
  for (const { type, name } of events) {
    if (type === 'bossDefeated') defeatedBosses.push(name ?? 'Boss desconocido')
  }
  if (defeatedBosses.length) lines.push(`Bosses: ${defeatedBosses.join(', ')}`)
  if (players.length) lines.push('', ...partyLines(players))
  return lines.join('\n')
}

function partyLines(players) {
  const lines = [`**DPS de la party** · ${fmt(totalOf(players, 'combatDps'))}/s entre todos`]
  for (const { name, damage, combatDps, deaths } of players) {
    const deathText = deaths ? ` · ${deaths} ${deaths === 1 ? 'muerte' : 'muertes'}` : ''
    lines.push(`${name}: ${fmt(combatDps)}/s · ${fmt(damage)} de daño${deathText}`)
  }
  return lines
}
