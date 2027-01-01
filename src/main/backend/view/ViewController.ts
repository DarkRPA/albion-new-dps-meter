import { BrowserWindow, dialog, ipcMain, screen, shell } from "electron";
import { writeFile } from "node:fs/promises";
import type { IpcMainEvent, IpcMainInvokeEvent, Rectangle, RenderProcessGoneDetails } from "electron";
import path from "path";
import { APP_VERSION } from "../../version";
import { ConfigController } from "../controllers/ConfigController";
import { NetworkController, RELEASE_PAGE_URL } from "../controllers/NetworkController";
import { IConfig } from "../models/config/IConfig";
import { Player } from "../models/entities/Player";
import { ProgramTime } from "../models/ProgramTime";
import { SESSION } from "../session";
import {
  getActiveBossName,
  getBossHistory,
  getBossPlayerDetail,
  getBossSummary,
  getCrediFame,
  getFame,
  getFamePerHour,
  getLocalPlayer,
  getPlayerAbilities,
  getPlayerDeaths,
  getPlayerDpsHistory,
  getPlayers,
  getPlayerSummary,
  getPlayerTakenAbilities,
  getProgramTiming,
  isBossMode,
  isMapLoaded,
  isPaused,
  isReceivingData,
} from "./SessionQueries";
import { createDungeonExport, getDungeons, getLootCheck, getLootZones, getZoneDetail } from "./DungeonQueries";
import type { CombatDataChanged, UpdateStatus } from "../../../preload/combat.types";
import type { ZoneDetail } from "../../../preload/dungeon.types";
import { chooseWindowBounds } from "./WindowPlacement";

/** Cada cuánto se avisa a la interfaz de los datos que han cambiado */
const CHANGE_NOTICE_INTERVAL_MS = 1000;
/** Si la interfaz vuelve a fallar antes de este tiempo, recargarla no lo arregla */
const MINIMUM_RELOAD_INTERVAL_MS = 10000;

/**
 * Clase encargada de la ventana: envía avisos a la interfaz y responde a sus consultas
 */
export class ViewController{
    private baseWindow:BrowserWindow;
    /** El estado de la captura que se ha comunicado a la interfaz */
    private wasReceivingData:boolean = false;
    private lastReloadAt:number = -MINIMUM_RELOAD_INTERVAL_MS;

    static instance:ViewController;

    static getInstance():ViewController{
      if(!ViewController.instance){
          ViewController.instance = new ViewController();
      }
      return ViewController.instance;
    }

    private constructor(){
        const savedState:IConfig["window"] = getConfig().window;
        this.baseWindow = new BrowserWindow({...chooseWindowBounds(savedState, readScreenAreas()), webPreferences: {
          contextIsolation: true,
          preload: path.join(__dirname, "../preload/index.js")
        }});
        this.baseWindow.setIcon(path.join(__dirname, "../../resources/icon.png"));
        this.baseWindow.setMenu(null);
        if(savedState?.isMaximized) this.baseWindow.maximize();
        this.baseWindow.on("ready-to-show", this.showWindow.bind(this));
        this.baseWindow.on("close", this.saveWindowState.bind(this));
        this.baseWindow.on("restore", this.sendPendingChanges.bind(this));
        this.baseWindow.webContents.on("render-process-gone", this.reloadAfterFailure.bind(this));
        this.baseWindow.loadFile(path.join(__dirname, "../renderer/index.html"));

        this.initalizeEvents();
        setInterval(this.sendPendingChanges.bind(this), CHANGE_NOTICE_INTERVAL_MS);
    }

    private showWindow():void{
      this.baseWindow.show();
      this.baseWindow.title = `Albion New Dps Meter - V${APP_VERSION}`;
    }

    /** Recuerda dónde estaba la ventana. Un fallo al guardarlo no debe impedir que se cierre */
    private saveWindowState():void{
      const { x, y, width, height } = this.baseWindow.getNormalBounds();
      try{
        ConfigController.getInstance().updateConfig({ window: { x, y, width, height, isMaximized: this.baseWindow.isMaximized() } });
      }catch(error){
        console.error("No se pudo guardar la posición de la ventana:", error);
      }
    }

    /**
     * Recarga la interfaz si su proceso falla, pues la ventana se quedaría en blanco. Los datos están en main y no se pierden
     * @param _event El evento de Electron
     * @param details El motivo del fallo
     */
    private reloadAfterFailure(_event:unknown, details:RenderProcessGoneDetails):void{
      console.error("La interfaz ha dejado de funcionar:", details.reason);
      const isRepeatedFailure:boolean = performance.now() - this.lastReloadAt < MINIMUM_RELOAD_INTERVAL_MS;
      if(details.reason == "clean-exit" || isRepeatedFailure || this.baseWindow.isDestroyed()) return;

      this.lastReloadAt = performance.now();
      this.baseWindow.webContents.reload();
    }

    /** Muestra la ventana por delante de las demás, aunque estuviera minimizada */
    public focusWindow():void{
      if(this.baseWindow.isDestroyed()) return;
      if(this.baseWindow.isMinimized()) this.baseWindow.restore();
      this.baseWindow.focus();
    }

    /**
     * Envía un aviso a la interfaz. Se descarta si la ventana ya se ha cerrado, pues pueden seguir llegando eventos del juego
     * @param channel El canal del aviso
     * @param data El contenido del aviso
     */
    private sendToWindow(channel:string, data:unknown):void{
      if(this.baseWindow.isDestroyed()) return;
      this.baseWindow.webContents.send(channel, data);
    }

    sendMapChanged():void{
      this.sendToWindow("mapa-cargado", {"data": true});
    }

    sendPlayerAdded(player:Player):void{
      this.sendToWindow("player-added", player.getName());
    }

    sendPlayerRemoved(player:Player):void{
      this.sendToWindow("player-removed", player.getName());
    }

    sendLocalPlayerLeft():void{
      this.sendToWindow("localplayer-leave", true);
    }

    /**
     * Avisa a la interfaz de los datos que han cambiado desde el último aviso, para que solo vuelva a pedir esos. Con la ventana
     * minimizada no hay nada que dibujar: los cambios quedan anotados hasta que se restaure
     */
    sendPendingChanges():void{
      SESSION.update();
      this.registerCaptureChange();
      if(!this.baseWindow.isDestroyed() && this.baseWindow.isMinimized()) return;

      const programTime:ProgramTime = ProgramTime.getInstance();
      if(programTime.programStarted && !programTime.paused) SESSION.changes.registerSessionChange("time");

      if(SESSION.zones.getCurrentVisit()?.isDungeon()) SESSION.zones.registerChange();

      const changes:CombatDataChanged|undefined = SESSION.changes.takeChanges();
      if(changes != undefined) this.sendToWindow("combat-data-changed", changes);
    }

    /** Anota si ha cambiado el estado de la captura, que también depende del tiempo que pasa sin mensajes */
    private registerCaptureChange():void{
      if(isReceivingData() == this.wasReceivingData) return;
      this.wasReceivingData = !this.wasReceivingData;
      SESSION.changes.registerSessionChange("controls");
    }

    /**
     * Guarda el historial de bosses en el archivo que elija el usuario
     * @returns true si se ha guardado, false si el usuario ha cancelado
     */
    private exportBossHistory():Promise<boolean>{
      return this.exportToJson("bosses.json", JSON.stringify(getBossHistory(), null, 2));
    }

    /**
     * Guarda el registro completo de una mazmorra en el archivo que elija el usuario
     * @param _event El evento de Electron
     * @param recordId El identificador del registro
     * @returns true si se ha guardado, false si el usuario ha cancelado
     * @throws Error si el registro no existe
     */
    private async exportDungeon(_event:IpcMainInvokeEvent, recordId:string):Promise<boolean>{
      const dungeon:ZoneDetail|undefined = getZoneDetail(undefined, recordId);
      if(dungeon == undefined) throw new Error(`No existe el registro ${recordId}`);

      //El formato sueco es el de ISO, pero con la hora local: 2027-01-01 21:14
      const startDate:string = new Date(dungeon.startedAt).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short" });
      const fileName:string = `mazmorra-${startDate.replace(" ", "-").replace(":", "")}.json`;
      return this.exportToJson(fileName, createDungeonExport(dungeon));
    }

    /**
     * @param defaultFileName El nombre que se propone al usuario
     * @param content El texto que se guarda
     * @returns true si se ha guardado, false si el usuario ha cancelado
     */
    private async exportToJson(defaultFileName:string, content:string):Promise<boolean>{
      const chosenFile = await dialog.showSaveDialog(this.baseWindow, {
        defaultPath: defaultFileName,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if(chosenFile.canceled) return false;

      await writeFile(chosenFile.filePath, content);
      return true;
    }

    /**
     * Asocia cada consulta y cada acción de la interfaz con la función que la atiende
     */
    private initalizeEvents():void{
      ipcMain.handle("get-fame", getFame);
      ipcMain.handle("get-fame-per-hour", getFamePerHour);
      ipcMain.handle("get-credi-fame", getCrediFame);
      ipcMain.handle("get-program-timing", getProgramTiming);

      ipcMain.handle("get-players", getPlayers);
      ipcMain.handle("get-localplayer", getLocalPlayer);
      ipcMain.handle("get-damage", getPlayerSummary);
      ipcMain.handle("get-player-deaths", getPlayerDeaths);
      ipcMain.handle("get-player-abilities", getPlayerAbilities);
      ipcMain.handle("get-player-taken-abilities", getPlayerTakenAbilities);
      ipcMain.handle("get-player-dps-history", getPlayerDpsHistory);

      ipcMain.handle("is-paused", isPaused);
      ipcMain.handle("is-receiving-data", isReceivingData);
      ipcMain.handle("is-boss-mode", isBossMode);
      ipcMain.handle("is-map-loaded", isMapLoaded);

      ipcMain.handle("get-active-boss-name", getActiveBossName);

      ipcMain.handle("get-boss-history", getBossHistory);
      ipcMain.handle("get-boss-summary", getBossSummary);
      ipcMain.handle("get-boss-player-detail", getBossPlayerDetail);
      ipcMain.handle("export-boss-history", this.exportBossHistory.bind(this));

      ipcMain.handle("get-dungeons", getDungeons);
      ipcMain.handle("get-loot-zones", getLootZones);
      ipcMain.handle("get-zone-detail", getZoneDetail);
      ipcMain.handle("get-loot-check", getLootCheck);
      ipcMain.handle("mark-loot-as-checked", markLootAsChecked);
      ipcMain.handle("remove-dungeon", removeDungeon);
      ipcMain.handle("export-dungeon", this.exportDungeon.bind(this));

      ipcMain.handle("get-config", getConfig);
      ipcMain.handle("update-config", updateConfig);
      ipcMain.handle("get-update-status", getUpdateStatus);
      ipcMain.handle("open-release-page", openReleasePage);

      ipcMain.on("pause", pauseSession);
      ipcMain.on("unpause", unpauseSession);
      ipcMain.on("reset", resetSession);
      ipcMain.handle("undo-reset", undoReset);
      ipcMain.on("boss-mode", changeBossMode);
    }
}

/**
 * @returns El área útil de cada monitor
 */
function readScreenAreas():Array<Rectangle>{
  const areas:Array<Rectangle> = [];
  for(const display of screen.getAllDisplays()){
    areas.push(display.workArea);
  }
  return areas;
}

function pauseSession():void{
  ProgramTime.getInstance().pause();
}

function unpauseSession():void{
  ProgramTime.getInstance().unpause();
}

function resetSession():void{
  SESSION.restart();
}

/**
 * @returns true si se ha recuperado la sesión, false si ya no es posible
 */
function undoReset():boolean{
  return SESSION.undoRestart();
}

function markLootAsChecked(_event:IpcMainInvokeEvent, recordIds:Array<string>):void{
  SESSION.loot.acceptLoot(recordIds);
}

/**
 * @returns true si se ha eliminado, false si no existe o es la mazmorra en curso
 */
function removeDungeon(_event:IpcMainInvokeEvent, recordId:string):boolean{
  return SESSION.zones.removeRecord(recordId);
}

function changeBossMode(_event:IpcMainEvent, isActive:boolean):void{
  SESSION.changeBossMode(isActive);
}

function getConfig():IConfig{
  return ConfigController.getInstance().getConfig();
}

function updateConfig(_event:IpcMainInvokeEvent, newConfig:Partial<IConfig>):void{
  ConfigController.getInstance().updateConfig(newConfig);
}

/**
 * Comprueba si hay una versión más reciente, salvo que el usuario lo haya desactivado
 * @returns El resultado o undefined si está desactivado
 */
async function getUpdateStatus():Promise<UpdateStatus|undefined>{
  if(!getConfig().checkForUpdates) return undefined;
  return new NetworkController(APP_VERSION).getUpdateStatus();
}

function openReleasePage():Promise<void>{
  return shell.openExternal(RELEASE_PAGE_URL);
}
