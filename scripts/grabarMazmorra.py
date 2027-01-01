"""Graba una mazmorra avaloniana simulada con el formato de los eventos de ao-network-revitalized.

Uso: python3 scripts/grabarMazmorra.py [carpeta del simulador]

Crea en tests/datos/ tres grabaciones: una con un boss completo, otra con varias muertes y otra con una mazmorra entera, sus
cofres y la comprobación en el cofre del gremio. Cada línea es un mensaje de Albion y la última contiene los totales que
debe obtener el medidor. El simulador no tiene fama ni botín: los de la tercera los añade este script.
Juega la táctica por reglas del simulador; no se utiliza ninguna red neuronal. El simulador no se modifica.
"""
import json
import os
import sys
from operator import itemgetter
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SIMULADOR = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else RAIZ / "entorno"
DATOS_ESTATICOS = RAIZ / "src/main/backend/models/static"
CARPETA_SALIDA = RAIZ / "tests/datos"

# Hay que indicarlo antes de cargar el simulador, que lo lee al importarse
os.environ["PASO_SIMULADOR"] = "0.05"
sys.dont_write_bytecode = True
sys.path.insert(0, str(SIMULADOR))

from grupo import lupiun  # noqa: E402
from mazmorra.generador import generar  # noqa: E402
from mazmorra.recorrido import Recorrido  # noqa: E402
from mazmorra.tactica import Tactica, jugar  # noqa: E402

SEMILLA = 7
TIER, NIVEL = 8, 2
SEGUNDOS_ANTES_DEL_BOSS = 60
SEGUNDOS_DESPUES_DEL_BOSS = 30
SEGUNDOS_GRABACION_MUERTES = 205
SEGUNDOS_BOTIN_DEL_BOSS = 12
SEGUNDOS_SEGUNDO_PISO = 60

# Lo que Albion suma a la posición de cada criatura en sus datos. Debe coincidir con MOB_INDEX_OFFSET, en Mob.ts
DESFASE_CRIATURAS = 16
ATAQUE_BASICO = "Ataque básico"
ID_ATAQUE_BASICO = -1
PRIMER_ID_CRIATURA = 1000
MAPA = "AVALONIANA-SIMULADA"
PRIMER_PISO = "@RANDOMDUNGEON@11111111-aaaa-4aaa-8aaa-111111111111"
SEGUNDO_PISO = "@RANDOMDUNGEON@22222222-bbbb-4bbb-8bbb-222222222222"
CAMINO_DE_AVALON = "TNL-001"
ESCONDITE = "@HIDEOUT@TNL-001@33333333-cccc-4ccc-8ccc-333333333333"
PESTANA_LOOT = "44444444-dddd-4ddd-8ddd-444444444444"
OTRA_PESTANA = "55555555-eeee-4eee-8eee-555555555555"
ID_COFRE_DEL_GREMIO = 9000
FAMA_POR_CRIATURA, FAMA_POR_BOSS = 1200, 90000
CREDIFAMA_POR_CRIATURA = 150
BONIFICACION_PREMIUM = 1.5
COFRE_ABIERTO = 7
HUECOS_EQUIPAMIENTO = ("mainHand", "offHand", "head", "chest", "shoes", "bag", "cape", "mount", "potion", "food")


class FinDeGrabacion(Exception):
    """Detiene la partida cuando ya se ha grabado lo necesario."""


def leer_json(nombre):
    return json.loads((DATOS_ESTATICOS / nombre).read_text(encoding="utf-8"))


class Identificadores:
    """Traduce los nombres del simulador a los números que utiliza Albion."""

    def __init__(self):
        self.criaturas = {}
        for posicion, criatura in enumerate(leer_json("mobs.json")):
            self.criaturas[criatura["uniqueName"]] = posicion + DESFASE_CRIATURAS
        self.hechizos = {ATAQUE_BASICO: ID_ATAQUE_BASICO}
        for id_hechizo, hechizo in leer_json("spells.json")["spells"].items():
            self.hechizos.setdefault(hechizo["uniqueName"], int(id_hechizo))
        self.objetos = {}
        for posicion, objeto in enumerate(leer_json("items.json")):
            self.objetos[objeto["UniqueName"]] = posicion + 1

    def de_arma(self, jugador):
        pieza = jugador.equipo.piezas["arma"]
        encantamiento = f"@{pieza.encanto}" if pieza.encanto else ""
        return self.objetos[f"T{pieza.tier}_{pieza.id}{encantamiento}"]


class ListaVigilada(list):
    """Una lista del simulador que avisa de cada golpe en el momento en el que se aplica."""

    def __init__(self, al_anadir):
        super().__init__()
        self.al_anadir = al_anadir

    def append(self, golpe):
        super().append(golpe)
        self.al_anadir(golpe)


class MazmorraGrabada(Recorrido):
    """Una mazmorra que anota como mensajes de Albion todo lo que cambia la vida de alguien."""

    def __init__(self, identificadores, inmortales):
        self.identificadores = identificadores
        self.mensajes, self.muertes, self.bosses, self.controles = [], [], {}, []
        self.ids, self.ultimo_agresor, self.origen_cura = {}, {}, None
        grupo = [miembro for miembro in lupiun().miembros if miembro.papel != "scout"]
        super().__init__(generar("avalon", TIER, NIVEL, str(SEMILLA)), semilla=SEMILLA, grupo=grupo)
        self.inmortal = inmortales
        self.golpes = ListaVigilada(self.anotar_golpe_de_jugador)
        self.heridas = ListaVigilada(self.anotar_golpe_de_criatura)

    # --- mensajes ---
    def anotar(self, nombre, propiedades):
        self.mensajes.append((self.t, "event", nombre, propiedades))

    def id_de(self, unidad):
        """El ID de mundo de un jugador o de una criatura. A las criaturas se las presenta la primera vez que actúan."""
        if unidad in self.jugadores:
            return self.jugadores.index(unidad) + 1
        if unidad not in self.ids:
            self.ids[unidad] = PRIMER_ID_CRIATURA + len(self.ids)
            self.anotar("NewMob", {
                "objectId": self.ids[unidad],
                "mobIndex": self.identificadores.criaturas[unidad.ficha["id"]],
                "hitPoints": round(unidad.vida_natural, 3),
                "maxHitPoints": round(unidad.vida_natural, 3),
            })
        return self.ids[unidad]

    def anotar_cambio_de_vida(self, causante, victima, cambio, origen):
        propiedades = {
            "affectedObjectId": self.id_de(victima),
            "healthChange": round(cambio, 3),
            "causerObjectId": self.id_de(causante),
        }
        if victima.vida > 0:    # Albion omite la vida restante en el golpe que mata
            propiedades["newHealthValue"] = round(victima.vida, 3)
        if origen in self.identificadores.hechizos:
            propiedades["causingSpellIndex"] = self.identificadores.hechizos[origen]
        self.anotar("HealthUpdate", propiedades)

    # --- lo que se vigila del simulador ---
    def anotar_golpe_de_jugador(self, golpe):
        self.anotar_boss(golpe.enemigo)
        self.anotar_cambio_de_vida(self.jugador, golpe.enemigo, -golpe.dano, golpe.origen)

    def anotar_golpe_de_criatura(self, golpe):
        self.anotar_boss(golpe.enemigo)
        self.ultimo_agresor[golpe.sobre] = golpe.enemigo
        self.anotar_cambio_de_vida(golpe.enemigo, golpe.sobre, -golpe.dano, golpe.origen)

    def anotar_boss(self, criatura):
        if not criatura.jefe:
            return
        boss = self.bosses.setdefault(criatura, {"inicio": self.t, "fin": None})
        if criatura.vida <= 0 and boss["fin"] is None:
            boss["fin"] = self.t
            boss["dano"] = self.dano_por_enemigo[self.enemigos.index(criatura)]

    def _cambio(self, c, *resto, **opciones):
        anterior, self.origen_cura = self.origen_cura, c.raiz
        super()._cambio(c, *resto, **opciones)
        self.origen_cura = anterior

    def tras_curar(self, aliado, real):
        if real > 0:
            self.anotar_cambio_de_vida(self.jugador, aliado, real, self.origen_cura)
        super().tras_curar(aliado, real)

    def morir_jugador(self, jugador):
        agresor = self.ultimo_agresor[jugador]
        self.muertes.append((self.t, jugador.nombre, agresor.nombre))
        self.anotar("KnockedDown", {
            "knockedDownObjectId": self.id_de(jugador),
            "attackerObjectId": self.id_de(agresor),
            "attackerName": agresor.nombre,
        })
        super().morir_jugador(jugador)

    # --- totales ---
    def totales(self):
        return {j.nombre: (sum(j.dano.values()), j.curado, sum(j.recibido.values())) for j in self.jugadores}

    def tomar_control(self):
        """Guarda los totales del simulador, para poder empezar la grabación en este momento."""
        self.controles.append((self.t, len(self.mensajes), self.totales()))


def detener_tras_el_boss(mazmorra, _tactica):
    mazmorra.tomar_control()
    for boss in mazmorra.bosses.values():
        if boss["fin"] is not None and mazmorra.t > boss["fin"] + SEGUNDOS_DESPUES_DEL_BOSS:
            raise FinDeGrabacion


def detener_por_tiempo(mazmorra, _tactica):
    mazmorra.tomar_control()
    if mazmorra.t > SEGUNDOS_GRABACION_MUERTES:
        raise FinDeGrabacion


def guid_de(posicion):
    return f"00000000-0000-0000-0000-{posicion + 1:012d}"


def presentacion(mazmorra, mapa=MAPA):
    """Los mensajes que Albion envía al entrar en el mapa con la party."""
    local, *companeros = mazmorra.jugadores
    armas = {j: mazmorra.identificadores.de_arma(j) for j in mazmorra.jugadores}
    mensajes = [("response", "Join", {"objectId": 1, "guid": guid_de(0), "name": local.nombre, "clusterId": mapa})]
    mensajes.append(("event", "CharacterEquipmentChanged", {"objectId": 1, "equipment": equipamiento(armas[local])}))
    mensajes.append(("event", "PartyJoined", {
        "memberGuids": [guid_de(i) for i in range(len(mazmorra.jugadores))],
        "memberNames": [j.nombre for j in mazmorra.jugadores],
    }))
    for posicion, companero in enumerate(companeros, 1):
        mensajes.append(("event", "NewCharacter", {
            "objectId": posicion + 1,
            "name": companero.nombre,
            "guid": guid_de(posicion),
            "equipment": equipamiento(armas[companero]),
        }))
    return mensajes


def equipamiento(id_arma):
    return {**dict.fromkeys(HUECOS_EQUIPAMIENTO, 0), "mainHand": id_arma}


def resultado_esperado(mazmorra, inicio, totales_iniciales):
    jugadores = []
    for nombre, totales in mazmorra.totales().items():
        dano, curacion, recibido = (round(b - a, 3) for a, b in zip(totales_iniciales[nombre], totales))
        muertes = [{"timeMs": milisegundos(t - inicio), "attackerName": agresor}
                   for t, victima, agresor in mazmorra.muertes if victima == nombre and t >= inicio]
        jugadores.append({"name": nombre, "damage": dano, "healing": curacion, "damageTaken": recibido, "deaths": muertes})
    bosses = [{
        "name": criatura.nombre,
        "startedMs": milisegundos(boss["inicio"] - inicio),
        "finishedMs": milisegundos(boss["fin"] - inicio),
        "damage": round(boss["dano"], 3),
    } for criatura, boss in mazmorra.bosses.items()]
    return {"players": jugadores, "bosses": bosses}


def milisegundos(segundos):
    return round(segundos * 1000)


def elegir_control(mazmorra, segundo):
    """El último momento con totales guardados que no pasa de ese segundo."""
    elegido = (0.0, 0, {nombre: (0, 0, 0) for nombre in mazmorra.totales()})
    for control in mazmorra.controles:
        if control[0] <= segundo:
            elegido = control
    return elegido


def presentar_criaturas(mazmorra, primer_mensaje):
    """Las criaturas que ya se habían presentado antes de la parte grabada."""
    return [mensaje[1:] for mensaje in mazmorra.mensajes[:primer_mensaje] if mensaje[2] == "NewMob"]


class MazmorraConBotin(MazmorraGrabada):
    """Añade lo que el simulador no tiene: la fama de cada criatura y el cambio de mapa entre pisos."""

    def __init__(self, identificadores, inmortales):
        self.cambio_de_piso = None
        super().__init__(identificadores, inmortales)

    def anotar_golpe_de_jugador(self, golpe):
        super().anotar_golpe_de_jugador(golpe)
        if golpe.enemigo.vida > 0:
            return
        fama = FAMA_POR_BOSS if golpe.enemigo.jefe else FAMA_POR_CRIATURA
        self.anotar("UpdateFame", {"gainedFame": fama, "isPremiumBonus": True})
        self.anotar("UpdateReSpecPoints", {"gainedReSpecPoints": CREDIFAMA_POR_CRIATURA})

    def bajar_de_piso(self):
        self.ir_a_piso(1)
        self.cambio_de_piso = self.t
        self.mensajes.extend((self.t, *mensaje) for mensaje in presentacion(self, SEGUNDO_PISO))


def jugar_dos_pisos(mazmorra, _tactica):
    """Pelea con el primer boss, baja al segundo piso y termina poco después."""
    mazmorra.tomar_control()
    finales = [boss["fin"] for boss in mazmorra.bosses.values() if boss["fin"] is not None]
    if mazmorra.cambio_de_piso is None and finales and mazmorra.t > finales[0] + SEGUNDOS_BOTIN_DEL_BOSS:
        mazmorra.bajar_de_piso()
    elif mazmorra.cambio_de_piso is not None and mazmorra.t > mazmorra.cambio_de_piso + SEGUNDOS_SEGUNDO_PISO:
        raise FinDeGrabacion


class Montones:
    """Crea los mensajes de los objetos, cada uno con un ID de mundo distinto."""

    def __init__(self, identificadores):
        self.identificadores = identificadores
        self.siguiente_id = 20000

    def abrir(self, id_contenedor, montones, pestana=None):
        """Los mensajes que llegan al abrir un contenedor con (objeto, calidad, cantidad, valor por unidad)."""
        mensajes, ids = [], []
        for objeto, calidad, cantidad, valor in montones:
            self.siguiente_id += 1
            ids.append(self.siguiente_id)
            propiedades = {"objectId": self.siguiente_id, "itemIndex": self.identificadores.objetos[objeto],
                           "quantity": cantidad, "estimatedMarketValue": valor}
            if calidad:
                propiedades["quality"] = calidad
            mensajes.append(("event", "NewEquipmentItem" if calidad else "NewSimpleItem", propiedades))
        contenedor = {"objectId": id_contenedor, "slotObjectIds": [*ids, 0, 0]}
        if pestana:
            contenedor["privateContainerGuid"] = pestana
        return [*mensajes, ("event", "AttachItemContainer", contenedor)]


BOLSA_DE_PLATA = ("T6_SILVERBAG_NONTRADABLE", 0, 3, 5000)
BOTIN_DEL_PRIMER_COFRE = [("T7_RUNE", 0, 40, 310), ("T6_SOUL", 0, 25, 520)]
BOTIN_DEL_SEGUNDO_COFRE = [("T7_RUNE", 0, 60, 310), ("T8_BAG@1", 3, 1, 410000)]
BOTIN_DEL_BOSS = [("T8_2H_ARCANESTAFF@3", 4, 1, 6250000), ("QUESTITEM_TOKEN_AVALON", 0, 12, 0), BOLSA_DE_PLATA]
BOTIN_DEL_COFRE_LEGENDARIO = [("T8_CAPE", 2, 1, 185000), ("T6_SOUL", 0, 15, 520)]
BOTIN_DEL_CAMINO = [("T7_RUNE", 0, 10, 310)]
# Falta el bastón, que ha robado alguien, y 20 de las 110 runas
DEPOSITADO = [("T7_RUNE", 0, 90, 310), ("T6_SOUL", 0, 40, 520), ("T8_BAG@1", 3, 1, 410000),
              ("QUESTITEM_TOKEN_AVALON", 0, 12, 0), ("T8_CAPE", 2, 1, 185000)]


def cofre(id_cofre, nombre, rareza):
    return ("event", "NewLootChest", {"objectId": id_cofre, "uniqueName": nombre, "rarity": rareza})


def cofre_abierto(id_cofre):
    return ("event", "UpdateLootChest", {"objectId": id_cofre, "state": COFRE_ABIERTO, "playerGuids": [guid_de(1)]})


def entrada_en(mapa):
    return ("response", "Join", {"objectId": 1, "guid": guid_de(0), "name": "Caller", "clusterId": mapa})


def mensajes_del_botin(mazmorra, inicio):
    """Todo lo relacionado con los cofres, como (segundo, mensaje). Devuelve también cuándo se sale de la mazmorra."""
    montones = Montones(mazmorra.identificadores)
    fin_del_boss = next(boss["fin"] for boss in mazmorra.bosses.values() if boss["fin"] is not None)
    piso, salida = mazmorra.cambio_de_piso, mazmorra.t + 20
    pestanas = {"objectId": ID_COFRE_DEL_GREMIO, "vaultGuids": [OTRA_PESTANA, PESTANA_LOOT], "vaultNames": ["@BUILDINGS_T1_BANK", "Loot"]}
    guion = [
        (inicio + 2, [cofre(501, "AVALON_ELITE_CHEST_STANDARD", 0), cofre(502, "AVALON_ELITE_CHEST_UNCOMMON", 1)]),
        (inicio + 5, [cofre_abierto(501), *montones.abrir(501, BOTIN_DEL_PRIMER_COFRE)]),
        (inicio + 12, montones.abrir(502, BOTIN_DEL_SEGUNDO_COFRE)),
        (fin_del_boss + 2, [cofre(503, "AVALON_ELITE_BOSS_CHEST_RARE", 2)]),
        (fin_del_boss + 6, [cofre_abierto(503), *montones.abrir(503, BOTIN_DEL_BOSS)]),
        (fin_del_boss + 9, montones.abrir(503, BOTIN_DEL_BOSS[1:])),    # alguien ya se ha llevado el bastón
        (piso + 5, [cofre(501, "AVALON_ELITE_CHEST_STANDARD", 0), cofre(504, "AVALON_ELITE_CHEST_STANDARD", 0)]),
        (piso + 30, [cofre_abierto(504)]),      # lo abre otro y el jugador local no ve el contenido
        (mazmorra.t + 3, [cofre(505, "AVALON_ELITE_CHEST_LEGENDARY", 3)]),
        (mazmorra.t + 8, [cofre_abierto(505), *montones.abrir(505, BOTIN_DEL_COFRE_LEGENDARIO)]),
        (salida, [entrada_en(CAMINO_DE_AVALON)]),
        (salida + 5, [cofre(700, "AVALON_ROAD_CHEST_STANDARD", 0), *montones.abrir(700, BOTIN_DEL_CAMINO)]),
        (salida + 10, [entrada_en(ESCONDITE)]),
        (salida + 20, [("event", "GuildVaultInfo", pestanas), *montones.abrir(ID_COFRE_DEL_GREMIO, [], OTRA_PESTANA)]),
        (salida + 25, montones.abrir(ID_COFRE_DEL_GREMIO, DEPOSITADO, PESTANA_LOOT)),
    ]
    return [(segundo, *mensaje) for segundo, mensajes in guion for mensaje in mensajes], salida


def valor_de(*cofres):
    return sum(cantidad * valor for botin in cofres for monton in botin if monton != BOLSA_DE_PLATA for _, _, cantidad, valor in [monton])


def resultado_de_la_mazmorra(mazmorra, mensajes, inicio, salida):
    """Los totales de la mazmorra, calculados sin ayuda del medidor."""
    fama = sum(m[3]["gainedFame"] for m in mensajes if m[2] == "UpdateFame")
    credifama = sum(m[3]["gainedReSpecPoints"] for m in mensajes if m[2] == "UpdateReSpecPoints")
    return {
        "durationMs": milisegundos(salida - inicio),
        "floors": 2,
        "fame": fama * BONIFICACION_PREMIUM,
        "crediFame": credifama,
        "totalChests": 6,
        "openedChests": 5,
        "readChests": 4,
        "chestsByRarity": {"common": 3, "uncommon": 1, "rare": 1, "legendary": 1, "unknown": 0},
        "value": {
            "silver": valor_de(BOTIN_DEL_PRIMER_COFRE, BOTIN_DEL_SEGUNDO_COFRE, BOTIN_DEL_BOSS, BOTIN_DEL_COFRE_LEGENDARIO),
            "unvaluedItems": 1,
        },
    }


COMPROBACION_ESPERADA = [
    {"uniqueName": "T8_2H_ARCANESTAFF@3", "quantity": 1, "foundQuantity": 0, "status": "missing"},
    {"uniqueName": "T7_RUNE", "quantity": 110, "foundQuantity": 90, "status": "missing"},
    {"uniqueName": "T8_BAG@1", "quantity": 1, "foundQuantity": 1, "status": "present"},
    {"uniqueName": "T8_CAPE", "quantity": 1, "foundQuantity": 1, "status": "present"},
    {"uniqueName": "T6_SOUL", "quantity": 40, "foundQuantity": 40, "status": "present"},
    {"uniqueName": "QUESTITEM_TOKEN_AVALON", "quantity": 12, "foundQuantity": 12, "status": "present"},
]


def grabar_botin(nombre_archivo):
    mazmorra = MazmorraConBotin(Identificadores(), True)
    try:
        jugar(mazmorra, Tactica(semilla=SEMILLA), al_paso=jugar_dos_pisos)
    except FinDeGrabacion:
        pass

    comienzo_del_boss = min(boss["inicio"] for boss in mazmorra.bosses.values())
    inicio, primer_mensaje, totales_iniciales = elegir_control(mazmorra, comienzo_del_boss - SEGUNDOS_ANTES_DEL_BOSS)
    botin, salida = mensajes_del_botin(mazmorra, inicio)
    mensajes = sorted([*mazmorra.mensajes[primer_mensaje:], *botin], key=itemgetter(0))
    previos = presentacion(mazmorra, PRIMER_PISO) + presentar_criaturas(mazmorra, primer_mensaje)
    esperado = resultado_esperado(mazmorra, inicio, totales_iniciales)
    esperado["dungeon"] = resultado_de_la_mazmorra(mazmorra, mensajes, inicio, salida)
    esperado["lootCheck"] = COMPROBACION_ESPERADA
    escribir(nombre_archivo, inicio, previos, mensajes, {"durationMs": milisegundos(mensajes[-1][0] - inicio), **esperado})


def grabar(nombre_archivo, inmortales, al_paso):
    mazmorra = MazmorraGrabada(Identificadores(), inmortales)
    try:
        jugar(mazmorra, Tactica(semilla=SEMILLA), al_paso=al_paso)
    except FinDeGrabacion:
        pass

    comienzos = [boss["inicio"] for boss in mazmorra.bosses.values()]
    segundo = min(comienzos) - SEGUNDOS_ANTES_DEL_BOSS if comienzos else 0
    inicio, primer_mensaje, totales_iniciales = elegir_control(mazmorra, segundo)

    previos = presentacion(mazmorra) + presentar_criaturas(mazmorra, primer_mensaje)
    esperado = resultado_esperado(mazmorra, inicio, totales_iniciales)
    escribir(nombre_archivo, inicio, previos, mazmorra.mensajes[primer_mensaje:],
             {"durationMs": milisegundos(mazmorra.t - inicio), **esperado})


def escribir(nombre_archivo, inicio, previos, mensajes, esperado):
    """Guarda los mensajes previos en el instante 0, los demás en su momento y, al final, los totales esperados."""
    lineas = [{"timeMs": 0, "kind": tipo, "name": nombre, "properties": propiedades} for tipo, nombre, propiedades in previos]
    for t, tipo, nombre, propiedades in mensajes:
        lineas.append({"timeMs": milisegundos(t - inicio), "kind": tipo, "name": nombre, "properties": propiedades})
    lineas.append({"expected": esperado})

    texto = "".join(json.dumps(linea, ensure_ascii=False, separators=(",", ":")) + "\n" for linea in lineas)
    (CARPETA_SALIDA / nombre_archivo).write_text(texto, encoding="utf-8")
    print(f"{nombre_archivo}: {len(lineas) - 1} mensajes")


def main():
    CARPETA_SALIDA.mkdir(parents=True, exist_ok=True)
    grabar("avaloniana-boss.jsonl", True, detener_tras_el_boss)
    grabar("avaloniana-caidas.jsonl", False, detener_por_tiempo)
    grabar_botin("avaloniana-botin.jsonl")


if __name__ == "__main__":
    main()
