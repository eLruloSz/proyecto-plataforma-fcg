-- ============================================================================
-- Migración 25 — Rondas de entrevistas (Preselección N°2 en dos rondas)
--
--  * El cliente hace la etapa de entrevistas dos veces: la misma etapa, pero
--    la segunda ronda solo con los que avanzaron en la primera.
--  * Cada ronda es una etapa propia (reusa avance, avisos, calendario y
--    terminar etapa) con la misma clave 'ENTREVISTA' y un número de ronda.
--    La interfaz las muestra juntas como una sola etapa con rondas.
--  * ronda = NULL cuando la etapa tiene una sola ronda.
--  * El proceso en curso (o en preparación) pasa a tener 2 rondas. El cupo
--    final (ej. 20) queda en la ronda 2; el de la ronda 1 queda por definir.
--
-- Base nueva: Docker la ejecuta sola después de las anteriores.
-- Base existente:
--   docker exec -i becas-db psql -U becas -d becas < db/25_rondas_entrevista.sql
-- ============================================================================

BEGIN;

ALTER TABLE etapas ADD COLUMN IF NOT EXISTS ronda SMALLINT CHECK (ronda IS NULL OR ronda >= 1);

-- La misma clave puede repetirse en un proceso, una vez por ronda.
DROP INDEX IF EXISTS ux_etapas_clave;
CREATE UNIQUE INDEX ux_etapas_clave ON etapas (proceso_id, clave, COALESCE(ronda, 0)) WHERE clave IS NOT NULL;

SET CONSTRAINTS ux_etapas_orden DEFERRED;

DO $$
DECLARE
  r RECORD;
  nueva UUID;
  posterior_iniciada BOOLEAN;
BEGIN
  FOR r IN
    SELECT e.* FROM etapas e JOIN procesos p ON p.id = e.proceso_id
     WHERE p.estado IN ('ACTIVO', 'BORRADOR') AND e.clave = 'ENTREVISTA' AND e.ronda IS NULL
       AND NOT EXISTS (SELECT 1 FROM etapas x WHERE x.proceso_id = e.proceso_id AND x.clave = 'ENTREVISTA' AND x.id <> e.id)
  LOOP
    UPDATE etapas SET orden = orden + 1 WHERE proceso_id = r.proceso_id AND orden > r.orden;
    SELECT EXISTS (SELECT 1 FROM etapas WHERE proceso_id = r.proceso_id AND orden > r.orden + 1 AND estado <> 'PENDIENTE')
      INTO posterior_iniciada;
    UPDATE etapas SET ronda = 1, nombre = r.nombre || ' · Ronda 1', cupo = NULL WHERE id = r.id;
    INSERT INTO etapas (proceso_id, orden, nombre, descripcion, estado, clave, ronda, cupo, horas_entrevista)
    VALUES (r.proceso_id, r.orden + 1, r.nombre || ' · Ronda 2', r.descripcion,
            CASE WHEN posterior_iniciada THEN 'CERRADA' ELSE 'PENDIENTE' END,
            'ENTREVISTA', 2, r.cupo, r.horas_entrevista)
    RETURNING id INTO nueva;
    INSERT INTO requisitos_etapa (etapa_id, nombre, orden)
    SELECT nueva, nombre, orden FROM requisitos_etapa WHERE etapa_id = r.id AND activo;
  END LOOP;
END $$;

COMMIT;
