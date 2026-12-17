import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * Carga la base de datos al arrancar el backend, para hostings sin acceso por
 * consola (como el cPanel de la fundación): ejecuta en orden los scripts de
 * db/ (01_schema.sql, 02_..., 03_...) que todavía no se hayan aplicado y anota
 * cada uno en la tabla `migraciones_aplicadas`. Así, al subir una versión
 * nueva con scripts nuevos (32_..., 33_...), basta con reiniciar la app.
 *
 * Solo se usa con MIGRAR_AL_INICIAR=true. En desarrollo la base la carga
 * docker compose, como siempre.
 *
 * - 02_datos_demo.sql se reemplaza por db/produccion/02_datos_iniciales.sql,
 *   salvo que MIGRAR_DATOS_DEMO=true (ambiente de prueba con datos ficticios).
 * - Si la base ya tiene tablas pero no el registro (se cargó a mano), no hace
 *   nada y avisa, para no ejecutar dos veces los mismos scripts.
 * - Si un script falla, el backend no arranca y el error queda en el log.
 */
export async function aplicarMigraciones(ds: DataSource, carpeta: string, conDatosDemo: boolean): Promise<void> {
  const log = new Logger('Migraciones');
  if (!existsSync(carpeta)) throw new Error(`No existe la carpeta de scripts SQL: ${carpeta} (revisa DB_SCRIPTS_DIR).`);

  const [{ existe }] = await ds.query(`SELECT to_regclass('public.migraciones_aplicadas') IS NOT NULL AS existe`);
  if (!existe) {
    const [{ cargada }] = await ds.query(`SELECT to_regclass('public.usuarios') IS NOT NULL AS cargada`);
    if (cargada) {
      log.warn('La base ya tiene tablas, pero no el registro de migraciones (se cargó a mano). No se aplica ningún script.');
      return;
    }
    await ds.query(
      `CREATE TABLE migraciones_aplicadas (archivo TEXT PRIMARY KEY, aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now())`,
    );
  }

  const filas: { archivo: string }[] = await ds.query(`SELECT archivo FROM migraciones_aplicadas`);
  const aplicadas = new Set(filas.map((f) => f.archivo));
  const pendientes = readdirSync(carpeta)
    .filter((f) => /^\d+_.+\.sql$/.test(f) && !aplicadas.has(f) && statSync(join(carpeta, f)).isFile())
    .sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b));
  if (!pendientes.length) return log.log('La base está al día.');

  for (const archivo of pendientes) {
    const produccion = archivo === '02_datos_demo.sql' && !conDatosDemo;
    const ruta = produccion ? join(carpeta, 'produccion', '02_datos_iniciales.sql') : join(carpeta, archivo);
    log.log(`Aplicando ${archivo}${produccion ? ' (datos iniciales de producción)' : ''}...`);

    // Conexión propia: varios scripts traen su BEGIN/COMMIT, y si uno falla
    // hay que deshacer lo que quedó a medias antes de devolver la conexión.
    const qr = ds.createQueryRunner();
    try {
      await qr.query(readFileSync(ruta, 'utf8'));
      await qr.query(`INSERT INTO migraciones_aplicadas (archivo) VALUES ($1)`, [archivo]);
    } catch (e) {
      await qr.query('ROLLBACK').catch(() => undefined);
      throw new Error(`Falló el script ${archivo}: ${(e as Error).message}`);
    } finally {
      await qr.release();
    }
  }
  log.log(`Listo: ${pendientes.length} script(s) aplicados.`);
}
