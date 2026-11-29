"""Controles de plausibilidad (ctl.control) y comparación antes/después de un re-parseo (ctl.parseo_foto).

Los controles buscan datos que, si el procesamiento estuviera bien, no deberían existir: adjudicatarias
con nombre de encabezado, montos que no cierran, códigos imposibles. No miden si hay dato sino si el
dato es creíble. Cada corrida queda en ctl.control_resultado; la comparación con la anterior dice
qué empeoró y qué casos son nuevos.
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Optional

import psycopg

from .db import Ejecucion
from .parser_actos import PARSER_VERSION

log = logging.getLogger(__name__)

MUESTRA = 20
FOTOS_A_CONSERVAR = 3


@dataclass
class Resultado:
    codigo: str
    severidad: str
    descripcion: str
    casos: int
    anterior: Optional[int]
    nuevos: int
    muestra: list[dict]

    @property
    def empeoro(self) -> bool:
        return self.anterior is not None and self.casos > self.anterior


def correr_controles(conn: psycopg.Connection, ej: Ejecucion, solo: Optional[list[str]] = None) -> list[Resultado]:
    """Corre los controles activos y guarda el resultado de cada uno en ctl.control_resultado.
    Un control que falla (SQL roto) se registra en ctl.error y no frena el resto."""
    with conn.cursor() as cur:
        cur.execute("SELECT codigo, severidad, descripcion, consulta FROM ctl.control WHERE activo ORDER BY codigo")
        controles = [c for c in cur.fetchall() if not solo or c[0] in solo]
    resultados = []
    for codigo, severidad, descripcion, consulta in controles:
        try:
            with conn.transaction(), conn.cursor() as cur:
                cur.execute(consulta)
                filas = [(str(k), d) for k, d in cur.fetchall()]
                cur.execute("""SELECT casos, claves FROM ctl.control_resultado
                               WHERE codigo = %s ORDER BY corrido_en DESC LIMIT 1""", (codigo,))
                prev = cur.fetchone()
                claves = sorted({k for k, _ in filas})
                previas = set(prev[1]) if prev else set()
                nuevos = [(k, d) for k, d in filas if k not in previas] if prev else []
                # la muestra prioriza los casos nuevos: son los que hay que mirar
                muestra = [{"clave": k, "detalle": d} for k, d in (nuevos or filas)[:MUESTRA]]
                cur.execute("""INSERT INTO ctl.control_resultado (ejecucion_id, codigo, casos, claves, muestra)
                               VALUES (%s, %s, %s, %s, %s)""",
                            (ej.id, codigo, len(claves), claves, json.dumps(muestra, ensure_ascii=False)))
            resultados.append(Resultado(codigo, severidad, descripcion, len(claves),
                                        prev[0] if prev else None, len({k for k, _ in nuevos}), muestra))
        except Exception as e:  # noqa: BLE001
            ej.error("control", codigo, f"{type(e).__name__}: {e}")
            ej.sumar("control_error")
    conn.commit()
    for r in resultados:
        ej.sumar(f"control_{r.codigo}", r.casos)
    peores = [r for r in resultados if r.empeoro]
    if peores:
        ej.sumar("controles_que_empeoraron", len(peores))
        for r in peores:
            log.warning("control %s empeoró: %d -> %d (%d casos nuevos)", r.codigo, r.anterior, r.casos, r.nuevos)
    return resultados


def imprimir_controles(resultados: list[Resultado]) -> None:
    ancho = max((len(r.codigo) for r in resultados), default=10)
    print(f"{'control':<{ancho}}  {'sev.':<6} {'casos':>7} {'antes':>7} {'nuevos':>7}")
    for r in sorted(resultados, key=lambda r: (r.severidad != "error", -r.casos)):
        antes = "-" if r.anterior is None else str(r.anterior)
        marca = "  <-- empeoró" if r.empeoro else ""
        print(f"{r.codigo:<{ancho}}  {r.severidad:<6} {r.casos:>7} {antes:>7} {r.nuevos:>7}{marca}")
    for r in resultados:
        if r.empeoro and r.muestra:
            print(f"\n== {r.codigo}: {r.descripcion}")
            for m in r.muestra[:5]:
                print(f"   {m['clave']}: {str(m['detalle'])[:120]}")


# ---------------------------------------------------------------------------
# Antes/después de un re-parseo
# ---------------------------------------------------------------------------
def foto_antes_de_parsear(conn: psycopg.Connection, ej: Ejecucion, todo: bool = False) -> int:
    """Guarda cómo están hoy los actos que el parseo va a reprocesar (versión vieja, o todos con todo=True).
    Solo adjudicaciones y preadjudicaciones, que es donde importa. Conserva las últimas fotos."""
    filtro = "" if todo else "AND a.parser_version <> %(v)s"
    with conn.cursor() as cur:
        cur.execute(
            f"""INSERT INTO ctl.parseo_foto (ejecucion_id, id_norma, parser_version, etapa, codigo_proceso,
                                             monto_total, moneda, ganadoras)
                SELECT %(ej)s, a.id_norma, a.parser_version, a.etapa, a.codigo_proceso, a.monto_total, a.moneda,
                       (SELECT array_agg(DISTINCT f.nombre_norm ORDER BY f.nombre_norm) FROM bo.acto_firma f
                        WHERE f.id_norma = a.id_norma AND f.rol IN ('adjudicada','preadjudicada'))
                FROM bo.acto a
                WHERE a.etapa IN ('adjudicacion','preadjudicacion') {filtro}""",
            {"ej": ej.id, "v": PARSER_VERSION})
        n = cur.rowcount
        cur.execute("""DELETE FROM ctl.parseo_foto WHERE ejecucion_id NOT IN (
                         SELECT DISTINCT ejecucion_id FROM ctl.parseo_foto ORDER BY ejecucion_id DESC LIMIT %s)""",
                    (FOTOS_A_CONSERVAR,))
    conn.commit()
    ej.sumar("foto_actos", n)
    return n


def diferencias(conn: psycopg.Connection, ejecucion_id: int) -> dict[str, int]:
    with conn.cursor() as cur:
        cur.execute("SELECT cambio, count(*) FROM ctl.parseo_diferencias(%s) GROUP BY 1 ORDER BY 2 DESC",
                    (ejecucion_id,))
        return dict(cur.fetchall())


def imprimir_diferencias(conn: psycopg.Connection, ejecucion_id: int, ejemplos: int = 3) -> None:
    dif = diferencias(conn, ejecucion_id)
    if not dif:
        print("sin cambios respecto de lo que había antes del parseo")
        return
    print("cambios respecto de antes del parseo:")
    with conn.cursor() as cur:
        for cambio, n in dif.items():
            print(f"  {cambio:<22} {n:>6}")
            cur.execute("""SELECT id_norma, antes, despues FROM ctl.parseo_diferencias(%s)
                           WHERE cambio = %s ORDER BY random() LIMIT %s""", (ejecucion_id, cambio, ejemplos))
            for idn, antes, despues in cur.fetchall():
                print(f"      {idn}: {str(antes)[:60]!s} -> {str(despues)[:60]!s}")
    print(f"detalle: SELECT * FROM ctl.parseo_diferencias({ejecucion_id});")
