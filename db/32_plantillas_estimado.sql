-- ============================================================================
-- Migración 32 — Las plantillas usan {{estimado}} en vez de «Estimado/a»
--
--  * En las plantillas para contrapartes, directores y directivos, el saludo
--    «Estimado/a» se cambia por la variable {{estimado}}: al enviar se escribe
--    «Estimada» o «Estimado» según el género del contacto (o «Estimado/a» si
--    no se indicó).
--  * Las plantillas para estudiantes no se tocan (nombre con «(postulantes)» o
--    «(estudiantes)»): a ellos no se les aplica el género.
--  * Los correos ya enviados no cambian (están guardados aparte, en envios).
--
-- Es segura de correr más de una vez.
-- Base existente (PowerShell):
--   Get-Content db\32_plantillas_estimado.sql -Raw | docker exec -i becas-db psql -U becas -d becas
-- ============================================================================

BEGIN;

UPDATE plantillas_correo
   SET cuerpo = regexp_replace(cuerpo, 'Estimad[oa]\s*/\s*[oa]', '{{estimado}}', 'g'),
       asunto = regexp_replace(asunto, 'Estimad[oa]\s*/\s*[oa]', '{{estimado}}', 'g')
 WHERE (cuerpo ~ 'Estimad[oa]\s*/\s*[oa]' OR asunto ~ 'Estimad[oa]\s*/\s*[oa]')
   AND nombre NOT ILIKE '%(postulantes)%'
   AND nombre NOT ILIKE '%(estudiantes)%';

COMMIT;
