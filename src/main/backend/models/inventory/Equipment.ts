import { Clonable } from "../Clonable";
import { Item } from "./Item";

/**
 * Clase equipamiento para tener controlados los objetos que tiene cada usuario
 */
export class Equipment implements Clonable<Equipment>{

    mainWeapon:Item | undefined;
    offhand:Item | undefined;
    helmet:Item | undefined;
    chest:Item | undefined;
    shoes:Item | undefined;
    cape:Item | undefined;
    food:Item | undefined;
    potion:Item | undefined;
    backpack:Item | undefined;
    mount:Item | undefined;
  
    clone(): Equipment {
      const newEquipment:Equipment = new Equipment();

      if(this.mainWeapon){
        newEquipment.mainWeapon = this.mainWeapon.clone();
      }

      if(this.offhand){
        newEquipment.offhand = this.offhand.clone();
      }

      if(this.helmet){
        newEquipment.helmet = this.helmet.clone();
      }

      if(this.chest){
        newEquipment.chest = this.chest.clone();
      }

      if(this.shoes){
        newEquipment.shoes = this.shoes.clone();
      }

      if(this.cape){
        newEquipment.cape = this.cape.clone();
      }

      if(this.food){
        newEquipment.food = this.food.clone();
      }

      if(this.potion){
        newEquipment.potion = this.potion.clone();
      }

      if(this.backpack){
        newEquipment.backpack = this.backpack.clone();
      }

      if(this.mount){
        newEquipment.mount = this.mount.clone();
      }

      return newEquipment;
    }

    /**
     * Carga el equipamiento del array de ID que nos ofrece Albion, aún queda por probar algunas cosas pero por el momento parece
     * que van en orden los items equipados (0 = mainWeapon... etc)
     * @param equipment El array de números que nos envía Albion Online y que posee todos los ID de los items equipados.
     * Un 0 vacía el hueco y un undefined conserva el objeto que hubiera, pues significa que todavía no lo conocemos
     */
    loadEquipment(equipment:Array<number|undefined>):void{
        for(let i = 0; i < equipment.length; i++){
            const itemId:number|undefined = equipment[i];
            if(itemId == undefined) continue;

            const item:Item|undefined = itemId == 0 ? undefined : Item.getItem(itemId);
            switch(i){
                case 0:
                    this.mainWeapon = item;
                    break;
                case 1:
                    this.offhand = item;
                    break;
                case 2:
                    this.helmet = item;
                    break;
                case 3:
                    this.chest = item;
                    break;
                case 4:
                    this.shoes = item;
                    break;
                case 5:
                    this.backpack = item;
                    break;
                case 6:
                    this.cape = item;
                    break;
                case 7:
                    this.mount = item;
                    break;
                case 8:
                    this.potion = item;
                    break;
                case 9:
                    this.food = item;
                    break;
            }
        }
    }
}
