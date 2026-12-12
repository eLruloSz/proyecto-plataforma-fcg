import { createContext, useContext } from 'react';
import type { Etapa } from './api';

/**
 * Etapa en curso y etapa que se está mirando.
 *
 * La etapa en curso es la ACTIVA del proceso. Se puede "mirar" una etapa ya
 * terminada (modo consulta) sin retroceder el proceso: el menú y el Inicio
 * muestran entonces lo de esa etapa, con un aviso para volver.
 */
export type TipoEtapa = 'INVITACION' | 'ENCUENTRO' | 'PRESELECCION' | 'ENTREVISTA' | 'GENERAL';

export function tipoEtapa(e: Pick<Etapa, 'clave' | 'orden'>): TipoEtapa {
  if (e.clave === 'ENCUENTRO') return 'ENCUENTRO';
  if (e.clave === 'PRESELECCION') return 'PRESELECCION';
  if (e.clave === 'ENTREVISTA' || e.clave === 'ENTREVISTA_COMITE') return 'ENTREVISTA';
  if (e.orden === 1) return 'INVITACION';
  return 'GENERAL';
}

/** Quita el " · Ronda N" del nombre de una etapa con rondas: "Preselección N°2 · Ronda 2" → "Preselección N°2". */
export const nombreBase = (nombre: string) => nombre.replace(/\s*·\s*Ronda\s*\d+\s*$/i, '');

/**
 * Nombre corto de una etapa de entrevista para botones: "Preselección N°2" → "Preselección",
 * "Preselección N°2 · Ronda 2" → "Preselección R2", "Selección de becarios" → "Selección".
 */
export const etiquetaEntrevista = (nombre: string) => {
  const ronda = nombre.match(/·\s*Ronda\s*(\d+)\s*$/i)?.[1];
  const corto = nombreBase(nombre).replace(/^Preselección.*/i, 'Preselección').replace(/^Selección.*/i, 'Selección');
  return ronda ? `${corto} R${ronda}` : corto;
};

/** Una etapa tal como se ve en la barra: una etapa sola o las rondas de una misma etapa (ej. entrevistas ronda 1 y 2). */
export interface GrupoEtapas { nombre: string; estado: Etapa['estado']; etapas: Etapa[] }

/** Junta las rondas consecutivas de una misma etapa para mostrarlas como una sola en la barra. */
export function agruparEtapas(etapas: Etapa[]): GrupoEtapas[] {
  const grupos: Etapa[][] = [];
  for (const e of etapas) {
    const previo = grupos[grupos.length - 1];
    if (e.ronda && previo?.[0].ronda && previo[0].clave === e.clave) previo.push(e);
    else grupos.push([e]);
  }
  return grupos.map((g) => ({
    etapas: g,
    nombre: g[0].ronda ? nombreBase(g[0].nombre) : g[0].nombre,
    estado: g.some((x) => x.estado === 'ACTIVA') ? 'ACTIVA' : g.every((x) => x.estado === 'CERRADA') ? 'CERRADA' : 'PENDIENTE',
  }));
}

export interface ItemMenu { a: string; texto: string; /** Solo lo ve el equipo (no las cuentas de solo lectura). */ soloEquipo?: boolean }

/**
 * Lo que se trabaja en cada etapa (el menú muestra solo esto, además de Inicio, Comunicación y
 * Seguimiento por liceo, que se ven en todas las etapas y viven en Layout.tsx).
 */
export function menuDeEtapa(e: Etapa): ItemMenu[] {
  const avance = `/avance/${e.id}`;
  switch (tipoEtapa(e)) {
    case 'INVITACION':
      return [
        { a: '/liceos', texto: 'Liceos y nóminas' },
        { a: '/invitados', texto: 'Invitados' },
        { a: avance, texto: 'Quién avanza' },
      ];
    case 'ENCUENTRO':
      return [{ a: avance, texto: 'Encuentro online' }];
    case 'PRESELECCION':
      return [
        { a: '/cartolas', texto: 'Cartolas RSH', soloEquipo: true },
        { a: avance, texto: 'Postulantes y ranking' },
      ];
    case 'ENTREVISTA':
      return [
        { a: `/entrevistas/${e.id}`, texto: 'Calendario de entrevistas' },
        // La última etapa suma la pantalla donde la dirección revisa a los finalistas y decide la beca.
        ...(e.clave === 'ENTREVISTA_COMITE' ? [{ a: `/seleccion/${e.id}`, texto: 'Selección final' }] : []),
        { a: avance, texto: 'Resultados' },
      ];
    default:
      return [{ a: avance, texto: 'Estudiantes de la etapa' }];
  }
}

/** Plantillas de correo que se usan en cada etapa (se sugieren primero al escribir). */
export const PROPOSITOS_DE_ETAPA: Record<TipoEtapa, string[]> = {
  INVITACION: ['PRESENTACION', 'SOLICITUD_NOTAS', 'SOLICITUD_CONTACTOS', 'INVITACION_ESTUDIANTES', 'AGRADECIMIENTO'],
  ENCUENTRO: ['OTRO', 'AVISO_RESULTADO'],
  PRESELECCION: ['OTRO', 'AVISO_RESULTADO', 'INFORME_LICEO'],
  ENTREVISTA: ['SOLICITUD_ENTREVISTA', 'CONFIRMACION_ENTREVISTA', 'AVISO_RESULTADO', 'INFORME_DIRECTIVOS', 'INFORME_LICEO', 'OTRO'],
  GENERAL: ['AVISO_RESULTADO', 'OTRO'],
};

export interface ContextoEtapa {
  /** Etapa ACTIVA del proceso. */
  actual: Etapa | null;
  /** Etapa que se está mirando (la actual, salvo en modo consulta). */
  vista: Etapa | null;
  /** true si se está mirando una etapa distinta de la actual. */
  consultando: boolean;
  /** Mirar otra etapa (null = volver a la actual). */
  verEtapa: (id: string | null) => void;
}

export const EtapaCtx = createContext<ContextoEtapa>({ actual: null, vista: null, consultando: false, verEtapa: () => {} });
export const useEtapa = () => useContext(EtapaCtx);