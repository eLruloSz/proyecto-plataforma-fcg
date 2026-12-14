#!/usr/bin/env python3
"""
Genera los archivos de la prueba completa final (los que el cliente sube a la
plataforma mientras sigue la guía) en la carpeta prueba-completa-final/.

    python3 scripts/prueba_final/generar.py

El escenario (quién avanza y quién no en cada etapa) está en datos.py; la guía
y el Excel de resultados esperados los escribe guia.py con los mismos datos.
"""
import random
import sys
import unicodedata
from datetime import datetime, timedelta
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Font
from openpyxl.utils import get_column_letter

sys.path.insert(0, str(Path(__file__).parent))
import datos as D  # noqa: E402

RAIZ = Path(__file__).resolve().parents[2]
SALIDA = RAIZ / 'prueba-completa-final'
PLANTILLA_NOMINA = RAIZ / 'db' / 'nominas-demo' / 'nomina_liceo_02.xlsx'

# Nombres de los archivos (el número dice el orden en que se suben).
ARCH = {
    'nominas': '01_Etapa1_Nominas_de_los_liceos',
    'forms1': '02_Etapa1_Respuestas_formulario_invitacion.xlsx',
    'forms2': '03_Etapa2_Horarios_formulario_encuentro.xlsx',
    'teams': {'F1': '04_Etapa2_Teams_asistencia_21-abril.csv',
              'F2': '05_Etapa2_Teams_asistencia_23-abril.csv',
              'F3': '06_Etapa2_Teams_asistencia_28-abril.csv'},
    'cartolas': '07_Etapa3_Cartolas_RSH',
    'ranking': '08_Etapa3_Ranking_Preseleccion_N1.xlsx',
}

NOMBRES_F = ['Sofía', 'Martina', 'Florencia', 'Isidora', 'Agustina', 'Josefa', 'Emilia', 'Catalina', 'Antonia', 'Valentina',
             'Fernanda', 'Javiera', 'Camila', 'Constanza', 'Francisca', 'Trinidad', 'Maite', 'Amanda', 'Renata', 'Ignacia',
             'Victoria', 'Daniela', 'Paula', 'Belén', 'Monserrat', 'Rocío', 'Anaís', 'Millaray', 'Dominga', 'Colomba']
NOMBRES_M = ['Mateo', 'Benjamín', 'Vicente', 'Tomás', 'Agustín', 'Joaquín', 'Maximiliano', 'Lucas', 'Matías', 'Cristóbal',
             'Diego', 'Martín', 'Gaspar', 'Bastián', 'Felipe', 'Ignacio', 'Nicolás', 'Sebastián', 'Alonso', 'Facundo',
             'Renato', 'Simón', 'Emilio', 'Julián', 'Bruno', 'Gabriel', 'Andrés', 'Francisco', 'Esteban', 'Damián']
APELLIDOS = ['González', 'Muñoz', 'Díaz', 'Pérez', 'Soto', 'Contreras', 'Martínez', 'Sepúlveda', 'Morales', 'Rodríguez',
             'López', 'Fuentes', 'Hernández', 'Torres', 'Flores', 'Espinoza', 'Valenzuela', 'Reyes', 'Gutiérrez', 'Castro',
             'Álvarez', 'Vásquez', 'Sánchez', 'Ramírez', 'Gómez', 'Jara', 'Figueroa', 'Miranda', 'Molina', 'Campos',
             'Sandoval', 'Cárdenas', 'Olivares', 'Alarcón', 'Ortiz', 'Garrido', 'Guzmán', 'Saavedra', 'Parra', 'Romero',
             'Aravena', 'Vidal', 'Zamora', 'Ahumada', 'Cerda', 'Godoy', 'Pastén', 'Alfaro', 'Rivas', 'Galleguillos']
ESPECIALIDAD = {'01': 'Científico Humanista', '04': 'Científico Humanista', '09': 'Científico Humanista',
                '21': 'Científico Humanista', '26': 'Científico Humanista'}


def sin_tildes(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')


def dv(cuerpo):
    s, m = 0, 2
    for d in reversed(str(cuerpo)):
        s += int(d) * m
        m = 2 if m == 7 else m + 1
    r = 11 - s % 11
    return '0' if r == 11 else 'K' if r == 10 else str(r)


def rut_txt(cuerpo, estilo=0):
    c = f'{cuerpo:,}'.replace(',', '.')
    return [f'{c}-{dv(cuerpo)}', f'{cuerpo}-{dv(cuerpo)}', f'{cuerpo}{dv(cuerpo)}'][estilo]


def prom(n1, n2):
    return round((n1 + n2) / 2, 3)


# ---------------------------------------------------------------------------
# Escenario completo (Id, notas, correos…) a partir de datos.py
# ---------------------------------------------------------------------------

class Escenario:
    def __init__(self):
        self.rnd = random.Random(2026)
        self.liceos = {c: dict(cod=c, nombre=n, forms=f, comuna=co, cursos=cur) for c, n, f, co, cur in D.LICEOS}
        self.inv = {}
        for n, lic, cur, nom, ap, am, n1, n2 in D.INVITADOS:
            self.inv[n] = dict(n=n, liceo=lic, curso=f'3°{cur}', letra=cur, nombres=nom, ap=ap, am=am, n1=n1, n2=n2,
                               prom=prom(n1, n2), rut=D.RUTS[n])
        for n, a in self.inv.items():
            a['email'] = f"{D.usuario_email(a['nombres'], a['ap'])}{n if n % 3 else ''}@{D.DOMINIOS[n % 5]}"
            a['telefono'] = D.TELEFONOS[n]
            a['nombre'] = f"{a['nombres']} {a['ap']} {a['am']}"
        self._nominas()
        self._ids()

    def _nominas(self):
        r = self.rnd
        usados = {sin_tildes(f"{a['nombres']} {a['ap']} {a['am']}").lower() for a in self.inv.values()}
        self.nominas = {}
        for cod, l in self.liceos.items():
            invitados = [a for a in self.inv.values() if a['liceo'] == cod]
            tope = min(a['prom'] for a in invitados) - 0.2
            cursos = {}
            for letra in l['cursos']:
                alumnos = [a for a in invitados if a['letra'] == letra]
                for _ in range(r.randint(26, 32) - len(alumnos)):
                    while True:
                        pool = NOMBRES_F if r.random() < 0.55 else NOMBRES_M
                        n1 = r.choice(pool)
                        nombres = n1 if r.random() < 0.2 else f'{n1} {r.choice([x for x in pool if x != n1])}'
                        ap, am = r.choice(APELLIDOS), r.choice(APELLIDOS)
                        k = sin_tildes(f'{nombres} {ap} {am}').lower()
                        if k not in usados:
                            usados.add(k)
                            break
                    base = r.gauss(5.5, 0.45)
                    x1 = round(min(tope, max(4.2, base + r.gauss(0, 0.15))), 1)
                    x2 = round(min(tope, max(4.2, base + r.gauss(0, 0.15))), 1)
                    alumnos.append(dict(nombres=nombres, ap=ap, am=am, n1=x1, n2=x2, prom=prom(x1, x2), letra=letra,
                                        curso=f'3°{letra}', relleno=True))
                r.shuffle(alumnos)   # el liceo los manda en orden de lista, no por nota
                alumnos.sort(key=lambda a: (sin_tildes(a['ap']), sin_tildes(a['am'])))
                cursos[letra] = alumnos
            self.nominas[cod] = cursos
            # Posición en el curso (como el backend: empates comparten lugar)
            for alumnos in cursos.values():
                orden = sorted(alumnos, key=lambda a: -a['prom'])
                for i, a in enumerate(orden):
                    a['pos_curso'] = orden[i - 1]['pos_curso'] if i and orden[i - 1]['prom'] == a['prom'] else i + 1
            # Los N mejores del liceo deben ser exactamente los invitados de la guía.
            todos = sorted([a for c in cursos.values() for a in c], key=lambda a: -a['prom'])
            n = D.N_INVITAR[cod]
            assert all(not a.get('relleno') for a in todos[:n]), cod
            assert todos[n - 1]['prom'] > todos[n]['prom'], f'empate en el corte del liceo {cod}'
            assert len(invitados) == n
        # Casos de nómina: liceo 09 con una nota escrita sin coma; liceo 26 con un alumno retirado (sin notas).
        a = sorted([x for x in self.nominas['09']['B'] if x.get('relleno')], key=lambda x: x['prom'])[3]
        a['nota_sin_coma'] = True
        self.caso_nota_sin_coma = a
        b = sorted([x for x in self.nominas['26']['B'] if x.get('relleno')], key=lambda x: x['prom'])[0]
        b['retirado'] = True
        self.caso_retirado = b

    def _ids(self):
        """Mismo orden que InvitadosService.invitar: liceo (en el orden en que se invita), curso, lugar en el curso, apellido."""
        correlativo = 0
        for cod in [c for c, *_ in D.LICEOS]:
            for a in sorted([a for a in self.inv.values() if a['liceo'] == cod],
                            key=lambda a: (a['curso'], self._pos(a), a['ap'])):
                correlativo += 1
                a['id'] = f"{cod}.{correlativo:03d}{D.SUFIJO}"
        self.por_id = {a['id']: a for a in self.inv.values()}

    def _pos(self, a):
        return next(x['pos_curso'] for x in self.nominas[a['liceo']][a['letra']] if not x.get('relleno') and x['ap'] == a['ap'] and x['nombres'] == a['nombres'])


# ---------------------------------------------------------------------------
# 1. Nóminas (plantilla real "Formato envío notas Liceos": una hoja por curso)
# ---------------------------------------------------------------------------

def escribir_nominas(esc, carpeta):
    carpeta.mkdir(parents=True, exist_ok=True)
    for cod, cursos in esc.nominas.items():
        l = esc.liceos[cod]
        wb = openpyxl.load_workbook(PLANTILLA_NOMINA)
        base = wb.worksheets[0]
        for ws in wb.worksheets[1:]:
            wb.remove(ws)
        letras = list(cursos)
        hojas = [base] + [wb.copy_worksheet(base) for _ in letras[1:]]
        for ws, letra in zip(hojas, letras):
            ws.title = f'Curso 3°{letra}'
            for row in ws.iter_rows(min_row=9, max_row=ws.max_row, min_col=1, max_col=6):
                for cell in row:
                    cell.value = None
            ws['C2'] = l['nombre']
            ws['C3'] = f'Contraparte Liceo {cod}' if cod != '21' else D.CONTRAPARTE_21[0]
            ws['C4'] = 'Orientadora'
            ws['C6'] = f'3° {letra}'
            ws['C7'] = ESPECIALIDAD[cod]
            for k, a in enumerate(cursos[letra]):
                f = 9 + k
                ws.cell(f, 1, k + 1)
                ws.cell(f, 2, a['ap'])
                ws.cell(f, 3, a['am'])
                ws.cell(f, 4, a['nombres'])
                if a.get('retirado'):
                    ws.cell(f, 5, None)
                    ws.cell(f, 6, None)
                    continue
                ws.cell(f, 5, a['n1'])
                ws.cell(f, 6, int(round(a['n2'] * 10)) if a.get('nota_sin_coma') else a['n2'])
        nombre = sin_tildes(l['nombre']).replace(' ', '_').replace('.', '')
        wb.save(carpeta / f'nomina_liceo_{cod}_{nombre}.xlsx')


# ---------------------------------------------------------------------------
# 2. Formulario de invitación (Microsoft Forms)
# ---------------------------------------------------------------------------

def filas_forms1(esc):
    t0 = datetime(2026, 4, 6, 9, 12)
    filas = []  # (hora, nombres, ap, am, rut, liceo, curso, email, tel, acepta, n o None)
    for i, (n, a) in enumerate(sorted(esc.inv.items(), key=lambda x: (x[1]['n'] * 7) % 31)):
        tipo = D.E1[n]
        if tipo in ('SIN_RESPUESTA', 'CONTRAPARTE'):
            continue
        t = t0 + timedelta(hours=i * 3, minutes=(n * 13) % 50)
        nombres, ap, am = a['nombres'], a['ap'], a['am']
        rut = rut_txt(a['rut'], n % 3)
        liceo = esc.liceos[a['liceo']]['forms']
        email, tel = a['email'], a['telefono']
        v = D.E1_VARIANTE.get(n)
        if v == 'APODO':
            nombres = f'{nombres} (Flo)'
        elif v == 'MAYUSCULAS':
            nombres, ap, am, liceo = nombres.upper(), ap.upper(), am.upper(), liceo.upper()
        elif v == 'SIN_TILDES':
            nombres, ap, am, liceo = (sin_tildes(x).lower() for x in (nombres, ap, am, liceo))
        elif v == 'EMAIL_MALO':
            email = email.replace('@gmail.com', '@gmial.com').replace('@hotmail.com', '@gmial.com').replace('@outlook.com', '@gmial.com')
        elif v == 'RUT_MALO':
            bueno = dv(a['rut'])
            malo = '5' if bueno != '5' else '6'
            rut = f'{a["rut"]}-{malo}'
        elif v == 'LICEO_LIBRE':
            liceo = 'Mistraliano de Paihuano'
        elif v == 'TELEFONO_RARO':
            tel = '912345'
        curso = f"3° año {a['letra']}" if n % 2 else a['curso']
        if tipo == 'CAMBIA':
            filas.append((t - timedelta(days=2), nombres, ap, am, rut, liceo, curso, email, tel, 'No', n))
            filas.append((t, nombres, ap, am, rut, liceo, curso, email, tel, 'Sí', n))
            continue
        acepta = {'SI': ['Sí', 'Si', 'Sí, acepto postular'][n % 3], 'NO': 'No', 'TAL_VEZ': 'Tal vez, tengo dudas'}[tipo]
        filas.append((t, nombres, ap, am, rut, liceo, curso, email, tel, acepta, n))
    ni = D.NO_INVITADA
    filas.append((t0 + timedelta(days=3, hours=5), ni[0], ni[1], ni[2], rut_txt(ni[7]), esc.liceos[ni[3]]['forms'],
                  f'3°{ni[4]}', ni[5], ni[6], 'Sí', None))
    filas.sort(key=lambda f: f[0])
    return filas


def escribir_forms1(esc, ruta):
    filas = filas_forms1(esc)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'Sheet1'
    enc = ['Id', 'Hora de inicio', 'Hora de finalización', 'Correo electrónico', 'Nombre', 'Hora de la última modificación',
           'Nombres', 'Apellido paterno', 'Apellido materno', 'RUT (con guion)', '¿En qué liceo estudias?', 'Curso',
           'Correo electrónico personal', 'Teléfono celular (WhatsApp)', f'¿Aceptas postular a la Beca Carmen Goudie {D.ANIO}?']
    ws.append(enc)
    casos = []
    for i, (t, nom, ap, am, rut, lic, cur, em, tel, ac, n) in enumerate(filas, start=1):
        ws.append([i, t - timedelta(minutes=3, seconds=(i * 17) % 60), t, 'anonymous', None, None,
                   nom, ap, am, rut, lic, cur, em, tel, ac])
        casos.append(dict(fila=i + 1, n=n, nombre=f'{nom} {ap} {am}', acepta=ac, email=em, telefono=tel, rut=rut, liceo=lic))
    for row in ws.iter_rows(min_row=2, min_col=2, max_col=3):
        for c in row:
            c.number_format = 'm/d/yy h:mm:ss'
    for c in ws[1]:
        c.font = Font(bold=True)
    for i in range(1, len(enc) + 1):
        ws.column_dimensions[get_column_letter(i)].width = 22
    ws.auto_filter.ref = ws.dimensions
    wb.save(ruta)
    return casos


# ---------------------------------------------------------------------------
# 3. Formulario de horarios del encuentro (Microsoft Forms)
# ---------------------------------------------------------------------------
PREGUNTA_COLEGIO = 'Indica el establecimiento donde estudias actualmente'
PREGUNTA_HORARIO = '¿En cuál de los siguientes horarios te conectarás al Encuentro Online de presentación de la Beca?'
COLEGIOS_FORMS = {'01': '1. Colegio Parroquial de Andacollo', '04': '4. Colegio Pablo Neruda', '09': '9. Liceo Diego Portales',
                  '21': '21. Liceo Ignacio Carrera Pinto', '26': '26. Liceo Mistraliano'}


def escribir_forms2(esc, ruta):
    t0 = datetime(2026, 4, 13, 10, 5)
    filas = []
    for i, (n, f) in enumerate(sorted(D.E2_FECHA.items(), key=lambda x: (x[0] * 11) % 29)):
        if n in D.E2_SIN_HORARIO:
            continue
        a = esc.inv[n]
        t = t0 + timedelta(hours=i * 4, minutes=(n * 7) % 55)
        if n == D.E2_REPETIDA[0]:
            filas.append((t - timedelta(days=1), a, D.FECHAS[D.E2_REPETIDA[1]][0], n, 'REPETIDA'))
        filas.append((t, a, D.FECHAS[f][0], n, 'CALZA'))
    a8 = esc.inv[D.E2_YA_NO_SIGUE]
    filas.append((t0 + timedelta(days=2, hours=2), a8, D.FECHAS['F2'][0], D.E2_YA_NO_SIGUE, 'YA_NO_SIGUE'))
    filas.sort(key=lambda x: x[0])
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'Sheet1'
    ws.append(['ID', 'Hora de inicio', 'Hora de finalización', 'Correo electrónico', 'Nombre',
               'Apellido Paterno', 'Apellido Materno', 'Nombres', PREGUNTA_COLEGIO, PREGUNTA_HORARIO])
    casos = []
    for i, (t, a, horario, n, tipo) in enumerate(filas, start=1):
        nombres = a['nombres'].lower() if n % 4 == 0 else a['nombres']
        ws.append([i, t - timedelta(seconds=90 + (i * 23) % 200), t, 'anonymous', None, a['ap'], a['am'], nombres,
                   COLEGIOS_FORMS[a['liceo']], horario])
        casos.append(dict(fila=i + 1, n=n, nombre=f"{nombres} {a['ap']} {a['am']}", horario=horario, tipo=tipo))
    for c in 'BC':
        for cel in ws[c][1:]:
            cel.number_format = 'm/d/yy h:mm:ss'
    for c in ws[1]:
        c.font = Font(bold=True)
    for i in range(1, 11):
        ws.column_dimensions[get_column_letter(i)].width = 24
    wb.save(ruta)
    return casos


# ---------------------------------------------------------------------------
# 4-6. Informes de asistencia de Teams (UTF-16, tabulaciones, como los descarga Teams)
# ---------------------------------------------------------------------------
ORGANIZADORA = ('Mónica Cordovez', 'm.cordovez@fundacioncarmengoudie.cl')
EQUIPO = ('Coordinación Beca FCG', 'beca@fundacioncarmengoudie.cl')


def hora_teams(d):
    h = d.hour % 12 or 12
    return f'{d.day}/{d.month:02d}/{d.year % 100:02d}, {h}:{d.minute:02d}:{d.second:02d} {"AM" if d.hour < 12 else "PM"}'


def duracion(seg):
    m, s = divmod(int(seg), 60)
    h, m = divmod(m, 60)
    return (f'{h} h ' if h else '') + f'{m} min {s} s'


def escribir_teams(esc, clave, ruta):
    inicio = datetime(*D.FECHAS[clave][1])
    org_in = inicio - timedelta(minutes=7, seconds=12)
    fin = inicio + timedelta(minutes=61, seconds=40)
    filas = [(ORGANIZADORA[0], ORGANIZADORA[1], 'Organizador', org_in, fin, None, 'Organizadora: se omite sola.'),
             (EQUIPO[0], EQUIPO[1], 'Moderador', org_in + timedelta(minutes=1), fin, None, 'Cuenta de la fundación: se omite sola.')]
    for n in sorted(n for n, f in D.E2_FECHA.items() if f == clave):
        a = esc.inv[n]
        estado = D.E2[n]
        n1 = a['nombres'].split()[0]
        nombre = f"{n1} {a['ap']}"
        if n % 5 == 0:
            nombre = f"{a['nombres']} {a['ap']} {a['am']}"
        elif n % 7 == 0:
            nombre = nombre.lower()
        entrada = inicio + timedelta(minutes=(n % 6) - 3, seconds=(n * 13) % 60)
        salida = fin - timedelta(seconds=(n * 29) % 150)
        if estado in ('AUSENTE', 'JUSTIFICA'):
            continue
        if estado == 'POCOS_MINUTOS':
            e2 = inicio + timedelta(minutes=12, seconds=5)
            filas.append((nombre, None, 'Moderador', e2, e2 + timedelta(minutes=7, seconds=20), n,
                          'Se conectó solo 7 minutos: queda sin marcar (el mínimo es 15).'))
            continue
        if n == D.E2_SOLO_NOMBRE:
            filas.append((n1, None, 'Moderador', entrada, salida, n, 'Solo el primer nombre: el sistema lo sugiere; confirmar.'))
            continue
        if n == D.E2_CELULAR:
            corte = entrada + timedelta(minutes=22)
            filas.append((nombre, None, 'Moderador', entrada, corte, n, 'Primera conexión (se le cortó).'))
            filas.append((f'Celular de {n1}', None, 'Moderador', corte + timedelta(minutes=1, seconds=40), salida, n,
                          'Volvió a entrar desde el celular: elegir a la misma estudiante.'))
            continue
        filas.append((nombre, None, 'Moderador', entrada, salida, n, 'Calza solo.'))
    if clave == 'F1':
        nom, hija = D.E2_APODERADA
        e = inicio + timedelta(minutes=2)
        filas.append((nom, None, 'Moderador', e, fin - timedelta(minutes=4), None,
                      f"Apoderada de {esc.inv[hija]['nombres'].split()[0]} {esc.inv[hija]['ap']}: dejar en «— Nadie —»."))
    orden = filas[:2] + sorted(filas[2:], key=lambda f: f[3])
    mins = [(f[4] - f[3]).total_seconds() for f in orden]
    lineas = [
        '1. Resumen',
        'Título de la reunión\tEncuentro Online: Presentación de la Beca Carmen Goudie',
        f'Participantes que asistieron\t{len(orden)}',
        f'Hora de inicio\t{hora_teams(org_in)}',
        f'Hora de finalización\t{hora_teams(fin)}',
        f'Duración de la reunión\t{duracion((fin - org_in).total_seconds())}',
        f'Tiempo medio de asistencia\t{duracion(sum(mins) / len(mins))}',
        '',
        '2. Participantes',
        'Nombre\tPrimera entrada\tÚltima salida\tDuración de la reunión\tCorreo electrónico\tId. de participante (UPN)\tRol',
    ]
    for (n, mail, rol, a, b, *_), s in zip(orden, mins):
        sufijo = '' if mail else ' (No comprobado)'
        lineas.append(f"{n}{sufijo}\t{hora_teams(a)}\t{hora_teams(b)}\t{duracion(s)}\t{mail or ''}\t{mail or ''}\t{rol}")
    lineas += ['', '3. Actividades de la reunión', 'Nombre\tHora de entrada\tHora de salida\tDuración\tCorreo electrónico\tRol']
    for (n, mail, rol, a, b, *_), s in zip(orden, mins):
        sufijo = '' if mail else ' (No comprobado)'
        lineas.append(f"{n}{sufijo}\t{hora_teams(a)}\t{hora_teams(b)}\t{duracion(s)}\t{mail or ''}\t{rol}")
    lineas.append('')
    ruta.write_bytes(('﻿' + '\r\n'.join(lineas)).encode('utf-16-le'))
    return [dict(nombre=f[0], minutos=round(s / 60), n=f[5], que=f[6]) for f, s in zip(orden, mins)]


# ---------------------------------------------------------------------------
# 7. Cartolas RSH (PDF con el mismo diseño de texto que la Cartola Hogar real)
# ---------------------------------------------------------------------------
PARENTESCOS = ['Jefe(a) de hogar', 'Cónyuge o pareja', 'Hijo(a)', 'Hijo(a)', 'Hermano(a)', 'Abuelo(a)']
NOMBRES_ADULTOS = ['Rosa', 'Juan', 'Patricia', 'Luis', 'Carmen', 'Jorge', 'Ana', 'Pedro', 'Marcela', 'Héctor', 'Claudia', 'Raúl']


def cartola_texto(a, hogar, consulta, actualizacion, tramo, ingresos, nombre_en_cartola):
    """Líneas de la cartola (texto monoespaciado; pdftotext -layout las devuelve casi iguales)."""
    total = len(hogar)
    menores = sum(1 for h in hogar if h['menor'])
    mayores = sum(1 for h in hogar if h['mayor'])
    disc, dep, inv, nee = a.get('necesidades', (0, 0, 0, 0))
    jefe = hogar[0]['nombre'].upper()
    L = [
        'Cartola Hogar                                                          Número de Folio: #{:08d}'.format(a['rut'] % 10**8),
        f'{jefe:<60}Última actualización de información: {actualizacion}',
        f"{'PASAJE LOS AROMOS, # ' + str(100 + a['n']) + ', Localidad: ' + a['comuna'].upper():<64}Fecha de consulta: {consulta}",
        f"¿Cuál es el tramo de mi hogar?{'':<56}0 a {tramo}%",
        f"{'':<67}TRAMO         40        50       60",
        f"         Según los tramos de vulnerabilidad socioeconómica, tu hogar se ubica en el Tramo {tramo} (0% al {tramo}%).",
        '¿Qué información se considera para el                  2. Personas que                    TOTAL        - 18 AÑOS        + 60 AÑOS',
        'tramo de mi hogar?                                     conforman el',
        f"{'':<55}hogar:{'':<35}{total:<14}{menores:<17}{mayores}",
        '                                                       3. Ingresos de las personas que conforman el hogar:',
        f"{'':<55}Trabajo                              {ingresos}",
        '1. Total de personas en tu hogar con:                  Capital (ej. inversiones)            No tiene',
        '    DISCAPACIDAD        DEPENDENCIA           INVALIDEZ    NECESIDADES',
        f"{'':<59}EDUCATIVAS           TOTAL INGRESOS HOGAR                 {ingresos}",
        '                                                           ESPECIALES          Ingresos observados en los últimos 12 meses disponibles.',
        f"            {disc:<19}{dep:<18}{inv:<14}{nee}",
        f" ¿Quiénes conforman mi hogar?{'':<54}Total de integrantes: {total} personas",
        'RUT                    Integrantes                                                  Parentesco                       -18 años         +60 años',
    ]
    for h in hogar:
        rut = f"{h['rut'] // 1000:,}".replace(',', '.') + '.XXX-X'
        L.append(f"{rut:<23}{h['nombre']:<61}{h['parentesco']:<33}{'X' if h['menor'] else '':<17}{'X' if h['mayor'] else ''}")
    L.append(f'Esta cartola fue impresa el {consulta} a las 10:15 hrs. Clave Unica Código 000-000-000')
    return L


def escribir_pdf(lineas, ruta, guia=True):
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.pdfgen import canvas
    ancho, alto = landscape(A4)
    c = canvas.Canvas(str(ruta), pagesize=(ancho, alto))
    c.setTitle('Cartola Hogar')
    c.setFont('Courier', 6.6)
    y = alto - 40
    for l in lineas:
        c.drawString(28, y, l)
        y -= 13
    if guia:
        c.showPage()
        c.setFont('Courier', 6.6)
        y = alto - 40
        for l in ['Guía para entender la Cartola Hogar del Registro Social de Hogares',
                  'Ejemplo: hogar:   9   9   9', 'Los datos de esta página son de ejemplo y no corresponden a tu hogar.']:
            c.drawString(28, y, l)
            y -= 13
    c.save()


def escribir_cartolas(esc, carpeta):
    carpeta.mkdir(parents=True, exist_ok=True)
    r = random.Random(77)
    en_etapa3 = [n for n in D.E2_FECHA if D.E2[n] in ('ASISTE', 'JUSTIFICA')]
    casos = []
    rangos = ['Entre $0 y $250.000', 'Entre $250.001 y $500.000', 'Entre $500.001 y $750.000', 'Entre $750.001 y $1.000.000']
    for n in sorted(en_etapa3, key=lambda n: esc.inv[n]['id']):
        a = dict(esc.inv[n])
        a['comuna'] = esc.liceos[a['liceo']]['comuna']
        if n in (D.E3_DESISTE, D.E3_RSH_PENDIENTE):
            continue
        tramo = int(D.RSH.get(n, '40%').rstrip('%'))
        # Hogar: jefa/e, pareja (a veces), la/el estudiante, hermanos y a veces un abuelo.
        hogar = [dict(nombre=f"{r.choice(NOMBRES_ADULTOS)} {r.choice(['Andrea', 'Elena', 'Antonio', 'Eduardo'])} {a['ap']} {r.choice(APELLIDOS)}",
                      parentesco='Jefe(a) de hogar', rut=r.randint(9_000_000, 16_000_000), menor=False, mayor=False)]
        if r.random() < 0.6:
            hogar.append(dict(nombre=f"{r.choice(NOMBRES_ADULTOS)} {a['am']} {r.choice(APELLIDOS)}", parentesco='Cónyuge o pareja',
                              rut=r.randint(9_000_000, 16_000_000), menor=False, mayor=False))
        nombre_cartola = f"{a['nombres']} {a['ap']} {a['am']}"
        if n == D.E3_CARTOLA_APROX:
            nombre_cartola = f"{a['nombres'].split()[0]} {a['ap']} {a['am']}"
        hogar.append(dict(nombre=nombre_cartola, parentesco='Hijo(a)', rut=a['rut'], menor=True, mayor=False))
        for _ in range(r.choice([0, 1, 1, 2])):
            hogar.append(dict(nombre=f"{r.choice(NOMBRES_F + NOMBRES_M)} {a['ap']} {a['am']}", parentesco='Hijo(a)',
                              rut=r.randint(24_000_000, 26_500_000), menor=True, mayor=False))
        if r.random() < 0.25:
            hogar.append(dict(nombre=f"{r.choice(NOMBRES_ADULTOS)} {r.choice(APELLIDOS)} {r.choice(APELLIDOS)}", parentesco='Abuelo(a)',
                              rut=r.randint(4_000_000, 6_500_000), menor=False, mayor=True))
        a['necesidades'] = (1, 0, 0, 0) if n in (12, 9) else (0, 0, 0, 1) if n == 25 else (0, 0, 0, 0)
        consulta = '10/06/2026' if n == D.E3_CARTOLA_ANTIGUA else '14/12/2026'
        actual = '22/05/2026' if n == D.E3_CARTOLA_ANTIGUA else '30/11/2026'
        ingresos = rangos[min(3, (tramo - 40) // 10 + r.choice([0, 0, 1]))]
        lineas = cartola_texto(a, hogar, consulta, actual, tramo, ingresos, nombre_cartola)
        if n == D.E3_CARTOLA_APROX:
            archivo = f"Cartola {a['nombres'].split()[0]} {a['ap']}.pdf"
        else:
            archivo = f"cartola_rsh_{a['rut']}_{consulta[6:]}{consulta[3:5]}{consulta[:2]}101500.pdf"
        escribir_pdf(lineas, carpeta / archivo)
        casos.append(dict(n=n, archivo=archivo, tramo=tramo, personas=len(hogar),
                          menores=sum(h['menor'] for h in hogar), mayores=sum(h['mayor'] for h in hogar),
                          necesidades=a['necesidades'], ingresos=ingresos, consulta=consulta, actualizacion=actual))
    # Un PDF que NO es cartola (un certificado de notas subido por error).
    em = esc.inv[18]
    escribir_pdf(['CERTIFICADO ANUAL DE ESTUDIOS', f"Liceo Ignacio Carrera Pinto - La Serena",
                  f"Se certifica que {em['nombres']} {em['ap']} {em['am']} cursa 3° año medio.",
                  'Promedio general 2° medio: 6,9', 'Se extiende el presente certificado para los fines que estime conveniente.',
                  'Dirección del establecimiento'], carpeta / f"Certificado de notas {em['nombres'].split()[0]} {em['ap']}.pdf", guia=False)
    return casos


# ---------------------------------------------------------------------------
# 8. Ranking (Excel de la fundación, pestañas 35.40.25 y 35.50.15)
# ---------------------------------------------------------------------------

def puntajes_ranking(esc):
    """Componentes de cada fila para que sumen el total de datos.RANKING_TOTAL."""
    en_rank = list(D.RANKING_TOTAL)
    # Lugar en notas dentro del liceo (entre los del ranking): 1° 35, 2° 30, 3° 25, resto 20.
    acad = {}
    for cod in esc.liceos:
        grupo = sorted([n for n in en_rank if esc.inv[n]['liceo'] == cod], key=lambda n: -esc.inv[n]['prom'])
        for i, n in enumerate(grupo):
            lugar = next(j for j, m in enumerate(grupo) if esc.inv[m]['prom'] == esc.inv[n]['prom']) + 1
            acad[n] = (lugar, {1: 35, 2: 30, 3: 25}.get(lugar, 20))
    filas = {}
    for n, total in D.RANKING_TOTAL.items():
        lugar_notas, ac = acad[n]
        for comp in (25, 19, 13, 7, 0):
            socio = total - ac - comp
            if 10 <= socio <= 40:
                break
        else:
            raise ValueError(f'no se puede armar el total {total} de {n}')
        vul = 5 if socio >= 36 else 0
        resto = socio - vul
        pipc = next(p for p in (30, 25, 20, 15, 10) if p <= resto and resto - p <= 5)
        nivel = resto - pipc
        ipc = {30: 40_000, 25: 90_000, 20: 140_000, 15: 190_000, 10: 250_000}[pipc] + (n * 1_250) % 30_000
        filas[n] = dict(notas=round(esc.inv[n]['prom'], 2), rank_notas=lugar_notas, acad=ac, rsh=D.RSH.get(n, '40%'),
                        ipc=ipc, pje_ipc=pipc, nivel=nivel, vul=1 if vul else None, pje_vul=vul, socio=socio, comp=comp, total=total)
    totales = sorted(D.RANKING_TOTAL.values(), reverse=True)
    for n, f in filas.items():
        f['lugar'] = totales.index(f['total']) + 1
    assert filas[27]['lugar'] == filas[21]['lugar'] == 12 and filas[27]['acad'] > filas[21]['acad']
    return filas


def escribir_ranking(esc, ruta):
    filas = puntajes_ranking(esc)
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for hoja, smax, cmax in (('35.40.25', 40, 25), ('35.50.15', 50, 15)):
        ws = wb.create_sheet(hoja)
        ws.append(['n°', 'Estab.', 'Id.', 'Apellido Paterno', 'Apellido Materno', 'Nombre', 'Notas', 'Ranking Notas\n(1-3)',
                   'Puntaje Académico\n(35)', 'RSH', 'I.P.C.', 'Puntaje I.P.C.\nFunc. Log. (30)', 'Puntaje Nivel\nEd. Padres (5)',
                   'Vul +\n(0/1)', 'Pje. Vul.\n(5)', f'Pje. Socio\necon. ({smax})', f'Comp. Y\nPart. ({cmax})',
                   'Puntaje\nTotal', None, 'Ranking'])
        datos = []
        for n in sorted(filas, key=lambda n: esc.inv[n]['id']):
            f = filas[n]
            socio = f['socio'] if smax == 40 else round(f['socio'] * smax / 40, 1)
            comp = f['comp'] if cmax == 25 else round(f['comp'] * cmax / 25, 1)
            datos.append((n, f, socio, comp, round(f['acad'] + socio + comp, 1)))
        tot = sorted([d[4] for d in datos], reverse=True)
        for i, (n, f, socio, comp, total) in enumerate(datos, start=1):
            a = esc.inv[n]
            lugar = f['lugar'] if smax == 40 else tot.index(total) + 1
            ws.append([i, f"{int(a['liceo'])}. {esc.liceos[a['liceo']]['nombre']}", a['id'], a['ap'], a['am'], a['nombres'],
                       f['notas'], f['rank_notas'], f['acad'], f['rsh'], f['ipc'] if f['rsh'] != 'P' else '-', f['pje_ipc'],
                       f['nivel'], f['vul'], f['pje_vul'], socio, comp, total, None, lugar])
        for c in ws[1]:
            c.font = Font(bold=True)
            c.alignment = Alignment(wrap_text=True, vertical='center', horizontal='center')
        for letra, w in zip('ABCDEFGHIJKLMNOPQRST', [5, 36, 10, 16, 16, 22, 7, 9, 11, 7, 10, 12, 12, 7, 8, 10, 9, 9, 2, 9]):
            ws.column_dimensions[letra].width = w
        ws.freeze_panes = 'A2'
        ws.auto_filter.ref = f'A1:T{ws.max_row}'
    wb.save(ruta)
    return filas


# ---------------------------------------------------------------------------

def generar(salida=SALIDA):
    esc = Escenario()
    salida.mkdir(parents=True, exist_ok=True)
    escribir_nominas(esc, salida / ARCH['nominas'])
    esc.casos_forms1 = escribir_forms1(esc, salida / ARCH['forms1'])
    esc.casos_forms2 = escribir_forms2(esc, salida / ARCH['forms2'])
    esc.casos_teams = {k: escribir_teams(esc, k, salida / v) for k, v in ARCH['teams'].items()}
    esc.casos_cartolas = escribir_cartolas(esc, salida / ARCH['cartolas'])
    esc.ranking = escribir_ranking(esc, salida / ARCH['ranking'])
    return esc


if __name__ == '__main__':
    e = generar(Path(sys.argv[1]) if len(sys.argv) > 1 else SALIDA)
    for a in sorted(e.inv.values(), key=lambda a: a['id']):
        print(a['id'], a['nombre'], a['curso'], a['prom'])
