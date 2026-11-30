// Gráficos sin dependencias: tablas con barra de participación y líneas por año en SVG.
// Siguen el sistema visual del sitio: tinta y celestes; el amarillo queda reservado para señales.

import type { ReactNode } from "react";
import { millones, monto, porcentaje } from "@/lib/formato";

export type FilaBarra = { clave: string; etiqueta: ReactNode; detalle?: ReactNode; monto: string | number | null; pct: string | number | null };

/** Ranking con barra de participación (la misma tabla tipo libro contable del tablero). */
export function TablaBarras({ filas, titulo = "Nombre", numerada = false }: { filas: FilaBarra[]; titulo?: string; numerada?: boolean }) {
  return (
    <div className="tblwrap">
      <table className="tbl">
        <thead>
          <tr>
            {numerada ? <th style={{ width: 28 }}>#</th> : null}
            <th>{titulo}</th>
            <th className="r">Adjudicado</th>
            <th style={{ width: "30%" }}>Participación</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={f.clave}>
              {numerada ? (
                <td className="mono" style={{ color: "var(--muted)" }}>
                  {i + 1}
                </td>
              ) : null}
              <td>
                {f.etiqueta}
                {f.detalle ? (
                  <div className="note" style={{ fontSize: 12 }}>
                    {f.detalle}
                  </div>
                ) : null}
              </td>
              <td className="r num fw6 nowrap">{f.monto ? monto(f.monto, "ARS") : <span className="note">—</span>}</td>
              <td>
                <div className="fila" style={{ flexWrap: "nowrap" }}>
                  <div className="bar" style={{ flex: 1 }}>
                    <span style={{ width: `${Math.min(100, Number(f.pct ?? 0))}%` }} />
                  </div>
                  <span className="mono num nowrap" style={{ fontSize: 12, width: 56, textAlign: "right" }}>
                    {f.pct === null ? "—" : porcentaje(f.pct)}
                  </span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Hasta 4 series: se distinguen por color Y por trazo (no solo por color).
export const SERIES = [
  { color: "var(--ink)", trazo: "" },
  { color: "var(--celdeep)", trazo: "6 4" },
  { color: "var(--cel)", trazo: "" },
  { color: "var(--muted)", trazo: "2 4" },
] as const;

export type Serie = { nombre: string; puntos: { anio: number; valor: number | null }[] };

/** Líneas por año (millones de pesos corrientes). Los años sin dato cortan la línea; nunca se dibuja un cero inventado. */
export function LineasAnio({ series, anios, etiqueta, alto = 260 }: { series: Serie[]; anios: number[]; etiqueta: string; alto?: number }) {
  const ancho = 720;
  const m = { izq: 64, der: 16, arr: 16, aba: 28 };
  const max = Math.max(1, ...series.flatMap((s) => s.puntos.map((p) => p.valor ?? 0)));
  const x = (a: number) => m.izq + (anios.length <= 1 ? 0 : ((a - anios[0]!) / (anios.at(-1)! - anios[0]!)) * (ancho - m.izq - m.der));
  const y = (v: number) => m.arr + (1 - v / max) * (alto - m.arr - m.aba);
  const marcas = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  return (
    <figure className="m0 col g10">
      <svg viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label={etiqueta} style={{ width: "100%", height: "auto", maxHeight: alto }}>
        {marcas.map((v) => (
          <g key={v}>
            <line x1={m.izq} x2={ancho - m.der} y1={y(v)} y2={y(v)} stroke="var(--rule2)" />
            <text x={m.izq - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily="var(--f-mono)">
              {millones(v)}
            </text>
          </g>
        ))}
        {anios.map((a) => (
          <text key={a} x={x(a)} y={alto - 8} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily="var(--f-mono)">
            {a}
          </text>
        ))}
        {series.map((s, i) => {
          const est = SERIES[i % SERIES.length]!;
          // tramos continuos: un año sin dato corta la línea
          const tramos: { anio: number; valor: number }[][] = [];
          let actual: { anio: number; valor: number }[] = [];
          for (const a of anios) {
            const p = s.puntos.find((q) => q.anio === a);
            if (p && p.valor !== null) actual.push({ anio: a, valor: p.valor });
            else if (actual.length) {
              tramos.push(actual);
              actual = [];
            }
          }
          if (actual.length) tramos.push(actual);
          return (
            <g key={s.nombre}>
              {tramos.map((t, k) => (
                <polyline
                  key={k}
                  points={t.map((p) => `${x(p.anio)},${y(p.valor)}`).join(" ")}
                  fill="none"
                  stroke={est.color}
                  strokeWidth={2.5}
                  strokeDasharray={est.trazo || undefined}
                />
              ))}
              {tramos.flat().map((p) => (
                <circle key={p.anio} cx={x(p.anio)} cy={y(p.valor)} r={3.5} fill="#fff" stroke={est.color} strokeWidth={2}>
                  <title>{`${s.nombre} · ${p.anio}: ${millones(p.valor)} millones`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption className="leyenda">
        {series.map((s, i) => {
          const est = SERIES[i % SERIES.length]!;
          return (
            <span key={s.nombre}>
              <svg width="28" height="10" aria-hidden="true">
                <line x1="0" x2="28" y1="5" y2="5" stroke={est.color} strokeWidth="2.5" strokeDasharray={est.trazo || undefined} />
              </svg>
              {s.nombre}
            </span>
          );
        })}
      </figcaption>
    </figure>
  );
}
