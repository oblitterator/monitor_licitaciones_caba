import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Marco from "@/components/Marco";
import { BarrasAnio, Kpi, LeyendaBarras, Ruta, type Barra } from "@/components/ui";
import { TablaBarras } from "@/components/graficos";
import { obtenerCobertura, obtenerJurisdiccion, SIN_CAT } from "@/lib/datos";
import { estadoAnios } from "@/lib/cobertura";
import { nombreOrganismo } from "@/lib/catalogo";
import { cuit, entero, monto, porcentaje } from "@/lib/formato";
import { NOMBRE_SITIO, rutaJurisdiccion, rutaOrganismo, rutaProveedor, rutaRubro } from "@/lib/sitio";

type P = { params: Promise<{ nombre: string }>; searchParams: Promise<{ anio?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const nombre = decodeURIComponent((await params).nombre);
  const d = await obtenerJurisdiccion(nombre, null);
  if (!d) return { title: "Jurisdicción no encontrada", robots: { index: false } };
  const desc = `${nombre}: ${entero(d.resumen.procesos)} procesos de compra en ${entero(d.resumen.unidades)} unidades${d.resumen.monto ? `, ${monto(d.resumen.monto, "ARS")} adjudicados` : ""}. Qué compra y a quién.`;
  return {
    title: nombre,
    description: desc,
    alternates: { canonical: rutaJurisdiccion(nombre) },
    openGraph: { title: `${nombre} · compras`, description: desc, url: rutaJurisdiccion(nombre), siteName: NOMBRE_SITIO },
  };
}

export default async function Jurisdiccion({ params, searchParams }: P) {
  const nombre = decodeURIComponent((await params).nombre);
  const anioQ = Number.parseInt((await searchParams).anio ?? "", 10);
  const [d, cob] = await Promise.all([obtenerJurisdiccion(nombre, Number.isFinite(anioQ) ? anioQ : null), obtenerCobertura()]);
  if (!d) notFound();
  const porAnio = new Map(d.anios.map((a) => [a.anio, a]));
  const estados = estadoAnios(cob.meses);
  const barras: Barra[] = estados.map((e) => ({
    anio: e.anio,
    estado: e.estado,
    valor: porAnio.get(e.anio)?.monto ? Number(porAnio.get(e.anio)!.monto) : e.estado === "sin" ? null : 0,
  }));
  const estadoAnio = estados.find((e) => e.anio === d.anio);
  const anioTxt = d.anio ? `${d.anio}${estadoAnio?.estado === "parcial" ? " (parcial)" : ""}` : "todo el período";
  const r = d.resumen;

  return (
    <Marco activo="organismos">
      <Ruta items={[{ href: "/organismos", label: "Organismos" }, { label: nombre }]} />

      <header className="cabecera">
        <div className="texto" style={{ flexBasis: 560 }}>
          <span className="kicker">Jurisdicción{r.poder ? ` · Poder ${r.poder}` : ""}</span>
          <h1 className="titulo">{nombre}</h1>
          <p className="m0" style={{ fontSize: 16, lineHeight: 1.5, color: "var(--ink2)" }}>
            Suma de las {entero(r.unidades)} unidades de compra que publicaron en el Boletín bajo esta jurisdicción.
          </p>
        </div>
        <div className="fila" style={{ alignItems: "flex-end" }}>
          {d.anios.length > 1 ? (
            <form className="fila" action={rutaJurisdiccion(nombre)} style={{ alignItems: "flex-end" }}>
              <label className="field">
                Año
                <select name="anio" defaultValue={String(d.anio ?? "")} style={{ width: "auto" }}>
                  <option value="">Todo el período</option>
                  {d.anios
                    .slice()
                    .reverse()
                    .map((a) => (
                      <option key={a.anio} value={a.anio}>
                        {a.anio}
                        {estados.find((e) => e.anio === a.anio)?.estado === "parcial" ? " (parcial)" : ""}
                      </option>
                    ))}
                </select>
              </label>
              <button className="btn sec" type="submit">
                Ver
              </button>
            </form>
          ) : null}
          <Link className="btn sec" href={`/comparar?j=${encodeURIComponent(nombre)}`}>
            Comparar
          </Link>
          <a className="btn" href={`/procesos/exportar?jur=${encodeURIComponent(nombre)}`} download>
            Exportar CSV
          </a>
        </div>
      </header>

      <section aria-label="Resumen" className="kpis chicos">
        <Kpi l="Procesos" v={entero(r.procesos)} n="con algún acto publicado, toda la base" />
        <Kpi l="Adjudicado" v={r.monto ? monto(r.monto, "ARS") : "—"} n="pesos corrientes, toda la base" />
        <Kpi l="Unidades de compra" v={entero(r.unidades)} n="hospitales, direcciones y agencias" />
        <Kpi
          l="Con oferta única"
          v={r.con_dato ? porcentaje((100 * r.unica) / r.con_dato) : "—"}
          n={r.con_dato ? `${entero(r.unica)} de ${entero(r.con_dato)} con dato de ofertas` : "el texto no informa ofertas"}
          vacio={!r.con_dato}
        />
      </section>

      <section className="col g16">
        <h2 className="h2">Gasto adjudicado por año</h2>
        {d.anios.length === 0 ? (
          <p className="note m0">Esta jurisdicción no tiene adjudicaciones con fecha en la base.</p>
        ) : (
          <>
            <BarrasAnio barras={barras} etiqueta={`Gasto adjudicado por ${nombre} por año, en millones de pesos corrientes`} alto={190} />
            <LeyendaBarras />
            <p className="note m0">Millones de pesos corrientes. Los años rayados tienen datos parciales o no están cargados.</p>
          </>
        )}
      </section>

      <section className="grilla-2">
        <div className="col g14" style={{ minWidth: 0 }}>
          <h2 className="h2">En qué gasta · {anioTxt}</h2>
          {d.rubros.length === 0 ? (
            <p className="note m0">Sin adjudicaciones en el período.</p>
          ) : (
            <TablaBarras
              titulo="Rubro"
              filas={d.rubros.map((f) => ({
                clave: f.nombre,
                etiqueta:
                  f.nombre === SIN_CAT ? (
                    <span>{f.nombre}</span>
                  ) : (
                    <Link href={rutaRubro(f.nombre)} className="enlace-fila">
                      {f.nombre}
                    </Link>
                  ),
                detalle: `${entero(f.procesos)} ${f.procesos === 1 ? "proceso" : "procesos"}`,
                monto: f.monto,
                pct: f.pct,
              }))}
            />
          )}
          <p className="note m0">
            Rubro asignado por reglas sobre el objeto del acto. <Link href="/metodologia">Cómo se clasifica</Link>
          </p>
        </div>
        <div className="col g14" style={{ minWidth: 0 }}>
          <h2 className="h2">Principales proveedores · {anioTxt}</h2>
          {d.proveedores.length === 0 ? (
            <p className="note m0">Sin adjudicaciones con monto asignable a firmas con CUIT.</p>
          ) : (
            <TablaBarras
              titulo="Proveedor"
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
      </section>

      <section className="col g14">
        <h2 className="h2">Unidades de compra · {anioTxt}</h2>
        <TablaBarras
          titulo="Unidad"
          filas={d.unidades.map((u) => ({
            clave: u.id,
            etiqueta: (
              <Link href={rutaOrganismo(u.id)} className="enlace-fila">
                {nombreOrganismo(u.nombre, u.id)}
              </Link>
            ),
            detalle: `${entero(u.procesos)} ${u.procesos === 1 ? "proceso" : "procesos"} en toda la base`,
            monto: u.monto,
            pct: u.pct,
          }))}
        />
        {d.unidades.length >= 25 ? <p className="note m0">Se muestran las 25 unidades con más monto.</p> : null}
      </section>
    </Marco>
  );
}
