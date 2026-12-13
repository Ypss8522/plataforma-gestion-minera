-- Verificación para los procedimientos existentes. Prisma Migrate instala las políticas.
DO $$
BEGIN
    IF (
        SELECT count(*)
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname IN ('documento', 'trabajador', 'trabajador_estado_contexto')
          AND c.relrowsecurity
    ) <> 3 OR (
        SELECT count(*)
        FROM pg_policies
        WHERE schemaname = 'public' AND cmd = 'SELECT'
          AND (tablename, policyname) IN (
              ('documento', 'documento_aislamiento_trabajador'),
              ('trabajador', 'trabajador_aislamiento_propio'),
              ('trabajador_estado_contexto', 'estado_contexto_aislamiento_trabajador')
          )
    ) <> 3 THEN
        RAISE EXCEPTION 'RLS pendiente: ejecutar prisma migrate deploy antes de verificar.';
    END IF;
END
$$;
