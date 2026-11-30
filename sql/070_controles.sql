-- =====================================================================
-- Controles de plausibilidad de los datos procesados.
--
-- Cada control es una consulta que, si el dato está bien, no debería devolver nada.
-- Devuelve (clave, detalle): clave = id_norma o código de proceso; detalle = por qué es sospechoso.
-- 'error': el dato está mal casi seguro. 'aviso': puede ser legítimo, hay que mirarlo.
-- Se corren al final de 'actualizar' y 'parsear' (y con el comando 'controles'); el resultado
-- de cada corrida queda en ctl.control_resultado para ver si algo empeoró.
-- Idempotente.
-- =====================================================================

CREATE TABLE IF NOT EXISTS ctl.control (
  codigo       text PRIMARY KEY,
  descripcion  text NOT NULL,
  severidad    text NOT NULL CHECK (severidad IN ('error','aviso')),
  consulta     text NOT NULL,          -- SELECT clave::text, detalle::text
  activo       boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS ctl.control_resultado (
  ejecucion_id bigint NOT NULL REFERENCES ctl.ejecucion(id) ON DELETE CASCADE,
  codigo       text NOT NULL REFERENCES ctl.control(codigo) ON DELETE CASCADE,
  casos        int NOT NULL,
  claves       text[] NOT NULL,        -- todas las claves (para saber cuáles son nuevas)
  muestra      jsonb NOT NULL,         -- hasta 20 casos con detalle
  corrido_en   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ejecucion_id, codigo)
);
CREATE INDEX IF NOT EXISTS control_resultado_codigo_idx ON ctl.control_resultado (codigo, corrido_en DESC);

-- Foto de lo parseado antes de re-parsear, para comparar después (qué cambió con la versión nueva).
CREATE TABLE IF NOT EXISTS ctl.parseo_foto (
  ejecucion_id    bigint NOT NULL REFERENCES ctl.ejecucion(id) ON DELETE CASCADE,
  id_norma        bigint NOT NULL,
  parser_version  text,
  etapa           text,
  codigo_proceso  text,
  monto_total     numeric,
  moneda          text,
  ganadoras       text[],              -- nombre_norm de adjudicadas/preadjudicadas, ordenado
  PRIMARY KEY (ejecucion_id, id_norma)
);

-- Diferencias entre la foto de una ejecución y el estado actual
CREATE OR REPLACE FUNCTION ctl.parseo_diferencias(p_ejecucion bigint)
RETURNS TABLE (id_norma bigint, cambio text, antes text, despues text)
LANGUAGE sql STABLE AS $$
  WITH ahora AS (
    SELECT a.id_norma, a.etapa, a.codigo_proceso, a.monto_total, a.moneda,
           coalesce((SELECT array_agg(DISTINCT f.nombre_norm ORDER BY f.nombre_norm)
                     FROM bo.acto_firma f
                     WHERE f.id_norma = a.id_norma AND f.rol IN ('adjudicada','preadjudicada')), '{}') AS ganadoras
    FROM bo.acto a
    WHERE a.id_norma IN (SELECT id_norma FROM ctl.parseo_foto WHERE ejecucion_id = p_ejecucion)
  ), par AS (
    SELECT f.id_norma, f.etapa e0, n.etapa e1, f.codigo_proceso c0, n.codigo_proceso c1,
           f.monto_total m0, n.monto_total m1, coalesce(f.ganadoras, '{}') g0, n.ganadoras g1
    FROM ctl.parseo_foto f JOIN ahora n USING (id_norma)
    WHERE f.ejecucion_id = p_ejecucion
  )
  SELECT id_norma, 'gano_adjudicataria', NULL, array_to_string(g1, ' | ') FROM par WHERE g0 = '{}' AND g1 <> '{}'
  UNION ALL
  SELECT id_norma, 'perdio_adjudicataria', array_to_string(g0, ' | '), NULL FROM par WHERE g0 <> '{}' AND g1 = '{}'
  UNION ALL
  SELECT id_norma, 'cambio_adjudicataria', array_to_string(g0, ' | '), array_to_string(g1, ' | ')
    FROM par WHERE g0 <> '{}' AND g1 <> '{}' AND g0 <> g1
  UNION ALL
  SELECT id_norma, 'gano_monto', NULL, m1::text FROM par WHERE m0 IS NULL AND m1 IS NOT NULL
  UNION ALL
  SELECT id_norma, 'perdio_monto', m0::text, NULL FROM par WHERE m0 IS NOT NULL AND m1 IS NULL
  UNION ALL
  SELECT id_norma, 'cambio_monto', m0::text, m1::text
    FROM par WHERE m0 IS NOT NULL AND m1 IS NOT NULL AND abs(m1 - m0) > 0.01 * greatest(abs(m0), 1)
  UNION ALL
  SELECT id_norma, 'cambio_etapa', e0, e1 FROM par WHERE e0 IS DISTINCT FROM e1
  UNION ALL
  SELECT id_norma, 'cambio_codigo', c0, c1 FROM par WHERE c0 IS DISTINCT FROM c1
$$;

-- ---------------------------------------------------------------------
-- Catálogo de controles
-- ---------------------------------------------------------------------
INSERT INTO ctl.control (codigo, severidad, descripcion, consulta) VALUES

('adj_nombre_encabezado', 'error',
 'Adjudicataria con nombre de encabezado del acto ("Contratación Menor N°…", "Documento Contractual…", "Exp N°…")',
 $q$SELECT f.id_norma::text, f.nombre_raw FROM bo.acto_firma f
    WHERE f.rol IN ('adjudicada','preadjudicada')
      AND f.nombre_raw ~* '^\s*(contrataci[oó]n|licitaci[oó]n|compra\s+menor|expediente|exp\.?\s|ex-\d|documento\s+contractual|confirmaci[oó]n|proceso\s+n|acto\s+adm|rengl[oó]n|objeto|clase\b|rubro|oc\d{2}\b)'$q$),

('adj_nombre_frase_cortada', 'aviso',
 'Adjudicataria cuyo nombre empieza en minúscula o con un signo: arrastra el final de una frase ("a CAISEN S.R.L.")',
 $q$SELECT f.id_norma::text, f.nombre_raw FROM bo.acto_firma f
    WHERE f.rol IN ('adjudicada','preadjudicada') AND f.nombre_raw ~ '^\s*[a-záéíóúñ()$,;.:–-]'$q$),

('adj_nombre_con_cifras', 'aviso',
 'Adjudicataria cuyo nombre, sin el CUIT, trae montos o números largos, o queda vacío ("Cuit N° 30-…")',
 $q$WITH f AS (
      SELECT f.id_norma, f.nombre_raw,
             btrim(regexp_replace(f.nombre_raw,
               '[-–,]?\s*\(?\s*(c\.?\s?u\.?\s?i\.?\s?t\.?\s*(n\s*[°º]\.?)?\s*:?\s*)?\d{2}\s*-?\s*\d{8}\s*-?\s*\d\s*\)?', '', 'gi')) AS limpio
      FROM bo.acto_firma f WHERE f.rol IN ('adjudicada','preadjudicada'))
    SELECT id_norma::text, nombre_raw FROM f
    WHERE limpio ~ '\$' OR limpio ~ '\d{1,3}(\.\d{3}){2,}' OR limpio ~ '\d{6,}' OR length(limpio) < 3$q$),

('adj_nombre_texto_arrastrado', 'aviso',
 'Adjudicataria con nombre muy largo o con verbos del acto: se coló texto',
 $q$SELECT f.id_norma::text, f.nombre_raw FROM bo.acto_firma f
    WHERE f.rol IN ('adjudicada','preadjudicada')
      AND (length(f.nombre_raw) > 90 OR f.nombre_raw ~* '\m(desestim\w*|adjud[ií]c\w*|oferta|correspondientes?|renglones)\M')$q$),

('adj_es_el_estado', 'error',
 'Adjudicataria que es el propio Gobierno de la Ciudad (CUIT 34-99903208-9 o nombre)',
 $q$SELECT f.id_norma::text, f.nombre_raw || coalesce(' (CUIT ' || f.cuit || ')', '') FROM bo.acto_firma f
    WHERE f.rol IN ('adjudicada','preadjudicada')
      AND (f.cuit = 34999032089 OR f.nombre_raw ~* '^\W*(el\s+)?gobierno\s+de\s+la\s+ciudad|^\W*ministerio\s+de\s')$q$),

('adjudicacion_sin_adjudicataria', 'aviso',
 'Adjudicación (no fracasada) sin ninguna firma adjudicada',
 $q$SELECT a.id_norma::text, coalesce(a.codigo_proceso, '(sin código)') || ' · ' || coalesce(a.jurisdiccion, '?')
    FROM analitica.acto_v a
    WHERE a.etapa = 'adjudicacion' AND a.fracasada IS NOT TRUE
      AND NOT EXISTS (SELECT 1 FROM bo.acto_firma f WHERE f.id_norma = a.id_norma AND f.rol = 'adjudicada')$q$),

('adjudicacion_sin_monto', 'aviso',
 'Adjudicación (no fracasada) sin monto total',
 $q$SELECT a.id_norma::text, coalesce(a.codigo_proceso, '(sin código)') || ' · ' || coalesce(a.jurisdiccion, '?')
    FROM analitica.acto_v a
    WHERE a.etapa = 'adjudicacion' AND a.fracasada IS NOT TRUE AND a.monto_total IS NULL$q$),

('suma_firmas_mayor_al_total', 'error',
 'Lo adjudicado a cada firma suma más que el total del acto (más de 1%)',
 $q$SELECT c.id_norma::text, 'total ' || c.monto_total || ' · suma firmas ' || c.suma_firmas
    FROM analitica.control_montos c WHERE c.suma_firmas > c.monto_total * 1.01$q$),

('monto_extremo', 'aviso',
 'Adjudicación o preadjudicación en pesos con monto menor a $1.000 o mayor a $1 billón',
 $q$SELECT a.id_norma::text, a.etapa || ' $' || a.monto_total FROM bo.acto a
    WHERE a.etapa IN ('adjudicacion','preadjudicacion') AND a.moneda = 'ARS'
      AND (a.monto_total < 1000 OR a.monto_total > 1e12)$q$),

('adjudicado_vs_presupuesto', 'aviso',
 'Adjudicado más de 5 veces o menos de 1/20 del presupuesto oficial del llamado (posible cifra mal leída)',
 $q$SELECT adj.id_norma::text, adj.codigo_proceso || ': adjudicado ' || adj.monto_total || ' · presupuesto ' || lla.monto_total
    FROM bo.acto adj
    JOIN LATERAL (SELECT l.monto_total FROM bo.acto l
                  WHERE l.codigo_proceso = adj.codigo_proceso AND l.etapa = 'llamado'
                    AND l.monto_origen = 'presupuesto_oficial' AND l.moneda = 'ARS' AND l.monto_total > 0
                  ORDER BY l.id_norma DESC LIMIT 1) lla ON true
    WHERE adj.etapa = 'adjudicacion' AND adj.moneda = 'ARS' AND adj.monto_total > 0
      AND (adj.monto_total / lla.monto_total > 5 OR adj.monto_total / lla.monto_total < 0.05)$q$),

('codigo_anio_futuro', 'error',
 'El año del código de proceso es posterior a la fecha de publicación',
 $q$SELECT a.id_norma::text, a.codigo_proceso || ' publicado ' || a.fecha_publicacion
    FROM analitica.acto_v a WHERE a.anio_proc > extract(year FROM a.fecha_publicacion)$q$),

('adjudicacion_antes_del_llamado', 'aviso',
 'Proceso con adjudicación publicada antes que el llamado',
 $q$SELECT p.codigo_proceso, 'llamado ' || p.fecha_llamado || ' · adjudicación ' || p.fecha_adjudicacion
    FROM analitica.proceso p WHERE p.fecha_adjudicacion < p.fecha_llamado$q$),

('uoa_jurisdiccion_atipica', 'aviso',
 'Acto asignado a una jurisdicción que casi nunca usa esa unidad de compra ese año (<2% de sus actos)',
 $q$WITH x AS (
      SELECT a.id_norma, a.uoa, extract(year FROM a.fecha_publicacion)::int AS anio, a.jurisdiccion,
             count(*) OVER (PARTITION BY a.uoa, extract(year FROM a.fecha_publicacion), a.jurisdiccion) AS n_j,
             count(*) OVER (PARTITION BY a.uoa, extract(year FROM a.fecha_publicacion)) AS n_uoa
      FROM analitica.acto_v a WHERE a.uoa IS NOT NULL AND a.jurisdiccion IS NOT NULL)
    SELECT id_norma::text, 'UOA ' || uoa || ' (' || anio || '): ' || jurisdiccion || ' ' || n_j || ' de ' || n_uoa
    FROM x WHERE n_uoa >= 50 AND n_j::numeric / n_uoa < 0.02$q$)

ON CONFLICT (codigo) DO UPDATE
  SET descripcion = EXCLUDED.descripcion, severidad = EXCLUDED.severidad, consulta = EXCLUDED.consulta;

-- Vista para la app: último resultado de cada control y la variación contra la corrida anterior
CREATE OR REPLACE VIEW analitica.calidad_controles AS
WITH r AS (
  SELECT cr.*, row_number() OVER (PARTITION BY cr.codigo ORDER BY cr.corrido_en DESC) AS k
  FROM ctl.control_resultado cr
)
SELECT c.codigo, c.severidad, c.descripcion,
       ult.casos, ant.casos AS casos_anterior,
       ult.casos - ant.casos AS variacion,
       CASE WHEN ant.codigo IS NOT NULL
            THEN (SELECT count(*) FROM unnest(ult.claves) x WHERE NOT x = ANY (ant.claves)) END AS nuevos,
       ult.corrido_en, ult.muestra
FROM ctl.control c
LEFT JOIN r ult ON ult.codigo = c.codigo AND ult.k = 1
LEFT JOIN r ant ON ant.codigo = c.codigo AND ant.k = 2
WHERE c.activo;
