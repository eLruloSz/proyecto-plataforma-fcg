-- ============================================================================
-- Migración 26 — Género de contrapartes, directores y directivos (para el saludo)
--
--  * La fundación indica el género de cada contacto del liceo (contraparte y
--    director/a) y de las cuentas de la plataforma (directivos de solo lectura).
--  * Con eso los correos dicen «Estimada» o «Estimado» en vez de «Estimado/a».
--    Sin género indicado se mantiene «Estimado/a». A los estudiantes no se les aplica.
--  * F = femenino · M = masculino · NULL = sin indicar.
--
-- Es segura de correr más de una vez.
-- Base existente (PowerShell):
--   Get-Content db\26_genero_saludo.sql -Raw | docker exec -i becas-db psql -U becas -d becas
-- ============================================================================

BEGIN;

ALTER TABLE contactos_liceo ADD COLUMN IF NOT EXISTS genero CHAR(1);
ALTER TABLE contactos_liceo DROP CONSTRAINT IF EXISTS contactos_liceo_genero_check;
ALTER TABLE contactos_liceo ADD CONSTRAINT contactos_liceo_genero_check CHECK (genero IN ('F', 'M'));

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS genero CHAR(1);
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_genero_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_genero_check CHECK (genero IN ('F', 'M'));

COMMIT;
