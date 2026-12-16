BEGIN;

ALTER TABLE public.usuario
    ADD COLUMN version_sesion integer NOT NULL DEFAULT 0,
    ADD COLUMN acceso_hash text,
    ADD COLUMN acceso_vence timestamp(3);

CREATE UNIQUE INDEX usuario_acceso_hash_key ON public.usuario(acceso_hash);

CREATE FUNCTION public.revocar_sesion_usuario() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
BEGIN
    IF NEW.password_hash IS DISTINCT FROM OLD.password_hash OR NEW.activo IS DISTINCT FROM OLD.activo THEN
        NEW.version_sesion := OLD.version_sesion + 1;
    END IF;
    IF NOT NEW.activo OR NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN
        NEW.acceso_hash := NULL;
        NEW.acceso_vence := NULL;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER usuario_revocar_sesion
BEFORE UPDATE ON public.usuario
FOR EACH ROW EXECUTE FUNCTION public.revocar_sesion_usuario();

CREATE FUNCTION public.desactivar_cuenta_trabajador() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
BEGIN
    UPDATE public.usuario SET activo = false WHERE trabajador_id = NEW.id AND rol = 'TRABAJADOR';
    RETURN NEW;
END;
$$;

CREATE TRIGGER trabajador_desactivar_cuenta
AFTER UPDATE OF estado_general ON public.trabajador
FOR EACH ROW WHEN (NEW.estado_general = 'INACTIVO' AND OLD.estado_general IS DISTINCT FROM NEW.estado_general)
EXECUTE FUNCTION public.desactivar_cuenta_trabajador();

UPDATE public.usuario u SET activo = false
FROM public.trabajador t
WHERE t.id = u.trabajador_id AND t.estado_general = 'INACTIVO' AND u.rol = 'TRABAJADOR' AND u.activo;

COMMIT;
