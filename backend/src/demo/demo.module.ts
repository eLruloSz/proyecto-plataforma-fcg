import { BadRequestException, Body, Controller, Get, Injectable, Logger, Module, OnModuleInit, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { DataSource } from 'typeorm';
import { SoloEquipo } from '../auth/public.decorator';

/**
 * SOLO PARA LA DEMO. Este módulo se carga únicamente si DEMO_MODE=true
 * (ver app.module.ts); esa variable solo se define en demo/docker-compose.demo.yml.
 * En la versión original estos endpoints no existen (404).
 *
 * Funcionamiento: al arrancar guarda una copia de los datos en el esquema
 * "demo_base". "Reiniciar" borra los datos actuales y los vuelve a cargar desde
 * esa copia. No toca la estructura (tablas) de la base.
 */
const ESQUEMA_BASE = 'demo_base';

export function modoDemoActivo(): boolean {
  return process.env.DEMO_MODE === 'true';
}

@Injectable()
export class DemoService implements OnModuleInit {
  private readonly log = new Logger('DEMO');
  constructor(private readonly ds: DataSource) {}

  async onModuleInit() {
    if (!modoDemoActivo()) return;
    if (!(await this.hayBase())) {
      await this.guardarBase();
      this.log.warn('MODO DEMO activo: se guardó el estado actual como base de reinicio.');
    } else {
      this.log.warn('MODO DEMO activo: ya existe una base de reinicio.');
    }
  }

  async hayBase(): Promise<boolean> {
    const [r] = await this.ds.query(`SELECT COUNT(*)::int AS n FROM information_schema.schemata WHERE schema_name = $1`, [ESQUEMA_BASE]);
    return r.n > 0;
  }

  private async tablas(): Promise<string[]> {
    const r = await this.ds.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`);
    return r.map((x: { tablename: string }) => x.tablename);
  }

  /** Guarda los datos actuales como la nueva "base" a la que vuelve el reinicio. */
  async guardarBase() {
    if (!modoDemoActivo()) throw new BadRequestException('No disponible.');
    const tablas = await this.tablas();
    await this.ds.transaction(async (m) => {
      await m.query(`DROP SCHEMA IF EXISTS ${ESQUEMA_BASE} CASCADE`);
      await m.query(`CREATE SCHEMA ${ESQUEMA_BASE}`);
      for (const t of tablas) await m.query(`CREATE TABLE ${ESQUEMA_BASE}."${t}" AS TABLE public."${t}"`);
    });
    return { ok: true, tablas: tablas.length };
  }

  /** Borra los datos y los restaura desde la base guardada. Todo en una transacción: o queda completo o no cambia nada. */
  async reiniciar() {
    if (!modoDemoActivo()) throw new BadRequestException('No disponible.');
    if (!(await this.hayBase())) throw new BadRequestException('No hay una base guardada para restaurar.');
    const publicas = new Set(await this.tablas());
    const enBase: string[] = (await this.ds.query(`SELECT tablename FROM pg_tables WHERE schemaname = $1`, [ESQUEMA_BASE]))
      .map((x: { tablename: string }) => x.tablename);
    const tablas = enBase.filter((t) => publicas.has(t));

    await this.ds.transaction(async (m) => {
      // Desactiva las llaves foráneas/triggers solo durante esta transacción.
      await m.query(`SET LOCAL session_replication_role = replica`);
      await m.query(`TRUNCATE ${[...publicas].map((t) => `public."${t}"`).join(', ')} RESTART IDENTITY CASCADE`);
      for (const t of tablas) {
        const cols: string[] = (await m.query(
          `SELECT b.column_name FROM information_schema.columns b
             JOIN information_schema.columns p
               ON p.table_schema = 'public' AND p.table_name = b.table_name AND p.column_name = b.column_name
            WHERE b.table_schema = $1 AND b.table_name = $2 AND p.is_generated = 'NEVER'`,
          [ESQUEMA_BASE, t],
        )).map((c: { column_name: string }) => `"${c.column_name}"`);
        if (!cols.length) continue;
        await m.query(`INSERT INTO public."${t}" (${cols.join(', ')}) OVERRIDING SYSTEM VALUE SELECT ${cols.join(', ')} FROM ${ESQUEMA_BASE}."${t}"`);
      }
      // Reajusta los contadores de id para que los registros nuevos no choquen.
      for (const t of tablas) {
        const seqs = await m.query(
          `SELECT a.attname AS col, pg_get_serial_sequence(format('%I.%I', 'public', $1::text), a.attname) AS seq
             FROM pg_attribute a WHERE a.attrelid = format('%I.%I', 'public', $1::text)::regclass AND a.attnum > 0 AND NOT a.attisdropped`,
          [t],
        );
        for (const s of seqs) {
          if (!s.seq) continue;
          await m.query(`SELECT setval($1, COALESCE((SELECT MAX("${s.col}") FROM public."${t}"), 0) + 1, false)`, [s.seq]);
        }
      }
    });
    this.log.warn('Datos de la demo reiniciados desde la base guardada.');
    return { ok: true, tablas: tablas.length };
  }
}

class ConfirmarDto {
  @IsString() confirmacion!: string;
}

@ApiTags('demo')
@ApiBearerAuth()
@Controller('demo')
export class DemoController {
  constructor(private readonly svc: DemoService) {}

  @Get('estado')
  async estado() {
    return { demo: true, tieneBase: await this.svc.hayBase() };
  }

  @SoloEquipo()
  @Post('reiniciar')
  async reiniciar(@Body() dto: ConfirmarDto) {
    if (dto.confirmacion !== 'REINICIAR') throw new BadRequestException('Escribe REINICIAR para confirmar.');
    return this.svc.reiniciar();
  }

  @SoloEquipo()
  @Post('guardar-base')
  async guardarBase(@Body() dto: ConfirmarDto) {
    if (dto.confirmacion !== 'GUARDAR') throw new BadRequestException('Escribe GUARDAR para confirmar.');
    return this.svc.guardarBase();
  }
}

@Module({ controllers: [DemoController], providers: [DemoService] })
export class DemoModule {}
