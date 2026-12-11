-- ============================================================================
-- Migración 27 — Flujo de colores del calendario de entrevistas
--
--  * Los colores siguen el flujo real de la fundación:
--      POR_SOLICITAR (amarillo, "Agendada": tiene fecha, falta enviarla al colegio)
--      SOLICITADA (naranjo, "Enviada al colegio") ·
--      ACEPTADA_COLEGIO (violeta, "Colegio aceptó": falta la respuesta del estudiante) ·
--      CONFIRMADA (verde) · REALIZADA (azul) · CANCELADA (gris, con motivo).
--    POR_SOLICITAR sin fecha se muestra "sin color" (no se agregó nada a la base).
--  * Desaparece el estado CONFLICTO: los que lo tenían quedan CANCELADA con el
--    motivo «Conflicto de horario». (El aviso de dos entrevistas a la misma hora
--    se sigue calculando solo en el calendario.)
--  * Columnas nuevas:
--      motivo_cancelacion → por qué quedó gris.
--      fecha_anterior     → fecha que tenía antes de moverla o reagendarla.
--      aviso_pendiente    → falta enviar un correo por este estudiante
--                           (ej. avisar al estudiante o avisar de una cancelación).
--
-- Es segura de correr más de una vez.
-- Base existente (PowerShell):
--   Get-Content db\27_flujo_colores_entrevistas.sql -Raw | docker exec -i becas-db psql -U becas -d becas
-- ============================================================================

BEGIN;

ALTER TABLE entrevistas ADD COLUMN IF NOT EXISTS motivo_cancelacion VARCHAR(40);
ALTER TABLE entrevistas ADD COLUMN IF NOT EXISTS fecha_anterior TIMESTAMPTZ;
ALTER TABLE entrevistas ADD COLUMN IF NOT EXISTS aviso_pendiente BOOLEAN NOT NULL DEFAULT FALSE;

-- Primero se suelta la restricción (todavía no acepta el estado nuevo), luego se migran los datos.
ALTER TABLE entrevistas DROP CONSTRAINT IF EXISTS entrevistas_estado_check;
UPDATE entrevistas SET estado = 'CANCELADA', motivo_cancelacion = 'Conflicto de horario', realizada = FALSE
 WHERE estado = 'CONFLICTO';
ALTER TABLE entrevistas ADD CONSTRAINT entrevistas_estado_check CHECK (estado IN (
  'POR_SOLICITAR', 'SOLICITADA', 'ACEPTADA_COLEGIO', 'CONFIRMADA', 'REALIZADA', 'CANCELADA'));

COMMIT;
