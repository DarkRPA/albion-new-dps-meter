"""Graba una mazmorra avaloniana simulada con el formato de los eventos de ao-network-revitalized.

Uso: python3 scripts/grabarMazmorra.py [carpeta del simulador]

Crea en tests/datos/ dos grabaciones, una con un boss completo y otra con varias muertes. Cada línea es un mensaje de
Albion y la última contiene los totales que ha calculado el simulador, que son los que debe obtener el medidor.
Juega la táctica por reglas del simulador; no se utiliza ninguna red neuronal. El simulador no se modifica.
"""
import json
import os
import sys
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

# Lo que Albion suma a la posición de cada criatura en sus datos. Debe coincidir con MOB_INDEX_OFFSET, en Mob.ts
DESFASE_CRIATURAS = 16
ATAQUE_BASICO = "Ataque básico"
ID_ATAQUE_BASICO = -1
PRIMER_ID_CRIATURA = 1000
MAPA = "AVALONIANA-SIMULADA"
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


def presentacion(mazmorra):
    """Los mensajes que Albion envía al entrar en el mapa con la party."""
    local, *companeros = mazmorra.jugadores
    armas = {j: mazmorra.identificadores.de_arma(j) for j in mazmorra.jugadores}
    mensajes = [("response", "Join", {"objectId": 1, "guid": guid_de(0), "name": local.nombre, "clusterId": MAPA})]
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


def grabar(nombre_archivo, inmortales, al_paso):
    mazmorra = MazmorraGrabada(Identificadores(), inmortales)
    try:
        jugar(mazmorra, Tactica(semilla=SEMILLA), al_paso=al_paso)
    except FinDeGrabacion:
        pass

    comienzos = [boss["inicio"] for boss in mazmorra.bosses.values()]
    segundo = min(comienzos) - SEGUNDOS_ANTES_DEL_BOSS if comienzos else 0
    inicio, primer_mensaje, totales_iniciales = elegir_control(mazmorra, segundo)

    lineas = [{"timeMs": 0, "kind": tipo, "name": nombre, "properties": propiedades}
              for tipo, nombre, propiedades in presentacion(mazmorra) + presentar_criaturas(mazmorra, primer_mensaje)]
    for t, tipo, nombre, propiedades in mazmorra.mensajes[primer_mensaje:]:
        lineas.append({"timeMs": milisegundos(t - inicio), "kind": tipo, "name": nombre, "properties": propiedades})
    esperado = resultado_esperado(mazmorra, inicio, totales_iniciales)
    lineas.append({"expected": {"durationMs": milisegundos(mazmorra.t - inicio), **esperado}})

    texto = "".join(json.dumps(linea, ensure_ascii=False, separators=(",", ":")) + "\n" for linea in lineas)
    (CARPETA_SALIDA / nombre_archivo).write_text(texto, encoding="utf-8")
    print(f"{nombre_archivo}: {len(lineas) - 1} mensajes")


def main():
    CARPETA_SALIDA.mkdir(parents=True, exist_ok=True)
    grabar("avaloniana-boss.jsonl", True, detener_tras_el_boss)
    grabar("avaloniana-caidas.jsonl", False, detener_por_tiempo)


if __name__ == "__main__":
    main()
