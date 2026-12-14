# Informe UAT — Prueba completa, etapas 1 y 2 hasta el inicio de la etapa 3 (14-12-2026)

**Resultado: 16 de 16 casos aprobados** en una corrida completa desde una base limpia (2,7 min).

- **Entorno:** frontend en desarrollo `http://localhost:5173`, backend en el puerto 3000, base Docker `becas-db`. Las migraciones 29 y 30 estaban aplicadas.
- **Usuario:** `coordinacion@fcg.cl` (rol equipo).
- **Guías seguidas:**
  - `db/prueba-completa/GUIA_prueba_completa.xlsx`, pasos 1 a 8.
  - `db/prueba-completa/4_encuentro/GUIA_encuentro.xlsx`, pasos 1 a 9. El paso 4, el enlace de Teams, es opcional y no se hizo.
- **Punto de partida:** base desde cero, con el proceso 2025 cerrado y sin proceso 2026.
- **Punto de llegada:** etapa 3 «Preselección N°1» en curso, con 139 estudiantes. En la etapa 3 no se hizo nada: no se subió el ranking, no se llenaron fichas ni requisitos y no hay marcas de avance.
- **Correos:** no se envió ninguno. Al confirmar cada avance se eligió «Más tarde» en «Avisar el resultado».
- **Grabaciones:** `e2e/uat-videos/UAT-XX_*.webm`, una por caso. Se abren en Chrome o Edge. Los videos de la corrida anterior de 10 casos están en `uat-videos/anterior/`.

## Resultados

| # | Caso | Esperado (guía) | Obtenido | Estado |
|---|---|---|---|---|
| UAT-01 | Acceso con contraseña incorrecta y luego correcta | Error, después entra | «Correo o contraseña incorrectos.»; con la correcta entra | ✅ |
| UAT-02 | Iniciar el proceso 2026 sin el liceo 12 | 27 liceos; 2 contrapartes sin email | 27 liceos, 1 que no participa, 2 sin email; el proceso inicia en la etapa 1 | ✅ |
| UAT-03 | Nómina con errores (`nominas-demo/05`) y cancelar | Se ven las filas que no se cargan; no se guarda nada | Correcto; el liceo sigue sin nómina | ✅ |
| UAT-04 | Nómina del liceo 01 | 32 alumnos, sin avisos | 32 alumnos en 1 curso | ✅ |
| UAT-05 | Nómina del liceo 09 (nota sin coma) | Advertencia y se carga igual | Advertencia; 58 alumnos | ✅ |
| UAT-06 | Invitar a los 4 mejores del liceo 01 | 01.001a … 01.004a | Igual | ✅ |
| UAT-07 | Resto de nóminas e invitaciones, en orden | 2221 alumnos, 160 invitados, hasta 28.160a | Igual | ✅ |
| UAT-08 | Importar las respuestas de Forms | 154 respuestas, 1 sin calce, 1 repetida, 1 ambigua (va a 20.103a) | Igual; se guardan 152 | ✅ |
| UAT-09 | Correcciones a mano (paso 5) | «Tal vez» de 26.144a → Sí; email de 17.089a; teléfono de 09.047a | Los 3 cambios se mantienen al recargar | ✅ |
| UAT-10 | Avance de la etapa 1 y terminar la etapa | Avanzan 146, no avanzan 14 | 146 / 14 (los 8 que no respondieron quedan en «no avanza»); comienza la etapa 2 con 146 | ✅ |
| UAT-11 | Subir el Excel de horarios del encuentro | 146 respuestas: 144 calzan, 1 sin calce, 1 repetida, 2 sin responder; se crean 3 fechas | Igual; se inscribe a 144 | ✅ |
| UAT-12 | Inscribir a mano a los 2 que no respondieron | 51 el 21/04, 52 el 23/04, 43 el 28/04 | Igual | ✅ |
| UAT-13 | Asistencia de Teams del 21/04 | 47 asistieron, 4 no | 47 / 4 (ver observación 1) | ✅ |
| UAT-14 | Informe del 23/04 subido en la fecha del 21/04 | Aviso «El informe parece de otro día» | Aparece el aviso; se cancela y no cambia nada | ✅ |
| UAT-15 | Asistencia de Teams del 23/04 y del 28/04 | 50 / 2 y 41 / 2; total 138 asistieron y 8 no | Igual (ver observación 1) | ✅ |
| UAT-16 | Avance de la etapa 2 y terminar la etapa | Avanzan 139 (Fabián Rivas justificó), no avanzan 7 | 139 / 7; comienza la etapa 3 con 139 | ✅ |

Verificado también en la base:

| Etapa | Estado | Resultados confirmados |
|---|---|---|
| 1 | Cerrada | 146 avanzan, 14 no avanzan |
| 2 | Cerrada | 139 avanzan, 7 no avanzan |
| 3 | Activa | 139 estudiantes; 0 filas de ranking, 0 fichas, 0 requisitos marcados |

## Observaciones

1. **Dos nombres de Teams quedan ambiguos y la guía dice que calzan solos.** En los dos casos hay que elegir al estudiante a mano:
   - 21/04, «julián guzmán». La plataforma ofrece 2 posibles: Julián Andrés Guzmán Vergara y Rodrigo **Julián Guzmán** Cerda. Rodrigo ya calzó por su cuenta en otra fila («Rodrigo Guzmán»).
   - 23/04, «Gabriela Gallardo». La plataforma ofrece 2 posibles; la correcta es Gabriela Anaís Gallardo Sandoval.

   Si no se eligen, esos dos estudiantes terminan como «no asistió» (5 en vez de 4 el 21/04, y 3 en vez de 2 el 23/04). Hay dos caminos:
   - Corregir la guía: en «Teams (casos)», cambiar «calza solo» por «elegir este Id».
   - Mejorar el calce: si un candidato ya calzó exacto en otra fila del mismo informe, descartarlo de los posibles.
2. **Los Id de `GUIA_encuentro.xlsx` no son los de la guía principal.** Por ejemplo, Lucas Araya es 02.012a en una y 02.011a en la otra. La guía del encuentro sale de «GUIA_prueba_completa (Id de mi base).xlsx». El calce es por nombre, así que no afecta, pero puede confundir al comparar Id.
3. **En Invitados, al cambiar «Aceptó postular» o un email no aparece ningún aviso de guardado.** Sí se guarda; solo falta la confirmación visual.
4. **La casilla «participa» de Iniciar proceso** cambia recién cuando responde el servidor.

## Respaldos de la base

Están dentro del contenedor, en `/tmp`:

| Archivo | Estado |
|---|---|
| `uat_00_base_limpia.dump` | Base desde cero, sin proceso 2026 |
| `uat_08_forms.dump` | Etapa 1 con las respuestas de Forms cargadas |
| `uat_12_inscritos.dump` | Etapa 2 con las 146 inscripciones, sin asistencia |
| `uat_16_inicio_etapa3.dump` | Estado final: etapa 3 recién iniciada |

Para volver a uno:

```powershell
docker exec becas-db pg_restore -U becas -d becas --clean --if-exists /tmp/uat_16_inicio_etapa3.dump
```

`/tmp` se pierde si se borra el contenedor, por ejemplo con `docker compose down -v`.

## Volver a correr los casos

Desde `e2e/`, partiendo de una base desde cero o de `uat_00_base_limpia.dump`:

```powershell
npx playwright test -c uat.config.ts
```

`SLOWMO` controla el ritmo del video, en milisegundos por acción. Por defecto vale 250.
