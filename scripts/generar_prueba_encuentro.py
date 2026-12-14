#!/usr/bin/env python3
"""
Archivos de prueba del encuentro online (etapa 2), con los mismos estudiantes
de la prueba completa (los del Excel de ranking y la guía):

  4_Forms_horarios_encuentro_2026.xlsx    respuestas del formulario de horarios (Microsoft Forms)
  5_Teams_..._21-04-26.csv / 23-04-26 / 28-04-26
                                          informes de asistencia de Teams (UTF-16, tabulaciones),
                                          igual al formato que descarga Teams
  GUIA_encuentro.xlsx                     paso a paso, casos de prueba y resultado esperado

Las fechas y la asistencia salen de la hoja "Etapa 2 Encuentro" de la guía, así el
resultado final coincide con la prueba completa: 146 inscritos, 138 asisten, 8 no.

Uso:
  python3 scripts/generar_prueba_encuentro.py "db/prueba-completa/GUIA_prueba_completa (Id de mi base).xlsx" db/prueba-completa/4_encuentro
"""
import random
import sys
import unicodedata
from datetime import datetime, timedelta
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

SEMILLA = 2026
FECHAS = {  # fecha de la guía → (texto de la opción en Forms, día de la reunión)
    '21/04/2026 18:30': ('Martes 21 de abril, 18:30 hrs', datetime(2026, 4, 21, 18, 30)),
    '23/04/2026 18:30': ('Jueves 23 de abril, 18:30 hrs', datetime(2026, 4, 23, 18, 30)),
    '28/04/2026 18:30': ('Martes 28 de abril, 18:30 hrs', datetime(2026, 4, 28, 18, 30)),
}
# Opciones del formulario real del cliente (mismo orden que el código del liceo).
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
PREGUNTA_COLEGIO = 'Indica el establecimiento donde estudias actualmente'
PREGUNTA_HORARIO = '¿En cuál de los siguientes horarios te conectarás al Encuentro Online de presentación de la Beca?'
ORGANIZADORA = ('Mónica Cordovez', 'm.cordovez@fundacioncarmengoudie.cl')
EQUIPO = ('Coordinación Beca FCG', 'beca@fundacioncarmengoudie.cl')


def sin_tildes(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')


def colegio(codigo):
    n = int(codigo)
    return f'{n}. {COLEGIOS[n - 1]}'


def leer_guia(ruta):
    wb = openpyxl.load_workbook(ruta, data_only=True)
    # En la guía "(Id de mi base)" un Id aparece dos veces en Invitados (02.009a): se usa la
    # fila cuyo nombre es el de la hoja Etapa 2.
    inv = {}
    for r in wb['Invitados'].iter_rows(min_row=2, values_only=True):
        if r[0]:
            inv.setdefault(r[0], []).append(r)
    estudiantes = []
    for r in wb['Etapa 2 Encuentro'].iter_rows(min_row=2, values_only=True):
        if not r[0]:
            continue
        opciones = inv[r[0]]
        i = next((x for x in opciones if f"{x[3]} {x[4]} {x[5] or ''}".strip() == r[1]), opciones[0])
        estudiantes.append({
            'id': r[0], 'nombres': i[3], 'ap': i[4], 'am': i[5], 'liceo': r[0][:2],
            'fecha': r[3], 'asistio': r[4] == 'Sí', 'etapa2': r[5],
        })
    return estudiantes


# ---------------------------------------------------------------------------
# 1. Formulario de horarios
# ---------------------------------------------------------------------------

def formulario(est, rnd):
    casos = []  # (Id esperado o None, texto, qué revisar) por fila del Excel
    vivos = [e for e in est if e['asistio']]
    no_responden = rnd.sample([e for e in vivos if e['id'] not in ('22.158a',)], 2)
    resto = [e for e in est if e not in no_responden]
    duplicado = rnd.choice([e for e in resto if e['asistio'] and e not in no_responden])

    def escrito(e, modo):
        n, ap, am = e['nombres'], e['ap'], e['am'] or ''
        if modo == 'minusculas':
            return n.lower(), ap.lower(), am.lower()
        if modo == 'mayusculas':
            return n.upper(), ap.upper(), am.upper()
        if modo == 'sin_tildes':
            return sin_tildes(n), sin_tildes(ap), sin_tildes(am)
        if modo == 'espacios':
            return n + ' ', ap + ' ', am + '  '
        if modo == 'un_nombre':
            return n.split()[0], ap, ''
        return n, ap, am

    modos = ['minusculas'] * 8 + ['mayusculas'] * 3 + ['sin_tildes'] * 6 + ['espacios'] * 6 + ['un_nombre'] * 2
    especiales = {}
    for e, m in zip(rnd.sample([x for x in resto if x is not duplicado], len(modos)), modos):
        especiales[e['id']] = m
    TEXTO_MODO = {
        'minusculas': 'Escrito en minúsculas: calza.', 'mayusculas': 'Escrito en MAYÚSCULAS: calza.',
        'sin_tildes': 'Sin tildes: calza.', 'espacios': 'Con espacios de más al final: calza.',
        'un_nombre': 'Solo el primer nombre y sin apellido materno: calza.',
    }

    filas = []
    base = datetime(2026, 4, 13, 9, 0)
    for e in resto:
        t = base + timedelta(minutes=rnd.randint(0, 5 * 24 * 60))
        n, ap, am = escrito(e, especiales.get(e['id'], ''))
        horario = FECHAS[e['fecha']][0]
        if e is duplicado:
            otra = rnd.choice([v[0] for k, v in FECHAS.items() if k != e['fecha']])
            filas.append((t - timedelta(days=1), n, ap, am, colegio(e['liceo']), otra,
                          (e['id'], 'REPETIDA', f'Primera respuesta ({otra}); después cambió de horario. Vale la última.')))
        filas.append((t, n, ap, am, colegio(e['liceo']), horario,
                      (e['id'], 'CALZA', TEXTO_MODO.get(especiales.get(e['id'], ''), '')
                       + (' Segunda respuesta del duplicado: esta es la que vale.' if e is duplicado else ''))))
    # Compañera no invitada que recibió el enlace.
    filas.append((base + timedelta(days=2, hours=3), 'Catalina Belén', 'Rojas', 'Tapia', colegio('09'), FECHAS['23/04/2026 18:30'][0],
                  (None, 'SIN_CALCE', 'Compañera NO invitada que recibió el enlace: dejar en "— Nadie —".')))

    # Forms exporta ordenado por hora de envío.
    filas.sort(key=lambda f: f[0])
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'Sheet1'
    ws.append(['ID', 'Hora de inicio', 'Hora de finalización', 'Correo electrónico', 'Nombre',
               'Apellido Paterno', 'Apellido Materno', 'Nombres', PREGUNTA_COLEGIO, PREGUNTA_HORARIO])
    for i, (t, n, ap, am, col, hor, caso) in enumerate(filas, start=1):
        ws.append([i, t - timedelta(seconds=rnd.randint(30, 400)), t, 'anonymous', None, ap, am or None, n, col, hor])
        casos.append((i + 1, f'{n} {ap} {am}'.strip(), col, hor) + caso)
    for c in 'BC':
        for cel in ws[c][1:]:
            cel.number_format = 'm/d/yy h:mm:ss'
    return wb, casos, no_responden, duplicado


# ---------------------------------------------------------------------------
# 2. Informes de asistencia de Teams
# ---------------------------------------------------------------------------

def hora_teams(d):
    """8/07/26, 5:52:13 PM (formato del informe del cliente)."""
    h = d.hour % 12 or 12
    return f'{d.day}/{d.month:02d}/{d.year % 100:02d}, {h}:{d.minute:02d}:{d.second:02d} {"AM" if d.hour < 12 else "PM"}'


def duracion(minutos_seg):
    m, s = divmod(int(minutos_seg), 60)
    h, m = divmod(m, 60)
    return (f'{h} h ' if h else '') + f'{m} min {s} s'


def teams(est, clave, rnd, apoderado):
    texto, inicio = FECHAS[clave]
    de_fecha = [e for e in est if e['fecha'] == clave]
    filas = []  # (nombre teams, email, rol, entrada, salida, caso)
    org_in = inicio - timedelta(minutes=6, seconds=rnd.randint(0, 59))
    fin = inicio + timedelta(minutes=58, seconds=rnd.randint(0, 59))
    filas.append((ORGANIZADORA[0], ORGANIZADORA[1], 'Organizador', org_in, fin, (None, 'EQUIPO', 'Organizadora: se omite sola.')))
    filas.append((EQUIPO[0], EQUIPO[1], 'Moderador', org_in + timedelta(minutes=2), fin, (None, 'EQUIPO', 'Cuenta de la fundación: se omite sola.')))

    asisten = [e for e in de_fecha if e['asistio']]
    variantes = (['corto'] * 60 + ['completo'] * 15 + ['minusculas'] * 10 + ['nombre'] * 7 + ['sin_tildes'] * 8)
    dos_veces = rnd.choice(asisten)
    tarde = set(e['id'] for e in rnd.sample(asisten, 3))
    for e in asisten:
        v = rnd.choice(variantes)
        n1 = e['nombres'].split()[0]
        nombre = {
            'corto': f"{n1} {e['ap']}",
            'completo': f"{e['nombres']} {e['ap']} {e['am'] or ''}".strip(),
            'minusculas': f"{n1} {e['ap']}".lower(),
            'nombre': n1,
            'sin_tildes': sin_tildes(f"{n1} {e['ap']}"),
        }[v]
        entrada = inicio + timedelta(minutes=rnd.randint(-5, 4), seconds=rnd.randint(0, 59))
        if e['id'] in tarde:
            entrada = inicio + timedelta(minutes=rnd.randint(30, 40), seconds=rnd.randint(0, 59))
        salida = fin - timedelta(seconds=rnd.randint(0, 120))
        que = {
            'corto': 'Nombre y apellido: calza solo.', 'completo': 'Nombre completo: calza solo.',
            'minusculas': 'En minúsculas: calza solo.', 'sin_tildes': 'Sin tildes: calza solo.',
            'nombre': 'Solo el primer nombre: aparece como sugerencia o con varios posibles. Confirmar / elegir este Id.',
        }[v]
        if e['id'] in tarde:
            que += ' Llegó tarde (más de 15 min igual): cuenta.'
        if e is dos_veces:
            corte = entrada + timedelta(minutes=rnd.randint(15, 25))
            filas.append((nombre + ' (No comprobado)', None, 'Moderador', entrada, corte, (e['id'], 'ASISTE', que + ' Se cortó y volvió a entrar desde el celular (fila siguiente).')))
            filas.append((f'Celular de {n1}' + ' (No comprobado)', None, 'Moderador', corte + timedelta(minutes=2), salida,
                          (e['id'], 'ASISTE', 'Segunda conexión del mismo estudiante desde el celular: elegir el mismo Id. Se suman los minutos.')))
            continue
        filas.append((nombre + ' (No comprobado)', None, 'Moderador', entrada, salida, (e['id'], 'ASISTE', que)))

    # Ausentes de la guía: uno de ellos entró solo unos minutos (no alcanza el mínimo).
    for e in de_fecha:
        if not e['asistio'] and e['id'] == '02.012a':
            ent = inicio + timedelta(minutes=10, seconds=12)
            filas.append((f"{e['nombres'].split()[0]} {e['ap']} (No comprobado)", None, 'Moderador', ent, ent + timedelta(minutes=4, seconds=31),
                          (e['id'], 'NO_ASISTE', 'Se conectó solo 4 minutos: con el mínimo de 15 queda desmarcado y termina como "no asistió".')))
    if apoderado:
        e, nombre = apoderado
        ent = inicio + timedelta(minutes=1)
        filas.append((nombre + ' (No comprobado)', None, 'Moderador', ent, fin - timedelta(minutes=3),
                      (None, 'APODERADO', f"Apoderada de {e['nombres']} {e['ap']} ({e['id']}) conectada aparte. El sistema puede sugerir a alguien por el apellido: dejar en \"— Nadie —\".")))

    ordenadas = [filas[0], filas[1]] + sorted(filas[2:], key=lambda f: f[3])
    resumen = ordenadas
    asistentes = len(resumen)
    mins = [(f[4] - f[3]).total_seconds() for f in resumen]
    lineas = [
        '1. Resumen',
        f'Título de la reunión\tEncuentro Online: Presentación de la Beca Carmen Goudie',
        f'Participantes que asistieron\t{asistentes}',
        f'Hora de inicio\t{hora_teams(org_in)}',
        f'Hora de finalización\t{hora_teams(fin)}',
        f'Duración de la reunión\t{duracion((fin - org_in).total_seconds())}',
        f'Tiempo medio de asistencia\t{duracion(sum(mins) / len(mins))}',
        '',
        '2. Participantes',
        'Nombre\tPrimera entrada\tÚltima salida\tDuración de la reunión\tCorreo electrónico\tId. de participante (UPN)\tRol',
    ]
    for (n, mail, rol, a, b, _), s in zip(resumen, mins):
        lineas.append(f"{n}\t{hora_teams(a)}\t{hora_teams(b)}\t{duracion(s)}\t{mail or ''}\t{mail or ''}\t{rol}")
    lineas += ['', '3. Actividades de la reunión', 'Nombre\tHora de entrada\tHora de salida\tDuración\tCorreo electrónico\tRol']
    for (n, mail, rol, a, b, _), s in zip(resumen, mins):
        lineas.append(f"{n}\t{hora_teams(a)}\t{hora_teams(b)}\t{duracion(s)}\t{mail or ''}\t{rol}")
    lineas.append('')
    contenido = '﻿' + '\r\n'.join(lineas)
    casos = [(n.replace(' (No comprobado)', ''), round(s / 60)) + c for (n, mail, rol, a, b, c), s in zip(resumen, mins)]
    return contenido.encode('utf-16-le'), casos


# ---------------------------------------------------------------------------
# 3. Guía
# ---------------------------------------------------------------------------

def hoja(wb, titulo, encabezado, filas, anchos):
    ws = wb.create_sheet(titulo)
    ws.append(encabezado)
    for c in ws[1]:
        c.font = Font(bold=True, color='FFFFFF')
        c.fill = PatternFill('solid', fgColor='3FAE5A')
        c.alignment = Alignment(wrap_text=True, vertical='top')
    for f in filas:
        ws.append(list(f))
    for i, w in enumerate(anchos):
        ws.column_dimensions[chr(65 + i)].width = w
    for fila in ws.iter_rows(min_row=2):
        for c in fila:
            c.alignment = Alignment(wrap_text=True, vertical='top')
    ws.freeze_panes = 'A2'
    return ws


def main():
    guia, salida = Path(sys.argv[1]), Path(sys.argv[2])
    salida.mkdir(parents=True, exist_ok=True)
    rnd = random.Random(SEMILLA)
    est = leer_guia(guia)
    por_id = {e['id']: e for e in est}

    wb_forms, casos_forms, no_responden, duplicado = formulario(est, rnd)
    wb_forms.save(salida / '4_Forms_horarios_encuentro_2026.xlsx')

    # Una apoderada en la primera fecha (mismo apellido que su hija).
    hija = rnd.choice([e for e in est if e['fecha'] == '21/04/2026 18:30' and e['asistio']])
    apoderados = {'21/04/2026 18:30': (hija, f"Patricia {hija['am'] or 'Rojas'}")}
    casos_teams = {}
    for clave in FECHAS:
        datos, casos = teams(est, clave, rnd, apoderados.get(clave))
        nombre = f"5_Teams_Encuentro_Online_-_Informe_de_asistencia_{clave[:5].replace('/', '-')}-26.csv"
        (salida / nombre).write_bytes(datos)
        casos_teams[clave] = (nombre, casos)

    # ---- Guía
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    n_asisten = sum(e['asistio'] for e in est)
    pasos = [
        ('0', 'Base', 'Seguir la prueba completa hasta el paso 6 (Etapa 1 confirmada: 146 estudiantes en la etapa 2). Correr la migración 29.', None, '146 estudiantes en "Encuentro online", sin fecha.'),
        ('1', 'Etapa 2 → Herramientas → "Subir horarios del formulario (Excel)"', 'Subir el Excel. En "Fecha de cada horario" deben aparecer los 3 horarios con "Crear la fecha …" (o la fecha si ya la creaste).',
         '4_Forms_horarios_encuentro_2026.xlsx',
         f'{len(casos_forms)} respuestas: {sum(1 for c in casos_forms if c[5] == "CALZA")} calzan, 1 sin calce, 1 repetida (vale la última). "No han respondido": 2 ({", ".join(e["id"] for e in no_responden)}).'),
        ('2', 'Misma ventana → "Inscribir a …"', 'Guardar. Se crean las 3 fechas.', None, '144 estudiantes con fecha; 2 sin fecha.'),
        ('3', 'Etapa 2', 'Inscribir a mano a los 2 que no respondieron ("Inscribir en una fecha" o el selector de la tabla) en la fecha de la hoja "Resultado esperado". Antes, probar "Recordar a los sin fecha (2)" y "Escribir a la contraparte" en "Por colegio".',
         None, '146 con fecha: 51 el 21/04, 52 el 23/04, 43 el 28/04.'),
        ('4', 'Cada fecha → "Falta el enlace de Teams: agregarlo"', 'Pegar cualquier enlace https://teams.microsoft.com/… (opcional, para probar "Recordatorio con enlace" con fechas futuras).', None, None),
        ('5', 'Fecha 21/04 → "Subir asistencia de Teams"', 'Subir el informe del 21/04. Dejar el mínimo en 15 min. Revisar las filas con sugerencia o varios posibles según la hoja "Teams (casos)"; dejar a la apoderada en "— Nadie —". Mantener marcado "Marcar como no asistió a los inscritos que no aparecen". Guardar.',
         casos_teams['21/04/2026 18:30'][0], resultado_fecha(est, '21/04/2026 18:30')),
        ('6', 'Fecha 23/04 → "Subir asistencia de Teams"', 'Igual que el paso anterior.', casos_teams['23/04/2026 18:30'][0], resultado_fecha(est, '23/04/2026 18:30')),
        ('7', 'Fecha 28/04 → "Subir asistencia de Teams"', 'Igual que el paso anterior.', casos_teams['28/04/2026 18:30'][0], resultado_fecha(est, '28/04/2026 18:30')),
        ('8', 'Prueba extra', 'Subir el informe del 23/04 en la fecha del 21/04: debe avisar "El informe parece de otro día". Cancelar sin guardar.', None, None),
        ('9', 'Etapa 2', 'Comparar con la hoja "Resultado esperado" y seguir con el paso 8 de la prueba completa ("Sugerir desde asistencia"…).', None,
         f'{n_asisten} asistieron, {len(est) - n_asisten} no asistieron (igual que la hoja "Etapa 2 Encuentro" de la guía de la prueba completa).'),
    ]
    hoja(wb, 'Paso a paso', ['Paso', 'Dónde', 'Qué hacer', 'Archivo', 'Resultado esperado'], pasos, [6, 34, 70, 42, 50])
    hoja(wb, 'Formulario (casos)', ['Fila Excel', 'Nombre escrito', 'Colegio', 'Horario elegido', 'Debe quedar con', 'Resultado esperado', 'Qué revisar'],
         [(c[0], c[1], c[2], c[3], c[4] or '— Nadie —', c[5], c[6]) for c in casos_forms],
         [10, 36, 40, 30, 14, 16, 60])
    filas_teams = []
    for clave, (archivo, casos) in casos_teams.items():
        for c in casos:
            filas_teams.append((clave[:10], c[0], c[1], c[2] or '— Nadie —', c[3], c[4]))
    hoja(wb, 'Teams (casos)', ['Fecha', 'Nombre en Teams', 'Minutos', 'Corresponde a', 'Tipo', 'Qué revisar'], filas_teams, [12, 36, 9, 14, 14, 70])
    hoja(wb, 'Resultado esperado', ['Id', 'Estudiante', 'Fecha del encuentro', 'Asistió', 'Cómo queda la fecha'],
         [(e['id'], f"{e['nombres']} {e['ap']} {e['am'] or ''}".strip(), e['fecha'], 'Sí' if e['asistio'] else 'No',
           'A mano (no respondió el formulario)' if e in no_responden else 'Formulario (respuesta repetida: vale la última)' if e is duplicado else 'Formulario')
          for e in est],
         [10, 40, 18, 9, 44])
    wb.save(salida / 'GUIA_encuentro.xlsx')
    print('listo:', salida)


def resultado_fecha(est, clave):
    d = [e for e in est if e['fecha'] == clave]
    a = sum(e['asistio'] for e in d)
    return f'{a} asistieron, {len(d) - a} no asistieron.'


if __name__ == '__main__':
    main()
