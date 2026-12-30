import { BrowserWindow, dialog, ipcMain, shell } from "electron";
import { writeFile } from "node:fs/promises";
import type { IpcMainEvent, IpcMainInvokeEvent } from "electron";
import path from "path";
import { ConfigController } from "../controllers/ConfigController";
import { CHANGE_CONTROLLER, PARTY_CONTROLLER, reloadEverything, SNAPSHOT_CONTROLLER, STATISTIC_CONTROLLER } from "../controllers/MainController";
import { NetworkController, RELEASE_PAGE_URL } from "../controllers/NetworkController";
import { IConfig } from "../models/config/IConfig";
import { Player } from "../models/entities/Player";
import { APP_VERSION } from "../../index";
import { ProgramTime } from "../models/ProgramTime";
import { DamagePacket } from "../models/damage/DamagePacket";
import { Muerte } from "../models/damage/Muerte";
import { Spell } from "../models/damage/Spell";
import { DEFAULT_ITEM_RENDER_NOT_FOUND_ICON } from "../models/inventory/Item";
import type { BossRecord, CombatDataChanged, PlayerAbilities, PlayerAbility, PlayerDpsHistory, PlayerSummary, UpdateStatus } from "../../../preload/combat.types";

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
      const programTime:ProgramTime = ProgramTime.getInstance();
      if(programTime.programStarted && !programTime.paused) CHANGE_CONTROLLER.registerSessionChange("time");

      const changes:CombatDataChanged|undefined = CHANGE_CONTROLLER.takeChanges();
      if(changes != undefined) this.sendToWindow("combat-data-changed", changes);
    }

    /**
     * Guarda el historial de bosses en el archivo que elija el usuario
     * @returns true si se ha guardado, false si el usuario ha cancelado
     */
    private async exportBossHistory():Promise<boolean>{
      const chosenFile = await dialog.showSaveDialog(this.baseWindow, {
        defaultPath: "bosses.json",
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if(chosenFile.canceled) return false;

      await writeFile(chosenFile.filePath, JSON.stringify(getBossHistory(), null, 2));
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
      ipcMain.handle("get-player-dps-history", getPlayerDpsHistory);

      ipcMain.handle("is-paused", isPaused);
      ipcMain.handle("is-boss-mode", isBossMode);
      ipcMain.handle("is-map-loaded", isMapLoaded);

      ipcMain.handle("get-boss-history", getBossHistory);
      ipcMain.handle("export-boss-history", this.exportBossHistory.bind(this));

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

function getFame():number{
  return STATISTIC_CONTROLLER.totalFame;
}

function getFamePerHour():number{
  return STATISTIC_CONTROLLER.getFamePerHour();
}

function getCrediFame():number{
  return STATISTIC_CONTROLLER.totalCrediFame;
}

function getProgramTiming():number{
  return ProgramTime.getInstance().elapsedTime();
}

function isPaused():boolean{
  return ProgramTime.getInstance().paused;
}

function isBossMode():boolean{
  return SNAPSHOT_CONTROLLER.isBossModeActive();
}

function isMapLoaded():boolean{
  return ProgramTime.getInstance().programStarted;
}

function pauseSession():void{
  ProgramTime.getInstance().pause();
}

function unpauseSession():void{
  ProgramTime.getInstance().unpause();
}

function resetSession():void{
  reloadEverything();
}

/**
 * Activa o termina el modo boss
 * @param _event El evento de Electron
 * @param isActive Si el modo boss debe quedar activo
 */
function changeBossMode(_event:IpcMainEvent, isActive:boolean):void{
  if(isActive) SNAPSHOT_CONTROLLER.startBossMode();
  else SNAPSHOT_CONTROLLER.finishBossMode();
  CHANGE_CONTROLLER.registerSessionChange("bossHistory");
}

function getBossHistory():Array<BossRecord>{
  return SNAPSHOT_CONTROLLER.bossHistory.getRecords();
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

/**
 * @returns Los nombres de los miembros de la party
 */
function getPlayers():Array<string>{
  const names:Array<string> = [];
  for(const member of PARTY_CONTROLLER.membersInParty){
    names.push(member.getName());
  }
  return names;
}

function getLocalPlayer():string|undefined{
  return PARTY_CONTROLLER.localPlayer?.getName();
}

/**
 * Busca a un jugador de la party, incluido el jugador local
 * @param name El nombre del jugador
 * @returns El jugador o undefined si no está en la party
 */
function findPlayer(name:string):Player|undefined{
  return PARTY_CONTROLLER.getPartyMemberFromName(name)[0];
}

/**
 * Resume los totales de un jugador de la party
 * @param _event El evento de Electron
 * @param name El nombre del jugador
 * @returns Los totales o undefined si el jugador no está en la party
 */
function getPlayerSummary(_event:IpcMainInvokeEvent, name:string):PlayerSummary|undefined{
  const player:Player|undefined = findPlayer(name);
  if(player == undefined) return undefined;

  return {
    damage: player.getTotalDamage(),
    healing: player.getTotalHealing(),
    hps: player.getTotalHPS(),
    dps: player.getTotalDPS(),
    idFound: PARTY_CONTROLLER.isInLocalPlayerMap(player),
    weaponImage: player.inventory.getEquipment().mainWeapon?.getRenderUrl() ?? DEFAULT_ITEM_RENDER_NOT_FOUND_ICON,
  };
}

function getPlayerDeaths(_event:IpcMainInvokeEvent, name:string):Array<Muerte>|undefined{
  return findPlayer(name)?.muertes;
}

/**
 * Obtiene el DPS promedio de cada shard de un jugador de la party
 * @param _event El evento de Electron
 * @param name El nombre del jugador
 * @returns El historial completo o undefined si el jugador no está en la party
 */
function getPlayerDpsHistory(_event:IpcMainInvokeEvent, name:string):PlayerDpsHistory|undefined{
  const player:Player|undefined = findPlayer(name);
  if(player == undefined) return undefined;

  const points:PlayerDpsHistory["points"] = [];
  for(const shard of player.shardList){
    points.push({ elapsedMs: shard.shardStart, averageDps: shard.getDPS() });
  }

  return { cursor: "cursor_1", replace: true, points };
}

/**
 * Resume el daño y la curación de cada habilidad utilizada por un jugador de la party
 * @param _event El evento de Electron
 * @param name El nombre del jugador
 * @returns El resumen por habilidad o undefined si el jugador no está en la party
 */
function getPlayerAbilities(_event:IpcMainInvokeEvent, name:string):PlayerAbilities|undefined{
  const player:Player|undefined = findPlayer(name);
  if(player == undefined) return undefined;

  const abilities:PlayerAbilities = {};
  for(const shard of player.shardList){
    for(const packet of shard.packetList){
      addPacketToAbilities(abilities, packet);
    }
  }

  return abilities;
}

/**
 * Suma un paquete al resumen de su habilidad. La curación se guarda aparte y conserva su signo negativo
 * @param abilities El resumen por habilidad que se está construyendo
 * @param packet El paquete de daño o curación
 */
function addPacketToAbilities(abilities:PlayerAbilities, packet:DamagePacket):void{
  const spell:Spell = packet.spellUsed;

  if(!abilities[spell.uniqueName]){
    abilities[spell.uniqueName] = {
      localization: spell.spellLocalizations.getTranslation(),
      urlIcon: spell.spellIcon,
      ticks: 0,
      damage: 0,
      healingTicks: 0,
      healing: 0,
    };
  }

  const ability:PlayerAbility = abilities[spell.uniqueName];
  if(packet.healing){
    ability.healingTicks++;
    ability.healing += packet.dmg;
  }else{
    ability.ticks++;
    ability.damage += packet.dmg;
  }
}
