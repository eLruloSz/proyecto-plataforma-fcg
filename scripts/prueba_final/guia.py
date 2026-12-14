#!/usr/bin/env python3
"""
Escribe la guía de la prueba (contenido en guia.json → guia_docx.js arma el Word) y el
Excel de resultados esperados, con los mismos datos que generar.py.

    python3 scripts/prueba_final/guia.py            (lo llama todo.sh)
"""
import json
import sys
from pathlib import Path

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

sys.path.insert(0, str(Path(__file__).parent))
import datos as D  # noqa: E402
import generar as G  # noqa: E402

AV, NO, IND = 'AVANZA', 'NO AVANZA', 'INDECISO'


def construir(esc, salida):
    inv = esc.inv
    lab = lambda n: f"{inv[n]['id']} · {inv[n]['nombre']}"
    corto = lambda n: f"{inv[n]['nombres'].split()[0]} {inv[n]['ap']} ({inv[n]['id']})"
    lic = lambda n: f"{inv[n]['liceo']}. {esc.liceos[inv[n]['liceo']]['nombre']}"
    fecha_txt = {k: v[0].replace(', 18:30 hrs', '') for k, v in D.FECHAS.items()}
    A = G.ARCH
    B = []   # bloques: {'t': tipo, ...}

    def h1(t): B.append({'t': 'h1', 'x': t})
    def h2(t): B.append({'t': 'h2', 'x': t})
    def p(t, **k): B.append({'t': 'p', 'x': t, **k})
    def li(items): B.append({'t': 'ul', 'x': items})
    def caja(t, tono='azul', titulo=None): B.append({'t': 'caja', 'x': t, 'tono': tono, 'titulo': titulo})
    def tabla(enc, filas, anchos, marcar=None): B.append({'t': 'tabla', 'enc': enc, 'filas': filas, 'anchos': anchos, 'marcar': marcar})
    def pasos(filas): tabla(['N°', 'Dónde', 'Qué hacer', 'Archivo', 'Resultado esperado'], filas, [5, 17, 38, 17, 23])
    def salto(): B.append({'t': 'salto'})

    # ------------------------------------------------------------------ portada
    B.append({'t': 'titulo', 'x': 'Prueba completa de la plataforma de becas', 'sub': f'Concurso de prueba {D.ANIO} · Fundación Carmen Goudie'})
    p('Esta guía acompaña la prueba de punta a punta de la plataforma: desde que se inicia el concurso hasta que quedan elegidas las becarias. '
      'Se usa un concurso pequeño, con datos inventados: 5 liceos y 30 estudiantes invitados. Vaya leyendo la guía a medida que avanza en la plataforma.')
    h2('Cómo leer esta guía')
    li(['Cada etapa tiene una tabla de pasos: dónde ir en la plataforma, qué hacer, qué archivo subir y qué debería ver.',
        f'Los archivos están en la carpeta «prueba-completa-final» y llevan un número delante: el número es el orden en que se suben y el nombre dice la etapa (por ejemplo, «{A["forms1"]}» se sube en la etapa 1).',
        'Al final de cada etapa hay una tabla con todos los estudiantes y si AVANZAN o NO AVANZAN, con el motivo.',
        'Los casos que podrían quedar en duda están marcados como INDECISO, en amarillo. Para cada uno, la guía dice qué decidir (avanza o no avanza) y por qué, para que el resultado final sea el mismo que el de esta guía.',
        'Si algo que ve en pantalla no coincide con lo que dice la columna «Resultado esperado», anótelo en la hoja de observaciones del final (paso, qué esperaba y qué vio) y siga con la prueba.'])
    caja('AVANZA = sigue a la etapa siguiente.   NO AVANZA = queda fuera del concurso.   INDECISO = caso en duda; la guía dice qué hacer.', 'verde', 'Simbología')

    h2('Resumen del concurso de prueba')
    tabla(['Etapa', 'Estudiantes que llegan', 'Avanzan', 'No avanzan', 'Casos INDECISOS'], [
        ['1. Invitación a establecimientos', '30 invitados', '26', '4', '2 (resueltos: avanzan)'],
        ['2. Encuentro online', '26', '23', '3', '2 (1 avanza, 1 no avanza)'],
        ['3. Preselección N°1 (ranking)', '23', '12', '11', '1 empate en el lugar 12'],
        ['4. Entrevistas · Ronda 1', '12', '8', '4', '1 (avanza)'],
        ['4. Entrevistas · Ronda 2', '8', '6', '2', '1 (no avanza)'],
        ['5. Selección de becarios', '6', '3 becarias', '2 (+1 en lista de espera)', '2 (1 en espera, 1 no)'],
    ], [30, 18, 14, 20, 18])

    h2('Antes de empezar')
    li(['Usar el ambiente de prueba que deja listo el equipo, sin ningún concurso 2026 iniciado (solo el concurso 2025 cerrado). Si alguien ya empezó un concurso 2026 de prueba, pedir al equipo que limpie la base antes de partir.',
        'Entrar con el usuario de prueba que entregó el equipo.',
        'Correos: en el ambiente de prueba ningún correo llega a los liceos ni a los estudiantes; todos llegan a la casilla de prueba del equipo. Puede enviarlos sin miedo, o elegir «Más tarde» cuando la plataforma ofrezca avisar.',
        'Los datos (nombres, RUT, notas, cartolas) son inventados. No usar datos reales en este ambiente.',
        'Tiempo aproximado: 2 a 3 horas. Se puede hacer en varias sesiones: la plataforma guarda todo y se sigue donde quedó.'])
    caja('Los números de Id (por ejemplo 01.001a) los entrega la plataforma al invitar. Para que coincidan con los de esta guía hay que invitar los liceos EN EL ORDEN del paso 1.4 (01, 04, 09, 21 y 26), cada uno con un solo clic en «Crear Invitados». Si los Id no coinciden, avise al equipo antes de seguir: el Excel del ranking (etapa 3) usa estos Id.', 'amarillo', 'Importante')

    # ------------------------------------------------------------------ Etapa 0
    h1('Inicio · Iniciar el concurso 2026')
    nom21, cargo21, _, mail21 = D.CONTRAPARTE_21
    pasos([
        ['0.1', 'Inicio', 'Presionar «Iniciar proceso 2026» (usar como base el concurso anterior).', '—', 'Aparece la pantalla «Revisa los liceos del proceso 2026» con los 28 liceos marcados.'],
        ['0.2', 'Revisa los liceos', 'Dejar marcados SOLO estos 5 liceos y desmarcar los otros 23: 01 Colegio Parroquial de Andacollo, 04 Colegio Pablo Neruda, 09 Liceo Diego Portales, 21 Liceo Ignacio Carrera Pinto y 26 Liceo Mistraliano.', '—', '«5 liceos participarán».'],
        ['0.3', 'Liceo 21 → contraparte', f'El liceo 21 no tiene email de contraparte. Completar: {nom21}, {cargo21}, saludo «Estimada», {mail21}.', '—', 'El liceo 21 queda con email. Opcional: indicar también el saludo (Estimado / Estimada) de las contrapartes de los otros 4 liceos.'],
        ['0.4', 'Revisa los liceos', 'Presionar «Confirmar liceos e iniciar el proceso» y confirmar.', '—', 'El concurso queda en la Etapa 1. La barra de arriba muestra 5 etapas (la 4 con 2 rondas).'],
        ['0.5', 'Configurar etapas (botón en «Quién avanza»)', f'Como la prueba es pequeña, cambiar los cupos: Preselección N°1 = {D.CUPO_ETAPA3}, Preselección N°2 · Ronda 2 = {D.CUPO_RONDA2}, Selección de becarios = {D.CUPO_SELECCION}. Guardar cada fila.', '—', f'Cupos {D.CUPO_ETAPA3} / {D.CUPO_RONDA2} / {D.CUPO_SELECCION} (en un concurso real son 60 / 20 / 10).'],
    ])

    # ------------------------------------------------------------------ Etapa 1
    salto()
    h1('Etapa 1 · Invitación a establecimientos')
    p('Se suben las nóminas de notas de cada liceo, se invita a los mejores de cada uno y se carga el formulario donde los estudiantes dicen si aceptan postular.')
    n09 = esc.caso_nota_sin_coma
    n26 = esc.caso_retirado
    tot = {cod: sum(1 for c in cur.values() for a in c if not a.get('retirado')) for cod, cur in esc.nominas.items()}
    pasos([
        ['1.1', 'Liceos y nóminas → liceo 01 → «Subir nómina (Excel)»', 'Subir la nómina del liceo y revisar la vista previa. Presionar «Cargar … alumnos».', f'{A["nominas"]}/nomina_liceo_01_….xlsx', f'«El archivo se leyó sin problemas.» {tot["01"]} alumnos en 1 curso.'],
        ['1.2', 'Liceos 04, 09, 21 y 26', 'Lo mismo con cada liceo, con su archivo.', f'{A["nominas"]}/nomina_liceo_XX_….xlsx',
         f'04: {tot["04"]} alumnos, 2 cursos. 09: {tot["09"]} alumnos, 2 cursos, 1 advertencia («{n09["nombres"]} {n09["ap"]} {n09["am"]}: nota 48 interpretada como 4.8»), se carga igual. '
         f'21: {tot["21"]} alumnos, 3 cursos. 26: {tot["26"]} alumnos, 2 cursos y 1 fila que NO se carga («{n26["nombres"]} {n26["ap"]} {n26["am"]}: no tiene promedios», alumno retirado). Cargar igual.'],
        ['1.3', 'Liceo 01 → «Sugerir los N primeros del liceo»', f'Elegir «del liceo (sin importar el curso)» y N = {D.N_INVITAR["01"]}. Revisar que los seleccionados sean los de la tabla de invitados. Presionar «Crear Invitados» y confirmar.', '—', f'Aviso «5 invitados: {inv[1]["id"]} … {inv[5]["id"]}».'],
        ['1.4', 'Liceos 04, 09, 21 y 26, EN ESE ORDEN', 'Lo mismo, con N = ' + ', '.join(f'{c}: {D.N_INVITAR[c]}' for c in ['04', '09', '21', '26']) + '. Un solo clic en «Crear Invitados» por liceo.', '—',
         '04: 04.006a … 04.011a · 09: 09.012a … 09.017a · 21: 21.018a … 21.024a · 26: 26.025a … 26.030a. Total: 30 invitados.'],
        ['1.5', 'Invitados → «Subir respuestas del formulario (Excel)»', 'Subir el Excel de Microsoft Forms. Revisar la vista previa con la tabla «Formulario de invitación: casos» de más abajo. No cambiar nada y presionar «Guardar datos de 27 invitados».', A['forms1'],
         '29 respuestas: 28 calzan con un invitado, 1 sin calce (una compañera no invitada), 1 respuesta repetida. Avisos en 4 filas (ver tabla de casos).'],
        ['1.6', 'Invitados (a mano)', f'Resolver los 2 casos INDECISOS de la etapa: {corto(14)} → «Aceptó postular» = Sí. {corto(11)} → «Aceptó postular» = Sí y email {D.EMAIL_CONTRAPARTE_11}.', '—', 'Los cambios quedan guardados al recargar la página.'],
        ['1.7', 'Invitados (opcional)', f'Corregir a mano los datos que el formulario no cargó: RUT de {corto(19)}: {G.rut_txt(inv[19]["rut"])}. Teléfono de {corto(30)}: {inv[30]["telefono"]}.', '—', 'Datos corregidos.'],
        ['1.8', 'Quién avanza → «Marcar según respuesta a la invitación»', 'La plataforma marca a quienes aceptaron (avanza) y a quienes rechazaron (no avanza).', '—', f'26 avanza · 2 no avanza · 2 sin decidir ({corto(5)} y {corto(29)}).'],
        ['1.9', 'Quién avanza → filtro «sin decidir»', 'A los 2 sin decidir, marcar «No avanza» (no respondieron el formulario ni la contraparte avisó nada).', '—', '26 avanza · 4 no avanza · 0 sin decidir.'],
        ['1.10', 'Quién avanza → «Confirmar avance (30)»', 'Confirmar. En «Avisar el resultado»: «1° Avisar a los liceos» y después a los estudiantes, o «Más tarde».', '—', 'Se confirman 26 que avanzan y 4 que no avanzan.'],
        ['1.11', 'Quién avanza → «Terminar etapa y pasar a Presentación de la beca»', 'Terminar la etapa (si quedaron avisos pendientes, la plataforma lo advierte y se puede terminar igual).', '—', 'Comienza la Etapa 2 con 26 estudiantes.'],
    ])
    h2('Formulario de invitación: casos')
    filas = []
    for c in esc.casos_forms1:
        n = c['n']
        if n is None:
            filas.append([c['fila'], c['nombre'], 'Sin calce', 'Compañera NO invitada que recibió el enlace: no se carga.'])
            continue
        tipo, v = D.E1[n], D.E1_VARIANTE.get(n)
        que = {'NO': 'Responde que NO acepta postular.', 'TAL_VEZ': 'Responde «Tal vez, tengo dudas»: la plataforma no la entiende y no la carga (aviso). Ver INDECISO.',
               'CAMBIA': 'Respondió dos veces: primero No y después Sí. Vale la última (Sí).' if c['acepta'] == 'Sí' else 'Primera respuesta (No): queda descartada porque respondió de nuevo.'}.get(tipo, '')
        que += {'APODO': ' Escribió su apodo entre paréntesis: calza igual.', 'MAYUSCULAS': ' Todo en MAYÚSCULAS: calza igual.',
                'SIN_TILDES': ' Sin tildes y en minúsculas: calza igual.', 'EMAIL_MALO': ' Email con el dominio mal escrito («gmial.com»): la plataforma sugiere la corrección y la usa.',
                'RUT_MALO': ' RUT con dígito verificador incorrecto: no se carga (aviso). Opcional: corregirlo en el paso 1.7.',
                'LICEO_LIBRE': ' Escribió el liceo a su manera: calza igual por su nombre.', 'TELEFONO_RARO': ' Teléfono incompleto: se carga con aviso. Opcional: corregirlo en el paso 1.7.'}.get(v, '')
        filas.append([c['fila'], c['nombre'], inv[n]['id'], que.strip() or 'Calza.'])
    tabla(['Fila del Excel', 'Nombre escrito', 'Calza con', 'Qué revisar'], filas, [10, 33, 12, 45])

    h2('Etapa 1: quién avanza')
    filas = []
    for n in sorted(inv, key=lambda n: inv[n]['id']):
        t = D.E1[n]
        res, mot = {
            'SI': (AV, 'Aceptó postular en el formulario.'),
            'NO': (NO, 'Respondió que no acepta postular.'),
            'SIN_RESPUESTA': (NO, 'No respondió el formulario y la contraparte no informó nada.'),
            'CAMBIA': (AV, 'Respondió dos veces; la última respuesta es Sí.'),
            'TAL_VEZ': (IND + ' → ' + AV, 'Respondió «Tal vez». La fundación la llamó por teléfono y confirmó que quiere postular: marcar Sí a mano (paso 1.6).'),
            'CONTRAPARTE': (IND + ' → ' + AV, f'No respondió el formulario, pero la contraparte escribió que sí quiere postular y envió su email ({D.EMAIL_CONTRAPARTE_11}): marcar Sí a mano (paso 1.6).'),
        }[t]
        filas.append([inv[n]['id'], inv[n]['nombre'], lic(n), res, mot])
    tabla(['Id', 'Estudiante', 'Liceo', 'Etapa 1', 'Motivo'], filas, [9, 25, 22, 14, 30], marcar=3)

    # ------------------------------------------------------------------ Etapa 2
    salto()
    h1('Etapa 2 · Presentación de la beca (encuentro online)')
    p('Los estudiantes eligen su horario en un formulario de Microsoft Forms y la asistencia se carga con los informes que descarga Teams de cada reunión.')
    sinh = list(D.E2_SIN_HORARIO)
    cnt_f = {k: sum(1 for f in D.E2_FECHA.values() if f == k) for k in D.FECHAS}
    asis = {k: sum(1 for n, f in D.E2_FECHA.items() if f == k and D.E2[n] == 'ASISTE') for k in D.FECHAS}
    rep_n, rep_f = D.E2_REPETIDA
    pasos([
        ['2.1', 'Encuentro online → Herramientas → «Subir horarios del formulario (Excel)»', 'Subir el Excel. En «Fecha de cada horario del formulario» deben aparecer los 3 horarios con «Se crea al guardar». Revisar la tabla «Horarios: casos».', A['forms2'],
         f'26 respuestas. 1 repetida ({corto(rep_n)} cambió de horario: vale la última, {fecha_txt[D.E2_FECHA[rep_n]]}). 1 de alguien que «ya no sigue en el proceso» ({corto(D.E2_YA_NO_SIGUE)}, dijo No en la etapa 1): no se inscribe. «2 de la etapa no han respondido».'],
        ['2.2', 'Misma ventana → «Inscribir a 24»', 'Guardar.', '—', 'Se crean las 3 fechas (21, 23 y 28 de abril) con 24 estudiantes inscritos.'],
        ['2.3', 'Encuentro online (opcional)', 'Probar «Recordar a los sin fecha (2)»: prepara un correo para los 2 que no eligieron horario.', '—', 'Se abre el correo con los 2 destinatarios.'],
        ['2.4', 'Encuentro online → tabla, columna de fecha', f'Inscribir a mano a los 2 que no respondieron (la contraparte avisó su horario): {corto(sinh[0])} → {fecha_txt[D.E2_SIN_HORARIO[sinh[0]]]}; {corto(sinh[1])} → {fecha_txt[D.E2_SIN_HORARIO[sinh[1]]]}.', '—',
         f'26 con fecha: {cnt_f["F1"]} el 21/04, {cnt_f["F2"]} el 23/04 y {cnt_f["F3"]} el 28/04.'],
        ['2.5', 'Fecha 21 de abril → «Subir asistencia de Teams»', 'Subir el informe. Dejar el mínimo en 15 minutos. Revisar las filas marcadas para revisar según la tabla «Teams: casos» y dejar marcado «Marcar como no asistió a los inscritos que no aparecen». Guardar asistencia.', A['teams']['F1'],
         f'{asis["F1"]} asistieron, {cnt_f["F1"] - asis["F1"]} no asistieron ({corto(7)} y {corto(28)}).'],
        ['2.6', 'Fecha 23 de abril → «Subir asistencia de Teams»', 'Igual que el paso anterior.', A['teams']['F2'], f'{asis["F2"]} asistieron, {cnt_f["F2"] - asis["F2"]} no asistió ({corto(23)}: solo 7 minutos).'],
        ['2.7', 'Fecha 28 de abril → «Subir asistencia de Teams»', 'Igual que el paso anterior.', A['teams']['F3'], f'{asis["F3"]} asistieron, {cnt_f["F3"] - asis["F3"]} no asistió ({corto(17)}).'],
        ['2.8', 'Prueba extra', 'En la fecha del 21 de abril, subir el informe del 23 de abril. Cancelar sin guardar.', A['teams']['F2'], 'Aviso «El informe parece de otro día». No cambia nada.'],
        ['2.9', 'Encuentro online → «Marcar según asistencia»', 'La plataforma marca avanza a quienes asistieron y no avanza al resto.', '—', '22 avanza · 4 no avanza.'],
        ['2.10', 'Encuentro online (a mano)', f'Resolver el caso INDECISO: {corto(7)} → cambiar a «Avanza».', '—', '23 avanza · 3 no avanza.'],
        ['2.11', '«Confirmar avance (26)» y «Terminar etapa…»', 'Confirmar, avisar o «Más tarde», y terminar la etapa.', '—', 'Comienza la Etapa 3 con 23 estudiantes.'],
    ])
    h2('Horarios: casos')
    filas = []
    for c in esc.casos_forms2:
        n = c['n']
        que = {'REPETIDA': 'Primera respuesta: queda descartada (cambió de horario después).',
               'YA_NO_SIGUE': 'Dijo No en la etapa 1, pero igual llenó el formulario: aviso «ya no sigue en el proceso», no se inscribe.'}.get(c['tipo'], '')
        if not que:
            que = 'Segunda respuesta: es la que vale.' if n == rep_n else ('Nombre en minúsculas: calza igual.' if n % 4 == 0 else 'Calza.')
        filas.append([c['fila'], c['nombre'], inv[n]['id'], c['horario'].replace(', 18:30 hrs', ''), que])
    tabla(['Fila del Excel', 'Nombre escrito', 'Corresponde a', 'Horario elegido', 'Qué revisar'], filas, [9, 30, 11, 20, 30])
    h2('Teams: casos que hay que revisar')
    p('Las filas que calzan solas no necesitan nada. Estas son las que hay que mirar:')
    filas = []
    for k in ('F1', 'F2', 'F3'):
        for c in esc.casos_teams[k]:
            if c['que'] in ('Calza solo.', 'Organizadora: se omite sola.', 'Cuenta de la fundación: se omite sola.'):
                continue
            accion = c['que']
            if c['nombre'].startswith('Celular de'):
                accion = f'Varios posibles: elegir a {inv[c["n"]]["nombres"]} {inv[c["n"]]["ap"]} ({inv[c["n"]]["id"]}) y marcar «Asistió». Es la misma estudiante que se cortó y volvió a entrar desde el celular (se suman los minutos).'
            elif c['n'] == D.E2_SOLO_NOMBRE:
                accion = f'Solo el primer nombre, con varios posibles: elegir a {inv[c["n"]]["nombre"]} ({inv[c["n"]]["id"]}) y marcar «Asistió».'
            elif c['n'] is None:
                accion = f'Apoderada de {corto(D.E2_APODERADA[1])}, conectada aparte. La plataforma ofrece posibles por el apellido: dejar en «— Nadie —».'
            elif c['n'] == 23:
                accion = 'Se conectó solo 7 minutos (menos del mínimo de 15): queda sin marcar y termina como «no asistió». Ver INDECISO.'
            filas.append([fecha_txt[k], c['nombre'], f"{c['minutos']} min", accion])
    tabla(['Fecha', 'Nombre en Teams', 'Conectado', 'Qué hacer'], filas, [16, 22, 11, 51])

    h2('Etapa 2: quién avanza')
    filas = []
    for n in sorted(D.E2_FECHA, key=lambda n: inv[n]['id']):
        t = D.E2[n]
        res, mot = {
            'ASISTE': (AV, 'Asistió al encuentro.'),
            'AUSENTE': (NO, 'No se conectó y no justificó.'),
            'JUSTIFICA': (IND + ' → ' + AV, 'No se conectó, pero avisó por correo que estaba enfermo y después vio la grabación del encuentro: la fundación decide que avanza (paso 2.10).'),
            'POCOS_MINUTOS': (IND + ' → ' + NO, 'Se conectó solo 7 minutos (el mínimo de la fundación es 15) y no justificó: no avanza. Dejar lo que marca la plataforma.'),
        }[t]
        if n == D.E2_CELULAR:
            mot = 'Asistió (se cortó y volvió a entrar desde el celular).'
        if n in D.E2_SIN_HORARIO:
            mot += ' (Inscrita/o a mano: no respondió el formulario de horarios.)'
        filas.append([inv[n]['id'], inv[n]['nombre'], fecha_txt[D.E2_FECHA[n]], res, mot])
    tabla(['Id', 'Estudiante', 'Fecha del encuentro', 'Etapa 2', 'Motivo'], filas, [9, 25, 18, 15, 33], marcar=3)

    # ------------------------------------------------------------------ Etapa 3
    salto()
    h1('Etapa 3 · Preselección N°1 (documentos y ranking)')
    p('Se marcan los documentos recibidos, se cargan las cartolas RSH (PDF) para llenar la ficha del hogar y se sube el Excel del ranking que calcula la fundación.')
    en3 = [n for n in D.E2_FECHA if D.E2[n] in ('ASISTE', 'JUSTIFICA')]
    excep = '; '.join(f'{corto(n)}: no marcar {", ".join(r) if len(r) < 4 else "ninguno"}' for n, r in D.E3_SIN_REQUISITO.items())
    oks = sum(1 for c in esc.casos_cartolas if c['n'] not in (D.E3_CARTOLA_APROX, D.E3_CARTOLA_ANTIGUA))
    pasos([
        ['3.1', 'Postulantes y ranking → columnas de requisitos', f'Marcar los 4 documentos ({", ".join(D.REQUISITOS)}) a los 23 estudiantes, excepto: {excep}.', '—', '«Les falta algún requisito»: 3 estudiantes. Es solo un aviso; no impide avanzar.'],
        ['3.2', 'Cartolas RSH → «Carga masiva (varios PDF)» → «Subir cartolas (PDF)»', 'Elegir TODOS los PDF de la carpeta (22 archivos).', f'{A["cartolas"]}/ (todos)',
         f'{oks} cartolas reconocidas y marcadas solas. 2 «para revisar» y 1 error (ver tabla «Cartolas: casos»).'],
        ['3.3', 'Misma pantalla', f'Revisar las 2 para revisar: la de {corto(D.E3_CARTOLA_APROX)} (nombre parecido) y la de {corto(D.E3_CARTOLA_ANTIGUA)} (cartola antigua). En ambas, confirmar y marcar para guardar. El certificado de notas no se guarda. Guardar.', '—', '21 fichas actualizadas.'],
        ['3.4', 'Cartolas RSH', f'Revisar la lista: {corto(D.E3_RSH_PENDIENTE)} queda «Sin cartola» (su RSH está en trámite) y {corto(D.E3_DESISTE)} también (desiste). Opcional: en la ficha de {corto(D.E3_RSH_PENDIENTE)} marcar «RSH pendiente» y anotar «Cartola en trámite en el municipio».', '—', '21 con cartola, 2 sin cartola. La de Benjamín aparece como «Cartola antigua».'],
        ['3.5', 'Postulantes y ranking → Herramientas → «Subir ranking (Excel)»', 'Subir el Excel y elegir la pestaña «35.40.25» (sobre 100). Revisar la vista previa y confirmar.', A['ranking'],
         '22 filas, 22 calzan con un estudiante, 0 sin calce. Puntajes sobre 100 (35 / 40 / 25). Aparecen las columnas de ranking en la tabla.'],
        ['3.6', 'Postulantes y ranking → «Marcar según ranking»', f'Indicar {D.CUPO_ETAPA3} (los {D.CUPO_ETAPA3} primeros avanzan).', '—',
         f'13 avanza · 9 no avanza · 1 sin ranking. Aparece en rojo «Hay 13 estudiantes que avanzan y el cupo de esta etapa es {D.CUPO_ETAPA3}»: es por el empate en el lugar 12 (ver INDECISO).'],
        ['3.7', 'Postulantes y ranking (a mano)', f'Resolver el empate: {corto(21)} → «No avanza». A {corto(D.E3_DESISTE)} (sin ranking) → «No avanza».', '—', '12 avanza · 11 no avanza · 0 sin decidir. Desaparece el aviso del cupo.'],
        ['3.8', '«Confirmar avance (23)» y «Terminar etapa…»', 'Confirmar, avisar (primero a los liceos) o «Más tarde», y terminar la etapa.', '—', 'Comienza la Etapa 4 · Ronda 1 con 12 estudiantes.'],
    ])
    h2('Cartolas: casos')
    filas = []
    for c in esc.casos_cartolas:
        n = c['n']
        if n == D.E3_CARTOLA_APROX:
            q = 'PARA REVISAR. El archivo no trae el RUT en el nombre y la cartola tiene su nombre sin «Antonia»: la plataforma la reconoce por un nombre parecido. Confirmar que es ella y guardar.'
        elif n == D.E3_CARTOLA_ANTIGUA:
            q = 'PARA REVISAR. Cartola de junio (más de 60 días): aviso «conviene pedir una más reciente». Guardarla igual.'
        else:
            q = ('Reconocida por el nombre completo (no tiene RUT cargado).' if n == 11 else
                 'Reconocida por el RUT del archivo si se corrigió su RUT en el paso 1.7; si no, por el nombre completo.' if n == 19 else
                 'Reconocida por el RUT del archivo.')
        filas.append([c['archivo'], inv[n]['id'], f"{c['tramo']}%", f"{c['personas']} ({c['menores']} menores, {c['mayores']} mayores)", q])
    filas.append([f"Certificado de notas {inv[18]['nombres'].split()[0]} {inv[18]['ap']}.pdf", '—', '—', '—', 'ERROR esperado: «No parece una Cartola Hogar del Registro Social de Hogares». Es un certificado de notas subido por error: no se guarda.'])
    tabla(['Archivo', 'Estudiante', 'Tramo', 'Personas del hogar', 'Qué revisar'], filas, [27, 10, 7, 16, 40])
    p('Nota: la ficha toma de la cartola el tramo, las personas del hogar, menores y mayores, discapacidad / dependencia / invalidez / NEE y el ingreso. '
      'Si la prueba se hace después de mediados de febrero de 2027, todas las cartolas aparecerán como «antiguas» (tienen fecha 14/12/2026): es normal.', chico=True)

    h2('Etapa 3: ranking y quién avanza')
    rk = esc.ranking
    filas = []
    for n in sorted(en3, key=lambda n: (rk[n]['lugar'] if n in rk else 99, inv[n]['id'])):
        if n == D.E3_DESISTE:
            filas.append(['—', inv[n]['id'], inv[n]['nombre'], '—', NO, 'Escribió que se cambia de ciudad y desiste: no está en el ranking. Marcar «No avanza» (paso 3.7).'])
            continue
        r = rk[n]
        if n == 21:
            res, mot = IND + ' → ' + NO, f'Empate en el lugar 12 con Trinidad Navarro (78 puntos). Desempate por puntaje académico: Bastián tiene {r["acad"]} y Trinidad {rk[27]["acad"]}. No avanza (paso 3.7).'
        elif n == 27:
            res, mot = IND + ' → ' + AV, f'Empate en el lugar 12 con Bastián Orellana (78 puntos). Desempate por puntaje académico ({r["acad"]} contra {rk[21]["acad"]}): avanza.'
        elif r['lugar'] <= D.CUPO_ETAPA3:
            res, mot = AV, f'Lugar {r["lugar"]} del ranking (entre los {D.CUPO_ETAPA3} primeros).' + (' RSH pendiente («P»): avanza igual; la cartola llega después.' if r['rsh'] == 'P' else '')
        else:
            res, mot = NO, f'Lugar {r["lugar"]} del ranking (fuera de los {D.CUPO_ETAPA3} primeros).'
        filas.append([r['lugar'], inv[n]['id'], inv[n]['nombre'], r['total'], res, mot])
    tabla(['Lugar', 'Id', 'Estudiante', 'Puntaje /100', 'Etapa 3', 'Motivo'], filas, [7, 9, 24, 9, 15, 36], marcar=4)

    # ------------------------------------------------------------------ Etapa 4
    salto()
    h1('Etapa 4 · Preselección N°2 (entrevistas en 2 rondas)')
    p('Cada ronda tiene su propio calendario y sus resultados. A la ronda 2 llegan solo los que avanzan en la ronda 1, y de la ronda 2 salen los finalistas (cupo 6 en esta prueba).')
    caja('Días de las entrevistas: use días hábiles seguidos de una misma semana, por ejemplo desde el lunes de la próxima semana. «Día 1» es el primero de esos días, «Día 2» el siguiente, etc. Los bloques horarios son los que trae la plataforma: 10:00, 11:00 y 12:00. Para agendar: arrastrar al estudiante desde «Por agendar» hasta el bloque (o hacer clic en él).', 'azul', 'Calendario')
    rn, rd, rh = D.R1_REPROGRAMADA
    pasos([
        ['4.1', 'Calendario de entrevistas (Ronda 1)', 'Agendar a los 12 estudiantes según la tabla «Ronda 1». Abrir cada entrevista y dejarla en el estado indicado, con su comentario.', '—', '12 entrevistas agendadas. Colores según estado (Realizada = celeste, Cancelada = gris).'],
        ['4.2', 'Calendario (reprogramación)', f'{corto(rn)}: agendarla primero el Día {rd} a las {rh}, cambiar el estado a «Cancelada» con motivo «Estudiante no puede» y después moverla al Día 5 a las 10:00. Dejarla «Realizada».', '—', 'La entrevista queda en su nueva fecha (la plataforma guarda la fecha anterior).'],
        ['4.3', 'Calendario (cancelada)', f'{corto(26)}: estado «Cancelada», motivo «No se presentó».', '—', 'Queda en gris.'],
        ['4.4', 'Resultados (Ronda 1)', 'Marcar «Avanza» / «No avanza» según la tabla «Ronda 1».', '—', '8 avanza · 4 no avanza.'],
        ['4.5', '«Confirmar avance (12)» y «Terminar etapa y pasar a … Ronda 2»', 'Confirmar, avisar o «Más tarde», y terminar la ronda.', '—', 'Comienza la Ronda 2 con 8 estudiantes. La barra de arriba sigue mostrando la etapa 4.'],
        ['4.6', 'Calendario de entrevistas (Ronda 2)', 'Agendar a los 8 según la tabla «Ronda 2», todas «Realizada» con su comentario. Al abrir una entrevista se ven los comentarios de la ronda 1.', '—', '8 entrevistas realizadas.'],
        ['4.7', 'Resultados (Ronda 2)', 'Marcar según la tabla «Ronda 2».', '—', f'6 avanza · 2 no avanza (cupo {D.CUPO_RONDA2}).'],
        ['4.8', '«Confirmar avance (8)» y «Terminar etapa y pasar a Selección de becarios»', 'Confirmar, avisar o «Más tarde», y terminar.', '—', 'Comienza la Etapa 5 con 6 finalistas.'],
    ])
    for titulo, plan, ind, txt_ind in (('Ronda 1', D.R1, D.R1_INDECISO, 'Opiniones divididas entre quienes la entrevistaron. Se decide que avance para verla de nuevo en la ronda 2.'),
                                       ('Ronda 2', D.R2, D.R2_INDECISO, f'Buena entrevista, pero sin diferencias claras con los demás y el cupo de finalistas es {D.CUPO_RONDA2}: no avanza.')):
        h2(f'{titulo}: agenda y quién avanza')
        filas = []
        for n, (d, h, est, com, res) in sorted(plan.items(), key=lambda x: (x[1][0], x[1][1])):
            r = res
            if n == ind:
                r = f'{IND} → {res}'
                com = f'{com} — {txt_ind}'
            filas.append([f'Día {d}', h, inv[n]['id'], inv[n]['nombre'], est.capitalize(), com, r])
        tabla(['Día', 'Hora', 'Id', 'Estudiante', 'Estado', 'Comentario', 'Resultado'], filas, [7, 7, 9, 19, 10, 33, 15], marcar=6)

    # ------------------------------------------------------------------ Etapa 5
    salto()
    h1('Etapa 5 · Selección de becarios')
    p('Pantalla «Selección final»: cada finalista con todo lo que se sabe de ella o él. Aquí se registra la apreciación de la entrevista y se decide; la confirmación se hace después en «Resultados».')
    apre = {'ACEPTARIA': 'Aceptaría', 'ACEPTARIA_CON_DUDAS': 'Aceptaría con dudas', 'NO_ACEPTARIA': 'No aceptaría'}
    pasos([
        ['5.1', 'Selección final', 'Revisar la pantalla: 6 finalistas, «0 de 3 becas asignadas», sus puntajes del ranking, RSH y comentarios de las entrevistas. Opcional: «Comparar» 2 o 3 finalistas.', '—', '6 finalistas, cupo 3.'],
        ['5.2', 'Selección final → abrir cada finalista → entrevista de la Ronda 2', 'Elegir la apreciación según la tabla de abajo (se guarda con un clic). Opcional: escribir observaciones y «Guardar observaciones».', '—', '6 con apreciación.'],
        ['5.3', 'Selección final → «Marcar según apreciación (4)»', '«Aceptaría» → seleccionada; «No aceptaría» → no seleccionada. «Aceptaría con dudas» no se marca solo.', '—', '3 seleccionadas, 1 no seleccionada, 2 sin decidir. «Cupo completo».'],
        ['5.4', 'Selección final (a mano)', f'Resolver los 2 INDECISOS: {corto(6)} → «En espera» (queda N°1 de la lista de espera). {corto(27)} → «No seleccionar».', '—', '3 becas asignadas de 3, 1 en espera, 2 no seleccionadas, 0 sin decidir.'],
        ['5.5', '«Ir a Resultados» → «Confirmar avance (5)»', 'Confirmar. Quien está «en espera» no se confirma: sigue en la Selección final por si se libera un cupo.', '—', 'Se confirman 3 que avanzan (becarias) y 2 que no.'],
        ['5.6', 'Resultados → avisar', 'Avisar primero a los liceos y después a los estudiantes (o «Más tarde»).', '—', 'Los correos llegan a la casilla de prueba.'],
        ['5.7', 'Revisión final', 'Mirar «Tareas y estadísticas de esta etapa», «Seguimiento por liceo» y «Avance del proceso». Opcional: «Exportar a Excel» en la Selección final.', '—', 'Embudo 30 → 26 → 23 → 12 → 8 → 6 → 3.'],
        ['5.8', 'NO hacerlo en la prueba', '«Terminar la última etapa y cerrar el concurso»: un concurso cerrado no se puede volver a abrir. Hacerlo solo si se quiere probar «Concursos anteriores».', '—', '—'],
    ])
    h2('Apreciación y decisión final')
    filas = []
    for n, (a, dec) in D.E5.items():
        mot = {'BECARIA': 'Aceptaría → seleccionada por «Marcar según apreciación».',
               'EN ESPERA': 'INDECISO → EN ESPERA. Aceptaría con dudas: buena candidata, pero el cupo está completo. Queda N°1 de la lista de espera.',
               'NO SELECCIONADA': 'No aceptaría → no seleccionada.' if a == 'NO_ACEPTARIA' else 'INDECISO → NO SELECCIONADA. Aceptaría con dudas y menos puntaje en el ranking que la candidata en espera.'}[dec]
        filas.append([inv[n]['id'], inv[n]['nombre'], f"Lugar {esc.ranking[n]['lugar']}", apre[a], dec if dec != 'BECARIA' else 'BECARIA ✓', mot])
    tabla(['Id', 'Estudiante', 'Ranking', 'Apreciación (Ronda 2)', 'Decisión', 'Motivo'], filas, [9, 22, 9, 14, 18, 28], marcar=4)
    caja(f'Becarias del concurso de prueba: {inv[18]["nombre"]}, {inv[12]["nombre"]} e {inv[25]["nombre"]}. Lista de espera: N°1 {inv[6]["nombre"]}.', 'verde', 'Resultado final')

    # ------------------------------------------------------------------ Observaciones
    salto()
    h1('Hoja de observaciones')
    p('Anote aquí lo que no coincida con la guía o lo que le parezca confuso, aunque sea pequeño. Sirve indicar el número de paso.')
    tabla(['Paso', 'Qué esperaba', 'Qué vio / comentario'], [['', '', ''] for _ in range(14)], [10, 40, 50])

    (salida / '_guia.json').write_text(json.dumps({'bloques': B}, ensure_ascii=False, indent=1), encoding='utf-8')


def excel(esc, ruta):
    inv = esc.inv
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'Todos los estudiantes'
    enc = ['Id', 'Nombres', 'Apellido paterno', 'Apellido materno', 'Liceo', 'Curso', 'Promedio', 'Etapa 1', 'Etapa 2', 'Etapa 3',
           'Lugar ranking', 'Ronda 1', 'Ronda 2', 'Etapa 5', 'Casos INDECISOS (qué se decidió)']
    ws.append(enc)
    for n in sorted(inv, key=lambda n: inv[n]['id']):
        a = inv[n]
        e1 = 'NO AVANZA' if D.E1[n] in ('NO', 'SIN_RESPUESTA') else 'AVANZA'
        e2 = '' if e1 != 'AVANZA' else ('AVANZA' if D.E2[n] in ('ASISTE', 'JUSTIFICA') else 'NO AVANZA')
        e3 = ''
        if e2 == 'AVANZA':
            e3 = 'AVANZA' if n in D.R1 else 'NO AVANZA'
        r1 = D.R1[n][4] if n in D.R1 else ''
        r2 = D.R2[n][4] if n in D.R2 else ''
        e5 = D.E5[n][1] if n in D.E5 else ''
        ind = {14: 'Etapa 1: respondió «Tal vez» → avanza', 11: 'Etapa 1: confirmó la contraparte → avanza',
               7: 'Etapa 2: justificó y vio la grabación → avanza', 23: 'Etapa 2: solo 7 minutos → no avanza',
               21: 'Etapa 3: empate lugar 12, menos puntaje académico → no avanza', 27: 'Etapa 3: empate lugar 12 → avanza · Ronda 1: opiniones divididas → avanza · Etapa 5: con dudas → no seleccionada',
               13: 'Ronda 2: sin diferencias, cupo 6 → no avanza', 6: 'Etapa 5: con dudas → en espera N°1'}.get(n, '')
        ws.append([a['id'], a['nombres'], a['ap'], a['am'], f"{a['liceo']}. {esc.liceos[a['liceo']]['nombre']}", a['curso'], a['prom'],
                   e1, e2, e3, esc.ranking[n]['lugar'] if n in esc.ranking else '', r1, r2, e5, ind])
    verde, rojo, amarillo = (PatternFill('solid', fgColor=c) for c in ('D9F2E1', 'F8D7DA', 'FFF3CD'))
    for c in ws[1]:
        c.font = Font(bold=True, color='FFFFFF')
        c.fill = PatternFill('solid', fgColor='2E7D4F')
        c.alignment = Alignment(wrap_text=True, vertical='center')
    for fila in ws.iter_rows(min_row=2):
        for c in fila:
            c.alignment = Alignment(wrap_text=True, vertical='top')
            v = str(c.value or '')
            if v in ('AVANZA', 'BECARIA'):
                c.fill = verde
            elif v in ('NO AVANZA', 'NO SELECCIONADA'):
                c.fill = rojo
            elif v == 'EN ESPERA':
                c.fill = amarillo
        if fila[14].value:
            fila[14].fill = amarillo
    for i, w in enumerate([10, 20, 15, 15, 32, 7, 9, 12, 12, 12, 9, 12, 12, 16, 48], start=1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w
    ws.freeze_panes = 'C2'
    ws.auto_filter.ref = ws.dimensions
    e = wb.create_sheet('Embudo')
    for r in [['Etapa', 'Llegan', 'Avanzan', 'No avanzan'], ['1. Invitación', 30, 26, 4], ['2. Encuentro online', 26, 23, 3],
              ['3. Preselección N°1', 23, 12, 11], ['4. Ronda 1', 12, 8, 4], ['4. Ronda 2', 8, 6, 2], ['5. Selección', 6, '3 becarias', '2 (+1 en espera)']]:
        e.append(r)
    for c in e[1]:
        c.font = Font(bold=True)
    e.column_dimensions['A'].width = 24
    e.column_dimensions['D'].width = 18
    wb.save(ruta)


if __name__ == '__main__':
    salida = Path(sys.argv[1]) if len(sys.argv) > 1 else G.SALIDA
    esc = G.generar(salida)
    construir(esc, salida)
    excel(esc, salida / '00_Resultados_esperados.xlsx')
    (salida / 'README.md').write_text((Path(__file__).parent / 'README_plantilla.md').read_text(encoding='utf-8'), encoding='utf-8')
    print('ok')
