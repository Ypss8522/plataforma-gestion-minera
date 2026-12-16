BEGIN;

ALTER TABLE public.documento ADD COLUMN estado_actualizado_en TIMESTAMP(3);
ALTER TABLE public.documento ALTER COLUMN estado_actualizado_en SET DEFAULT CURRENT_TIMESTAMP;

COMMIT;
