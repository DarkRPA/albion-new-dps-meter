import { RecentHealthLog } from '../combat/RecentHealthLog.js';
import { RawPlayer } from './RawPlayer.js';

/**
 * Clase Player, abstracción de un jugador que SÍ nos interesa por ejemplo, un miembro de la party.
 * Lo que hace en combate se guarda en cada tramo de la sesión, en la clase Combatant
 */
export class Player extends RawPlayer{
  isLocalPlayer: boolean = false;
  readonly recentHealth: RecentHealthLog = new RecentHealthLog();
}
