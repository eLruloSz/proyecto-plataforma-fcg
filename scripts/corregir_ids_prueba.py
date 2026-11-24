#!/usr/bin/env python3
"""
Corrige los Id del set de prueba (db/prueba-completa) para que calcen con los
que asignó TU base de datos.

Los Id (ej. 13.065a) los arma el sistema al invitar, con un correlativo que
depende de cuántos se invitan y en qué orden. Si se invitó distinto a lo que
dice la guía (otro N por liceo, otro orden), el ranking y la guía de prueba
traen Id que en tu base no existen o son de otra persona.

Este script busca a cada estudiante por liceo + nombre en el Excel que exporta
la plataforma y reemplaza el Id viejo por el real en:
    3_Ranking_Preseleccion_N1_2026.xlsx  → 3_Ranking_Preseleccion_N1_2026 (Id de mi base).xlsx
    GUIA_prueba_completa.xlsx            → GUIA_prueba_completa (Id de mi base).xlsx
Los originales no se tocan.

Uso (desde la raíz del repo):
  1. En la plataforma: Avance (cualquier etapa) → "Exportar a Excel". El archivo
     trae la hoja "Invitados" con todos los invitados y su Id.
  2. python3 scripts/corregir_ids_prueba.py "<ruta del Excel exportado>" [db/prueba-completa]
     En Windows:  python scripts\\corregir_ids_prueba.py "C:\\Users\\...\\Downloads\\Etapa 3 ....xlsx"
"""
import re
import sys
import unicodedata
from pathlib import Path

import openpyxl

PATRON_ID = re.compile(r'\b\d{2}\.\d{3}[a-z]{1,2}\b')


def normalizar(s) -> str:
    if s is None:
        return ''
    s = re.sub(r'\(.*?\)', ' ', str(s))  # apodos: "Francisca (Fran)"
    s = ''.join(c for c in unicodedata.normalize('NFD', s) if not unicodedata.combining(c))
    return ' '.join(re.sub(r'[^a-z\s]', ' ', s.lower()).split())


def codigo_liceo(valor) -> str:
    """'20. Liceo Gregorio Cordovez' / '20' / 20 → '20'."""
    m = re.match(r'^\s*0*(\d{1,3})', str(valor or ''))
    return f'{int(m.group(1)):02d}' if m else ''


def leer_tabla(ws, requeridas):
    """Filas de una hoja como dicts, buscando la fila de títulos en las primeras 10."""
    primeras = list(ws.iter_rows(min_row=1, max_row=10, values_only=True))
    for r, valores in enumerate(primeras, start=1):
        titulos = [normalizar(v) for v in valores]
        if all(q in titulos for q in requeridas):
            idx = {t: i for i, t in enumerate(titulos) if t}
            filas = []
            for row in ws.iter_rows(min_row=r + 1, values_only=True):
                filas.append({t: row[i] if i < len(row) else None for t, i in idx.items()})
            return filas
    return None


def claves(liceo, nombres, ap_p, ap_m):
    """Dos claves para calzar: nombre completo, y solo el primer nombre (por si uno trae apodo o un nombre menos)."""
    n = normalizar(nombres).split()
    base = (liceo, normalizar(ap_p), normalizar(ap_m))
    return [base + (' '.join(n),), base + (n[0] if n else '',)]


def main(exportado: str, carpeta: str = 'db/prueba-completa'):
    carpeta = Path(carpeta)
    # 1. Id reales de la base (Excel exportado por la plataforma)
    wb = openpyxl.load_workbook(exportado, read_only=True, data_only=True)
    reales = {}
    for ws in wb.worksheets:
        filas = leer_tabla(ws, ['id', 'nombres', 'apellido paterno', 'cod liceo'])
        if not filas:
            continue
        for f in filas:
            if not f.get('id'):
                continue
            for k in claves(codigo_liceo(f.get('cod liceo')), f.get('nombres'), f.get('apellido paterno'), f.get('apellido materno')):
                reales.setdefault(k, set()).add(str(f['id']).strip())
    if not reales:
        sys.exit('El Excel no tiene una hoja con las columnas Id, Nombres, Apellido paterno y Cód. liceo. '
                 '¿Es el que se descarga con "Exportar a Excel" en Avance?')

    # 2. Id viejos del set de prueba (hoja Invitados de la guía)
    guia_path = carpeta / 'GUIA_prueba_completa.xlsx'
    guia = openpyxl.load_workbook(guia_path)
    filas = leer_tabla(guia['Invitados'], ['id', 'liceo', 'nombres', 'apellido paterno'])
    mapa, sin_calce, ambiguos = {}, [], []
    for f in filas:
        viejo = str(f.get('id') or '').strip()
        if not viejo:
            continue
        nuevo = None
        for k in claves(codigo_liceo(f.get('liceo')), f.get('nombres'), f.get('apellido paterno'), f.get('apellido materno')):
            ids = reales.get(k)
            if ids and len(ids) == 1:
                nuevo = next(iter(ids)); break
            if ids and len(ids) > 1:
                ambiguos.append(f'{viejo} {f.get("nombres")} {f.get("apellido paterno")}: {", ".join(sorted(ids))}')
                break
        if nuevo:
            mapa[viejo] = nuevo
        elif not any(viejo in a for a in ambiguos):
            sin_calce.append(f'{viejo} {f.get("nombres")} {f.get("apellido paterno")} {f.get("apellido materno")}')

    def reemplazar(valor):
        if not isinstance(valor, str) or not PATRON_ID.search(valor):
            return valor
        return PATRON_ID.sub(lambda m: mapa.get(m.group(0), m.group(0)), valor)

    def corregir(libro):
        cambios = 0
        for ws in libro.worksheets:
            for row in ws.iter_rows():
                for c in row:
                    nuevo = reemplazar(c.value)
                    if nuevo != c.value:
                        c.value = nuevo
                        cambios += 1
        return cambios

    # 3. Guía y ranking corregidos (archivos nuevos; los originales quedan igual)
    n_guia = corregir(guia)
    destino_guia = carpeta / 'GUIA_prueba_completa (Id de mi base).xlsx'
    guia.save(destino_guia)

    ranking_path = next((p for p in sorted(carpeta.glob('3_Ranking_Preseleccion_N1_*.xlsx')) if 'Id de mi base' not in p.name), None)
    if not ranking_path:
        sys.exit(f'No se encontró el Excel del ranking en {carpeta}.')
    ranking = openpyxl.load_workbook(ranking_path)
    n_rank = corregir(ranking)
    destino_rank = carpeta / f'{ranking_path.stem} (Id de mi base).xlsx'
    ranking.save(destino_rank)

    cambiados = sum(1 for v, n in mapa.items() if v != n)
    print(f'Invitados de la guía: {len(filas)} · encontrados en tu base: {len(mapa)} ({cambiados} con Id distinto)')
    print(f'Celdas corregidas: {n_rank} en el ranking, {n_guia} en la guía')
    print(f'Archivos nuevos:\n  {destino_rank}\n  {destino_guia}')
    if ambiguos:
        print(f'\n{len(ambiguos)} con más de un Id posible (no se cambiaron):')
        for a in ambiguos:
            print('  ' + a)
    if sin_calce:
        print(f'\n{len(sin_calce)} no están entre los invitados de tu base (no se cambiaron; en el ranking quedarán "sin calce"):')
        for s in sin_calce:
            print('  ' + s)


if __name__ == '__main__':
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    main(*sys.argv[1:])
