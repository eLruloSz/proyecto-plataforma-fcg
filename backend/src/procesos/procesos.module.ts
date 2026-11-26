import {
  Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param,
  ParseUUIDPipe, Patch, Post, Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { DataSource } from 'typeorm';
import { ProcesoActualService } from '../common/proceso-actual.service';
import { AuditoriaService } from '../common/auditoria.service';
import { Usuario, UsuarioSesion } from '../auth/public.decorator';
import { InicioProcesoService } from './inicio-proceso.service';
import { GeneracionesModule } from '../generaciones/generaciones.module';

class ActualizarProcesoDto {
  @IsOptional() @IsString() @MaxLength(200) nombre?: string;
  @IsOptional() @Matches(/^[a-z]{1,2}$/, { message: 'El sufijo debe ser una o dos letras minúsculas.' })
  sufijoId?: string;
}

class AnioDto {
  @IsInt({ message: 'El año debe ser un número.' }) @Min(2000) @Max(2100) anio: number;
}
class IniciarProcesoDto extends AnioDto {
  /** Copiar del último proceso las etapas y los liceos que participaron (por defecto, sí). */
  @IsOptional() @IsBoolean() usarBase?: boolean;
}
class MarcarLiceoDto {
  @IsOptional() @IsBoolean() incluido?: boolean;
  @IsOptional() @IsBoolean() revisado?: boolean;
}

class NuevaEtapaDto {
  @IsString() @MinLength(1) @MaxLength(150) nombre: string;
  @IsOptional() @IsString() @MaxLength(1000) descripcion?: string;
  /** La etapa nueva queda inmediatamente después de esta. */
  @IsUUID() despuesDe: string;
  @IsOptional() @IsInt() @Min(1) cupo?: number;
}
class RondasDto {
  @IsInt({ message: 'La cantidad de rondas debe ser un número.' }) @Min(1) @Max(5) cantidad: number;
}
class EditarEtapaDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(150) nombre?: string;
  @IsOptional() @IsString() @MaxLength(1000) descripcion?: string;
  @IsOptional() @ValidateIf((o) => o.cupo !== null) @IsInt() @Min(1) cupo?: number | null;
}

/** Quita el " · Ronda N" del nombre de una etapa con rondas. */
export const nombreBase = (nombre: string) => nombre.replace(/\s*·\s*Ronda\s*\d+\s*$/i, '');

/** Clave de la etapa que se hace en rondas (la misma etapa más de una vez; por defecto, 2). */
const CLAVE_RONDAS = 'ENTREVISTA';

@Injectable()
export class ProcesosService {
  constructor(
    private readonly ds: DataSource,
    private readonly actual: ProcesoActualService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async procesoActual() {
    const p = await this.actual.obtener();
    const etapas = await this.ds.query(
      `SELECT e.id, e.orden, e.nombre, e.descripcion, e.estado, e.clave, e.ronda, e.fecha_inicio, e.fecha_fin, e.cupo,
              (SELECT COUNT(*)::int FROM postulaciones p WHERE p.etapa_id = e.id
                 AND p.estado NOT IN ('NO_CONTINUA', 'DESISTIO')) AS estudiantes,
              (SELECT COUNT(*)::int FROM requisitos_etapa r WHERE r.etapa_id = e.id AND r.activo) AS requisitos
         FROM etapas e WHERE e.proceso_id = $1 ORDER BY e.orden`,
      [p.id],
    );
    return { ...p, etapas };
  }

  async actualizar(dto: ActualizarProcesoDto, usuarioId: string) {
    const p = await this.actual.obtener();
    await this.ds.query(
      `UPDATE procesos SET nombre = COALESCE($2, nombre), sufijo_id = COALESCE($3, sufijo_id) WHERE id = $1`,
      [p.id, dto.nombre ?? null, dto.sufijoId ?? null],
    );
    await this.auditoria.registrar(usuarioId, 'ACTUALIZAR_PROCESO', 'procesos', p.id, dto);
    return this.procesoActual();
  }

  /**
   * Activa una etapa: las anteriores quedan CERRADAS (verde), la elegida
   * ACTIVA (amarillo) y las siguientes PENDIENTES (gris). Permite volver
   * atrás si se activó una etapa por error.
   */
  async activarEtapa(etapaId: string, usuarioId: string) {
    const p = await this.actual.obtener();
    await this.ds.transaction(async (em) => {
      const [e] = await em.query(`SELECT orden FROM etapas WHERE id = $1 AND proceso_id = $2`, [etapaId, p.id]);
      if (!e) throw new NotFoundException('Etapa no encontrada.');
      // Primero se libera la etapa activa (índice único de una activa por proceso).
      await em.query(`UPDATE etapas SET estado = 'PENDIENTE' WHERE proceso_id = $1 AND estado = 'ACTIVA'`, [p.id]);
      await em.query(
        `UPDATE etapas SET
           estado = CASE WHEN orden < $2 THEN 'CERRADA' WHEN orden = $2 THEN 'ACTIVA' ELSE 'PENDIENTE' END,
           fecha_inicio = CASE WHEN orden = $2 AND fecha_inicio IS NULL THEN CURRENT_DATE ELSE fecha_inicio END,
           fecha_fin = CASE WHEN orden < $2 AND fecha_fin IS NULL THEN CURRENT_DATE
                            WHEN orden >= $2 THEN NULL ELSE fecha_fin END
         WHERE proceso_id = $1`,
        [p.id, e.orden],
      );
    });
    await this.auditoria.registrar(usuarioId, 'ACTIVAR_ETAPA', 'etapas', etapaId);
    return this.procesoActual();
  }

  /**
   * Inserta una etapa nueva justo después de otra (ej. entre la 2 y la 3).
   * Las siguientes se corren un lugar. Si la etapa nueva queda antes de la
   * etapa activa, queda como cerrada; si no, como pendiente.
   */
  async crearEtapa(dto: NuevaEtapaDto, usuarioId: string) {
    const p = await this.actual.obtener();
    await this.ds.transaction(async (em) => {
      const [base] = await em.query(`SELECT orden FROM etapas WHERE id = $1 AND proceso_id = $2`, [dto.despuesDe, p.id]);
      if (!base) throw new NotFoundException('Etapa no encontrada.');
      await em.query(`SET CONSTRAINTS ux_etapas_orden DEFERRED`);
      await em.query(`UPDATE etapas SET orden = orden + 1 WHERE proceso_id = $1 AND orden > $2`, [p.id, base.orden]);
      const [{ hay_posterior_iniciada }] = await em.query(
        `SELECT EXISTS (SELECT 1 FROM etapas WHERE proceso_id = $1 AND orden > $2 AND estado <> 'PENDIENTE') AS hay_posterior_iniciada`,
        [p.id, base.orden + 1]);
      await em.query(
        `INSERT INTO etapas (proceso_id, orden, nombre, descripcion, estado, cupo) VALUES ($1, $2, $3, $4, $5, $6)`,
        [p.id, base.orden + 1, dto.nombre.trim(), dto.descripcion ?? null, hay_posterior_iniciada ? 'CERRADA' : 'PENDIENTE', dto.cupo ?? null]);
    });
    await this.auditoria.registrar(usuarioId, 'CREAR_ETAPA', 'procesos', p.id, dto);
    return this.procesoActual();
  }

  /**
   * Cambia en cuántas rondas se hace la etapa de entrevistas este año (por
   * defecto, 2). Solo mientras esa etapa está en curso: se agregan rondas al
   * final o se quitan las últimas, siempre que no hayan comenzado. La ronda
   * siguiente recibe solo a los que avanzan en la anterior. Con una sola ronda,
   * la etapa deja de llamarse "Ronda".
   */
  async cambiarRondas(cantidad: number, usuarioId: string) {
    const p = await this.actual.obtener();
    await this.ds.transaction(async (em) => {
      const rondas = await em.query(
        `SELECT e.id, e.orden, e.nombre, e.descripcion, e.estado, e.cupo, e.horas_entrevista,
                (SELECT COUNT(*) FROM postulaciones x WHERE x.etapa_id = e.id)::int
                  + (SELECT COUNT(*) FROM resultados_etapa r WHERE r.etapa_id = e.id)::int
                  + (SELECT COUNT(*) FROM entrevistas en WHERE en.etapa_id = e.id)::int AS uso
           FROM etapas e WHERE e.proceso_id = $1 AND e.clave = $2 ORDER BY e.orden`,
        [p.id, CLAVE_RONDAS]);
      if (!rondas.length) throw new NotFoundException('El proceso no tiene etapa de entrevistas.');
      if (!rondas.some((r: any) => r.estado === 'ACTIVA')) {
        throw new ConflictException('Las rondas solo se pueden cambiar mientras la etapa de entrevistas está en curso.');
      }
      const base = nombreBase(rondas[0].nombre);
      await em.query(`SET CONSTRAINTS ux_etapas_orden DEFERRED`);

      if (cantidad < rondas.length) {
        const sobran = rondas.slice(cantidad);
        const iniciada = sobran.find((r: any) => r.estado !== 'PENDIENTE' || r.uso > 0);
        if (iniciada) throw new ConflictException(`No se puede quitar la ${iniciada.nombre}: ya comenzó o tiene estudiantes.`);
        // El cupo final (ej. 20 finalistas) pasa a la nueva última ronda si esta no tiene uno.
        const cupoFinal = sobran[sobran.length - 1].cupo;
        await em.query(`DELETE FROM etapas WHERE id = ANY($1::uuid[])`, [sobran.map((r: any) => r.id)]);
        await em.query(
          `UPDATE etapas SET orden = orden - $3 WHERE proceso_id = $1 AND orden > $2`,
          [p.id, sobran[0].orden, sobran.length]);
        if (cupoFinal) await em.query(`UPDATE etapas SET cupo = COALESCE(cupo, $2) WHERE id = $1`, [rondas[cantidad - 1].id, cupoFinal]);
      } else {
        const ultima = rondas[rondas.length - 1];
        const nuevas = cantidad - rondas.length;
        await em.query(`UPDATE etapas SET orden = orden + $3 WHERE proceso_id = $1 AND orden > $2`, [p.id, ultima.orden, nuevas]);
        for (let k = 1; k <= nuevas; k++) {
          await em.query(
            `INSERT INTO etapas (proceso_id, orden, nombre, descripcion, estado, clave, ronda, horas_entrevista)
             VALUES ($1, $2, $3, $4, 'PENDIENTE', $5, $6, $7)`,
            [p.id, ultima.orden + k, `${base} · Ronda ${rondas.length + k}`, ultima.descripcion, CLAVE_RONDAS,
              100 + rondas.length + k, ultima.horas_entrevista]);
        }
        // El cupo final (ej. 20 finalistas) pasa a la nueva última ronda.
        if (ultima.cupo) {
          await em.query(`UPDATE etapas SET cupo = NULL WHERE id = $1`, [ultima.id]);
          await em.query(`UPDATE etapas SET cupo = $3 WHERE proceso_id = $1 AND orden = $2`, [p.id, ultima.orden + nuevas, ultima.cupo]);
        }
      }

      // Numeración y nombres finales ("Ronda 1", "Ronda 2"…; sin "Ronda" si queda una sola).
      await em.query(`UPDATE etapas SET ronda = COALESCE(ronda, 0) + 200 WHERE proceso_id = $1 AND clave = $2`, [p.id, CLAVE_RONDAS]);
      await em.query(
        `WITH x AS (SELECT id, ROW_NUMBER() OVER (ORDER BY orden) AS n, COUNT(*) OVER () AS total
                      FROM etapas WHERE proceso_id = $1 AND clave = $2)
         UPDATE etapas t SET
           ronda = CASE WHEN x.total > 1 THEN x.n END,
           nombre = $3 || CASE WHEN x.total > 1 THEN ' · Ronda ' || x.n ELSE '' END
         FROM x WHERE x.id = t.id`,
        [p.id, CLAVE_RONDAS, base]);
    });
    await this.auditoria.registrar(usuarioId, 'CAMBIAR_RONDAS', 'procesos', p.id, { cantidad });
    return this.procesoActual();
  }

  async editarEtapa(id: string, dto: EditarEtapaDto, usuarioId: string) {
    const p = await this.actual.obtener();
    const [e] = await this.ds.query(`SELECT 1 FROM etapas WHERE id = $1 AND proceso_id = $2`, [id, p.id]);
    if (!e) throw new NotFoundException('Etapa no encontrada.');
    await this.ds.query(
      `UPDATE etapas SET nombre = COALESCE($2, nombre), descripcion = COALESCE($3, descripcion),
              cupo = CASE WHEN $4::boolean THEN $5::int ELSE cupo END
        WHERE id = $1`,
      [id, dto.nombre?.trim() ?? null, dto.descripcion ?? null, dto.cupo !== undefined, dto.cupo ?? null]);
    await this.auditoria.registrar(usuarioId, 'EDITAR_ETAPA', 'etapas', id, dto);
    return this.procesoActual();
  }

  /** Solo se puede eliminar una etapa vacía (sin estudiantes ni resultados) y que no esté activa. */
  async eliminarEtapa(id: string, usuarioId: string) {
    const p = await this.actual.obtener();
    await this.ds.transaction(async (em) => {
      const [e] = await em.query(
        `SELECT e.orden, e.estado, e.clave, e.ronda,
                (SELECT COUNT(*) FROM postulaciones x WHERE x.etapa_id = e.id)::int AS estudiantes,
                (SELECT COUNT(*) FROM resultados_etapa r WHERE r.etapa_id = e.id)::int AS resultados,
                (SELECT COUNT(*) FROM etapas o WHERE o.proceso_id = e.proceso_id)::int AS total
           FROM etapas e WHERE e.id = $1 AND e.proceso_id = $2`, [id, p.id]);
      if (!e) throw new NotFoundException('Etapa no encontrada.');
      if (e.estado === 'ACTIVA') throw new ConflictException('No se puede eliminar la etapa activa.');
      if (e.ronda) throw new ConflictException('Las rondas de entrevistas se cambian desde la etapa de entrevistas, mientras está en curso.');
      if (e.estudiantes || e.resultados) throw new ConflictException('La etapa tiene estudiantes o resultados registrados; no se puede eliminar.');
      if (e.total <= 1) throw new ConflictException('El proceso debe tener al menos una etapa.');
      await em.query(`SET CONSTRAINTS ux_etapas_orden DEFERRED`);
      await em.query(`DELETE FROM etapas WHERE id = $1`, [id]);
      await em.query(`UPDATE etapas SET orden = orden - 1 WHERE proceso_id = $1 AND orden > $2`, [p.id, e.orden]);
    });
    await this.auditoria.registrar(usuarioId, 'ELIMINAR_ETAPA', 'etapas', id);
    return this.procesoActual();
  }
}

@ApiTags('procesos')
@ApiBearerAuth()
@Controller('proceso')
export class ProcesosController {
  constructor(private readonly svc: ProcesosService, private readonly inicio: InicioProcesoService) {}

  // --- Inicio y cierre del proceso anual --------------------------------------
  @Get('inicio')
  estadoInicio() {
    return this.inicio.estado();
  }

  @Post('borrador')
  crearBorrador(@Body() dto: IniciarProcesoDto, @Usuario() u: UsuarioSesion) {
    return this.inicio.crearBorrador(dto.anio, u.id, dto.usarBase ?? true);
  }

  @Patch('borrador')
  cambiarAnio(@Body() dto: AnioDto, @Usuario() u: UsuarioSesion) {
    return this.inicio.cambiarAnio(dto.anio, u.id);
  }

  /** Volver atrás: descarta el proceso en preparación. */
  @Delete('borrador')
  descartarBorrador(@Usuario() u: UsuarioSesion) {
    return this.inicio.descartarBorrador(u.id);
  }

  @Put('borrador/liceos/:liceoId')
  marcarLiceo(@Param('liceoId', ParseUUIDPipe) liceoId: string, @Body() dto: MarcarLiceoDto, @Usuario() u: UsuarioSesion) {
    return this.inicio.marcarLiceo(liceoId, dto, u.id);
  }

  @Post('borrador/confirmar')
  @HttpCode(200)
  confirmar(@Usuario() u: UsuarioSesion) {
    return this.inicio.confirmar(u.id);
  }

  @Post('cerrar')
  @HttpCode(200)
  cerrar(@Body() dto: AnioDto, @Usuario() u: UsuarioSesion) {
    return this.inicio.cerrar(dto.anio, u.id);
  }

  // --- Proceso activo y sus etapas -------------------------------------------

  @Get()
  actual() {
    return this.svc.procesoActual();
  }

  @Patch()
  actualizar(@Body() dto: ActualizarProcesoDto, @Usuario() u: UsuarioSesion) {
    return this.svc.actualizar(dto, u.id);
  }

  @Post('etapas')
  crearEtapa(@Body() dto: NuevaEtapaDto, @Usuario() u: UsuarioSesion) {
    return this.svc.crearEtapa(dto, u.id);
  }

  @Patch('etapas/:id')
  editarEtapa(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EditarEtapaDto, @Usuario() u: UsuarioSesion) {
    return this.svc.editarEtapa(id, dto, u.id);
  }

  /** En cuántas rondas se hace la etapa de entrevistas (solo mientras está en curso). */
  @Put('rondas-entrevista')
  cambiarRondas(@Body() dto: RondasDto, @Usuario() u: UsuarioSesion) {
    return this.svc.cambiarRondas(dto.cantidad, u.id);
  }

  @Delete('etapas/:id')
  eliminarEtapa(@Param('id', ParseUUIDPipe) id: string, @Usuario() u: UsuarioSesion) {
    return this.svc.eliminarEtapa(id, u.id);
  }

  @Post('etapas/:id/activar')
  @HttpCode(200)
  activar(@Param('id', ParseUUIDPipe) id: string, @Usuario() u: UsuarioSesion) {
    return this.svc.activarEtapa(id, u.id);
  }
}

@Module({ imports: [GeneracionesModule], controllers: [ProcesosController], providers: [ProcesosService, InicioProcesoService] })
export class ProcesosModule {}