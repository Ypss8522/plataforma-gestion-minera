BEGIN;

ALTER TABLE public.documento ADD COLUMN reemplaza_documento_id TEXT;
CREATE UNIQUE INDEX documento_reemplaza_documento_id_key ON public.documento(reemplaza_documento_id);
ALTER TABLE public.documento ADD CONSTRAINT documento_reemplaza_documento_id_fkey
    FOREIGN KEY (reemplaza_documento_id) REFERENCES public.documento(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE public.documento ADD CONSTRAINT documento_renovacion_distinta CHECK (id <> reemplaza_documento_id);

COMMIT;
