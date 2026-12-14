import { expect, Locator, Page, test } from '@playwright/test';
import path from 'node:path';

/**
 * UAT — "Prueba completa" (db/prueba-completa/GUIA_prueba_completa.xlsx y
 * 4_encuentro/GUIA_encuentro.xlsx): etapas 1 y 2, hasta entrar a la etapa 3.
 * Punto de partida: base desde cero (sin proceso 2026) o proceso 2026 en borrador.
 * Los casos dependen entre sí y se corren en orden.
 */
test.describe.configure({ mode: 'serial' });

const EQUIPO = { email: 'coordinacion@fcg.cl', password: 'Demo1234!' };
const DATOS = path.resolve(__dirname, '../../db/prueba-completa');
const NOMINA = (cod: string) => path.join(DATOS, '1_nominas', `nomina_liceo_${cod}.xlsx`);
const NOMINA_CON_ERRORES = path.resolve(__dirname, '../../db/nominas-demo/nomina_liceo_05.xlsx');
const FORMS = path.join(DATOS, '2_Forms_confirmacion_interes_2026.xlsx');
const SESION = path.resolve(__dirname, '../.auth/uat.json');
const ENCUENTRO = path.join(DATOS, '4_encuentro');
const HORARIOS = path.join(ENCUENTRO, '4_Forms_horarios_encuentro_2026.xlsx');
const TEAMS = (dia: string) => path.join(ENCUENTRO, `5_Teams_Encuentro_Online_-_Informe_de_asistencia_${dia}-04-26.csv`);

/** Hoja "Teams (casos)": nombres incompletos en Teams y a qué estudiante corresponden (null = nadie). */
const TEAMS_REVISAR: Record<string, Record<string, string | null>> = {
  '21': {
    'Maite': 'Maite Fernanda', 'Agustín': 'Agustín Maximiliano', 'Florencia': 'Florencia Anaís',
    'Bastián': 'Bastián Herrera Romero', 'Patricia López': null, 'Celular de Vicente': 'Vicente Mateo',
    // La guía dice "calza solo", pero la plataforma lo deja ambiguo con Rodrigo Julián Guzmán Cerda.
    'julián guzmán': 'Julián Andrés Guzmán Vergara',
  },
  // "Gabriela Gallardo": la guía dice "calza solo", pero la plataforma lo deja con 2 posibles.
  '23': { 'Gabriela Gallardo': 'Gabriela Anaís Gallardo Sandoval', 'Ignacio': 'Ignacio García Parra', 'Ignacia': 'Ignacia Vásquez Reyes', 'Celular de Alonso': 'Alonso Gabriel' },
  '28': { 'Antonia': 'Antonia Colomba', 'Celular de Diego': 'Diego Tomás' },
};

/** Hoja "Liceos" de la guía: N a invitar con "mejores del liceo" (el 12 no participa). */
const N_INVITAR: Record<string, number> = {
  '01': 4, '02': 7, '03': 5, '04': 5, '05': 7, '06': 7, '07': 6, '08': 5, '09': 5, '10': 5, '11': 7,
  '13': 5, '14': 6, '15': 4, '16': 6, '17': 5, '18': 7, '19': 6, '20': 7, '21': 6, '22': 7, '23': 6,
  '24': 7, '25': 7, '26': 6, '27': 6, '28': 6,
};

const aviso = (page: Page) => page.getByRole('status');
const dialogo = (page: Page) => page.getByRole('dialog');

async function abrirLiceo(page: Page, codigo: string) {
  await page.goto('/liceos');
  await page.getByRole('link', { name: new RegExp(`^${codigo}\\.`) }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`${codigo}.`);
}

async function elegirArchivo(page: Page, boton: RegExp, archivo: string) {
  const [selector] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: boton }).click(),
  ]);
  await selector.setFiles(archivo);
}

async function subirNomina(page: Page, codigo: string, archivo = NOMINA(codigo)) {
  await abrirLiceo(page, codigo);
  await elegirArchivo(page, /Subir nómina \(Excel\)/, archivo);
  await expect(dialogo(page)).toBeVisible();
}

/** Elige en un <select> la opción cuyo texto contiene `texto` ('' = primera opción, "— Nadie —"). */
async function elegirOpcion(select: Locator, texto: string | null) {
  if (texto === null) return select.selectOption('');
  const valor = await select.locator('option', { hasText: texto }).first().getAttribute('value');
  expect(valor, `opción con "${texto}"`).toBeTruthy();
  await select.selectOption(valor!);
}

/** Tarjeta de una fecha del encuentro (ej. "21 abr"). */
const tarjetaFecha = (page: Page, dia: string) => page.locator('div.rounded-lg', { hasText: new RegExp(`${Number(dia)} abr`) }).first();

async function terminarEtapa(page: Page, siguiente: RegExp) {
  await page.getByRole('button', { name: /^Terminar etapa y pasar a/ }).click();
  const modal = dialogo(page);
  await modal.getByRole('button', { name: siguiente }).click();
  await expect(modal).toBeHidden();
}

async function confirmarAvance(page: Page, total: number, pasan: number) {
  await page.getByRole('button', { name: `Confirmar avance (${total})` }).click();
  const modal = dialogo(page);
  await expect(modal).toContainText(`${pasan} avanzan`);
  await modal.getByRole('button', { name: `Confirmar ${total} resultados` }).click();
  // Ofrece avisar el resultado por correo: se deja para más tarde (no se envían correos).
  const avisar = page.getByRole('dialog', { name: 'Avisar el resultado' });
  await avisar.getByRole('button', { name: 'Más tarde' }).click();
  await expect(dialogo(page)).toHaveCount(0);
}

async function invitarMejores(page: Page, n: number) {
  await page.getByLabel('Cómo sugerir').selectOption('liceo');
  await page.getByLabel('Sugerir los').fill(String(n));
  await expect(page.getByText(`${n} seleccionados`)).toBeVisible();
  await page.getByRole('button', { name: 'Crear Invitados' }).click();
  await expect(dialogo(page)).toContainText(`Invitar a ${n} estudiantes`);
  await dialogo(page).getByRole('button', { name: 'Confirmar' }).click();
}

// ---------------------------------------------------------------------------
test.describe('Sin sesión', () => {
  test('UAT-01 · Acceso: rechaza contraseña incorrecta y entra con la correcta', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Correo', { exact: true }).fill(EQUIPO.email);
    await page.getByLabel('Contraseña', { exact: true }).fill('ClaveIncorrecta1!');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByText('Correo o contraseña incorrectos.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toHaveCount(0);

    await page.getByLabel('Contraseña', { exact: true }).fill(EQUIPO.password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    await page.context().storageState({ path: SESION });
  });
});

// ---------------------------------------------------------------------------
test.describe('Con sesión', () => {
  test.use({ storageState: SESION });

  test('UAT-02 · Iniciar proceso 2026 con 27 liceos (el 12 no participa)', async ({ page }) => {
    await page.goto('/inicio');
    // Base desde cero: primero se crea el borrador del proceso.
    const iniciar = page.getByRole('button', { name: 'Iniciar proceso 2026' });
    const revisar = page.getByRole('heading', { name: /Revisa los liceos del proceso 2026/ });
    await expect(iniciar.or(revisar)).toBeVisible();
    if (await iniciar.isVisible()) await iniciar.click();
    await expect(revisar).toBeVisible();
    const participa12 = page.getByLabel('Colegio Pedro Pablo Muñoz participa este año');
    if (await participa12.isChecked()) await participa12.click();
    await expect(participa12).not.toBeChecked();
    await expect(page.getByText(/27\s*liceos participarán/)).toBeVisible();

    await page.getByRole('button', { name: 'Confirmar liceos e iniciar el proceso' }).click();
    const modal = dialogo(page);
    await expect(modal).toContainText('27 liceos');
    await expect(modal).toContainText('1 liceo este año');
    await expect(modal).toContainText('2 contrapartes (no recibirán correos)'); // liceos 03 y 21
    await modal.getByRole('button', { name: 'Iniciar proceso 2026' }).click();

    await page.goto('/');
    await expect(page.locator('aside').getByRole('link', { name: 'Seguimiento por liceo' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Etapas del proceso' }).locator('[aria-current="step"]')).toHaveCount(1);
  });

  test('UAT-03 · Nómina con errores: se muestran las filas que no se cargarán y se puede cancelar', async ({ page }) => {
    await subirNomina(page, '05', NOMINA_CON_ERRORES);
    const modal = dialogo(page);
    await expect(modal.getByText('Estas filas NO se cargarán')).toBeVisible();
    await modal.getByRole('button', { name: 'Cancelar' }).click();
    await expect(modal).toBeHidden();
    // No quedó nada guardado: el liceo sigue sin nómina.
    await expect(page.getByRole('button', { name: /Subir nómina \(Excel\)/ })).toBeVisible();
  });

  test('UAT-04 · Subir nómina limpia (liceo 01): 32 alumnos sin problemas', async ({ page }) => {
    await subirNomina(page, '01');
    const modal = dialogo(page);
    await expect(modal.getByText('El archivo se leyó sin problemas.')).toBeVisible();
    await modal.getByRole('button', { name: 'Cargar 32 alumnos' }).click();
    await expect(page.getByText(/32\s*alumnos en 1 cursos/)).toBeVisible();
  });

  test('UAT-05 · Nómina con nota sin coma (liceo 09): 1 advertencia y se carga igual', async ({ page }) => {
    await subirNomina(page, '09');
    const modal = dialogo(page);
    await expect(modal.getByText('Revisar (se cargan igual)')).toBeVisible();
    await expect(modal.getByText('Estas filas NO se cargarán')).toHaveCount(0);
    await modal.getByRole('button', { name: 'Cargar 58 alumnos' }).click();
    await expect(page.getByText(/58\s*alumnos en 2 cursos/)).toBeVisible();
  });

  test('UAT-06 · Invitar a los 4 mejores del liceo 01: Id 01.001a … 01.004a', async ({ page }) => {
    await abrirLiceo(page, '01');
    await invitarMejores(page, 4);
    await expect(aviso(page)).toContainText('4 invitados: 01.001a … 01.004a');
    await expect(page.getByText('4 invitados', { exact: true })).toBeVisible();
  });

  test('UAT-07 · Cargar nóminas e invitar al resto de los liceos en orden: 2221 alumnos y 160 invitados', async ({ page }) => {
    test.setTimeout(15 * 60_000);
    for (const codigo of Object.keys(N_INVITAR).filter((c) => c !== '01').sort()) {
      if (codigo !== '09') {
        await subirNomina(page, codigo);
        await dialogo(page).getByRole('button', { name: /^Cargar \d+ alumnos$/ }).click();
        await expect(dialogo(page)).toBeHidden();
      } else {
        await abrirLiceo(page, codigo);
      }
      await invitarMejores(page, N_INVITAR[codigo]);
      await expect(aviso(page)).toContainText(`${N_INVITAR[codigo]} invitados: ${codigo}.`);
    }
    await expect(aviso(page)).toContainText('28.160a');

    await page.goto('/liceos');
    await expect(page.getByText('Subir nómina', { exact: true })).toHaveCount(0);
    await page.goto('/invitados');
    await expect(page.getByText('28.160a')).toBeVisible();
  });

  test('UAT-08 · Importar respuestas del formulario: 154 respuestas; la ambigua se asigna a 20.103a', async ({ page }) => {
    await page.goto('/invitados');
    await page.getByRole('button', { name: /Subir respuestas del formulario/ }).click();
    await elegirArchivo(page, /Elegir Excel de respuestas/, FORMS);
    const modal = dialogo(page);
    await expect(modal.getByText('154 respuestas')).toBeVisible();
    await expect(modal.getByText('1 sin calce')).toBeVisible();
    await expect(modal.getByText(/1 repetidas/)).toBeVisible();
    // Fila 126 "Camila Rojas": ambigua entre 20.103a y 20.106a → la guía dice 20.103a.
    const ambigua = modal.getByLabel('Invitado de la fila 126');
    await ambigua.scrollIntoViewIfNeeded();
    await elegirOpcion(ambigua, '20.103a');
    await expect(modal.getByLabel('Usar la fila 126')).toBeChecked();

    const guardar = modal.getByRole('button', { name: /^Guardar datos de \d+ invitados$/ });
    await expect(guardar).toHaveText('Guardar datos de 152 invitados');
    await guardar.click();
    await expect(modal).toBeHidden();
  });

  test('UAT-09 · Correcciones a mano (paso 5): "Tal vez" → Sí, email y teléfono; persisten al recargar', async ({ page }) => {
    const fila = (id: string) => page.getByRole('row', { name: new RegExp(id.replace('.', '\\.')) });
    const buscar = async (id: string) => { await page.getByLabel('Buscar').fill(id); await expect(fila(id)).toHaveCount(1); };
    await page.goto('/invitados');

    await buscar('26.144a'); // Respondió "Tal vez"; la fundación confirmó por teléfono.
    const guardado = page.waitForResponse((r) => r.request().method() !== 'GET' && r.url().includes('/invitados'));
    await fila('26.144a').getByLabel('Aceptó postular').selectOption('CONFIRMADO');
    expect((await guardado).ok()).toBeTruthy();

    await buscar('17.089a'); // Email sin ".com": el import no lo cargó.
    await fila('17.089a').getByRole('button', { name: 'agregar email' }).click();
    await page.getByLabel('agregar email').fill('alejandra.reyes32@gmail.com');
    await page.getByLabel('agregar email').press('Enter');
    await expect(fila('17.089a')).toContainText('alejandra.reyes32@gmail.com');

    await buscar('09.047a'); // Teléfono "3214".
    await fila('09.047a').getByRole('button', { name: '3214' }).click();
    await page.getByLabel('agregar teléfono').fill('+56979613832');
    await page.getByLabel('agregar teléfono').press('Enter');
    await expect(fila('09.047a')).toContainText('+56979613832');

    await page.waitForTimeout(800);
    await page.reload();
    await buscar('26.144a');
    await expect(fila('26.144a').getByLabel('Aceptó postular')).toHaveValue('CONFIRMADO');
    await buscar('17.089a');
    await expect(fila('17.089a')).toContainText('alejandra.reyes32@gmail.com');
    await buscar('20.103a');
    await expect(fila('20.103a').getByLabel('Aceptó postular')).toHaveValue('CONFIRMADO');
  });

  test('UAT-10 · Avance etapa 1: avanzan 146, no avanzan 14; se termina la etapa y comienza la 2', async ({ page }) => {
    await page.goto('/avance');
    await expect(page.getByText(/^Etapa 1 de \d+$/)).toBeVisible();
    await page.getByRole('button', { name: /Marcar según respuesta a la invitación/ }).click();
    await expect(page.getByRole('button', { name: /146 avanza/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /6 no avanza/ })).toBeVisible();
    // Los 8 que no respondieron: no avanzan.
    await page.getByRole('button', { name: /8 sin decidir/ }).click();
    const noAvanza = page.getByRole('button', { name: 'No avanza', exact: true });
    await expect(noAvanza).toHaveCount(8);
    for (let i = 0; i < 8; i++) {
      await noAvanza.first().click();
      await expect(page.getByRole('button', { name: new RegExp(`${7 + i} no avanza`) })).toBeVisible();
      if (i < 7) await expect(noAvanza).toHaveCount(7 - i);
    }
    await expect(page.getByRole('button', { name: /14 no avanza/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /0 sin decidir/ })).toBeVisible();

    await confirmarAvance(page, 160, 146);
    await terminarEtapa(page, /^Pasar a /);
    await page.goto('/avance');
    await expect(page.getByText(/^Etapa 2 de \d+$/)).toBeVisible();
    await expect(page.getByText('146 estudiantes')).toBeVisible();
  });

  test('UAT-11 · Etapa 2: subir horarios del formulario; se crean las 3 fechas e inscribe a 144', async ({ page }) => {
    await page.goto('/avance');
    await page.getByRole('button', { name: /Subir horarios del formulario/ }).click();
    await elegirArchivo(page, /Elegir Excel de respuestas/, HORARIOS);
    const modal = dialogo(page);
    await expect(modal.getByText('146 respuestas')).toBeVisible();
    await expect(modal.getByText('144 calzan con un estudiante')).toBeVisible();
    await expect(modal.getByText('1 sin calce')).toBeVisible();
    await expect(modal.getByText(/1 repetidas/)).toBeVisible();
    await expect(modal.getByText('2 de la etapa no han respondido')).toBeVisible();
    for (const h of ['Martes 21 de abril', 'Jueves 23 de abril', 'Martes 28 de abril']) {
      await expect(modal.getByLabel(new RegExp(`Fecha para ${h}`))).toHaveValue('nueva');
    }
    await modal.getByRole('button', { name: /No han respondido \(2\)/ }).click();
    await expect(modal).toContainText('Colomba Krishna');
    await expect(modal).toContainText('Paula Sofía');
    await modal.getByRole('button', { name: /^Todas/ }).click();
    await expect(modal).toContainText('se crearán 3 fechas nuevas');
    await modal.getByRole('button', { name: 'Inscribir a 144' }).click();
    await expect(modal).toBeHidden();
    await expect(page.getByRole('button', { name: /Recordar a los sin fecha \(2\)/ })).toBeVisible();
  });

  test('UAT-12 · Etapa 2: inscribir a mano a los 2 que no respondieron → 51 / 52 / 43 por fecha', async ({ page }) => {
    await page.goto('/avance');
    await page.getByLabel('Filtrar por fecha del encuentro').selectOption('sin');
    await expect(page.getByText('2 estudiantes')).toBeVisible();
    await elegirOpcion(page.getByLabel(/Fecha del encuentro de Colomba Krishna/), '23 abr');
    await elegirOpcion(page.getByLabel(/Fecha del encuentro de Paula Sofía/), '21 abr');
    await page.getByLabel('Filtrar por fecha del encuentro').selectOption('');
    await expect(page.getByRole('button', { name: /Recordar a los sin fecha/ })).toHaveCount(0);
    await page.reload();
    for (const [dia, n] of [['21', 51], ['23', 52], ['28', 43]] as const) {
      await expect(tarjetaFecha(page, dia)).toContainText(`${n}inscritos`);
    }
  });

  async function subirTeams(page: Page, dia: string, asistieron: number, ausentes: number) {
    await page.goto('/avance');
    await tarjetaFecha(page, dia).getByRole('button', { name: /asistencia de Teams/ }).click();
    await elegirArchivo(page, /Elegir informe de Teams/, TEAMS(dia));
    const modal = dialogo(page);
    await expect(modal.getByText('El informe parece de otro día')).toHaveCount(0);
    await expect(modal.getByLabel('Minutos mínimos conectado')).toHaveValue('15');
    for (const [nombre, estudiante] of Object.entries(TEAMS_REVISAR[dia])) {
      const sel = modal.getByLabel(`Estudiante de ${nombre}`, { exact: true });
      await sel.scrollIntoViewIfNeeded();
      await elegirOpcion(sel, estudiante);
      if (estudiante) {
        const marca = modal.getByLabel(`Asistió ${nombre}`, { exact: true });
        if (!(await marca.isChecked())) await marca.check();
      }
    }
    await expect(modal.getByText(`${asistieron}asistieron`).or(modal.getByText(`${asistieron} asistieron`))).toBeVisible();
    await expect(modal).toContainText(`${ausentes} inscritos quedan como “no asistió”`);
    await page.screenshot({ path: test.info().outputPath(`teams-${dia}.png`) });
    await modal.getByRole('button', { name: 'Guardar asistencia' }).click();
    await expect(aviso(page)).toContainText(`${asistieron} asistieron, ${ausentes} no asistieron`);
    await expect(tarjetaFecha(page, dia)).toContainText(`${asistieron}asistieron`);
  }

  test('UAT-13 · Etapa 2: asistencia de Teams del 21/04 (nombres incompletos, apoderada, 2ª conexión) → 47 sí, 4 no', async ({ page }) => {
    await subirTeams(page, '21', 47, 4);
  });

  test('UAT-14 · Etapa 2: el informe de otra fecha se detecta ("parece de otro día") y se cancela sin guardar', async ({ page }) => {
    await page.goto('/avance');
    await tarjetaFecha(page, '21').getByRole('button', { name: /asistencia de Teams/ }).click();
    await elegirArchivo(page, /Elegir informe de Teams/, TEAMS('23'));
    const modal = dialogo(page);
    await expect(modal.getByText('El informe parece de otro día')).toBeVisible();
    await modal.getByRole('button', { name: 'Cancelar' }).click();
    await expect(modal).toBeHidden();
    await expect(tarjetaFecha(page, '21')).toContainText('47asistieron');
  });

  test('UAT-15 · Etapa 2: asistencia de Teams del 23/04 y 28/04 → total 138 asistieron, 8 no', async ({ page }) => {
    await subirTeams(page, '23', 50, 2);
    await subirTeams(page, '28', 41, 2);
    await page.getByLabel('Filtrar por asistencia').selectOption('si');
    await expect(page.getByText('138 estudiantes')).toBeVisible();
    await page.getByLabel('Filtrar por asistencia').selectOption('no');
    await expect(page.getByText('8 estudiantes')).toBeVisible();
  });

  test('UAT-16 · Avance etapa 2: avanzan 139 (con el ausente justificado), no avanzan 7; comienza la etapa 3', async ({ page }) => {
    await page.goto('/avance');
    await expect(page.getByText(/^Etapa 2 de \d+$/)).toBeVisible();
    await page.getByRole('button', { name: /Marcar según asistencia/ }).click();
    await expect(page.getByRole('button', { name: /138 avanza/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /8 no avanza/ })).toBeVisible();
    // Fabián Rivas (22.116a) no asistió pero justificó y vio la grabación.
    await page.getByRole('button', { name: /8 no avanza/ }).click();
    await page.getByRole('row', { name: /Fabián Nicolás/ }).getByRole('button', { name: 'Avanza', exact: true }).click();
    await expect(page.getByRole('button', { name: /139 avanza/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /7 no avanza/ })).toBeVisible();

    await confirmarAvance(page, 146, 139);
    await terminarEtapa(page, /^Pasar a /);

    // Etapa 3 en curso, con los 139 y sin nada hecho todavía.
    await page.goto('/avance');
    await expect(page.getByText(/^Etapa 3 de \d+$/)).toBeVisible();
    await expect(page.getByText('139 estudiantes')).toBeVisible();
    await expect(page.getByRole('button', { name: /0 avanza/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Subir ranking \(Excel\)/ })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Etapas del proceso' }).locator('[aria-current="step"]')).toContainText('3');
    await page.screenshot({ path: test.info().outputPath('etapa-3.png') });
  });
});
