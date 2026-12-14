-- ============================================================================
-- Migracion 29 - Encuentro online desde los archivos del cliente
--
--  * Nuevo proposito de correo ENCUENTRO_ONLINE y 4 plantillas de la etapa 2:
--      1. Elige tu fecha (postulantes)        -> a quienes no han elegido fecha
--      2. Tu fecha y enlace (postulantes)     -> confirmacion / recordatorio con {{fecha_encuentro}},
--                                                {{hora_encuentro}} y {{enlace_encuentro}}
--      3. No alcanzaste a conectarte          -> a los inscritos que no se conectaron
--      4. Estudiantes sin fecha (contrapartes)-> con {{faltan_encuentro}}
--    Las dos plantillas que ya tenia la etapa 2 pasan despues (orden 5 y 6),
--    porque se envian despues del encuentro.
--  * No cambia tablas: la importacion del formulario de horarios y del informe de
--    Teams usa eventos.fecha / postulaciones.encuentro_evento_id / asistio_encuentro.
--
-- Es segura de correr mas de una vez. Si alguien ya edito estas plantillas, no se tocan.
-- Base existente (PowerShell):
--   docker cp db\29_encuentro_online.sql becas-db:/tmp/29.sql ; docker exec becas-db psql -U becas -d becas -f /tmp/29.sql
-- ============================================================================

BEGIN;

ALTER TABLE plantillas_correo DROP CONSTRAINT IF EXISTS plantillas_correo_proposito_check;
ALTER TABLE plantillas_correo ADD CONSTRAINT plantillas_correo_proposito_check CHECK (proposito IN (
  'PRESENTACION', 'SOLICITUD_NOTAS', 'SOLICITUD_CONTACTOS', 'INVITACION_ESTUDIANTES',
  'AVISO_RESULTADO', 'AGRADECIMIENTO', 'INFORME_LICEO', 'INFORME_DIRECTIVOS',
  'SOLICITUD_ENTREVISTA', 'CONFIRMACION_ENTREVISTA', 'ENCUENTRO_ONLINE', 'OTRO'));

-- Lo que ya habia en la etapa 2 va despues del encuentro.
UPDATE plantillas_correo SET orden = orden + 4
 WHERE etapa_orden = 2 AND orden IN (1, 2)
   AND nombre IN (E'Presentaci\u00f3n realizada y fechas importantes (contrapartes)', E'Instrucciones de postulaci\u00f3n (postulantes)')
   AND NOT EXISTS (SELECT 1 FROM plantillas_correo WHERE proposito = 'ENCUENTRO_ONLINE');

INSERT INTO plantillas_correo (nombre, proposito, asunto, cuerpo, etapa_orden, orden)
SELECT v.nombre, v.proposito, v.asunto, v.cuerpo, v.etapa_orden, v.orden FROM (VALUES
  (E'Encuentro online: elige tu fecha (postulantes)', 'ENCUENTRO_ONLINE',
   E'Beca Carmen Goudie {{anio}} \u2014 Recordatorio: elige tu fecha del Encuentro Online',
   E'Hola {{nombre}}:\n\nTe escribimos porque todav\u00eda no hemos recibido tu respuesta sobre la fecha en que participar\u00e1s del Encuentro Online de presentaci\u00f3n de la Beca Carmen Goudie {{anio}}.\n\nEn este encuentro explicaremos m\u00e1s detalles sobre la beca y sobre el proceso de postulaci\u00f3n. Dura 1 hora y puedes conectarte desde un computador o desde tu celular, idealmente con la c\u00e1mara encendida. Puedes participar sola/o o acompa\u00f1ada/o por tu apoderada/o.\n\nPor favor, elige una de las fechas en el siguiente enlace:\n\n[enlace al formulario de fechas]\n\n\u00a1Te esperamos!\n\n{{firma}}', 2::smallint, 1::smallint),
  (E'Encuentro online: tu fecha y enlace (postulantes)', 'ENCUENTRO_ONLINE',
   E'Beca Carmen Goudie {{anio}} \u2014 Tu Encuentro Online es el {{fecha_encuentro}}',
   E'Hola {{nombre}}:\n\nTe recordamos que quedaste inscrita/o en el Encuentro Online de presentaci\u00f3n de la Beca Carmen Goudie {{anio}}:\n\nD\u00eda: {{fecha_encuentro}}\nHora: {{hora_encuentro}} hrs\nEnlace de la reuni\u00f3n (Microsoft Teams): {{enlace_encuentro}}\n\nTe pedimos conectarte unos minutos antes y entrar con tu nombre y apellido, para que podamos registrar tu asistencia. El encuentro dura 1 hora y puedes estar acompa\u00f1ada/o por tu apoderada/o.\n\nSi no puedes asistir en esa fecha, por favor resp\u00f3ndenos este correo.\n\n\u00a1Te esperamos!\n\n{{firma}}', 2::smallint, 2::smallint),
  (E'Encuentro online: no alcanzaste a conectarte (postulantes)', 'ENCUENTRO_ONLINE',
   E'Beca Carmen Goudie {{anio}} \u2014 Encuentro Online',
   E'Hola {{nombre}}:\n\nNotamos que no pudiste conectarte al Encuentro Online de presentaci\u00f3n de la Beca Carmen Goudie {{anio}} del {{fecha_encuentro}}.\n\nParticipar del encuentro es parte del proceso de postulaci\u00f3n. Si todav\u00eda te interesa postular, por favor resp\u00f3ndenos este correo para ver contigo otra fecha disponible.\n\nSi te conectaste con otro nombre o desde otra cuenta, cu\u00e9ntanos tambi\u00e9n por esta v\u00eda para corregir tu asistencia.\n\nSaludos,\n\n{{firma}}', 2::smallint, 3::smallint),
  (E'Encuentro online: estudiantes sin fecha (contrapartes)', 'ENCUENTRO_ONLINE',
   E'Beca Carmen Goudie {{anio}} \u2014 Estudiantes de {{liceo}} sin fecha para el Encuentro Online',
   E'Estimado/a {{nombre}}:\n\nJunto con saludarle, le comentamos que los siguientes estudiantes de {{liceo}} a\u00fan no eligen la fecha en que participar\u00e1n del Encuentro Online de presentaci\u00f3n de la Beca Carmen Goudie {{anio}}:\n\n{{faltan_encuentro}}\n\nLe agradecer\u00edamos mucho si pudiera recordarles que deben elegir una fecha en el siguiente enlace:\n\n[enlace al formulario de fechas]\n\nQuedamos a su disposici\u00f3n ante cualquier consulta.\n\nSaludos cordiales,\n{{firma}}', 2::smallint, 4::smallint)
) AS v(nombre, proposito, asunto, cuerpo, etapa_orden, orden)
WHERE NOT EXISTS (SELECT 1 FROM plantillas_correo p WHERE p.nombre = v.nombre);

COMMIT;
