import type { Metadata } from "next";
import Link from "next/link";
import Marco from "@/components/Marco";
import { listarJurisdicciones, listarOrganismos } from "@/lib/datos";
import type { Params } from "@/lib/busqueda";
import { entero, fecha, monto } from "@/lib/formato";
import { rutaJurisdiccion, rutaOrganismo } from "@/lib/sitio";
import { TablaBarras } from "@/components/graficos";

export const metadata: Metadata = {
  title: "Organismos",
  description: "Los ministerios y secretarías de la Ciudad de Buenos Aires y sus unidades de compra: procesos, montos adjudicados y concentración.",
  alternates: { canonical: "/organismos" },
};

const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

function Vista({ ver }: { ver: "jurisdicciones" | "unidades" }) {
  return (
    <div className="seg" role="group" aria-label="Agrupar por">
      <Link href="/organismos" className={ver === "jurisdicciones" ? "on" : ""} aria-current={ver === "jurisdicciones" ? "true" : undefined}>
        Ministerios y secretarías
      </Link>
      <Link href="/organismos?ver=unidades" className={ver === "unidades" ? "on" : ""} aria-current={ver === "unidades" ? "true" : undefined}>
        Unidades de compra
      </Link>
    </div>
  );
}

async function Jurisdicciones({ q, orden }: { q: string; orden: string }) {
  const filas = await listarJurisdicciones(q, orden);
  const href = (o: string) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (o !== "monto") u.set("orden", o);
    const s = u.toString();
    return s ? `/organismos?${s}` : "/organismos";
  };
  return (
    <Marco activo="organismos">
      <section className="cabecera">
        <div className="texto">
          <span className="kicker">Organismos · ministerios y secretarías</span>
          <h1 className="titulo">Quién compra en la Ciudad</h1>
          <p className="bajada">
            Cada ministerio o secretaría compra a través de varias unidades (hospitales, direcciones generales, agencias). Acá las sumamos por jurisdicción; la jurisdicción sale de la estructura orgánica publicada en el Boletín para cada unidad.
          </p>
        </div>
        <div className="fila" style={{ alignItems: "flex-end" }}>
          <Link className="btn sec" href="/comparar">
            Comparar jurisdicciones
          </Link>
        </div>
      </section>

      <section className="col g16">
        <Vista ver="jurisdicciones" />
        <form role="search" action="/organismos" className="busq-grande">
          <label htmlFor="qj" className="sr">
            Buscar
          </label>
          <input id="qj" name="q" type="search" defaultValue={q} placeholder="Ministerio, secretaría o unidad (ej. salud, hospital)" />
          {orden !== "monto" ? <input type="hidden" name="orden" value={orden} /> : null}
          <button className="btn" type="submit">
            Buscar
          </button>
        </form>
        <div className="res-cab">
          <span className="serif num" style={{ fontSize: 24, fontWeight: 600 }}>
            {entero(filas.length)} {filas.length === 1 ? "jurisdicción" : "jurisdicciones"}
          </span>
          <div className="fila">
            <span className="note">Ordenar</span>
            <div className="seg" role="group" aria-label="Ordenar por">
              {[
                ["monto", "Monto"],
                ["procesos", "Procesos"],
                ["nombre", "Nombre"],
              ].map(([id, l]) => (
                <Link key={id} href={href(id!)} className={orden === id ? "on" : ""} aria-current={orden === id ? "true" : undefined}>
                  {l}
                </Link>
              ))}
            </div>
          </div>
        </div>
        {filas.length === 0 ? (
          <div className="box estado">
            <span className="kicker">Sin resultados</span>
            <h2 className="h3">No encontramos jurisdicciones para “{q}”</h2>
            <p className="p14">
              Probá con una palabra del nombre o mirá las <Link href="/organismos?ver=unidades">unidades de compra</Link>.
            </p>
          </div>
        ) : (
          <TablaBarras
            titulo="Jurisdicción"
            filas={filas.map((f) => ({
              clave: f.nombre,
              etiqueta: (
                <Link href={rutaJurisdiccion(f.nombre)} className="enlace-fila">
                  {f.nombre}
                </Link>
              ),
              detalle: `${entero(f.procesos)} ${f.procesos === 1 ? "proceso" : "procesos"} · ${entero(f.unidades)} ${f.unidades === 1 ? "unidad de compra" : "unidades de compra"}${f.ultima ? ` · última publicación ${fecha(f.ultima)}` : ""}`,
              monto: f.monto,
              pct: f.pct,
            }))}
          />
        )}
        <p className="note m0">
          Adjudicado: monto de la última adjudicación de cada proceso, en pesos corrientes, toda la base. Excluye montos improbables. Los nombres de los ministerios cambian entre gestiones: cada uno figura con el nombre que tenía cuando publicó.
        </p>
      </section>
    </Marco>
  );
}

export default async function Organismos({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const q = uno(sp.q).trim().slice(0, 120);
  const orden = ["monto", "procesos", "nombre"].includes(uno(sp.orden)) ? uno(sp.orden) : "monto";
  if (uno(sp.ver) !== "unidades") return <Jurisdicciones q={q} orden={orden} />;
  const filas = await listarOrganismos(q, orden);
  const total = filas.reduce((a, f) => a + Number(f.monto ?? 0), 0);
  const href = (o: string) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (o !== "monto") u.set("orden", o);
    u.set("ver", "unidades");
    return `/organismos?${u.toString()}`;
  };
  return (
    <Marco activo="organismos">
      <section className="cabecera">
        <div className="texto">
          <span className="kicker">Organismos · unidades de compra</span>
          <h1 className="titulo">Quién compra en la Ciudad</h1>
          <p className="bajada">
            Cada unidad operativa de adquisiciones (UOA) publica sus llamados y adjudicaciones con su propio número. Un hospital o una dirección general puede ser su propia unidad de compras. Para verlas sumadas por ministerio, usá la vista de ministerios y secretarías.
          </p>
        </div>
      </section>

      <section className="col g16">
        <Vista ver="unidades" />
        <form role="search" action="/organismos" className="busq-grande">
          <input type="hidden" name="ver" value="unidades" />
          <label htmlFor="qo" className="sr">
            Buscar organismos
          </label>
          <input id="qo" name="q" type="search" defaultValue={q} placeholder="Nombre o número de UOA (ej. hospital, 401)" />
          {orden !== "monto" ? <input type="hidden" name="orden" value={orden} /> : null}
          <button className="btn" type="submit">
            Buscar
          </button>
        </form>
        <div className="res-cab">
          <span className="serif num" style={{ fontSize: 24, fontWeight: 600 }}>
            {entero(filas.length)} {filas.length === 1 ? "organismo" : "organismos"}
          </span>
          <div className="fila">
            <span className="note">Ordenar</span>
            <div className="seg" role="group" aria-label="Ordenar por">
              {[
                ["monto", "Monto"],
                ["procesos", "Procesos"],
                ["nombre", "Nombre"],
              ].map(([id, l]) => (
                <Link key={id} href={href(id!)} className={orden === id ? "on" : ""} aria-current={orden === id ? "true" : undefined}>
                  {l}
                </Link>
              ))}
            </div>
          </div>
        </div>
        {filas.length === 0 ? (
          <div className="box estado">
            <span className="kicker">Sin resultados</span>
            <h2 className="h3">No encontramos organismos para “{q}”</h2>
            <p className="p14">Probá con una palabra del nombre (por ejemplo “hospital” o “educación”) o con el número de la unidad de compras.</p>
          </div>
        ) : (
          <div className="tblwrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Organismo</th>
                  <th>UOA</th>
                  <th className="r">Procesos</th>
                  <th className="r">Adjudicado (ARS)</th>
                  <th style={{ width: "22%" }}>Participación</th>
                  <th>Última publicación</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((o) => {
                  const pct = total ? (100 * Number(o.monto ?? 0)) / total : 0;
                  const sinNombre = !o.nombre || /no se encontr/i.test(o.nombre);
                  return (
                    <tr key={o.id}>
                      <td style={{ minWidth: 240 }}>
                        <Link href={rutaOrganismo(o.id)} className="enlace-fila">
                          {sinNombre ? `Unidad ${o.id} (sin descripción en el Boletín)` : o.nombre}
                        </Link>
                        {o.nombres > 1 ? (
                          <div className="note" style={{ fontSize: 12 }}>
                            publicó con {entero(o.nombres)} nombres distintos
                          </div>
                        ) : null}
                      </td>
                      <td className="mono" style={{ fontSize: 13 }}>
                        {/^\d+$/.test(o.id) ? o.id : "—"}
                      </td>
                      <td className="r num">{entero(o.procesos)}</td>
                      <td className="r num fw6 nowrap">{o.monto ? monto(o.monto, "ARS") : <span className="note">—</span>}</td>
                      <td>
                        <div className="fila" style={{ flexWrap: "nowrap" }}>
                          <div className="bar" style={{ flex: 1 }}>
                            <span style={{ width: `${pct}%` }} />
                          </div>
                          <span className="mono num" style={{ fontSize: 12, width: 48, textAlign: "right" }}>
                            {pct.toFixed(1).replace(".", ",")} %
                          </span>
                        </div>
                      </td>
                      <td className="mono num nowrap" style={{ fontSize: 13 }}>
                        {fecha(o.ultima)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="note m0">Adjudicado: monto de la última adjudicación de cada proceso, en pesos corrientes. Excluye montos improbables (posibles errores de lectura).</p>
      </section>
    </Marco>
  );
}
