// SOLO DEMO. Se muestra únicamente si el backend responde /api/demo/estado
// (ese endpoint existe solo con DEMO_MODE=true). En la versión original da 404
// y este componente no dibuja nada.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { useSesion } from './sesion';

type Accion = 'reiniciar' | 'guardar-base';
const PALABRA: Record<Accion, string> = { reiniciar: 'REINICIAR', 'guardar-base': 'GUARDAR' };

export function useModoDemo() {
  const { data } = useQuery({
    queryKey: ['demo-estado'],
    queryFn: () => api.get<{ demo: boolean }>('/demo/estado').catch(() => ({ demo: false })),
    retry: false, staleTime: Infinity,
  });
  return !!data?.demo;
}

export function BannerDemo() {
  if (!useModoDemo()) return null;
  return <div className="border-b border-amber-200 bg-amber-50 px-6 py-1 text-xs text-amber-900">Modo demostración: los datos son de prueba y se pueden reiniciar.</div>;
}

export function BotonDemo() {
  const demo = useModoDemo();
  const { soloLectura } = useSesion();
  const [accion, setAccion] = useState<Accion | null>(null);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [trabajando, setTrabajando] = useState(false);
  if (!demo || soloLectura) return null;

  const cerrar = () => { setAccion(null); setTexto(''); setError(''); };
  const ejecutar = async () => {
    if (!accion) return;
    setTrabajando(true); setError('');
    try {
      await api.post(`/demo/${accion}`, { confirmacion: texto });
      window.location.assign('/');
    } catch (e: any) {
      setError(e?.message ?? 'No se pudo completar.');
      setTrabajando(false);
    }
  };

  return (
    <>
      <div className="px-2 pb-2">
        <button onClick={() => setAccion('reiniciar')}
          className="w-full rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100">
          Reiniciar datos de la demo
        </button>
      </div>
      {accion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={cerrar}>
          <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-base font-semibold text-gray-900">
              {accion === 'reiniciar' ? 'Reiniciar los datos de la demo' : 'Guardar el estado actual como base'}
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              {accion === 'reiniciar'
                ? 'Se borrarán todos los datos actuales y se volverá al estado inicial de la demo. Esto no se puede deshacer.'
                : 'El estado actual pasará a ser el punto al que vuelve "Reiniciar". La base anterior se pierde.'}
            </p>
            <label className="mt-4 block text-sm text-gray-700">
              Escribe <strong>{PALABRA[accion]}</strong> para confirmar
              <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm" />
            </label>
            {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
            <div className="mt-4 flex items-center justify-between">
              <button className="text-xs text-gray-500 underline"
                onClick={() => { setAccion(accion === 'reiniciar' ? 'guardar-base' : 'reiniciar'); setTexto(''); setError(''); }}>
                {accion === 'reiniciar' ? 'Guardar estado actual como base' : 'Volver a reiniciar'}
              </button>
              <div className="flex gap-2">
                <button onClick={cerrar} className="rounded-md border border-gray-300 px-3 py-1.5 text-sm">Cancelar</button>
                <button onClick={ejecutar} disabled={texto !== PALABRA[accion] || trabajando}
                  className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40">
                  {trabajando ? 'Trabajando…' : accion === 'reiniciar' ? 'Reiniciar' : 'Guardar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
