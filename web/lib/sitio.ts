export const NOMBRE_SITIO = "Monitor de Licitaciones CABA";

/** URL pública del sitio (canonical, sitemap, Open Graph). */
export function urlSitio(): string {
  const u = process.env.SITE_URL || "http://localhost:3000";
  return u.replace(/\/+$/, "");
}

/** Codifica un código de proceso para la ruta /procesos/[...codigo] (los SIGAF llevan "/"). */
// Acepta null: algunas señales (domicilio compartido) salen de actos sin código de proceso;
// en ese caso se manda al buscador en vez de romper la página.
export function rutaProceso(codigo: string | null | undefined): string {
  if (!codigo) return "/procesos";
  return "/procesos/" + codigo.split("/").map(encodeURIComponent).join("/");
}

export function rutaOrganismo(id: string): string {
  return "/organismos/" + encodeURIComponent(id);
}

export function rutaProveedor(cuit: string | number): string {
  return "/proveedores/" + String(cuit);
}

export function rutaJurisdiccion(nombre: string): string {
  return "/jurisdicciones/" + encodeURIComponent(nombre);
}

export function rutaRubro(categoria: string, subcategoria?: string | null): string {
  return "/que-se-compra/" + encodeURIComponent(categoria) + (subcategoria ? `?sub=${encodeURIComponent(subcategoria)}` : "");
}
