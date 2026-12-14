-- ============================================================================
-- Migracion 31 - El cupo de la etapa de entrevistas queda en la ronda 2
--
--  * Se mantiene el proceso de siempre: en cada ronda se decide quien avanza y
--    el cupo final (ej. 20 finalistas) es de la ronda 2.
--  * Si en algun momento el cupo quedo en la ronda 1 (una version de prueba lo
--    movia ahi), vuelve a la ronda 2. Si la ronda 2 ya tiene cupo, no se toca nada.
--
-- Es segura de correr mas de una vez.
-- Base existente (PowerShell):
--   docker cp db\31_cupo_ronda_2.sql becas-db:/tmp/31.sql ; docker exec becas-db psql -U becas -d becas -f /tmp/31.sql
-- ============================================================================

BEGIN;

UPDATE etapas r2 SET cupo = r1.cupo
  FROM etapas r1, procesos p
 WHERE p.id = r2.proceso_id AND p.estado IN ('ACTIVO', 'BORRADOR')
   AND r2.clave = 'ENTREVISTA' AND r2.ronda = 2 AND r2.cupo IS NULL
   AND r1.proceso_id = r2.proceso_id AND r1.clave = 'ENTREVISTA' AND r1.ronda = 1 AND r1.cupo IS NOT NULL;

UPDATE etapas r1 SET cupo = NULL
  FROM procesos p
 WHERE p.id = r1.proceso_id AND p.estado IN ('ACTIVO', 'BORRADOR')
   AND r1.clave = 'ENTREVISTA' AND r1.ronda = 1
   AND EXISTS (SELECT 1 FROM etapas r2 WHERE r2.proceso_id = r1.proceso_id AND r2.clave = 'ENTREVISTA' AND r2.ronda = 2 AND r2.cupo IS NOT NULL);

UPDATE etapas e SET descripcion = 'Entrevistas presenciales (primera ronda)'
  FROM procesos p
 WHERE p.id = e.proceso_id AND p.estado IN ('ACTIVO', 'BORRADOR')
   AND e.clave = 'ENTREVISTA' AND e.ronda = 1 AND e.descripcion = 'Entrevistas presenciales (primera ronda): 20 finalistas';

UPDATE etapas e SET descripcion = 'Entrevistas presenciales (segunda ronda): 20 finalistas'
  FROM procesos p
 WHERE p.id = e.proceso_id AND p.estado IN ('ACTIVO', 'BORRADOR')
   AND e.clave = 'ENTREVISTA' AND e.ronda = 2 AND e.descripcion = 'Entrevistas presenciales (segunda ronda): los mismos finalistas, avanzan todos';

COMMIT;
