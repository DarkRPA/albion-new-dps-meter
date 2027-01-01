import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { IConfig } from "../main/backend/models/config/IConfig";
import type {
  BossPlayerDetail,
  BossRecord,
  BossSummary,
  CombatDataChanged,
  MapLoaded,
  PlayerAbilities,
  PlayerDeaths,
  PlayerDpsHistory,
  PlayerSummary,
  TakenAbility,
  Unsubscribe,
  UpdateStatus,
} from "./combat.types";
import type { LootCheck, LootZoneSummary, ZoneDetail, ZoneSummary } from "./dungeon.types";

interface NoticeListener<T> {
  (data: T): void;
}

/**
 * Escucha los avisos que envía main por un canal
 * @param channel El canal del aviso
 * @param callback La función que recibe el contenido de cada aviso
 * @returns Una función que deja de escuchar
 */
function subscribe<T>(
  channel: string,
  callback: NoticeListener<T>,
): Unsubscribe {
  function handleNotice(_event: IpcRendererEvent, data: T): void {
    callback(data);
  }

  function unsubscribe(): void {
    ipcRenderer.removeListener(channel, handleNotice);
  }

  ipcRenderer.on(channel, handleNotice);
  return unsubscribe;
}

/** Funciones de main disponibles en la interfaz a través de window.mainApi */
export const mainApi = {
  // Avisos de main.
  onMapLoad(callback: NoticeListener<MapLoaded>): Unsubscribe {
    return subscribe("mapa-cargado", callback);
  },
  onPlayerAdded(callback: NoticeListener<string>): Unsubscribe {
    return subscribe("player-added", callback);
  },
  onPlayerRemoved(callback: NoticeListener<string>): Unsubscribe {
    return subscribe("player-removed", callback);
  },
  onLocalPlayerLeave(callback: NoticeListener<boolean>): Unsubscribe {
    return subscribe("localplayer-leave", callback);
  },
  /** Aviso de QUÉ ha cambiado, sin enviar el contenido del recurso. */
  onCombatDataChanged(callback: NoticeListener<CombatDataChanged>): Unsubscribe {
    return subscribe("combat-data-changed", callback);
  },

  // Datos de la sesión.
  getFame(): Promise<number> {
    return ipcRenderer.invoke("get-fame");
  },
  getCrediFame(): Promise<number> {
    return ipcRenderer.invoke("get-credi-fame");
  },
  getFamePerHour(): Promise<number> {
    return ipcRenderer.invoke("get-fame-per-hour");
  },
  getProgramTiming(): Promise<number> {
    return ipcRenderer.invoke("get-program-timing");
  },
  getPlayers(): Promise<string[]> {
    return ipcRenderer.invoke("get-players");
  },
  getLocalPlayer(): Promise<string | undefined> {
    return ipcRenderer.invoke("get-localplayer");
  },
  getDamageAndDPS(name: string): Promise<PlayerSummary | undefined> {
    return ipcRenderer.invoke("get-damage", name);
  },

  // Solo para el jugador seleccionado en Vista avanzada.
  getPlayerDeaths(name: string): Promise<PlayerDeaths | undefined> {
    return ipcRenderer.invoke("get-player-deaths", name);
  },
  getPlayerDpsHistory(name: string, cursor?: string): Promise<PlayerDpsHistory | undefined> {
    return ipcRenderer.invoke("get-player-dps-history", name, cursor);
  },
  /** Resumen global del jugador; no admite selección temporal. */
  getPlayerAbilities(name: string): Promise<PlayerAbilities | undefined> {
    return ipcRenderer.invoke("get-player-abilities", name);
  },

  getPlayerTakenAbilities(name: string): Promise<TakenAbility[] | undefined> {
    return ipcRenderer.invoke("get-player-taken-abilities", name);
  },

  // Estado: al iniciar o cambiar controles, no al dibujar.
  isPaused(): Promise<boolean> {
    return ipcRenderer.invoke("is-paused");
  },
  /** Si llegan mensajes de Albion. */
  isReceivingData(): Promise<boolean> {
    return ipcRenderer.invoke("is-receiving-data");
  },
  isMapLoaded(): Promise<boolean> {
    return ipcRenderer.invoke("is-map-loaded");
  },
  isBossMode(): Promise<boolean> {
    return ipcRenderer.invoke("is-boss-mode");
  },

  /** Ausente si no hay ningún boss activo o no se ha reconocido. */
  getActiveBossName(): Promise<string | undefined> {
    return ipcRenderer.invoke("get-active-boss-name");
  },

  // Bosses terminados, primero el más reciente.
  getBossHistory(): Promise<BossRecord[]> {
    return ipcRenderer.invoke("get-boss-history");
  },
  getBossSummary(): Promise<BossSummary> {
    return ipcRenderer.invoke("get-boss-summary");
  },
  getBossPlayerDetail(bossId: number, playerName: string): Promise<BossPlayerDetail | undefined> {
    return ipcRenderer.invoke("get-boss-player-detail", bossId, playerName);
  },
  /** Devuelve false si el usuario cancela. */
  exportBossHistory(): Promise<boolean> {
    return ipcRenderer.invoke("export-boss-history");
  },

  // Mazmorras y botín, también los de sesiones anteriores. Primero lo más reciente.
  getDungeons(): Promise<ZoneSummary[]> {
    return ipcRenderer.invoke("get-dungeons");
  },
  /** Zonas con botín, sean o no mazmorras. */
  getLootZones(): Promise<LootZoneSummary[]> {
    return ipcRenderer.invoke("get-loot-zones");
  },
  getZoneDetail(recordId: string): Promise<ZoneDetail | undefined> {
    return ipcRenderer.invoke("get-zone-detail", recordId);
  },
  /** Compara el botín de esas zonas con la última pestaña abierta del cofre del gremio. */
  getLootCheck(recordIds: string[]): Promise<LootCheck> {
    return ipcRenderer.invoke("get-loot-check", recordIds);
  },
  /** Deja de proponer esas zonas aunque falte algo. */
  markLootAsChecked(recordIds: string[]): Promise<void> {
    return ipcRenderer.invoke("mark-loot-as-checked", recordIds);
  },
  /** Devuelve false si no existe o es la mazmorra en curso. */
  removeDungeon(recordId: string): Promise<boolean> {
    return ipcRenderer.invoke("remove-dungeon", recordId);
  },
  /** Devuelve false si el usuario cancela. */
  exportDungeon(recordId: string): Promise<boolean> {
    return ipcRenderer.invoke("export-dungeon", recordId);
  },

  // Preferencias y versión de la aplicación.
  getConfig(): Promise<IConfig> {
    return ipcRenderer.invoke("get-config");
  },
  /** Solo cambia las preferencias indicadas. */
  updateConfig(config: Partial<IConfig>): Promise<void> {
    return ipcRenderer.invoke("update-config", config);
  },
  /** Ausente si el usuario ha desactivado la comprobación. */
  getUpdateStatus(): Promise<UpdateStatus | undefined> {
    return ipcRenderer.invoke("get-update-status");
  },
  openReleasePage(): Promise<void> {
    return ipcRenderer.invoke("open-release-page");
  },

  // Acciones del usuario.
  sendReset(): void {
    ipcRenderer.send("reset");
  },
  /** Devuelve false si ya no se puede deshacer. */
  undoReset(): Promise<boolean> {
    return ipcRenderer.invoke("undo-reset");
  },
  sendPause(): void {
    ipcRenderer.send("pause");
  },
  sendUnpause(): void {
    ipcRenderer.send("unpause");
  },
  sendBossMode(active: boolean): void {
    ipcRenderer.send("boss-mode", active);
  },
};

contextBridge.exposeInMainWorld("mainApi", mainApi);
