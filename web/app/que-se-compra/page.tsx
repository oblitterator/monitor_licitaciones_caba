import type { Metadata } from "next";
import Link from "next/link";
import Marco from "@/components/Marco";
import { TablaBarras } from "@/components/graficos";
import { listarRubros, obtenerCobertura, SIN_CAT } from "@/lib/datos";
import { estadoAnios } from "@/lib/cobertura";
import { entero, monto } from "@/lib/formato";
import { rutaRubro } from "@/lib/sitio";
import { periodoRubros } from "@/lib/periodo";

export const metadata: Metadata = {
  title: "Qué se compra",
  description: "En qué gasta la Ciudad de Buenos Aires: montos adjudicados por rubro (salud, obras, informática, alimentación y más), con sus proveedores principales.",
  alternates: { canonical: "/que-se-compra" },
};

export default async function QueSeCompra({ searchParams }: { searchParams: Promise<{ anio?: string }> }) {
  const cob = await obtenerCobertura();
  const per = periodoRubros((await searchParams).anio, cob.primera, cob.ultima);
  const filas = await listarRubros(per.desde, per.hasta);
  const estados = estadoAnios(cob.meses);
  const total = filas.reduce((a, f) => a + Number(f.monto ?? 0), 0);
  const sinCat = filas.find((f) => f.nombre === SIN_CAT);
  const anioTxt = per.anio ? `${per.anio}${estados.find((e) => e.anio === per.anio)?.estado === "parcial" ? " (parcial)" : ""}` : "toda la base";

  return (
    <Marco activo="rubros">
      <section className="cabecera">
        <div className="texto">
          <span className="kicker">Qué se compra</span>
          <h1 className="titulo">En qué gasta la Ciudad</h1>
          <p className="bajada">
            Cada contratación se clasifica en un rubro según lo que dice su objeto (y, si no alcanza, el rubro comercial que declara el acto). Salud se abre además en subcategorías: medicamentos, reactivos, prótesis, equipamiento y otras.
          </p>
        </div>
        <form className="fila" action="/que-se-compra" style={{ alignItems: "flex-end" }}>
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
      </section>

      <section className="col g16">
        <div className="res-cab">
          <span className="serif num" style={{ fontSize: 24, fontWeight: 600 }}>
            {monto(total, "ARS")} adjudicados · {anioTxt}
          </span>
        </div>
        {filas.length === 0 ? (
          <p className="note m0">Sin adjudicaciones en el período.</p>
        ) : (
          <TablaBarras
            titulo="Rubro"
            numerada
            filas={filas.map((f) => ({
              clave: f.nombre,
              etiqueta:
                f.nombre === SIN_CAT ? (
                  <span className="fw6">{f.nombre}</span>
                ) : (
                  <Link href={rutaRubro(f.nombre) + (per.anio ? `?anio=${per.anio}` : "")} className="enlace-fila">
                    {f.nombre}
                  </Link>
                ),
              detalle: `${entero(f.procesos)} ${f.procesos === 1 ? "proceso adjudicado" : "procesos adjudicados"}${f.subcategorias ? ` · ${entero(f.subcategorias)} subcategorías` : ""}`,
              monto: f.monto,
              pct: f.pct,
            }))}
          />
        )}
        <p className="note m0">
          Monto de la última adjudicación de cada proceso adjudicado en el período, en pesos corrientes. Excluye montos improbables.
          {sinCat ? ` “${SIN_CAT}” son ${entero(sinCat.procesos)} procesos cuyo objeto no encaja en ninguna regla; las reglas se van ampliando.` : ""}{" "}
          <Link href="/metodologia">Metodología</Link>
        </p>
      </section>
    </Marco>
  );
}
