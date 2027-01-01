/** Propuesta pendiente de revisión; todos los valores los calcula main. */
export interface Unsubscribe {
  (): void;
}
export interface MapLoaded {
  data: boolean;
}
export interface TimeRange {
  /** Incluido, en el reloj de sesión del back-end. */
  fromMs: number;
  /** Excluido, en el mismo reloj. */
  toMs: number;
}
/** Totales de un jugador de la party. */
export interface PlayerSummary {
  damage: number;
  /** Curación con signo negativo. */
  healing: number;
  /** Daño entre el tiempo en que peleó este jugador. */
  dps: number;
  /** Daño entre el tiempo en que peleó alguien del grupo. Sirve para comparar jugadores. */
  combatDps: number;
  hps: number;
  damageTaken: number;
  /** Sobre el tiempo en que peleó alguien del grupo. */
  damageTakenPerSecond: number;
  /** Si el jugador se ha visto en el mapa actual del jugador local. */
  idFound: boolean;
  weaponImage: string;
}
/** Un golpe o una curación que recibió un jugador antes de morir. */
export interface DeathRecapEvent {
  /** Cuánto antes de la muerte ocurrió. */
  beforeDeathMs: number;
  /** Ausente si no se conoce al causante. */
  sourceName: string | undefined;
  abilityName: string;
  /** Negativo si es daño, positivo si es curación. */
  amount: number;
  /** Ausente si no se conoce. */
  remainingHealth: number | undefined;
}
export interface PlayerDeath {
  /** Milisegundos del reloj de sesión de ProgramTime. */
  timestamp: number;
  causanteId: number;
  causanteNombre: string;
  /** Lo ocurrido en los 10 s anteriores, de lo más antiguo a lo más reciente. */
  recap: DeathRecapEvent[];
}
export type PlayerDeaths = PlayerDeath[];
export interface PlayerAbility {
  /** Ausente si la habilidad no está traducida. */
  localization: string | undefined;
  urlIcon: string | null;
  /** Paquetes de daño registrados por main; no cuenta lanzamientos. */
  ticks: number;
  damage: number;
  /** Paquetes de curación registrados por main. */
  healingTicks: number;
  /** Curación con signo negativo, igual que en el resumen del jugador. */
  healing: number;
}
/** Resumen global indexado por el uniqueName de cada habilidad. */
export type PlayerAbilities = Record<string, PlayerAbility>;
/** Daño recibido de una habilidad y un causante. */
export interface TakenAbility {
  localization: string;
  urlIcon: string | null;
  /** Ausente si no se conoce al causante. */
  attackerName: string | undefined;
  ticks: number;
  damage: number;
}
export interface PlayerDpsHistory {
  /** Cursor opaco controlado por main. */
  cursor: string;
  /** true reemplaza la gráfica; false añade puntos nuevos. */
  replace: boolean;
  points: Array<{ elapsedMs: number; averageDps: number }>;
}
/** Totales de un jugador durante un boss. La curación conserva su signo negativo. */
export interface BossPlayer {
  name: string;
  /** Todo el daño del combate, incluido el de los acompañantes del boss. */
  damage: number;
  /** Solo el daño al boss. */
  bossDamage: number;
  dps: number;
  /** Daño entre el tiempo en que peleó alguien del grupo. */
  combatDps: number;
  healing: number;
  hps: number;
  damageTaken: number;
  deaths: number;
}
/** "unknown" si no se ha reconocido ningún boss, por ejemplo al usar el botón con otra criatura. */
export type BossResult = "defeated" | "unfinished" | "unknown";
/** Resumen de un boss terminado. */
export interface BossRecord {
  id: number;
  /** Ausente si no se ha reconocido ningún boss. */
  name: string | undefined;
  result: BossResult;
  /** Fecha en la que terminó, en milisegundos desde 1970. */
  finishedAt: number;
  durationMs: number;
  /** Ordenados de mayor a menor daño. */
  players: BossPlayer[];
}
/** Lo que no está sumado en los totales de la sesión. */
export interface BossSummary {
  count: number;
  damage: number;
}
/** Detalle de un jugador en un boss terminado. Los tiempos se cuentan desde el comienzo del boss. */
export interface BossPlayerDetail {
  deaths: PlayerDeaths;
  history: PlayerDpsHistory;
  abilities: PlayerAbilities;
  takenAbilities: TakenAbility[];
}
export interface UpdateStatus {
  currentVersion: string;
  /** Ausente si no se ha podido consultar. */
  latestVersion: string | undefined;
  isUpdateAvailable: boolean;
}
export type CombatDataArea =
  | "time"
  | "fame"
  | "creditFame"
  | "players"
  | "damage"
  | "deaths"
  | "abilities"
  | "taken"
  | "history"
  | "bossHistory"
  | "dungeons"
  | "loot"
  | "controls";
/** Aviso de invalidación: no incluye estadísticas ni jugadores completos. */
export interface CombatDataChanged {
  areas: CombatDataArea[];
  /** Ausente = todos los jugadores afectados. */
  playerNames?: string[];
  /** Permite no volver a pedir intervalos históricos ajenos a este cambio. */
  changedRange?: TimeRange;
  /** Reinicio o cambio de conjunto normal/Boss confirmado por main. */
  reset?: boolean;
}
