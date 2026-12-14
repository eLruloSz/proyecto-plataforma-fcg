# Prueba completa final (para el cliente)

Concurso de prueba pequeño, con datos inventados, para que la fundación recorra la
plataforma de punta a punta leyendo **`00_GUIA_de_la_prueba.pdf`** (el `.docx` es la
misma guía, editable).

| Archivo | Dónde se sube | Etapa |
|---|---|---|
| `01_Etapa1_Nominas_de_los_liceos/` (5 Excel) | Liceos y nóminas → cada liceo → «Subir nómina (Excel)» | 1 |
| `02_Etapa1_Respuestas_formulario_invitacion.xlsx` | Invitados → «Subir respuestas del formulario (Excel)» | 1 |
| `03_Etapa2_Horarios_formulario_encuentro.xlsx` | Encuentro online → «Subir horarios del formulario (Excel)» | 2 |
| `04/05/06_Etapa2_Teams_asistencia_….csv` | Encuentro online → cada fecha → «Subir asistencia de Teams» | 2 |
| `07_Etapa3_Cartolas_RSH/` (22 PDF) | Cartolas RSH → «Carga masiva» (todos a la vez) | 3 |
| `08_Etapa3_Ranking_Preseleccion_N1.xlsx` | Postulantes y ranking → «Subir ranking (Excel)», pestaña `35.40.25` | 3 |
| `00_Resultados_esperados.xlsx` | No se sube: los 30 estudiantes y qué les pasa en cada etapa | — |

Las etapas 4 (entrevistas, 2 rondas) y 5 (selección) no tienen archivos: se hacen en el
calendario y en la Selección final, siguiendo las tablas de la guía.

Embudo: 30 invitados → 26 → 23 → 12 (Ronda 1) → 8 (Ronda 2) → 6 finalistas → 3 becarias (+1 en espera).

## Para el equipo

**Antes de entregarle la prueba al cliente**, dejar la base de prueba desde cero (solo el
concurso 2025 cerrado, sin concurso 2026). Con Docker local:
`docker compose --profile app down -v && docker compose --profile app up -d --build`.
En Railway: volver a cargar la base con `scripts/cargar-bd-remota.ps1` sobre una base vacía.

- Los Id del Excel del ranking (`01.001a` … `26.030a`) son los que entrega la plataforma
  **solo si** se invita en el orden 01, 04, 09, 21, 26, con un clic por liceo (paso 1.4).
- Cupos de la prueba (paso 0.5): Preselección N°1 = 12, Ronda 2 = 6, Selección = 3.
- Las cartolas tienen fecha 14/12/2026: después de ~12/02/2027 todas salen como «antiguas».
- Se verificó contra el backend real (todas las cifras de la guía): migraciones 01 a 31.

Regenerar todo (Python con openpyxl y reportlab; Node con `docx`; LibreOffice para el PDF):

```bash
python3 scripts/prueba_final/guia.py prueba-completa-final
node scripts/prueba_final/guia_docx.js prueba-completa-final
soffice --headless --convert-to pdf --outdir prueba-completa-final prueba-completa-final/00_GUIA_de_la_prueba.docx
```

El escenario (quién avanza y por qué) está en `scripts/prueba_final/datos.py`.
