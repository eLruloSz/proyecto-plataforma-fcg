#!/usr/bin/env python3
"""
Arma un Excel de ranking (formato de la fundación) con los estudiantes que hoy
están en la etapa de preselección de TU base, para probar "Subir ranking" sin
que queden filas sin cruzar.

Toma el Excel que descarga la plataforma en la etapa 3 (Avance → "Exportar a
Excel") y escribe un ranking con las dos pestañas de ponderación que usa la
fundación:
    35.40.25   académico 35 · socioeconómico 40 · compromiso 25
    35.50.15   académico 35 · socioeconómico 50 · compromiso 15

Los Id, nombres y establecimientos salen del Excel exportado, así que siempre
calzan. Los puntajes:
  * si el estudiante está en el ranking de la prueba completa
    (db/prueba-completa/3_Ranking_Preseleccion_N1_2026*.xlsx), se copian de ahí
    (mismo estudiante = mismos puntajes, aunque su Id sea otro);
  * si no, se inventan con una semilla fija a partir del Id (siempre salen iguales).

Uso (desde la raíz del repo):
  python scripts/generar_ranking_desde_export.py "<Excel exportado de la etapa 3>" [--omitir N] [--salida ruta.xlsx]

  --omitir N   deja fuera del ranking a N estudiantes al azar (para probar
               "estudiantes de la etapa que no están en el ranking").
"""
import argparse
import random
import re
import unicodedata
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Font

RAIZ = Path(__file__).resolve().parent.parent
RANKING_PRUEBA = sorted((RAIZ / 'db' / 'prueba-completa').glob('3_Ranking_Preseleccion_N1_2026*.xlsx'))

# Opciones del formulario de la fundación ("1. Colegio Parroquial de Andacollo"), por código de liceo.
COLEGIOS = [
    'Colegio Parroquial de Andacollo', 'Liceo Pedro Regalado Videla', 'Colegio de Artes Claudio Arrau',
    'Colegio Pablo Neruda', 'Instituto de Administración y Comercio IAC', 'Instituto Superior de Comercio INSUCO',
    'Liceo Carmen Rodríguez', 'Liceo J.M. Escrivá de Balaguer', 'Liceo Diego Portales', 'Liceo Fernando Binvignat',
    'Liceo Industrial José Tomás de Urmeneta', 'Colegio Pedro Pablo Muñoz - La Higuera', 'Colegio Gabriel González Videla',
    'Colegio José Manuel Balmaceda', 'Colegio José Miguel Carrera', 'Colegio Nuestra Señora de Andacollo',
    'Colegio Pedro Aguirre Cerda', 'Colegio San Francisco Coll', 'Liceo Gabriela Mistral', 'Liceo Gregorio Cordovez',
    'Liceo Ignacio Carrera Pinto', 'Liceo Industrial Salesianos San Ramón', 'Liceo Jorge Alessandri Rodríguez',
    'Liceo Técnico Marta Brunet', 'Liceo TP Educador J.B. de la Salle', 'Liceo Mistraliano',
    'Liceo Carlos Roberto Mondaca', 'Colegio Edmundo Vidal Cárdenas',
]


def normalizar(s) -> str:
    if s is None:
        return ''
    s = re.sub(r'\(.*?\)', ' ', str(s))
    s = ''.join(c for c in unicodedata.normalize('NFD', s) if not unicodedata.combining(c))
    return ' '.join(re.sub(r'[^a-z0-9\s]', ' ', s.lower()).split())


def codigo_liceo(v) -> str:
    m = re.match(r'^\s*0*(\d{1,3})', str(v or ''))
    return f'{int(m.group(1)):02d}' if m else ''


def clave(liceo, nombres, ap_p) -> tuple:
    n = normalizar(nombres).split()
    return (codigo_liceo(liceo), normalizar(ap_p), n[0] if n else '')


def leer_tabla(ws, requeridas):
    for r, valores in enumerate(ws.iter_rows(min_row=1, max_row=10, values_only=True), start=1):
        titulos = [normalizar(v) for v in valores]
        if all(q in titulos for q in requeridas):
            idx = {t: i for i, t in enumerate(titulos) if t}
            return [{t: row[i] if i < len(row) else None for t, i in idx.items()}
                    for row in ws.iter_rows(min_row=r + 1, values_only=True)]
    return None


# ---------------------------------------------------------------------------

def estudiantes_de_la_etapa(ruta):
    """Primera hoja del Excel exportado que tenga Id, nombres y liceo: los estudiantes de esa etapa."""
    wb = openpyxl.load_workbook(ruta, read_only=True, data_only=True)
    for ws in wb.worksheets:
        filas = leer_tabla(ws, ['id', 'nombres', 'apellido paterno', 'cod liceo'])
        if filas is None:
            continue
        out = []
        for f in filas:
            if not f.get('id'):
                continue
            if normalizar(f.get('situacion')) in ('no continua', 'no postula'):
                continue  # ya quedaron fuera
            out.append({
                'id': str(f['id']).strip(), 'nombres': f.get('nombres') or '', 'ap': f.get('apellido paterno') or '',
                'am': f.get('apellido materno') or '', 'liceo': codigo_liceo(f.get('cod liceo')),
                'promedio': f.get('promedio'), 'pos_liceo': f.get('posicion en el liceo'), 'rsh': f.get('rsh'),
            })
        return ws.title, out
    raise SystemExit('El Excel no tiene una hoja con Id, Nombres, Apellido paterno y Cód. liceo. '
                     '¿Es el que se descarga con "Exportar a Excel" en la etapa 3?')


def puntajes_prueba():
    """Puntajes del ranking de la prueba completa (pestaña 35.40.25), por liceo + apellido + primer nombre."""
    if not RANKING_PRUEBA:
        return {}
    wb = openpyxl.load_workbook(RANKING_PRUEBA[-1], data_only=True)
    ws = wb['35.40.25'] if '35.40.25' in wb.sheetnames else wb.worksheets[0]
    out = {}
    for r in ws.iter_rows(min_row=2, values_only=True):
        if not r[2]:
            continue
        out[clave(r[1], r[5], r[3])] = {
            'notas': r[6], 'rank_notas': r[7], 'acad': r[8], 'rsh': r[9], 'ipc': r[10], 'pje_ipc': r[11],
            'nivel': r[12], 'vul': r[13], 'pje_vul': r[14], 'socio': r[15], 'comp': r[16],
        }
    return out


def inventar(e):
    rnd = random.Random(e['id'])
    pos = e['pos_liceo'] if isinstance(e['pos_liceo'], int) else rnd.randint(1, 5)
    rank_notas = min(pos, 5)
    acad = {1: 35, 2: 30, 3: 25, 4: 20}.get(rank_notas, 15)
    rsh = e['rsh'] if isinstance(e['rsh'], str) and e['rsh'].strip() else rnd.choice(['40%', '40%', '40%', '50%', '60%'])
    ipc = rnd.randrange(40000, 320000, 500)
    pje_ipc = 30 if ipc <= 75000 else 25 if ipc <= 125000 else 20 if ipc <= 175000 else 15 if ipc <= 225000 else 10
    nivel = rnd.randint(0, 5)
    vul = 1 if rnd.random() < 0.15 else None
    pje_vul = 5 if vul else 0
    socio = min(40, pje_ipc + nivel + pje_vul)
    comp = rnd.choice([7, 13, 19, 25])
    notas = e['promedio'] if isinstance(e['promedio'], (int, float)) else round(rnd.uniform(6.0, 7.0), 2)
    return {'notas': round(float(notas), 2), 'rank_notas': rank_notas, 'acad': acad, 'rsh': rsh, 'ipc': ipc,
            'pje_ipc': pje_ipc, 'nivel': nivel, 'vul': vul, 'pje_vul': pje_vul, 'socio': socio, 'comp': comp}


def lugares(totales):
    """Ranking con empates: 100, 95, 95, 90 → 1, 2, 2, 4."""
    orden = sorted(totales, reverse=True)
    return [orden.index(t) + 1 for t in totales]


def escribir(filas, salida):
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for hoja, socio_max, comp_max in (('35.40.25', 40, 25), ('35.50.15', 50, 15)):
        ws = wb.create_sheet(hoja)
        ws.append(['n°', 'Estab.', 'Id.', 'Apellido Paterno', 'Apellido Materno', 'Nombre', 'Notas', 'Ranking Notas\n(1-3)',
                   'Puntaje Académico\n(35)', 'RSH', 'I.P.C.', 'Puntaje I.P.C.\nFunc. Log. (30)', 'Puntaje Nivel\nEd. Padres (5)',
                   'Vul +\n(0/1)', 'Pje. Vul.\n(5)', f'Pje. Socio\necon. ({socio_max})', f'Comp. Y\nPart. ({comp_max})',
                   'Puntaje\nTotal', None, 'Ranking'])
        datos = []
        for e, p in filas:
            socio = p['socio'] if socio_max == 40 else round(p['socio'] * socio_max / 40, 1)
            comp = p['comp'] if comp_max == 25 else round(p['comp'] * comp_max / 25, 1)
            total = round(p['acad'] + socio + comp, 1)
            datos.append((e, p, socio, comp, total))
        puestos = lugares([d[4] for d in datos])
        for n, ((e, p, socio, comp, total), lugar) in enumerate(zip(datos, puestos), start=1):
            ws.append([n, f"{int(e['liceo'])}. {COLEGIOS[int(e['liceo']) - 1]}" if e['liceo'] and int(e['liceo']) <= len(COLEGIOS) else e['liceo'],
                       e['id'], e['ap'], e['am'] or None, e['nombres'], p['notas'], p['rank_notas'], p['acad'], p['rsh'],
                       p['ipc'], p['pje_ipc'], p['nivel'], p['vul'], p['pje_vul'], socio, comp, total, None, lugar])
        for c in ws[1]:
            c.font = Font(bold=True)
            c.alignment = Alignment(wrap_text=True, vertical='center', horizontal='center')
        for letra, ancho in zip('ABCDEFGHIJKLMNOPQRST', [5, 38, 10, 16, 16, 22, 7, 9, 11, 7, 10, 12, 12, 7, 8, 10, 9, 9, 2, 9]):
            ws.column_dimensions[letra].width = ancho
        ws.freeze_panes = 'A2'
    wb.save(salida)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('exportado', help='Excel descargado con "Exportar a Excel" en la etapa 3')
    ap.add_argument('--omitir', type=int, default=0, help='cuántos estudiantes dejar fuera del ranking (al azar)')
    ap.add_argument('--salida', help='ruta del Excel a escribir (por defecto, junto al exportado)')
    a = ap.parse_args()

    hoja, est = estudiantes_de_la_etapa(a.exportado)
    if not est:
        raise SystemExit(f'La hoja "{hoja}" no tiene estudiantes en proceso.')
    fuera = []
    if a.omitir:
        rnd = random.Random(2026)
        fuera = rnd.sample(est, min(a.omitir, len(est)))
        est = [e for e in est if e not in fuera]

    prueba = puntajes_prueba()
    filas, copiados = [], 0
    for e in sorted(est, key=lambda e: (e['liceo'], e['id'])):
        p = prueba.get(clave(e['liceo'], e['nombres'], e['ap']))
        if p:
            copiados += 1
        filas.append((e, p or inventar(e)))

    salida = Path(a.salida) if a.salida else Path(a.exportado).with_name('Ranking_Preseleccion_N1 (desde mi base).xlsx')
    escribir(filas, salida)
    print(f'Hoja leída: "{hoja}" · {len(filas)} estudiantes en el ranking '
          f'({copiados} con los puntajes de la prueba completa, {len(filas) - copiados} inventados).')
    if fuera:
        print('Quedaron FUERA del ranking (para probar el aviso): ' + ', '.join(f"{e['id']} {e['nombres']} {e['ap']}" for e in fuera))
    print(f'Escrito: {salida}')


if __name__ == '__main__':
    main()
