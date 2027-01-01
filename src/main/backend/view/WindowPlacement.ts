import type { Rectangle } from "electron";
import type { WindowState } from "../models/config/IConfig";

const DEFAULT_SIZE = { width: 800, height: 600 };
/** Lo que debe verse de la barra de título para poder arrastrar la ventana */
const MINIMUM_VISIBLE_WIDTH = 100;
const TITLE_BAR_HEIGHT = 30;

/**
 * Elige dónde abrir la ventana
 * @param savedState Dónde estaba la última vez o undefined si es la primera
 * @param screens El área útil de cada monitor
 * @returns El tamaño y, si sigue siendo visible, la posición. Sin ella, Electron centra la ventana
 */
export function chooseWindowBounds(savedState:WindowState|undefined, screens:Array<Rectangle>):Partial<Rectangle>{
    if(savedState == undefined) return DEFAULT_SIZE;

    const { x, y, width, height } = savedState;
    for(const screen of screens){
        if(isTitleBarVisible(savedState, screen)) return { x, y, width, height };
    }
    return { width, height };
}

function isTitleBarVisible({ x, y, width }:WindowState, screen:Rectangle):boolean{
    const visibleWidth:number = Math.min(x + width, screen.x + screen.width) - Math.max(x, screen.x);
    const isInsideVertically:boolean = y >= screen.y && y + TITLE_BAR_HEIGHT <= screen.y + screen.height;
    return visibleWidth >= MINIMUM_VISIBLE_WIDTH && isInsideVertically;
}
