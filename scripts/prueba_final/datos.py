"""
Escenario de la prueba completa final (para que el cliente la recorra solo).

5 liceos, 30 invitados y lo que le pasa a cada uno en cada etapa. Todo está
escrito a mano (no al azar) para que la guía pueda contar casos concretos;
solo el relleno de las nóminas (los alumnos que no se invitan) sale de una
semilla fija.

Embudo:  30 invitados → 26 → 23 → 12 (Ronda 1) → 8 (Ronda 2) → 6 (Selección) → 3 becarias/os
"""

ANIO = 2026
SUFIJO = 'a'

# Cupos que se fijan en "Configurar etapas" al comenzar la prueba (los del año son 60 / 20 / 10).
CUPO_ETAPA3 = 12
CUPO_RONDA2 = 6
CUPO_SELECCION = 3

# (código, nombre en la base demo, nombre en el formulario de Forms, comuna, cursos)
LICEOS = [
    ('01', 'Colegio Parroquial de Andacollo', 'Colegio Parroquial de Andacollo', 'Andacollo', ['A']),
    ('04', 'Colegio Pablo Neruda', 'Colegio Pablo Neruda', 'Coquimbo', ['A', 'B']),
    ('09', 'Liceo Diego Portales', 'Liceo Diego Portales', 'Coquimbo', ['A', 'B']),
    ('21', 'Liceo Ignacio Carrera Pinto', 'Liceo Ignacio Carrera Pinto', 'La Serena', ['A', 'B', 'C']),
    ('26', 'Liceo Mistraliano', 'Liceo Mistraliano', 'Paihuano', ['A', 'B']),
]
N_INVITAR = {'01': 5, '04': 6, '09': 6, '21': 7, '26': 6}
# El liceo 21 no tiene email de contraparte en la base demo: se agrega en "Iniciar proceso".
CONTRAPARTE_21 = ('Marcela Olivares Tapia', 'Orientadora', 'F', 'contraparte21@liceos-demo.cl')

# ---------------------------------------------------------------------------
# Los 30 invitados. n = número interno (solo para este script).
# ---------------------------------------------------------------------------
INVITADOS = [
    # n, liceo, curso, nombres, ap. paterno, ap. materno, nota 1°M, nota 2°M
    (1, '01', 'A', 'Antonia Belén', 'Rivas', 'Araya', 6.8, 6.9),
    (2, '01', 'A', 'Matías Ignacio', 'Godoy', 'Pastén', 6.6, 6.7),
    (3, '01', 'A', 'Florencia Paz', 'Cortés', 'Olivares', 6.5, 6.6),
    (4, '01', 'A', 'Benjamín Andrés', 'Tapia', 'Rojas', 6.4, 6.6),
    (5, '01', 'A', 'Catalina Sofía', 'Vega', 'Ahumada', 6.4, 6.4),
    (6, '04', 'A', 'Josefa Ignacia', 'Muñoz', 'Carrasco', 6.9, 6.8),
    (7, '04', 'A', 'Vicente Tomás', 'Araya', 'Campos', 6.6, 6.5),
    (8, '04', 'A', 'Martina Constanza', 'Pizarro', 'León', 6.4, 6.5),
    (9, '04', 'B', 'Diego Alonso', 'Fernández', 'Ríos', 6.8, 6.7),
    (10, '04', 'B', 'Isidora Valentina', 'Castillo', 'Rojas', 6.5, 6.6),
    (11, '04', 'B', 'Lucas Gabriel', 'Herrera', 'Vidal', 6.3, 6.6),
    (12, '09', 'A', 'Camila Fernanda', 'Rojas', 'Tapia', 6.9, 7.0),
    (13, '09', 'A', 'Sebastián Ignacio', 'Morales', 'Díaz', 6.7, 6.6),
    (14, '09', 'A', 'Valentina Paz', 'Gutiérrez', 'Soto', 6.5, 6.4),
    (15, '09', 'B', 'Tomás Alejandro', 'Núñez', 'Bravo', 6.8, 6.8),
    (16, '09', 'B', 'Fernanda Isidora', 'Espinoza', 'López', 6.6, 6.6),
    (17, '09', 'B', 'Joaquín Esteban', 'Salazar', 'Pérez', 6.4, 6.5),
    (18, '21', 'A', 'Emilia Rayén', 'Contreras', 'Vera', 7.0, 6.9),
    (19, '21', 'A', 'Agustín Felipe', 'Reyes', 'Molina', 6.5, 6.6),
    (20, '21', 'B', 'Constanza Belén', 'Silva', 'Fuentes', 6.8, 6.7),
    (21, '21', 'B', 'Bastián Nicolás', 'Orellana', 'Cerda', 6.6, 6.5),
    (22, '21', 'C', 'Renata Antonia', 'Galleguillos', 'Vargas', 6.7, 6.8),
    (23, '21', 'C', 'Cristóbal Andrés', 'Jara', 'Miranda', 6.5, 6.5),
    (24, '21', 'C', 'Paula Javiera', 'Ossandón', 'Riquelme', 6.4, 6.6),
    (25, '26', 'A', 'Ignacia Victoria', 'Varas', 'Codoceo', 6.9, 6.8),
    (26, '26', 'A', 'Gaspar Emilio', 'Alfaro', 'Henríquez', 6.6, 6.6),
    (27, '26', 'A', 'Trinidad Monserrat', 'Navarro', 'Saavedra', 6.5, 6.4),
    (28, '26', 'B', 'Kevin Alexis', 'Cisternas', 'Gallardo', 6.7, 6.7),
    (29, '26', 'B', 'Amanda Sofía', 'Barraza', 'Zamora', 6.5, 6.6),
    (30, '26', 'B', 'Felipe Antonio', 'Aguirre', 'Rivera', 6.4, 6.5),
]

# RUT (cuerpo) de cada invitado; el dígito verificador se calcula.
RUTS = {n: 22_310_000 + n * 7_919 for n in range(1, 31)}

# Email y teléfono que cada estudiante escribe en el formulario.
def usuario_email(nombres, ap):
    import unicodedata
    s = f"{nombres.split()[0]}.{ap}".lower()
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')

DOMINIOS = ['gmail.com', 'gmail.com', 'hotmail.com', 'gmail.com', 'outlook.com']
TELEFONOS = {n: f'+5699{(n * 377_113) % 10_000_000:07d}' for n in range(1, 31)}

# ---------------------------------------------------------------------------
# Etapa 1 · Formulario de invitación (Microsoft Forms): respuesta de cada uno
# ---------------------------------------------------------------------------
# Tipo: SI · NO · SIN_RESPUESTA · TAL_VEZ · CAMBIA (No y luego Sí) · CONTRAPARTE (no responde, la contraparte confirma)
E1 = {n: 'SI' for n in range(1, 31)}
E1.update({8: 'NO', 24: 'NO', 5: 'SIN_RESPUESTA', 29: 'SIN_RESPUESTA', 14: 'TAL_VEZ', 21: 'CAMBIA', 11: 'CONTRAPARTE'})
# Cómo lo escribió (todas calzan igual)
E1_VARIANTE = {
    3: 'APODO',         # "Florencia Paz (Flo)"
    13: 'MAYUSCULAS',
    26: 'SIN_TILDES',   # y en minúsculas
    16: 'EMAIL_MALO',   # @gmial.com → el sistema sugiere @gmail.com
    19: 'RUT_MALO',     # dígito verificador incorrecto → el RUT no se carga
    27: 'LICEO_LIBRE',  # "Mistraliano de Paihuano"
    30: 'TELEFONO_RARO',
}
EMAIL_CONTRAPARTE_11 = 'lucas.herrera.vidal@gmail.com'
# Respuesta de alguien que NO fue invitado (recibió el enlace de un compañero).
NO_INVITADA = ('Javiera Andrea', 'Pérez', 'Lobos', '09', 'A', 'javiera.perez.lobos@gmail.com', '+56991234567', 23_101_445)

# ---------------------------------------------------------------------------
# Etapa 2 · Encuentro online
# ---------------------------------------------------------------------------
FECHAS = {  # clave → (texto de la opción en Forms, (año, mes, día, hora, minuto))
    'F1': ('Martes 21 de abril, 18:30 hrs', (2026, 4, 21, 18, 30)),
    'F2': ('Jueves 23 de abril, 18:30 hrs', (2026, 4, 23, 18, 30)),
    'F3': ('Martes 28 de abril, 18:30 hrs', (2026, 4, 28, 18, 30)),
}
# Fecha en que queda inscrito cada estudiante de la etapa 2.
E2_FECHA = {
    1: 'F1', 2: 'F2', 3: 'F1', 4: 'F2', 6: 'F3', 7: 'F1', 9: 'F2', 10: 'F3', 11: 'F1', 12: 'F2', 13: 'F3',
    14: 'F1', 15: 'F2', 16: 'F3', 17: 'F3', 18: 'F1', 19: 'F2', 20: 'F2', 21: 'F3', 22: 'F1', 23: 'F2',
    25: 'F3', 26: 'F1', 27: 'F2', 28: 'F1', 30: 'F3',
}
E2_SIN_HORARIO = {2: 'F2', 17: 'F3'}      # no responden el formulario de horarios → se inscriben a mano
E2_REPETIDA = (20, 'F1')                  # primero eligió F1, después cambió a F2 (vale la última)
E2_YA_NO_SIGUE = 8                        # dijo "No" en la etapa 1 pero igual llenó el formulario de horarios
# Asistencia: ASISTE · JUSTIFICA (no se conectó, justificó) · POCOS_MINUTOS · AUSENTE
E2 = {n: 'ASISTE' for n in E2_FECHA}
E2.update({7: 'JUSTIFICA', 23: 'POCOS_MINUTOS', 17: 'AUSENTE', 28: 'AUSENTE'})
E2_CELULAR = 1          # se cortó y volvió a entrar desde el celular (2 filas en Teams)
E2_SOLO_NOMBRE = 25     # en Teams aparece solo "Ignacia"
E2_APODERADA = ('Patricia Araya Díaz', 1)   # apoderada de Antonia (n=1) conectada aparte

# ---------------------------------------------------------------------------
# Etapa 3 · Preselección N°1
# ---------------------------------------------------------------------------
E3_DESISTE = 10            # avisa que se cambia de ciudad: no está en el ranking
E3_RSH_PENDIENTE = 15      # cartola en trámite: sin PDF, RSH "P" en el ranking
E3_CARTOLA_APROX = 22      # la cartola trae su nombre sin "Antonia" y el archivo viene renombrado
E3_CARTOLA_ANTIGUA = 4     # cartola de junio
REQUISITOS = ['Formulario de postulación', 'Cartola RSH', 'Certificado de notas', 'Declaración de ingresos']
E3_SIN_REQUISITO = {15: ['Cartola RSH'], 19: ['Declaración de ingresos'], 10: REQUISITOS}

# Ranking (pestaña 35.40.25): puntaje total de cada uno (sobre 100). El puntaje académico sale del
# lugar en notas dentro de su liceo (1° 35, 2° 30, 3° 25, resto 20) y el resto se reparte entre
# socioeconómico (40) y compromiso (25). Empate en el lugar 12: Trinidad (27) y Bastián (21).
RANKING_TOTAL = {
    18: 100, 12: 97, 6: 95, 25: 93, 9: 91, 15: 89, 1: 88, 20: 86, 13: 84, 26: 82, 3: 80,
    27: 78, 21: 78,
    2: 75, 4: 72, 7: 69, 11: 66, 14: 63, 16: 60, 19: 57, 22: 54, 30: 51,
}
RSH = {15: 'P', 9: '50%', 2: '50%', 16: '60%', 22: '70%', 30: '60%'}   # el resto 40%

# ---------------------------------------------------------------------------
# Etapa 4 · Entrevistas (Preselección N°2), 2 rondas
# ---------------------------------------------------------------------------
# Ronda 1: n → (día, hora, estado, comentario, resultado)
R1 = {
    18: (1, '10:00', 'REALIZADA', 'Muy clara en sus metas: quiere estudiar Medicina. Participa en el centro de alumnos. Excelente disposición al acompañamiento.', 'AVANZA'),
    12: (1, '11:00', 'REALIZADA', 'Quiere estudiar Ingeniería Civil Industrial. Trabaja los fines de semana en la feria con su familia. Muy comprometida.', 'AVANZA'),
    6: (1, '12:00', 'REALIZADA', 'Interés en Enfermería. Cuida a sus hermanos menores en las tardes. Algo tímida, pero con respuestas sólidas.', 'AVANZA'),
    25: (2, '10:00', 'REALIZADA', 'Quiere estudiar Pedagogía en Matemática. Viaja más de una hora al liceo. Muy buena entrevista.', 'AVANZA'),
    9: (2, '11:00', 'REALIZADA', 'Interés en Ingeniería en Minas. El padre trabaja por turnos. Buena disposición.', 'AVANZA'),
    15: (2, '12:00', 'REALIZADA', 'Respuestas breves; no tiene claro qué estudiar ni conoce el compromiso de la beca.', 'NO AVANZA'),
    1: (3, '10:00', 'REALIZADA', 'Buena actitud, pero ya tiene asegurado un financiamiento de su municipio y la beca no sería prioritaria para ella.', 'NO AVANZA'),
    20: (3, '11:00', 'REALIZADA', 'Quiere estudiar Psicología. Sería la primera de su familia en la universidad. Muy motivada.', 'AVANZA'),
    13: (3, '12:00', 'REALIZADA', 'Interés en Derecho. Participa en un voluntariado de la parroquia. Buena entrevista.', 'AVANZA'),
    26: (4, '10:00', 'CANCELADA', 'No se presentó. Al día siguiente escribió que desiste del proceso (entró a trabajar).', 'NO AVANZA'),
    3: (5, '10:00', 'REALIZADA', 'Reprogramada (el día que tenía agendado tenía una prueba). Poco conocimiento de la beca; respuestas generales.', 'NO AVANZA'),
    27: (4, '12:00', 'REALIZADA', 'Opiniones divididas: muy buena en lo académico, pero le costó explicar por qué quiere la beca.', 'AVANZA'),
}
R1_REPROGRAMADA = (3, 4, '11:00')   # Florencia: primero agendada día 4 a las 11:00 → cancelada "Estudiante no puede" → día 5 10:00
R1_INDECISO = 27                    # opiniones divididas → AVANZA (se decide verla de nuevo en la ronda 2)
# Ronda 2 (cupo 6)
R2 = {
    18: (1, '10:00', 'REALIZADA', 'Confirma su interés y su proyecto. Muy recomendable.', 'AVANZA'),
    12: (1, '11:00', 'REALIZADA', 'Muy sólida; su familia apoya la postulación.', 'AVANZA'),
    6: (1, '12:00', 'REALIZADA', 'Mejor que en la ronda 1, aunque sigue con dudas entre Enfermería y Obstetricia.', 'AVANZA'),
    25: (2, '10:00', 'REALIZADA', 'Excelente. Trajo un plan de estudio para la PAES.', 'AVANZA'),
    9: (2, '11:00', 'REALIZADA', 'Buena entrevista, pero menos claridad que en la ronda 1 sobre la carrera.', 'NO AVANZA'),
    20: (2, '12:00', 'REALIZADA', 'Motivada; cuenta que su familia podría cambiarse de región el próximo año.', 'AVANZA'),
    13: (3, '10:00', 'REALIZADA', 'Buena entrevista, sin diferencias claras con los demás finalistas.', 'NO AVANZA'),
    27: (3, '11:00', 'REALIZADA', 'Más segura que en la ronda 1. Explica bien su motivación.', 'AVANZA'),
}
R2_INDECISO = 13    # buena entrevista pero el cupo es 6 → NO AVANZA

# ---------------------------------------------------------------------------
# Etapa 5 · Selección de becarios (cupo 3): apreciación de la entrevista de la ronda 2 y decisión
# ---------------------------------------------------------------------------
E5 = {
    18: ('ACEPTARIA', 'BECARIA'),
    12: ('ACEPTARIA', 'BECARIA'),
    25: ('ACEPTARIA', 'BECARIA'),
    6: ('ACEPTARIA_CON_DUDAS', 'EN ESPERA'),          # indecisa → lista de espera N°1
    27: ('ACEPTARIA_CON_DUDAS', 'NO SELECCIONADA'),   # indecisa → no seleccionada
    20: ('NO_ACEPTARIA', 'NO SELECCIONADA'),
}
