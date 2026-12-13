-- Auditoría de solo lectura. Ejecutar con la conexión que usa la API.
DO $$
DECLARE
    protegido text;
    protecciones text[] := ARRAY[
        'documento', 'trabajador', 'trabajador_estado_contexto',
        'estado_contexto_historial', 'notificacion_vencimiento', 'envio_notificacion'
    ];
BEGIN
    IF current_user <> 'minera_app'
       OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user
                  AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))
       OR has_schema_privilege(current_user, 'public', 'CREATE')
    THEN
        RAISE EXCEPTION 'Usa la conexión minera_app sin privilegios administrativos.';
    END IF;

    FOREACH protegido IN ARRAY protecciones LOOP
        IF NOT EXISTS (
            SELECT 1
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relname = protegido
              AND c.relrowsecurity AND row_security_active(c.oid)
              AND NOT pg_has_role(current_user, c.relowner, 'MEMBER')
              AND has_table_privilege(current_user, c.oid, 'SELECT')
              AND NOT has_table_privilege(current_user, c.oid, 'TRUNCATE')
        ) THEN
            RAISE EXCEPTION 'La protección efectiva o los privilegios esperados faltan para %.', protegido;
        END IF;
    END LOOP;

    IF EXISTS (
        SELECT 1
        FROM (VALUES
            ('documento', 'documento_aislamiento_trabajador', 'SELECT'),
            ('documento', 'documento_alta_acreditacion', 'INSERT'),
            ('documento', 'documento_actualiza_semaforo', 'UPDATE'),
            ('trabajador', 'trabajador_aislamiento_propio', 'SELECT'),
            ('trabajador', 'trabajador_alta_rrhh', 'INSERT'),
            ('trabajador', 'trabajador_edicion_rrhh', 'UPDATE'),
            ('trabajador_estado_contexto', 'estado_contexto_aislamiento_trabajador', 'SELECT'),
            ('trabajador_estado_contexto', 'estado_contexto_sistema_insertar', 'INSERT'),
            ('trabajador_estado_contexto', 'estado_contexto_sistema_actualizar', 'UPDATE'),
            ('estado_contexto_historial', 'estado_contexto_historial_lectura_gerencia', 'SELECT'),
            ('notificacion_vencimiento', 'aviso_movil_lectura', 'SELECT'),
            ('notificacion_vencimiento', 'aviso_movil_actualizacion', 'UPDATE'),
            ('notificacion_vencimiento', 'aviso_sistema', 'ALL'),
            ('notificacion_vencimiento', 'aviso_al_cargar', 'INSERT'),
            ('envio_notificacion', 'envio_sistema', 'ALL')
        ) AS esperadas(tabla, politica, operacion)
        FULL JOIN (
            SELECT tablename, policyname, cmd FROM pg_policies
            WHERE schemaname = 'public' AND tablename::text = ANY(protecciones)
        ) AS aplicadas
          ON aplicadas.tablename = esperadas.tabla
         AND aplicadas.policyname = esperadas.politica
         AND aplicadas.cmd = esperadas.operacion
        WHERE esperadas.tabla IS NULL OR aplicadas.tablename IS NULL
    ) THEN
        RAISE EXCEPTION 'Las políticas instaladas difieren del inventario versionado.';
    END IF;
END
$$;

SELECT current_user AS rol, c.relname AS tabla, row_security_active(c.oid) AS rls_efectivo,
       has_table_privilege(c.oid, 'INSERT') AS permiso_insert,
       has_table_privilege(c.oid, 'UPDATE') AS permiso_update,
       has_table_privilege(c.oid, 'DELETE') AS permiso_delete
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relrowsecurity
ORDER BY c.relname;

SELECT tablename AS tabla, policyname AS politica, cmd AS operacion
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
