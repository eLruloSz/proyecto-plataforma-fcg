-- ============================================================================
-- Migración 24 — La fundación ya no hace la "Visita al liceo"
--
--  * El hito VISITA se DESACTIVA (no se borra), igual que los hitos que dejaron
--    de usarse en la migración 15: desaparece del Seguimiento por liceo del
--    concurso en curso, pero los concursos anteriores que lo marcaron lo siguen
--    mostrando.
--
-- Es segura de correr más de una vez.
-- Base existente (PowerShell):
--   Get-Content db\24_sin_visita_liceo.sql -Raw | docker exec -i becas-db psql -U becas -d becas
-- ============================================================================

BEGIN;

UPDATE catalogo_hitos SET activo = FALSE, orden = 100 + orden
 WHERE codigo = 'VISITA' AND activo;

COMMIT;
