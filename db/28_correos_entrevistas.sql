-- ============================================================================
-- Migracion 28 - Correos del calendario de entrevistas
--
--  * El color ya no cambia al enviar un correo: solo dos pasos mandan correo y cada
--    uno lleva una marca (? falta enviar ? ?? enviado, esperando respuesta):
--      ? Agendada          ? correo al colegio   (enviado_colegio_en)
--      ? Colegio acepto    ? correo al estudiante (enviado_estudiante_en)
--    El color avanza cuando llega la respuesta (el colegio acepta, el estudiante acepta).
--  * Desaparece el estado SOLICITADA (naranjo): quedan ?Agendada? con el correo al
--    colegio ya enviado. Tambien desaparece la marca "avisar" de la migracion 27.
--  * envios.entrevista_etapa_id / entrevista_paso y envio_entrevista_estudiantes:
--    a que estudiantes de que etapa correspondio un correo, para marcarlos como
--    enviados (y desmarcar a quienes el correo no pudo salirles).
--  * Plantillas nuevas: SOLICITUD_ENTREVISTA (al colegio) y CONFIRMACION_ENTREVISTA
--    (al estudiante). Entrevista presencial en el colegio.
--
-- Requiere la 27. Es segura de correr mas de una vez.
-- Base existente (PowerShell):
--   docker cp db\28_correos_entrevistas.sql becas-db:/tmp/28.sql ; docker exec becas-db psql -U becas -d becas -f /tmp/28.sql
-- ============================================================================

BEGIN;

ALTER TABLE entrevistas ADD COLUMN IF NOT EXISTS enviado_colegio_en TIMESTAMPTZ;
ALTER TABLE entrevistas ADD COLUMN IF NOT EXISTS enviado_estudiante_en TIMESTAMPTZ;

-- Los datos existentes pasan al modelo nuevo (si la 27 ya los habia dejado con "aviso pendiente", se respeta).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'entrevistas' AND column_name = 'aviso_pendiente') THEN
    UPDATE entrevistas SET
      enviado_colegio_en    = COALESCE(enviado_colegio_en, actualizado_en),
      enviado_estudiante_en = CASE WHEN aviso_pendiente THEN NULL ELSE COALESCE(enviado_estudiante_en, actualizado_en) END
     WHERE estado = 'ACEPTADA_COLEGIO';
  ELSE
    UPDATE entrevistas SET enviado_colegio_en = COALESCE(enviado_colegio_en, actualizado_en),
                           enviado_estudiante_en = COALESCE(enviado_estudiante_en, actualizado_en)
     WHERE estado = 'ACEPTADA_COLEGIO';
  END IF;
END $$;
UPDATE entrevistas SET estado = 'POR_SOLICITAR', enviado_colegio_en = COALESCE(enviado_colegio_en, actualizado_en)
 WHERE estado = 'SOLICITADA';
ALTER TABLE entrevistas DROP COLUMN IF EXISTS aviso_pendiente;

ALTER TABLE entrevistas DROP CONSTRAINT IF EXISTS entrevistas_estado_check;
ALTER TABLE entrevistas ADD CONSTRAINT entrevistas_estado_check CHECK (estado IN (
  'POR_SOLICITAR', 'ACEPTADA_COLEGIO', 'CONFIRMADA', 'REALIZADA', 'CANCELADA'));

-- Correos de entrevistas
ALTER TABLE envios ADD COLUMN IF NOT EXISTS entrevista_etapa_id UUID REFERENCES etapas(id) ON DELETE SET NULL;
ALTER TABLE envios ADD COLUMN IF NOT EXISTS entrevista_paso VARCHAR(10);
ALTER TABLE envios DROP CONSTRAINT IF EXISTS envios_entrevista_paso_check;
ALTER TABLE envios ADD CONSTRAINT envios_entrevista_paso_check CHECK (entrevista_paso IN ('COLEGIO', 'ESTUDIANTE'));

CREATE TABLE IF NOT EXISTS envio_entrevista_estudiantes (
  envio_id        UUID NOT NULL REFERENCES envios(id) ON DELETE CASCADE,
  postulacion_id  UUID NOT NULL REFERENCES postulaciones(id) ON DELETE CASCADE,
  liceo_id        UUID NOT NULL REFERENCES liceos(id),
  PRIMARY KEY (envio_id, postulacion_id)
);

ALTER TABLE plantillas_correo DROP CONSTRAINT IF EXISTS plantillas_correo_proposito_check;
ALTER TABLE plantillas_correo ADD CONSTRAINT plantillas_correo_proposito_check CHECK (proposito IN (
  'PRESENTACION', 'SOLICITUD_NOTAS', 'SOLICITUD_CONTACTOS', 'INVITACION_ESTUDIANTES',
  'AVISO_RESULTADO', 'AGRADECIMIENTO', 'INFORME_LICEO', 'INFORME_DIRECTIVOS',
  'SOLICITUD_ENTREVISTA', 'CONFIRMACION_ENTREVISTA', 'OTRO'));

CREATE TEMP TABLE _plantillas_entrevista ON COMMIT DROP AS
SELECT * FROM (VALUES
  ('Entrevistas: fechas propuestas para los estudiantes (contrapartes)', 'SOLICITUD_ENTREVISTA',
   E'Beca Carmen Goudie {{anio}} \u2014 Fechas de entrevista de los estudiantes de {{liceo}}',
   E'Estimado/a {{nombre}}:\n\nEs un gusto saludarle nuevamente.\n\nLos estudiantes de {{liceo}} que contin\u00faan en el proceso de selecci\u00f3n {{anio}} de la Beca Carmen Goudie pasan a la etapa de entrevistas. Las entrevistas son presenciales y se realizan en su establecimiento.\n\nLe proponemos las siguientes fechas y horarios:\n\n{{horarios}}\n\n\u00bfPodr\u00eda confirmarnos si estos horarios les acomodan? Si alguno no es posible, ind\u00edquenos qu\u00e9 d\u00eda y hora prefieren y lo ajustamos.\n\nQuedo atento/a a sus comentarios, agradeciendo de antemano su colaboraci\u00f3n.\n\nSaludos cordiales,\n{{firma}}'),
  ('Entrevistas: tu fecha y hora (postulantes)', 'CONFIRMACION_ENTREVISTA',
   E'Beca Carmen Goudie {{anio}} \u2014 Tu entrevista',
   E'Hola {{nombre}}:\n\nTe contamos que tu entrevista de la Beca Carmen Goudie {{anio}} ser\u00e1 el {{fecha_entrevista}} a las {{hora_entrevista}} hrs, de forma presencial en tu establecimiento ({{liceo}}). Tu colegio ya confirm\u00f3 este horario.\n\nPor favor responde este correo confirmando que podr\u00e1s asistir. Si no puedes en ese horario, av\u00edsanos lo antes posible.\n\nTe deseamos mucho \u00e9xito.\n\nSaludos cordiales,\n{{firma}}')
) AS v(nombre, proposito, asunto, cuerpo)

;

INSERT INTO plantillas_correo (nombre, proposito, asunto, cuerpo)
SELECT t.nombre, t.proposito, t.asunto, t.cuerpo FROM _plantillas_entrevista t
WHERE NOT EXISTS (SELECT 1 FROM plantillas_correo p WHERE p.nombre = t.nombre);

UPDATE plantillas_correo p SET asunto = t.asunto, cuerpo = t.cuerpo
  FROM _plantillas_entrevista t
 WHERE p.nombre = t.nombre
   AND (p.cuerpo LIKE '%??%' OR p.asunto LIKE '%??%'
        OR (t.proposito = 'CONFIRMACION_ENTREVISTA' AND p.cuerpo LIKE 'Estimado/a%'));

-- Repara las plantillas si quedaron con signos raros (??) por la codificacion de la consola de Windows,
-- o con el saludo antiguo. Si alguien ya las edito a mano y estan bien, no se tocan.
COMMIT;
