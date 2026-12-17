import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Genero, Participacion } from './api';

// --- Avisos flotantes ---------------------------------------------------------
type TipoAviso = 'ok' | 'error' | 'info';
const AvisoCtx = createContext<(msg: string, tipo?: TipoAviso) => void>(() => {});
export const useAviso = () => useContext(AvisoCtx);

export function ProveedorAvisos({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<{ id: number; msg: string; tipo: TipoAviso }[]>([]);
  const avisar = useCallback((msg: string, tipo: TipoAviso = 'ok') => {
    const id = Date.now() + Math.random();
    setLista((l) => [...l, { id, msg, tipo }]);
    setTimeout(() => setLista((l) => l.filter((x) => x.id !== id)), tipo === 'error' ? 6000 : 3500);
  }, []);
  const colores = { ok: 'bg-green-700', error: 'bg-red-700', info: 'bg-gray-800' };
  return (
    <AvisoCtx.Provider value={avisar}>
      {children}
      <div className="fixed bottom-5 right-5 z-50 flex max-w-sm flex-col gap-2" role="status" aria-live="polite">
        {lista.map((a) => (
          <div key={a.id} className={`${colores[a.tipo]} rounded-md px-4 py-2.5 text-sm text-white shadow-lg`}>{a.msg}</div>
        ))}
      </div>
    </AvisoCtx.Provider>
  );
}

// --- Íconos de archivo ---------------------------------------------------------
/**
 * Descargar = flecha hacia abajo. Subir un archivo (lo que antes decía «importar») = carpeta.
 * Heredan el color del botón.
 */
export function Icono({ tipo }: { tipo: 'bajar' | 'carpeta' }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" className="flex-shrink-0">
      {tipo === 'bajar'
        ? <><path d="M12 4v11" /><path d="m7 11 5 5 5-5" /><path d="M5 20h14" /></>
        : <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />}
    </svg>
  );
}

// --- Modal -------------------------------------------------------------------
/**
 * Ventana modal. Con `ajustado`, la ventana nunca es más alta que la pantalla:
 * el título y el pie (botones) quedan siempre visibles y solo se desplaza el
 * contenido del medio.
 */
export function Modal({ titulo, onCerrar, children, ancho = 'max-w-2xl', pie, ajustado = false }: {
  titulo: string; onCerrar: () => void; children: ReactNode; ancho?: string; pie?: ReactNode; ajustado?: boolean;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onCerrar]);
  // Se dibuja directo en <body> (portal): así no hereda márgenes ni estilos del contenedor
  // donde se abre (ej. el margen de «space-y-*», que dejaba una franja sin oscurecer arriba).
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-10" onMouseDown={onCerrar}>
      <div role="dialog" aria-modal="true" aria-label={titulo}
        className={`w-full ${ancho} rounded-lg bg-white text-left shadow-xl ${ajustado ? 'flex max-h-full flex-col' : ''}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <h2 className="subtitulo">{titulo}</h2>
          <button onClick={onCerrar} className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700" aria-label="Cerrar">✕</button>
        </div>
        <div className={`px-5 py-4 ${ajustado ? 'min-h-0 flex-1 overflow-y-auto' : ''}`}>{children}</div>
        {pie && <div className="flex justify-end gap-2 border-t border-gray-200 px-5 py-3">{pie}</div>}
      </div>
    </div>,
    document.body,
  );
}

// --- Tabla ancha con barra de desplazamiento también arriba ------------------
/**
 * Contenedor con desplazamiento horizontal que agrega una segunda barra arriba
 * de la tabla (fija al subir o bajar la página), sincronizada con la de abajo.
 * Así no hay que bajar hasta el final de la tabla para moverse a la derecha.
 */
export function DesplazamientoDoble({ children, className = '' }: { children: ReactNode; className?: string }) {
  const arriba = useRef<HTMLDivElement>(null);
  const abajo = useRef<HTMLDivElement>(null);
  const [medidas, setMedidas] = useState({ contenido: 0, visible: 0 });

  useEffect(() => {
    const el = abajo.current;
    if (!el) return;
    const medir = () => setMedidas({ contenido: el.scrollWidth, visible: el.clientWidth });
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);

  // Mueve una barra cuando se mueve la otra (la comparación evita el rebote).
  const seguir = (desde: HTMLDivElement | null, hacia: HTMLDivElement | null) => {
    if (desde && hacia && Math.abs(hacia.scrollLeft - desde.scrollLeft) > 1) hacia.scrollLeft = desde.scrollLeft;
  };
  const hayDesplazamiento = medidas.contenido > medidas.visible + 1;

  return (
    <>
      {hayDesplazamiento && (
        <div ref={arriba} onScroll={() => seguir(arriba.current, abajo.current)}
          className="barra-arriba sticky -top-6 z-10 overflow-x-auto overflow-y-hidden rounded-t-lg border border-b-0 border-gray-200 bg-white"
          aria-hidden="true">
          <div style={{ width: medidas.contenido, height: 1 }} />
        </div>
      )}
      <div ref={abajo} onScroll={() => seguir(abajo.current, arriba.current)}
        className={`overflow-x-auto ${hayDesplazamiento ? 'rounded-t-none' : ''} ${className}`}>
        {children}
      </div>
    </>
  );
}

// --- Etiquetas de estado -----------------------------------------------------
const TONOS = {
  verde: 'bg-green-50 text-green-800 border-green-200',
  amarillo: 'bg-yellow-50 text-yellow-800 border-yellow-200',
  rojo: 'bg-red-50 text-red-800 border-red-200',
  gris: 'bg-gray-50 text-gray-600 border-gray-200',
  azul: 'bg-blue-50 text-blue-800 border-blue-200',
};
export function Etiqueta({ tono = 'gris', children }: { tono?: keyof typeof TONOS; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-xs font-medium ${TONOS[tono]}`}>{children}</span>;
}

export function EtiquetaParticipacion({ estado }: { estado: Participacion }) {
  if (estado === 'PARTICIPA') return <Etiqueta tono="verde">Participa</Etiqueta>;
  if (estado === 'NO_PARTICIPA') return <Etiqueta tono="rojo">No participa</Etiqueta>;
  return <Etiqueta tono="gris">Sin respuesta</Etiqueta>;
}

export function Punto({ color, titulo }: { color: 'verde' | 'amarillo' | 'rojo' | 'gris'; titulo?: string }) {
  const c = { verde: 'bg-green-600', amarillo: 'bg-yellow-500', rojo: 'bg-red-600', gris: 'bg-gray-300' }[color];
  return <span title={titulo} className={`inline-block h-2.5 w-2.5 rounded-full ${c}`} />;
}

// --- Estados de carga y vacíos ----------------------------------------------
export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return <div className="py-10 text-center text-sm text-gray-400">{texto}</div>;
}
export function ErrorCarga({ error }: { error: unknown }) {
  return <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{(error as Error)?.message ?? 'Error al cargar.'}</div>;
}
export function Vacio({ children }: { children: ReactNode }) {
  return <div className="px-4 py-8 text-center text-sm text-gray-400">{children}</div>;
}
export function Caja({ tono, titulo, children }: { tono: 'amarillo' | 'rojo' | 'azul' | 'verde'; titulo?: string; children: ReactNode }) {
  const c = { amarillo: 'border-yellow-200 bg-yellow-50 text-yellow-900', rojo: 'border-red-200 bg-red-50 text-red-900', azul: 'border-blue-200 bg-blue-50 text-blue-900', verde: 'border-green-200 bg-green-50 text-green-900' }[tono];
  return (
    <div className={`rounded-md border px-4 py-3 text-sm ${c}`}>
      {titulo && <div className="mb-1 font-semibold">{titulo}</div>}
      {children}
    </div>
  );
}

// --- Formatos ----------------------------------------------------------------
export function fecha(iso: string | null | undefined, conHora = true) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('es-CL', conHora
    ? { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: 'short', year: 'numeric' });
}
export const nota = (n: number | null | undefined) => (n === null || n === undefined ? '—' : Number(n).toFixed(2).replace('.', ','));
export const nombreCompleto = (x: { nombres: string; apellido_paterno: string; apellido_materno?: string | null }) =>
  `${x.apellido_paterno}${x.apellido_materno ? ' ' + x.apellido_materno : ''}, ${x.nombres}`;

/** Dónde va un estudiante: etapa actual, resultado y documentos que le faltan. */
export function EstadoEnProceso({ i }: {
  i: { estado: string; confirmacion: string; etapa: string | null; etapa_orden: number | null; resultado_etapa: 'PASA' | 'NO_PASA' | null; resultado_confirmado: boolean; faltan: string[] };
}) {
  if (i.estado === 'BECARIO') return <Etiqueta tono="verde">Becario/a</Etiqueta>;
  if (i.estado === 'DESISTIO' || i.confirmacion === 'RECHAZADO') return <Etiqueta tono="gris">No postula</Etiqueta>;
  if (i.estado === 'NO_CONTINUA') return <span><Etiqueta tono="rojo">No continúa</Etiqueta>{i.etapa && <span className="ml-1 text-xs text-gray-400">({i.etapa})</span>}</span>;
  return (
    <div className="min-w-[140px]">
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-sm">{i.etapa_orden ? `${i.etapa_orden}. ` : ''}{i.etapa ?? '—'}</span>
        {i.resultado_etapa && !i.resultado_confirmado && (
          <Etiqueta tono={i.resultado_etapa === 'PASA' ? 'azul' : 'amarillo'}>{i.resultado_etapa === 'PASA' ? 'marcado: pasa' : 'marcado: no pasa'}</Etiqueta>
        )}
      </div>
      {i.faltan.length > 0 && <div className="text-xs text-yellow-700">Falta: {i.faltan.join(', ')}</div>}
    </div>
  );
}

/** Género de un contacto o directivo: decide si el correo dice «Estimada» o «Estimado». */
export function SelectorGenero({ id, valor, onCambio, disabled }: { id?: string; valor: Genero | '' ; onCambio: (g: Genero | '') => void; disabled?: boolean }) {
  return (
    <select id={id} className="input" value={valor} disabled={disabled} onChange={(e) => onCambio(e.target.value as Genero | '')}>
      <option value="">Sin indicar («Estimado/a»)</option>
      <option value="F">Femenino («Estimada»)</option>
      <option value="M">Masculino («Estimado»)</option>
    </select>
  );
}

/** Texto en minúsculas y sin tildes, para comparar en las búsquedas. */
const normalizarBusqueda = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Búsqueda por palabras: calza si CADA palabra escrita aparece en el texto, en cualquier orden y sin
 * importar tildes ni mayúsculas. Ej.: «lucas herrera» encuentra «Herrera Vidal, Lucas Gabriel».
 */
export function coincideBusqueda(texto: string, consulta: string): boolean {
  const t = normalizarBusqueda(texto);
  return normalizarBusqueda(consulta).split(/\s+/).filter(Boolean).every((p) => t.includes(p));
}
