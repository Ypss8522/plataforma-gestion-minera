BEGIN;

ALTER TABLE public.trabajador_estado_contexto ENABLE ROW LEVEL SECURITY;

-- Preserva la política existente y la incorpora en instalaciones que usan solo migraciones.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'trabajador_estado_contexto'
      AND policyname = 'estado_contexto_aislamiento_trabajador'
  ) THEN
    CREATE POLICY estado_contexto_aislamiento_trabajador ON public.trabajador_estado_contexto
      FOR SELECT
      USING (
        current_setting('app.rol', true) IS DISTINCT FROM 'TRABAJADOR'
        OR trabajador_id = current_setting('app.trabajador_id', true)
      );
  END IF;
END $$;

CREATE POLICY estado_contexto_sistema_insertar ON public.trabajador_estado_contexto
  FOR INSERT
  WITH CHECK (current_setting('app.rol', true) = 'SISTEMA_NOTIFICACIONES');

CREATE POLICY estado_contexto_sistema_actualizar ON public.trabajador_estado_contexto
  FOR UPDATE
  USING (current_setting('app.rol', true) = 'SISTEMA_NOTIFICACIONES')
  WITH CHECK (current_setting('app.rol', true) = 'SISTEMA_NOTIFICACIONES');

COMMIT;
