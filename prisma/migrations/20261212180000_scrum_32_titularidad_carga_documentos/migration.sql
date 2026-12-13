BEGIN;

-- La carga del documento y su aviso inicial comparten la regla de titularidad.
CREATE FUNCTION public.puede_cargar_documento(titular_id text) RETURNS boolean
LANGUAGE sql STABLE
SET search_path = pg_catalog
AS $$
    SELECT CASE
        WHEN current_setting('app.rol', true) = 'SUPER_ADMIN' THEN true
        WHEN current_setting('app.rol', true) = 'TRABAJADOR' THEN
            COALESCE(titular_id = NULLIF(current_setting('app.trabajador_id', true), ''), false)
        WHEN current_setting('app.rol', true) IN ('RRHH', 'OPERACIONES') THEN EXISTS (
            SELECT 1
            FROM public.trabajador
            WHERE id = titular_id AND empresa_id = NULLIF(current_setting('app.empresa_id', true), '')
        )
        ELSE false
    END;
$$;

-- El invocador solo puede obtener lo que RLS le permite con su contexto.
GRANT EXECUTE ON FUNCTION public.puede_cargar_documento(text) TO PUBLIC;

ALTER POLICY documento_alta_acreditacion ON public.documento
  WITH CHECK (public.puede_cargar_documento(trabajador_id));

ALTER POLICY aviso_al_cargar ON public.notificacion_vencimiento
  WITH CHECK (public.puede_cargar_documento(trabajador_id));

COMMIT;
