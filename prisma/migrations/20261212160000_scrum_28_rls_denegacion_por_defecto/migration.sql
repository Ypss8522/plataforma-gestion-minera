BEGIN;

ALTER TABLE public.documento ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trabajador ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trabajador_estado_contexto ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS documento_aislamiento_trabajador ON public.documento;
DROP POLICY IF EXISTS trabajador_aislamiento_propio ON public.trabajador;
DROP POLICY IF EXISTS estado_contexto_aislamiento_trabajador ON public.trabajador_estado_contexto;

CREATE POLICY documento_aislamiento_trabajador ON public.documento FOR SELECT USING (
    current_setting('app.rol', true) IN ('RRHH', 'OPERACIONES', 'GERENCIA', 'SUPER_ADMIN', 'SISTEMA_NOTIFICACIONES')
    OR (
        current_setting('app.rol', true) = 'TRABAJADOR'
        AND trabajador_id = NULLIF(current_setting('app.trabajador_id', true), '')
    )
);

CREATE POLICY trabajador_aislamiento_propio ON public.trabajador FOR SELECT USING (
    current_setting('app.rol', true) IN ('RRHH', 'OPERACIONES', 'GERENCIA', 'SUPER_ADMIN', 'SISTEMA_NOTIFICACIONES')
    OR (
        current_setting('app.rol', true) = 'TRABAJADOR'
        AND id = NULLIF(current_setting('app.trabajador_id', true), '')
    )
);

CREATE POLICY estado_contexto_aislamiento_trabajador ON public.trabajador_estado_contexto FOR SELECT USING (
    current_setting('app.rol', true) IN ('RRHH', 'OPERACIONES', 'GERENCIA', 'SUPER_ADMIN', 'SISTEMA_NOTIFICACIONES')
    OR (
        current_setting('app.rol', true) = 'TRABAJADOR'
        AND trabajador_id = NULLIF(current_setting('app.trabajador_id', true), '')
    )
);

COMMIT;
