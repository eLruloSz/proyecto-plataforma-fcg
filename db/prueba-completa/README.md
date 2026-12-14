# Prueba completa del proceso (etapas 1 a 5)

Datos inventados para recorrer la plataforma de punta a punta, generados con
`scripts/generar_prueba_completa.py` (semilla fija: siempre salen los mismos).

| Archivo | Para qué |
|---|---|
| `1_nominas/nomina_liceo_XX.xlsx` | Nómina de notas de cada liceo (27; el 12 no participa) |
| `2_Forms_confirmacion_interes_2026.xlsx` | Respuestas del formulario 1 (Microsoft Forms) → Invitados › Importar respuestas |
| `3_Ranking_Preseleccion_N1_2026.xlsx` | Ranking de la fundación (sin columna Finalistas). Cargar la pestaña `35.40.25` (sobre 100) |
| `GUIA_prueba_completa.xlsx` | Paso a paso y quién avanza / no avanza en cada etapa |
| `4_encuentro/` | Encuentro online (etapa 2): Excel del formulario de horarios, 3 informes de asistencia de Teams y su `GUIA_encuentro.xlsx`. Mismos estudiantes y mismo resultado que la hoja *Etapa 2 Encuentro* (138 asisten, 8 no). Regenerar: `python3 scripts/generar_prueba_encuentro.py "db/prueba-completa/GUIA_prueba_completa (Id de mi base).xlsx" db/prueba-completa/4_encuentro` |

Embudo: 160 invitados → 146 → 139 → 60 a entrevista → 20 al comité → 10 becarios.

**Para que los Id calcen** con el ranking y la guía: invitar liceo por liceo en orden
de código (01, 02, 03… sin el 12), cada uno de una sola vez con "mejores del liceo"
y el N de la hoja *Liceos* de la guía. Partir de una base desde cero.

Regenerar:

```bash
python3 scripts/generar_prueba_completa.py db/nominas-demo/nomina_liceo_02.xlsx db/prueba-completa
```

**Ranking que calce con tu base** (si en tu base pasaron a la etapa 3 otros estudiantes que los de la guía):
en la etapa 3, "Exportar a Excel" y luego

```bash
python scripts/generar_ranking_desde_export.py "<Excel exportado>" [--omitir N]
```

Escribe `Ranking_Preseleccion_N1 (desde mi base).xlsx` junto al exportado, con las pestañas `35.40.25` y `35.50.15`.
