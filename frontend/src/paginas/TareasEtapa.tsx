import { createContext, useContext, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, TareasEtapa as T } from '../api';
import { useEtapa } from '../etapa';
import { TerminarEtapa } from './TerminarEtapa';

// --- Panel fijo de tareas --------------------------------------------------
// "Qué hacer ahora" se puede fijar al costado derecho: así queda a la vista en
// todas las páginas (Invitados, Comunicación, etc.), no solo en el Inicio.
// La preferencia se recuerda en este navegador.

const CLAVE_FIJO = 'becas_tareas_fijas';
const CLAVE_MINIMIZADO = 'becas_tareas_minimizadas';
const leer = (k: string) => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
const guardar = (k: string, v: boolean) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* sin almacenamiento */ } };

interface EstadoPanel {
  fijo: boolean;
  setFijo: (v: boolean) => void;
  minimizado: boolean;
  setMinimizado: (v: boolean) => void;
}
const PanelCtx = createContext<EstadoPanel>({ fijo: false, setFijo: () => {}, minimizado: false, setMinimizado: () => {} });
export const usePanelTareas = () => useContext(PanelCtx);

/** Estado del panel fijo; lo crea el Layout y lo comparte con las páginas. */
export function useEstadoPanelTareas(): EstadoPanel {
  const [fijo, setFijoEstado] = useState(() => leer(CLAVE_FIJO));
  const [minimizado, setMinimizadoEstado] = useState(() => leer(CLAVE_MINIMIZADO));
  return {
    fijo, minimizado,
    setFijo: (v) => { guardar(CLAVE_FIJO, v); setFijoEstado(v); if (v) { guardar(CLAVE_MINIMIZADO, false); setMinimizadoEstado(false); } },
    setMinimizado: (v) => { guardar(CLAVE_MINIMIZADO, v); setMinimizadoEstado(v); },
  };
}
export const ProveedorPanelTareas = PanelCtx.Provider;

/** Tareas de la etapa que se está mirando (la en curso o una en consulta). */
export function useTareasEtapa() {
  const { vista } = useEtapa();
  return useQuery({
    queryKey: ['tareas', vista?.id], enabled: !!vista,
    queryFn: () => api.get<T>(`/dashboard/tareas?etapaId=${vista!.id}`),
  });
}

/**
 * Checklist de lo que hay que hacer en la etapa, en formato compacto. Cada fila
 * lleva directo a donde se hace la tarea. Con el botón 📌 se fija al costado.
 */
export function Tareas({ t, consultando, onTerminar, enPanel }: {
  t: T; consultando: boolean; onTerminar: () => void; enPanel?: boolean;
}) {
  const { fijo, setFijo, setMinimizado } = usePanelTareas();
  const hechas = t.tareas.filter((x) => x.hecha).length;
  return (
    <section className="tarjeta overflow-hidden" aria-label="Tareas de la etapa">
      <div className="px-4 pb-3 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="subtitulo">Qué hacer ahora</h2>
          <div className="flex items-center gap-1.5">
            <span className="text-xs tabular-nums text-gray-500">{hechas}/{t.tareas.length}</span>
            {enPanel && (
              <button type="button" onClick={() => setMinimizado(true)} title="Ocultar el panel (queda una pestaña al costado)"
                className="rounded px-1.5 py-0.5 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-900" aria-label="Ocultar el panel de tareas">»</button>
            )}
            <button type="button" onClick={() => setFijo(!fijo)} aria-pressed={fijo}
              title={fijo ? 'Soltar: el cuadro vuelve a verse solo en el Inicio' : 'Fijar: el cuadro queda al costado en todas las páginas'}
              className={`rounded-md border px-1.5 py-0.5 text-xs ${fijo ? 'border-marca-700 bg-marca-700 text-white' : 'border-gray-200 text-gray-500 hover:border-marca-200 hover:bg-marca-50 hover:text-marca-800'}`}>
              📌 {fijo ? 'Fijado' : 'Fijar'}
            </button>
          </div>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuenow={hechas} aria-valuemax={t.tareas.length}>
          <div className="h-full rounded-full bg-green-600 transition-all" style={{ width: `${(hechas / Math.max(1, t.tareas.length)) * 100}%` }} />
        </div>
      </div>
      <ol className="border-t border-gray-100">
        {t.tareas.map((x, i) => {
          const contenido = (
            <>
              <span className={`mt-px flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${x.hecha ? 'bg-green-600 text-white' : 'border-[1.5px] border-gray-300 text-gray-500'}`}>
                {x.hecha ? '✓' : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm leading-snug ${x.hecha ? 'text-gray-400 line-through decoration-gray-300' : 'text-gray-900'}`}>{x.titulo}</span>
                {!x.hecha && <span className="block text-xs text-gray-500">{x.detalle}</span>}
              </span>
              {x.accion && <span className="mt-px text-sm text-gray-300 transition-colors group-hover:text-marca-700" aria-hidden="true">→</span>}
            </>
          );
          const clase = 'group flex items-start gap-2.5 px-4 py-2';
          return (
            <li key={x.clave}>
              {x.accion
                ? <Link to={x.accion.ruta} title={x.accion.texto} className={`${clase} hover:bg-gray-50`}>{contenido}</Link>
                : <div className={clase}>{contenido}</div>}
            </li>
          );
        })}
      </ol>
      {!consultando && (
        <div className={`space-y-2 border-t px-4 py-3 ${t.lista ? 'border-green-200 bg-green-50' : 'border-gray-100 bg-gray-50/60'}`}>
          <p className={`text-xs ${t.lista ? 'font-medium text-green-800' : 'text-gray-500'}`}>
            {t.lista
              ? (t.siguiente ? 'Todo listo para avanzar a la etapa siguiente.' : 'Todo listo: es la última etapa.')
              : 'Cuando termines estas tareas, avanza a la etapa siguiente.'}
          </p>
          <button className={`w-full ${t.lista ? 'btn-primario' : 'btn-secundario btn-chico'}`} onClick={onTerminar}
            title={t.siguiente ? `Terminar etapa y pasar a ${t.siguiente.nombre}` : undefined}>
            {t.siguiente ? `Pasar a ${t.siguiente.nombre}` : 'Terminar la última etapa y cerrar el concurso'}
          </button>
        </div>
      )}
    </section>
  );
}

/** Columna derecha del Layout cuando el cuadro está fijado (o su pestaña, si está oculto). */
export function PanelTareasFijo() {
  const { fijo, minimizado, setMinimizado } = usePanelTareas();
  const { consultando } = useEtapa();
  const { data: t, refetch } = useTareasEtapa();
  const [terminando, setTerminando] = useState(false);
  // El panel fijado no se vuelve a montar al cambiar de página: se recalcula en cada cambio de página.
  const { pathname } = useLocation();
  useEffect(() => { if (fijo) void refetch(); }, [pathname, fijo, refetch]);
  if (!fijo) return null;

  if (minimizado) {
    const hechas = t ? t.tareas.filter((x) => x.hecha).length : 0;
    return (
      <button type="button" onClick={() => setMinimizado(false)} title="Mostrar las tareas de la etapa"
        className="flex w-9 flex-shrink-0 flex-col items-center gap-2 border-l border-gray-200 bg-gray-50/80 py-4 text-xs text-gray-600 hover:bg-marca-50 hover:text-marca-800">
        <span aria-hidden="true">«</span>
        <span className="[writing-mode:vertical-rl] rotate-180 font-medium tracking-wide">Qué hacer ahora</span>
        {t && <span className="rounded-full bg-white px-1 py-0.5 tabular-nums ring-1 ring-gray-200">{hechas}/{t.tareas.length}</span>}
      </button>
    );
  }

  return (
    <aside className="w-80 flex-shrink-0 overflow-y-auto border-l border-gray-200 bg-gray-50/60 p-3" aria-label="Panel de tareas fijado">
      {t
        ? <Tareas t={t} consultando={consultando} enPanel onTerminar={() => setTerminando(true)} />
        : <div className="tarjeta p-4 text-sm text-gray-400">Cargando tareas…</div>}
      {terminando && t && <TerminarEtapa etapaId={t.etapa.id} onCerrar={() => setTerminando(false)} />}
    </aside>
  );
}
