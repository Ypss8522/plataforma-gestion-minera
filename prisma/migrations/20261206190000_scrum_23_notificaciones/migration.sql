-- CreateEnum
CREATE TYPE "EstadoEnvioNotificacion" AS ENUM ('PENDIENTE', 'ENVIADO', 'FALLIDO', 'OMITIDO');

-- CreateTable
CREATE TABLE "notificacion_vencimiento" (
    "id" TEXT NOT NULL,
    "documento_id" TEXT NOT NULL,
    "trabajador_id" TEXT NOT NULL,
    "estado" "EstadoSemaforo" NOT NULL,
    "documento_tipo" TEXT NOT NULL,
    "fecha_vencimiento" TIMESTAMP(3),
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leida_en" TIMESTAMP(3),
    "envio_id" TEXT,

    CONSTRAINT "notificacion_vencimiento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "envio_notificacion" (
    "id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "rol" "RolUsuario" NOT NULL,
    "empresa_id" TEXT,
    "trabajador_id" TEXT,
    "fecha_local" TEXT NOT NULL,
    "destinatario" TEXT NOT NULL,
    "remitente" TEXT NOT NULL,
    "asunto" TEXT NOT NULL,
    "cuerpo" TEXT NOT NULL,
    "estado" "EstadoEnvioNotificacion" NOT NULL DEFAULT 'PENDIENTE',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "disponible_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expira_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "envio_notificacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notificacion_vencimiento_trabajador_id_creada_en_id_idx" ON "notificacion_vencimiento"("trabajador_id", "creada_en", "id");

-- CreateIndex
CREATE INDEX "notificacion_vencimiento_envio_id_creada_en_idx" ON "notificacion_vencimiento"("envio_id", "creada_en");

-- CreateIndex
CREATE UNIQUE INDEX "notificacion_vencimiento_documento_id_estado_key" ON "notificacion_vencimiento"("documento_id", "estado");

-- CreateIndex
CREATE INDEX "envio_notificacion_estado_disponible_en_idx" ON "envio_notificacion"("estado", "disponible_en");

-- CreateIndex
CREATE UNIQUE INDEX "envio_notificacion_usuario_id_fecha_local_key" ON "envio_notificacion"("usuario_id", "fecha_local");

-- AddForeignKey
ALTER TABLE "notificacion_vencimiento" ADD CONSTRAINT "notificacion_vencimiento_documento_id_fkey" FOREIGN KEY ("documento_id") REFERENCES "documento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacion_vencimiento" ADD CONSTRAINT "notificacion_vencimiento_trabajador_id_fkey" FOREIGN KEY ("trabajador_id") REFERENCES "trabajador"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacion_vencimiento" ADD CONSTRAINT "notificacion_vencimiento_envio_id_fkey" FOREIGN KEY ("envio_id") REFERENCES "envio_notificacion"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE notificacion_vencimiento ENABLE ROW LEVEL SECURITY;
ALTER TABLE envio_notificacion ENABLE ROW LEVEL SECURITY;

ALTER TABLE notificacion_vencimiento ADD CONSTRAINT aviso_estado_valido
  CHECK (estado IN ('AMARILLO', 'ROJO'));

CREATE POLICY aviso_movil_lectura ON notificacion_vencimiento FOR SELECT USING (
  current_setting('app.rol', true) = 'TRABAJADOR'
  AND trabajador_id = current_setting('app.trabajador_id', true)
);
CREATE POLICY aviso_movil_actualizacion ON notificacion_vencimiento FOR UPDATE USING (
  current_setting('app.rol', true) = 'TRABAJADOR'
  AND trabajador_id = current_setting('app.trabajador_id', true)
);
CREATE POLICY aviso_sistema ON notificacion_vencimiento FOR ALL
  USING (current_setting('app.rol', true) = 'SISTEMA_NOTIFICACIONES');
CREATE POLICY aviso_al_cargar ON notificacion_vencimiento FOR INSERT WITH CHECK (
  current_setting('app.rol', true) IN ('RRHH', 'SUPER_ADMIN')
  OR (current_setting('app.rol', true) = 'TRABAJADOR' AND trabajador_id = current_setting('app.trabajador_id', true))
);
CREATE POLICY envio_sistema ON envio_notificacion FOR ALL
  USING (current_setting('app.rol', true) = 'SISTEMA_NOTIFICACIONES');

-- Soporta instalaciones que habilitaron RLS de documento con prisma/rls-policies.sql.
CREATE POLICY documento_alta_acreditacion ON documento FOR INSERT WITH CHECK (
  current_setting('app.rol', true) IN ('RRHH', 'SUPER_ADMIN')
  OR (current_setting('app.rol', true) = 'TRABAJADOR' AND trabajador_id = current_setting('app.trabajador_id', true))
);
CREATE POLICY documento_actualiza_semaforo ON documento FOR UPDATE
  USING (current_setting('app.rol', true) = 'SISTEMA_NOTIFICACIONES');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'minera_app') THEN
    GRANT SELECT, INSERT, UPDATE ON notificacion_vencimiento, envio_notificacion TO minera_app;
  END IF;
END $$;
