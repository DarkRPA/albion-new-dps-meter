import { BrowserWindow, dialog, ipcMain, shell } from "electron";
import { writeFile } from "node:fs/promises";
import type { IpcMainEvent, IpcMainInvokeEvent } from "electron";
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
} from "./SessionQueries";
import { createDungeonExport, getDungeons, getLootCheck, getLootZones, getZoneDetail } from "./DungeonQueries";
import type { CombatDataChanged, UpdateStatus } from "../../../preload/combat.types";
import type { ZoneDetail } from "../../../preload/dungeon.types";

/** Cada cuánto se avisa a la interfaz de los datos que han cambiado */
const CHANGE_NOTICE_INTERVAL_MS = 1000;

/**
 * Clase encargada de la ventana: envía avisos a la interfaz y responde a sus consultas
 */
export class ViewController{
    private baseWindow:BrowserWindow;

    static instance:ViewController;

    static getInstance():ViewController{
      if(!ViewController.instance){
          ViewController.instance = new ViewController();
      }
      return ViewController.instance;
    }

    private constructor(){
        this.baseWindow = new BrowserWindow({width: 800, height: 600, webPreferences: {
          contextIsolation: true,
          preload: path.join(__dirname, "../preload/index.js")
        }});
        this.baseWindow.setIcon(path.join(__dirname, "../../resources/icon.png"));
        this.baseWindow.setMenu(null);
        this.baseWindow.on("ready-to-show", this.showWindow.bind(this));
        this.baseWindow.loadFile(path.join(__dirname, "../renderer/index.html"));

        this.initalizeEvents();
        setInterval(this.sendPendingChanges.bind(this), CHANGE_NOTICE_INTERVAL_MS);
    }

    private showWindow():void{
      this.baseWindow.show();
      this.baseWindow.title = `Albion New Dps Meter - V${APP_VERSION}`;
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
     * Avisa a la interfaz de los datos que han cambiado desde el último aviso, para que solo vuelva a pedir esos
     */
    sendPendingChanges():void{
      SESSION.update();
      const programTime:ProgramTime = ProgramTime.getInstance();
      if(programTime.programStarted && !programTime.paused) SESSION.changes.registerSessionChange("time");

      if(SESSION.zones.getCurrentVisit()?.isDungeon()) SESSION.zones.registerChange();

      const changes:CombatDataChanged|undefined = SESSION.changes.takeChanges();
      if(changes != undefined) this.sendToWindow("combat-data-changed", changes);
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
      ipcMain.handle("export-dungeon", this.exportDungeon.bind(this));

      ipcMain.handle("get-config", getConfig);
      ipcMain.handle("update-config", updateConfig);
      ipcMain.handle("get-update-status", getUpdateStatus);
      ipcMain.handle("open-release-page", openReleasePage);

      ipcMain.on("pause", pauseSession);
      ipcMain.on("unpause", unpauseSession);
      ipcMain.on("reset", resetSession);
      ipcMain.on("boss-mode", changeBossMode);
    }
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
