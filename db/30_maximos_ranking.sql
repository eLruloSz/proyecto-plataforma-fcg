-- ============================================================================
-- Migracion 30 - Puntajes maximos del ranking segun el Excel
--
--  * cargas.maximos: puntaje maximo de cada parte del ranking (academico,
--    socioeconomico, compromiso y total), leido de los titulos de las columnas
--    de la pestana cargada, ej. "Puntaje Academico (35)" o "Pje. Socio econ. (50)".
--    Asi los encabezados "/35 /40 /25 /100" siguen a la ponderacion del Excel.
--  * Los rankings ya cargados quedan sin dato (no muestran el maximo) hasta que
--    se vuelvan a subir.
--
-- Es segura de correr mas de una vez.
-- Base existente (PowerShell):
--   docker cp db\30_maximos_ranking.sql becas-db:/tmp/30.sql ; docker exec becas-db psql -U becas -d becas -f /tmp/30.sql
-- ============================================================================

ALTER TABLE cargas ADD COLUMN IF NOT EXISTS maximos JSONB;
