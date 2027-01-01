import type { BossPlayer } from "./combat.types";

/** "openWorld" agrupa lo que no es una mazmorra, como los caminos de Ávalon. */
export type ZoneKind =
  | "randomDungeon"
  | "staticDungeon"
  | "corruptedDungeon"
  | "hellgate"
  | "expedition"
  | "mists"
  | "mistsDungeon"
  | "abyssalDepths"
  | "dragonArea"
  | "openWorld";
/** Tipo de una mazmorra aleatoria. "unknown" hasta que aparece un cofre que lo indique. */
export type DungeonMode = "solo" | "group" | "avalonian" | "unknown";
export type ChestRarity = "common" | "uncommon" | "rare" | "legendary" | "unknown";

/** Un montón de objetos iguales dentro de un cofre. */
export interface LootItem {
  itemId: number;
  uniqueName: string;
  name: string;
  /** Por ejemplo "T8.3". Vacío si el objeto no tiene tier. */
  tier: string;
  /** De 1 a 5. Ausente si el objeto no tiene calidad. */
  quality?: number;
  quantity: number;
  /** Plata por unidad según Albion. Ausente si no lo indica. */
  estimatedValue?: number;
  imageUrl: string;
}
export interface ChestRecord {
  /** Orden en el que apareció, desde 1. */
  number: number;
  uniqueName: string;
  rarity: ChestRarity;
  isOpened: boolean;
  /** Ausente si el jugador local no ha llegado a ver lo que había dentro. */
  items?: LootItem[];
  /** Montones de los que Albion no ha enviado los datos. */
  unknownItems: number;
  /** Fecha en la que se vio el contenido, en milisegundos desde 1970. */
  readAt?: number;
  /** Mapa e ID del cofre, para reconocerlo si aparece en dos registros. */
  chestKey: string;
}

/** Lo que un jugador ha recogido del suelo de un mismo origen. Albion no indica la calidad ni el valor. */
export interface LootPickup extends LootItem {
  playerName: string;
  /** Si estaba en la party, o era el jugador local, al recogerlo. */
  isPartyMember: boolean;
  /** De quién era, tal como lo nombra Albion: un jugador, una criatura... */
  sourceName?: string;
  /** Última vez que recogió algo de esto, en milisegundos desde 1970. */
  pickedAt: number;
}

export type ZoneEventType =
  | "entered"
  | "floorChanged"
  | "chestOpened"
  | "bossStarted"
  | "bossDefeated"
  | "bossUnfinished"
  | "death"
  | "left";
export interface ZoneEvent {
  /** Desde la entrada, sin contar el tiempo fuera. */
  timeMs: number;
  type: ZoneEventType;
  /** El boss o el jugador que ha muerto. */
  name?: string;
  attackerName?: string;
  floor?: number;
  chestNumber?: number;
}

/** Lo que se guarda en disco de cada zona visitada. */
export interface ZoneRecord {
  id: string;
  kind: ZoneKind;
  mode: DungeonMode;
  /** Ausente si Albion no le da nombre, como en las mazmorras aleatorias. */
  zoneName?: string;
  /** Fecha de la primera entrada, en milisegundos desde 1970. */
  startedAt: number;
  durationMs: number;
  /** Si el jugador local sigue dentro. */
  isActive: boolean;
  floors: number;
  fame: number;
  crediFame: number;
  /** De mayor a menor daño, con los bosses incluidos. */
  players: BossPlayer[];
  events: ZoneEvent[];
  chests: ChestRecord[];
  /** Ausente en los registros anteriores a la 5.0.2. */
  pickups?: LootPickup[];
  /** Fecha en la que se comprobó que su botín estaba en el gremio, en milisegundos desde 1970. */
  checkedAt?: number;
}

export interface LootValue {
  /** Suma de los valores conocidos de los cofres leídos. */
  silver: number;
  /** Montones cuyo valor no ha indicado Albion. */
  unvaluedItems: number;
}
export interface RecordSummary
  extends Omit<ZoneRecord, "players" | "events" | "chests" | "pickups" | "checkedAt"> {
  totalChests: number;
  openedChests: number;
  /** Cofres cuyo contenido se ha visto. */
  readChests: number;
  chestsByRarity: Record<ChestRarity, number>;
  value: LootValue;
  /** Si tiene botín que se pueda comparar con el cofre del gremio. */
  hasLoot: boolean;
  /** Si ya se comprobó que su botín estaba en el gremio. */
  isChecked: boolean;
  /** Si es reciente y su botín aún no se ha comprobado. */
  isAwaitingCheck: boolean;
}
export interface ZoneDetail extends ZoneRecord {
  value: LootValue;
}

/** "pending" si la pestaña del gremio no permite saberlo: no se ha abierto, se leyó antes que el cofre o está incompleta. */
export type LootStatus = "pending" | "present" | "missing";
export interface ChestSource {
  recordId: string;
  chestNumber: number;
  rarity: ChestRarity;
}
export interface PickupSource {
  recordId: string;
  playerName: string;
  quantity: number;
}
export type LootCheckSource = ChestSource | PickupSource;
/** Un objeto, con la misma calidad, en todos los registros elegidos. */
export interface LootCheckItem extends LootItem {
  /** Cuántos hay en la pestaña del gremio. */
  foundQuantity: number;
  status: LootStatus;
  sources: LootCheckSource[];
}
export interface GuildTabReading {
  name: string;
  /** Fecha de lectura, en milisegundos desde 1970. */
  readAt: number;
  /** Montones de los que Albion no ha enviado los datos. Podrían ser los que aparecen como perdidos. */
  unknownItems: number;
}
export interface LootCheck {
  /** Ausente si todavía no se ha abierto ninguna. */
  guildTab?: GuildTabReading;
  /** Primero los que faltan. */
  items: LootCheckItem[];
  /** Tipos de objeto que faltan, en todo o en parte. */
  missingItems: number;
  /** Tipos de objeto que no se han podido comprobar. */
  pendingItems: number;
  /** Cofres abiertos por otro, cuyo contenido no se ha visto. */
  unseenChests: number;
  /** Montones de los cofres de los que Albion no ha enviado los datos. */
  unknownItems: number;
  /** Si hay más cantidad de la que salió en las zonas elegidas, lo que indica que se ha depositado botín de otra. */
  hasSurplus: boolean;
}
