BEGIN;

ALTER TABLE public.frente_trabajo ADD COLUMN empresa_id text REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE public.convoy ADD COLUMN empresa_id text REFERENCES public.empresa(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX frente_trabajo_empresa_id_idx ON public.frente_trabajo(empresa_id);
DROP INDEX public.convoy_codigo_key;
CREATE UNIQUE INDEX convoy_empresa_id_codigo_key ON public.convoy(empresa_id, codigo);

-- Registros con personal de una única empresa conservan a ese titular.
WITH titulares AS (
    SELECT m.frente_trabajo_id AS id, min(t.empresa_id) AS empresa_id
    FROM public.frente_trabajo_miembro m JOIN public.trabajador t ON t.id = m.trabajador_id
    GROUP BY m.frente_trabajo_id HAVING count(DISTINCT t.empresa_id) = 1
)
UPDATE public.frente_trabajo f SET empresa_id = t.empresa_id FROM titulares t WHERE f.id = t.id;

WITH titulares AS (
    SELECT m.convoy_id AS id, min(t.empresa_id) AS empresa_id
    FROM public.convoy_miembro m JOIN public.trabajador t ON t.id = m.trabajador_id
    GROUP BY m.convoy_id HAVING count(DISTINCT t.empresa_id) = 1
)
UPDATE public.convoy c SET empresa_id = t.empresa_id FROM titulares t WHERE c.id = t.id;

-- Los registros sin personal se atribuyen solo cuando la minera tiene un contratista activo.
WITH disponibles AS (
    SELECT minera_id, min(empresa_id) AS empresa_id FROM public.empresa_minera
    WHERE activo GROUP BY minera_id HAVING count(*) = 1
)
UPDATE public.frente_trabajo f SET empresa_id = d.empresa_id FROM disponibles d
WHERE f.minera_id = d.minera_id AND f.empresa_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.frente_trabajo_miembro m WHERE m.frente_trabajo_id = f.id);

WITH disponibles AS (
    SELECT minera_id, min(empresa_id) AS empresa_id FROM public.empresa_minera
    WHERE activo GROUP BY minera_id HAVING count(*) = 1
)
UPDATE public.convoy c SET empresa_id = d.empresa_id FROM disponibles d
WHERE c.minera_id = d.minera_id AND c.empresa_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.convoy_miembro m WHERE m.convoy_id = c.id);

CREATE FUNCTION public.empresa_en_ambito(titular text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog
AS $$
    SELECT CASE current_setting('app.rol', true)
        WHEN 'SUPER_ADMIN' THEN true
        ELSE COALESCE(current_setting('app.rol', true) IN ('RRHH', 'OPERACIONES', 'GERENCIA')
            AND titular = NULLIF(current_setting('app.empresa_id', true), ''), false)
    END;
$$;

CREATE FUNCTION public.empresa_atiende_minera(titular text, destino text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog
AS $$
    SELECT public.empresa_en_ambito(titular) AND EXISTS (SELECT 1 FROM public.empresa_minera
        WHERE empresa_id = titular AND minera_id = destino AND activo);
$$;

CREATE FUNCTION public.puede_programar_empresa(titular text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog
AS $$
    SELECT current_setting('app.rol', true) IN ('OPERACIONES', 'GERENCIA', 'SUPER_ADMIN')
           AND public.empresa_en_ambito(titular);
$$;

GRANT EXECUTE ON FUNCTION public.empresa_en_ambito(text), public.empresa_atiende_minera(text, text),
    public.puede_programar_empresa(text) TO PUBLIC;

ALTER POLICY trabajador_aislamiento_propio ON public.trabajador USING (
    public.empresa_en_ambito(empresa_id)
    OR current_setting('app.rol', true) = 'SISTEMA_NOTIFICACIONES'
    OR (current_setting('app.rol', true) = 'TRABAJADOR' AND id = NULLIF(current_setting('app.trabajador_id', true), ''))
);

ALTER POLICY trabajador_alta_rrhh ON public.trabajador WITH CHECK (
    current_setting('app.rol', true) IN ('RRHH', 'SUPER_ADMIN') AND public.empresa_en_ambito(empresa_id)
);
ALTER POLICY trabajador_edicion_rrhh ON public.trabajador
    USING (current_setting('app.rol', true) IN ('RRHH', 'SUPER_ADMIN') AND public.empresa_en_ambito(empresa_id))
    WITH CHECK (current_setting('app.rol', true) IN ('RRHH', 'SUPER_ADMIN') AND public.empresa_en_ambito(empresa_id));

ALTER POLICY documento_aislamiento_trabajador ON public.documento USING (
    EXISTS (SELECT 1 FROM public.trabajador t WHERE t.id = trabajador_id)
);
ALTER POLICY estado_contexto_aislamiento_trabajador ON public.trabajador_estado_contexto USING (
    EXISTS (SELECT 1 FROM public.trabajador t WHERE t.id = trabajador_id)
);
ALTER POLICY estado_contexto_historial_lectura_gerencia ON public.estado_contexto_historial USING (
    current_setting('app.rol', true) IN ('GERENCIA', 'SUPER_ADMIN')
    AND EXISTS (SELECT 1 FROM public.trabajador_estado_contexto ctx WHERE ctx.id = contexto_id)
);

ALTER TABLE public.trabajador_tag ENABLE ROW LEVEL SECURITY;
CREATE POLICY trabajador_tag_lectura ON public.trabajador_tag FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.trabajador t WHERE t.id = trabajador_id)
);
CREATE POLICY trabajador_tag_alta ON public.trabajador_tag FOR INSERT WITH CHECK (
    current_setting('app.rol', true) IN ('RRHH', 'SUPER_ADMIN')
    AND EXISTS (SELECT 1 FROM public.trabajador t WHERE t.id = trabajador_id)
);
CREATE POLICY trabajador_tag_baja ON public.trabajador_tag FOR DELETE USING (
    current_setting('app.rol', true) IN ('RRHH', 'SUPER_ADMIN')
    AND EXISTS (SELECT 1 FROM public.trabajador t WHERE t.id = trabajador_id)
);

ALTER TABLE public.frente_trabajo ENABLE ROW LEVEL SECURITY;
CREATE POLICY frente_trabajo_lectura_empresa ON public.frente_trabajo FOR SELECT
    USING (public.empresa_en_ambito(empresa_id));
CREATE POLICY frente_trabajo_alta_empresa ON public.frente_trabajo FOR INSERT
    WITH CHECK (public.puede_programar_empresa(empresa_id) AND public.empresa_atiende_minera(empresa_id, minera_id));
CREATE POLICY frente_trabajo_edicion_empresa ON public.frente_trabajo FOR UPDATE
    USING (public.puede_programar_empresa(empresa_id))
    WITH CHECK (public.puede_programar_empresa(empresa_id)
        AND (estado = 'CERRADO' OR empresa_id IS NULL OR public.empresa_atiende_minera(empresa_id, minera_id)));
CREATE POLICY frente_trabajo_baja_empresa ON public.frente_trabajo FOR DELETE
    USING (public.puede_programar_empresa(empresa_id));

ALTER TABLE public.convoy ENABLE ROW LEVEL SECURITY;
CREATE POLICY convoy_lectura_empresa ON public.convoy FOR SELECT
    USING (public.empresa_en_ambito(empresa_id));
CREATE POLICY convoy_alta_empresa ON public.convoy FOR INSERT
    WITH CHECK (public.puede_programar_empresa(empresa_id) AND public.empresa_atiende_minera(empresa_id, minera_id));
CREATE POLICY convoy_edicion_empresa ON public.convoy FOR UPDATE
    USING (public.puede_programar_empresa(empresa_id))
    WITH CHECK (public.puede_programar_empresa(empresa_id)
        AND (estado = 'CERRADO' OR empresa_id IS NULL OR public.empresa_atiende_minera(empresa_id, minera_id)));
CREATE POLICY convoy_baja_empresa ON public.convoy FOR DELETE
    USING (public.puede_programar_empresa(empresa_id));

ALTER TABLE public.frente_trabajo_miembro ENABLE ROW LEVEL SECURITY;
CREATE POLICY frente_trabajo_miembro_lectura_empresa ON public.frente_trabajo_miembro FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.frente_trabajo p WHERE p.id = frente_trabajo_id));
CREATE POLICY frente_trabajo_miembro_alta_empresa ON public.frente_trabajo_miembro FOR INSERT
    WITH CHECK (EXISTS (SELECT 1 FROM public.frente_trabajo p WHERE p.id = frente_trabajo_id AND public.puede_programar_empresa(p.empresa_id) AND public.empresa_atiende_minera(p.empresa_id, p.minera_id)
        AND EXISTS (SELECT 1 FROM public.trabajador t WHERE t.id = trabajador_id AND t.empresa_id = p.empresa_id)));
CREATE POLICY frente_trabajo_miembro_edicion_empresa ON public.frente_trabajo_miembro FOR UPDATE
    USING (EXISTS (SELECT 1 FROM public.frente_trabajo p WHERE p.id = frente_trabajo_id AND public.puede_programar_empresa(p.empresa_id))) WITH CHECK (EXISTS (SELECT 1 FROM public.frente_trabajo p WHERE p.id = frente_trabajo_id AND public.puede_programar_empresa(p.empresa_id) AND public.empresa_atiende_minera(p.empresa_id, p.minera_id)
        AND EXISTS (SELECT 1 FROM public.trabajador t WHERE t.id = trabajador_id AND t.empresa_id = p.empresa_id)));
CREATE POLICY frente_trabajo_miembro_baja_empresa ON public.frente_trabajo_miembro FOR DELETE
    USING (EXISTS (SELECT 1 FROM public.frente_trabajo p WHERE p.id = frente_trabajo_id AND public.puede_programar_empresa(p.empresa_id)));

ALTER TABLE public.convoy_miembro ENABLE ROW LEVEL SECURITY;
CREATE POLICY convoy_miembro_lectura_empresa ON public.convoy_miembro FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.convoy p WHERE p.id = convoy_id));
CREATE POLICY convoy_miembro_alta_empresa ON public.convoy_miembro FOR INSERT
    WITH CHECK (EXISTS (SELECT 1 FROM public.convoy p WHERE p.id = convoy_id AND public.puede_programar_empresa(p.empresa_id) AND public.empresa_atiende_minera(p.empresa_id, p.minera_id)
        AND EXISTS (SELECT 1 FROM public.trabajador t WHERE t.id = trabajador_id AND t.empresa_id = p.empresa_id)));
CREATE POLICY convoy_miembro_edicion_empresa ON public.convoy_miembro FOR UPDATE
    USING (EXISTS (SELECT 1 FROM public.convoy p WHERE p.id = convoy_id AND public.puede_programar_empresa(p.empresa_id))) WITH CHECK (EXISTS (SELECT 1 FROM public.convoy p WHERE p.id = convoy_id AND public.puede_programar_empresa(p.empresa_id) AND public.empresa_atiende_minera(p.empresa_id, p.minera_id)
        AND EXISTS (SELECT 1 FROM public.trabajador t WHERE t.id = trabajador_id AND t.empresa_id = p.empresa_id)));
CREATE POLICY convoy_miembro_baja_empresa ON public.convoy_miembro FOR DELETE
    USING (EXISTS (SELECT 1 FROM public.convoy p WHERE p.id = convoy_id AND public.puede_programar_empresa(p.empresa_id)));

ALTER TABLE public.frente_trabajo_requerimiento ENABLE ROW LEVEL SECURITY;
CREATE POLICY frente_trabajo_requerimiento_lectura_empresa ON public.frente_trabajo_requerimiento FOR SELECT
    USING (EXISTS (SELECT 1 FROM public.frente_trabajo p WHERE p.id = frente_trabajo_id));
CREATE POLICY frente_trabajo_requerimiento_alta_empresa ON public.frente_trabajo_requerimiento FOR INSERT
    WITH CHECK (EXISTS (SELECT 1 FROM public.frente_trabajo p WHERE p.id = frente_trabajo_id AND public.puede_programar_empresa(p.empresa_id)));
CREATE POLICY frente_trabajo_requerimiento_edicion_empresa ON public.frente_trabajo_requerimiento FOR UPDATE
    USING (EXISTS (SELECT 1 FROM public.frente_trabajo p WHERE p.id = frente_trabajo_id AND public.puede_programar_empresa(p.empresa_id))) WITH CHECK (EXISTS (SELECT 1 FROM public.frente_trabajo p WHERE p.id = frente_trabajo_id AND public.puede_programar_empresa(p.empresa_id)));
CREATE POLICY frente_trabajo_requerimiento_baja_empresa ON public.frente_trabajo_requerimiento FOR DELETE
    USING (EXISTS (SELECT 1 FROM public.frente_trabajo p WHERE p.id = frente_trabajo_id AND public.puede_programar_empresa(p.empresa_id)));

COMMIT;
