import type { Metadata } from "next";
import Link from "next/link";
import Marco from "@/components/Marco";
import { LineasAnio, SERIES, type Serie } from "@/components/graficos";
import { compararJurisdicciones, obtenerCobertura, opcionesJurisdicciones } from "@/lib/datos";
import { estadoAnios } from "@/lib/cobertura";
import { entero, monto, porcentaje } from "@/lib/formato";
import { rutaJurisdiccion, rutaRubro } from "@/lib/sitio";

export const metadata: Metadata = {
  title: "Comparar jurisdicciones",
  description: "Compará hasta cuatro ministerios o secretarías de la Ciudad: cuánto adjudicaron por año y en qué rubros gastan.",
  alternates: { canonical: "/comparar" },
};

const MAX = 4;

export default async function Comparar({ searchParams }: { searchParams: Promise<{ j?: string | string[] }> }) {
  const sp = await searchParams;
  const [opciones, cob] = await Promise.all([opcionesJurisdicciones(), obtenerCobertura()]);
  const validas = new Set(opciones.map((o) => o.nombre));
  const pedidas = (Array.isArray(sp.j) ? sp.j : sp.j ? [sp.j] : []).map((x) => x.trim()).filter((x) => validas.has(x));
  const sel = [...new Set(pedidas)].slice(0, MAX);
  const d = await compararJurisdicciones(sel);

  const anios = estadoAnios(cob.meses).filter((e) => e.estado !== "sin").map((e) => e.anio);
  const series: Serie[] = sel.map((nombre) => ({
    nombre,
    puntos: anios.map((anio) => {
      const f = d.anios.find((x) => x.nombre === nombre && x.anio === anio);
      return { anio, valor: f?.monto ? Number(f.monto) : null };
    }),
  }));
  // rubros que pesan al menos 5 % en alguna de las jurisdicciones elegidas
  const rubros = [...new Set(d.rubros.filter((r) => Number(r.pct ?? 0) >= 5).map((r) => r.rubro))];
  const pct = (nombre: string, rubro: string) => d.rubros.find((r) => r.nombre === nombre && r.rubro === rubro)?.pct ?? null;
  const res = (nombre: string) => d.resumen.find((r) => r.nombre === nombre);

  return (
    <Marco activo="organismos">
      <section className="cabecera">
        <div className="texto">
          <span className="kicker">Organismos · comparar</span>
          <h1 className="titulo">Comparar jurisdicciones</h1>
          <p className="bajada">Elegí hasta {MAX} ministerios o secretarías para ver cuánto adjudicaron por año y en qué rubros gastan.</p>
        </div>
      </section>

      <form action="/comparar" className="box col g14" style={{ padding: 20 }}>
        <div className="grilla-2" style={{ gap: 16 }}>
          {Array.from({ length: MAX }, (_, i) => (
            <label key={i} className="field">
              Jurisdicción {i + 1}
              <select name="j" defaultValue={sel[i] ?? ""}>
                <option value="">—</option>
                {opciones.map((o) => (
                  <option key={o.nombre} value={o.nombre}>
                    {o.nombre} ({entero(o.procesos)})
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="fila">
          <button className="btn" type="submit">
            Comparar
          </button>
          {sel.length ? (
            <Link href="/comparar" style={{ fontSize: 14 }}>
              Limpiar
            </Link>
          ) : null}
        </div>
      </form>

      {sel.length === 0 ? (
        <p className="note m0">
          Elegí al menos una jurisdicción. Por ejemplo:{" "}
          <Link href={`/comparar?j=${encodeURIComponent("Ministerio de Salud")}&j=${encodeURIComponent("Ministerio de Educación")}`}>Salud y Educación</Link>.
        </p>
      ) : (
        <>
          <section className="col g14">
            <h2 className="h2">Resumen</h2>
            <div className="tblwrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Jurisdicción</th>
                    <th className="r">Procesos</th>
                    <th className="r">Adjudicado</th>
                    <th className="r">Oferta única</th>
                    <th className="r">Por excepción</th>
                    <th className="r">Unidades</th>
                  </tr>
                </thead>
                <tbody>
                  {sel.map((n, i) => {
                    const r = res(n);
                    const est = SERIES[i % SERIES.length]!;
                    return (
                      <tr key={n}>
                        <td>
                          <span className="fila" style={{ flexWrap: "nowrap" }}>
                            <svg width="20" height="10" aria-hidden="true">
                              <line x1="0" x2="20" y1="5" y2="5" stroke={est.color} strokeWidth="2.5" strokeDasharray={est.trazo || undefined} />
                            </svg>
                            <Link href={rutaJurisdiccion(n)} className="enlace-fila">
                              {n}
                            </Link>
                          </span>
                        </td>
                        <td className="r num">{entero(r?.procesos ?? 0)}</td>
                        <td className="r num fw6 nowrap">{r?.monto ? monto(r.monto, "ARS") : "—"}</td>
                        <td className="r num">{r?.con_dato ? porcentaje((100 * r.unica) / r.con_dato) : "—"}</td>
                        <td className="r num">{r?.con_proc ? porcentaje((100 * r.excepcion) / r.con_proc) : "—"}</td>
                        <td className="r num">{entero(r?.unidades ?? 0)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="note m0">Toda la base, pesos corrientes. Oferta única: sobre procesos con dato de ofertas. Por excepción: contratación menor y directa sobre procesos con procedimiento identificado.</p>
          </section>

          <section className="col g14">
            <h2 className="h2">Adjudicado por año</h2>
            <LineasAnio series={series} anios={anios} etiqueta={`Monto adjudicado por año, en millones de pesos corrientes: ${sel.join(", ")}`} />
            <p className="note m0">Millones de pesos corrientes. Sin ajustar por inflación: los años recientes se ven más grandes también por la suba de precios. Un año sin adjudicaciones corta la línea.</p>
          </section>

          <section className="col g14">
            <h2 className="h2">En qué gasta cada una</h2>
            {rubros.length === 0 ? (
              <p className="note m0">Sin adjudicaciones con rubro.</p>
            ) : (
              <div className="tblwrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Rubro</th>
                      {sel.map((n) => (
                        <th key={n} className="r" style={{ whiteSpace: "normal", minWidth: 120 }}>
                          {n}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rubros.map((rb) => (
                      <tr key={rb}>
                        <td>{rb === "Sin clasificar" ? rb : <Link href={rutaRubro(rb)}>{rb}</Link>}</td>
                        {sel.map((n) => {
                          const v = pct(n, rb);
                          return (
                            <td key={n} className="r">
                              <div className="col g4" style={{ alignItems: "flex-end" }}>
                                <span className="mono num" style={{ fontSize: 13 }}>
                                  {v === null ? "—" : porcentaje(v)}
                                </span>
                                <div className="bar" style={{ width: 100 }}>
                                  <span style={{ width: `${Math.min(100, Number(v ?? 0))}%` }} />
                                </div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="note m0">Porcentaje del monto adjudicado de cada jurisdicción, toda la base. Se muestran los rubros que pesan 5 % o más en alguna de las elegidas.</p>
          </section>
        </>
      )}
    </Marco>
  );
}
