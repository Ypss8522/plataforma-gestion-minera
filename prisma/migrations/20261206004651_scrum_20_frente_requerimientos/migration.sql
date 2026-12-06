-- CreateTable
CREATE TABLE "frente_trabajo_requerimiento" (
    "id" TEXT NOT NULL,
    "frente_trabajo_id" TEXT NOT NULL,
    "tag_id" TEXT,
    "rol_en_frente" "RolEnFrente",
    "cantidad_requerida" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "frente_trabajo_requerimiento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "frente_trabajo_requerimiento_frente_trabajo_id_idx" ON "frente_trabajo_requerimiento"("frente_trabajo_id");

-- CreateIndex
CREATE UNIQUE INDEX "frente_trabajo_requerimiento_frente_trabajo_id_tag_id_rol_e_key" ON "frente_trabajo_requerimiento"("frente_trabajo_id", "tag_id", "rol_en_frente");

-- AddForeignKey
ALTER TABLE "frente_trabajo_requerimiento" ADD CONSTRAINT "frente_trabajo_requerimiento_frente_trabajo_id_fkey" FOREIGN KEY ("frente_trabajo_id") REFERENCES "frente_trabajo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "frente_trabajo_requerimiento" ADD CONSTRAINT "frente_trabajo_requerimiento_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tag"("id") ON DELETE SET NULL ON UPDATE CASCADE;
