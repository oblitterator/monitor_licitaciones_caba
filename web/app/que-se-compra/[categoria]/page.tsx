import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Marco from "@/components/Marco";
import { BarrasAnio, Kpi, LeyendaBarras, Monto, Ruta, type Barra } from "@/components/ui";
import { TablaBarras } from "@/components/graficos";
import { obtenerCobertura, obtenerRubro } from "@/lib/datos";
import { estadoAnios } from "@/lib/cobertura";
import { periodoRubros } from "@/lib/periodo";
import { cuit, entero, fecha, monto, porcentaje, recortar, suavizarMayusculas } from "@/lib/formato";
import { NOMBRE_SITIO, rutaJurisdiccion, rutaProceso, rutaProveedor, rutaRubro } from "@/lib/sitio";

type SP = { anio?: string; sub?: string };
type P = { params: Promise<{ categoria: string }>; searchParams: Promise<SP> };

export async function generateMetadata({ params, searchParams }: P): Promise<Metadata> {
  const cat = decodeURIComponent((await params).categoria);
  const sub = (await searchParams).sub ?? null;
  const titulo = sub ? `${sub} (${cat})` : cat;
  const desc = `Compras de la Ciudad de Buenos Aires en ${titulo}: montos adjudicados por año, subcategorías, proveedores principales y jurisdicciones que más compran.`;
  return {
    title: `${titulo} · Qué se compra`,
    description: desc,
    alternates: { canonical: rutaRubro(cat, sub) },
    openGraph: { title: `${titulo} · Qué se compra`, description: desc, url: rutaRubro(cat, sub), siteName: NOMBRE_SITIO },
  };
}

export default async function Rubro({ params, searchParams }: P) {
  const cat = decodeURIComponent((await params).categoria);
  const sp = await searchParams;
  const sub = sp.sub?.trim().slice(0, 200) || null;
  const cob = await obtenerCobertura();
  const per = periodoRubros(sp.anio, cob.primera, cob.ultima);
  const d = await obtenerRubro(cat, sub, per.desde, per.hasta);
  if (!d.anios.length && !d.resumen?.procesos) notFound();

  const estados = estadoAnios(cob.meses);
  const porAnio = new Map(d.anios.map((a) => [a.anio, a]));
  const barras: Barra[] = estados.map((e) => ({
    anio: e.anio,
    estado: e.estado,
    valor: porAnio.get(e.anio)?.monto ? Number(porAnio.get(e.anio)!.monto) : e.estado === "sin" ? null : 0,
  }));
  const anioTxt = per.anio ? `${per.anio}${estados.find((e) => e.anio === per.anio)?.estado === "parcial" ? " (parcial)" : ""}` : "toda la base";
  const titulo = sub ?? cat;
  const r = d.resumen;
  const conSub = d.subcategorias.filter((s) => s.nombre !== "Sin subcategoría");
  const qAnio = per.anio ? `anio=${per.anio}` : "";
  const hrefSub = (s: string | null) => {
    const u = new URLSearchParams();
    if (s) u.set("sub", s);
    if (per.anio) u.set("anio", String(per.anio));
    const q = u.toString();
    return "/que-se-compra/" + encodeURIComponent(cat) + (q ? `?${q}` : "");
  };
  const buscar = new URLSearchParams({ cat, ...(sub ? { sub } : {}), etapa: "adjudicacion" });

  return (
    <Marco activo="rubros">
      <Ruta
        items={[
          { href: "/que-se-compra" + (qAnio ? `?${qAnio}` : ""), label: "Qué se compra" },
          ...(sub ? [{ href: hrefSub(null), label: cat }, { label: sub }] : [{ label: cat }]),
        ]}
      />

      <header className="cabecera">
        <div className="texto" style={{ flexBasis: 560 }}>
          <span className="kicker">Rubro{sub ? ` · ${cat}` : ""}</span>
          <h1 className="titulo">{titulo}</h1>
        </div>
        <div className="fila" style={{ alignItems: "flex-end" }}>
          <form className="fila" action="" style={{ alignItems: "flex-end" }}>
            {sub ? <input type="hidden" name="sub" value={sub} /> : null}
            <label className="field">
              Período
              <select name="anio" defaultValue={String(per.anio ?? "")} style={{ width: "auto" }}>
                <option value="">Toda la base</option>
                {estados
                  .filter((e) => e.estado !== "sin")
                  .reverse()
                  .map((e) => (
                    <option key={e.anio} value={e.anio}>
                      {e.anio}
                      {e.estado === "parcial" ? " (parcial)" : ""}
                    </option>
                  ))}
              </select>
            </label>
            <button className="btn sec" type="submit">
              Ver
            </button>
          </form>
          <Link className="btn" href={`/procesos?${buscar.toString()}`}>
            Ver adjudicaciones
          </Link>
        </div>
      </header>

      <section aria-label="Resumen" className="kpis chicos">
        <Kpi l={`Procesos adjudicados · ${anioTxt}`} v={entero(r?.procesos ?? 0)} n="con fecha de adjudicación en el período" />
        <Kpi l="Adjudicado" v={r?.monto ? monto(r.monto, "ARS") : "—"} n="pesos corrientes" />
        <Kpi l="Proveedores" v={entero(r?.proveedores ?? 0)} n="con CUIT identificado" />
        <Kpi
          l="Con oferta única"
          v={r?.con_dato ? porcentaje((100 * r.unica) / r.con_dato) : "—"}
          n={r?.con_dato ? `${entero(r.unica)} de ${entero(r.con_dato)} con dato de ofertas` : "el texto no informa ofertas"}
          vacio={!r?.con_dato}
        />
      </section>

      <section className="col g16">
        <h2 className="h2">Adjudicado por año</h2>
        <BarrasAnio barras={barras} etiqueta={`Monto adjudicado en ${titulo} por año, en millones de pesos corrientes`} alto={190} />
        <LeyendaBarras />
        <p className="note m0">Millones de pesos corrientes, toda la base. Los años rayados tienen datos parciales o no están cargados.</p>
      </section>

      {conSub.length && !sub ? (
        <section className="col g14">
          <h2 className="h2">Subcategorías · {anioTxt}</h2>
          <TablaBarras
            titulo="Subcategoría"
            filas={d.subcategorias.map((s) => ({
              clave: s.nombre,
              etiqueta:
                s.nombre === "Sin subcategoría" ? (
                  <span>{s.nombre}</span>
                ) : (
                  <Link href={hrefSub(s.nombre)} className="enlace-fila">
                    {s.nombre}
                  </Link>
                ),
              detalle: `${entero(s.procesos)} ${s.procesos === 1 ? "proceso" : "procesos"}`,
              monto: s.monto,
              pct: s.pct,
            }))}
          />
        </section>
      ) : null}

      <section className="grilla-2">
        <div className="col g14" style={{ minWidth: 0 }}>
          <h2 className="h2">Proveedores principales · {anioTxt}</h2>
          {d.proveedores.length === 0 ? (
            <p className="note m0">Sin adjudicaciones con monto asignable a firmas con CUIT.</p>
          ) : (
            <TablaBarras
              titulo="Proveedor"
              numerada
              filas={d.proveedores.map((p) => ({
                clave: p.cuit,
                etiqueta: (
                  <Link href={rutaProveedor(p.cuit)} className="enlace-fila">
                    {p.nombre ?? cuit(p.cuit)}
                  </Link>
                ),
                detalle: (
                  <span className="mono">
                    {cuit(p.cuit)} · {entero(p.n)} {p.n === 1 ? "proceso" : "procesos"}
                  </span>
                ),
                monto: p.monto,
                pct: p.pct,
              }))}
            />
          )}
        </div>
        <div className="col g14" style={{ minWidth: 0 }}>
          <h2 className="h2">Quién lo compra · {anioTxt}</h2>
          {d.jurisdicciones.length === 0 ? (
            <p className="note m0">Sin adjudicaciones en el período.</p>
          ) : (
            <TablaBarras
              titulo="Jurisdicción"
              filas={d.jurisdicciones.map((j) => ({
                clave: j.id,
                etiqueta: (
                  <Link href={rutaJurisdiccion(j.id)} className="enlace-fila">
                    {j.nombre}
                  </Link>
                ),
                detalle: `${entero(j.procesos)} ${j.procesos === 1 ? "proceso" : "procesos"}`,
                monto: j.monto,
                pct: j.pct,
              }))}
            />
          )}
        </div>
      </section>

      <section className="col g14">
        <h2 className="h2">Adjudicaciones más grandes · {anioTxt}</h2>
        {d.recientes.length === 0 ? (
          <p className="note m0">Sin adjudicaciones en el período.</p>
        ) : (
          <div className="tblwrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Proceso</th>
                  <th>Adjudicación</th>
                  <th className="r">Monto</th>
                </tr>
              </thead>
              <tbody>
                {d.recientes.map((p) => (
                  <tr key={p.codigo_proceso}>
                    <td>
                      <Link href={rutaProceso(p.codigo_proceso)} className="enlace-fila">
                        {recortar(suavizarMayusculas(p.objeto), 90) || p.codigo_proceso}
                      </Link>
                      <div className="note" style={{ fontSize: 12 }}>
                        <span className="codigo">{p.codigo_proceso}</span> · {p.organismo}
                        {p.subcategoria && !sub ? ` · ${p.subcategoria}` : ""}
                      </div>
                    </td>
                    <td className="mono num nowrap" style={{ fontSize: 13 }}>
                      {fecha(p.fecha)}
                    </td>
                    <td className="r num fw6 nowrap">{p.monto ? <Monto valor={p.monto} moneda={p.moneda} /> : <span className="note">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="note m0">
          <Link href={`/procesos?${buscar.toString()}`}>Ver todas las adjudicaciones de este rubro en el buscador →</Link>
        </p>
      </section>
    </Marco>
  );
}
