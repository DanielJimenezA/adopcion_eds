# Tablero de adopción del EDS — corte por fecha

Tablero estático de seguimiento operativo: Consulta externa (MoCE), Cirugías, Hospitalizaciones y Urgencias (SEUL / PHEDS). Esta versión conserva una **fecha clínica de corte explícita e inclusiva para 2026** y todo el histórico disponible de 2025. Los dos selectores permiten elegir año y semana independientemente.

## Actualización de cada corte

1. Conserva los archivos originales de tu proyecto y tu carpeta oculta .git.
2. Sustituye los archivos de esta versión. No se incluyen agregados de un corte anterior, ni fuentes clínicas.
3. En `config/sources.json` verifica las rutas y cambia **solo cuando corresponda** la fecha de corte:

   ```json
   "fecha_corte": "2026-12-17"
   ```

   Las rutas del archivo adjunto se conservaron. En este ejemplo algunos archivos SINBA 2026 tienen nombre con fecha 16/12/2026 y los EDS con corte 17/12/2026. No se extrapolan ni se inventan registros de días que no se recibieron.

4. Desde la raíz del proyecto, en Anaconda Prompt:

   ```bash
   python scripts/build_data.py
   ```

   Si es necesario instalar dependencias: `python -m pip install -r requirements.txt`.
   El parámetro opcional `--as-of 2026-12-17` prevalece sobre la fecha de configuración; ya no se recorta al domingo. Sin dicho parámetro se utiliza la fecha de configuración, nunca la fecha de ejecución.

5. Verifica que se generen los cinco archivos JSON de `data/`. Todos pertenecen al mismo identificador de procesamiento. Si hay archivos anteriores o mezclados, el tablero solicita regenerarlos en lugar de mostrar información incorrecta.
6. Prueba localmente:

   ```bash
   python -m http.server 9090
   ```

   Abre http://localhost:9090, comprueba la fecha, el periodo y las cifras. Para publicar en GitHub Pages, confirma y sube los cambios del código y los cinco JSON actualizados únicamente si tienes autorización institucional.

## Criterio de conteo

- 2026: desde el 1 de enero hasta el día de corte inclusive, incluyendo horas de todo el último día. La fecha clínica de cada módulo determina la inclusión.
- 2025: se procesa todo el año calendario. Al seleccionar dos semanas de 2026, se conserva la comparación ISO equivalente; si el corte es jueves S51 (17/12/2026), esa referencia termina el jueves 18/12/2025. Al seleccionar explícitamente 2025-S51, se usa la semana completa hasta el 21/12/2025.
- 2025 no tiene semana ISO 53. Sus registros del 29 al 31 de diciembre (ISO 2026-S01) se conservan en una opción separada «cierre anual 2025». No se contabilizan en enero 2026. Para S53 de 2026, la referencia ISO equivalente termina en S52 de 2025.
- El universo incluye todas las CLUES con registros EDS válidos en 2026, dentro del corte, incluso si no tienen histórico. En Urgencias se utiliza PHEDS como universo. Los porcentajes excluyen CLUES sin referencia del año comparado.
- Las siete HRAES siguen separadas; los filtros por entidad, grupo y CLUES se conservan.
- Se cuentan filas, no eventos deduplicados. Se descartan fechas nulas/ inválidas, registros fuera del periodo, CLUES faltantes y registros discordantes con el año declarado. Se informan las exclusiones en los JSON de auditoría.
- El corte no garantiza que cada fuente tenga registros de todos los días. No se imputan datos.

## Visualización

- La última semana parcial se marca con *; la opción de cierre muestra la fecha real.
- Dos cortes 2026: se mantiene la comparación por semanas equivalentes de 2025, con ambas fechas exactas. Dos cortes de 2025: se consulta SINBA/SEUL 2025; EDS y SINBA 2026 no aplican. Cortes de años diferentes: se compara el acumulado histórico hasta la semana 2025 seleccionada contra los acumulados SINBA/SEUL y EDS/PHEDS hasta la semana 2026 seleccionada. El gráfico alinea por número de semana desde S01, cada serie termina en su propio corte; no se compara igual duración si las semanas son diferentes. El mapa y las barras alternan cortes.
- La vista acumulada comienza en el acumulado correspondiente a la semana inicial, no reinicia en cero.
- La vista mensual usa meses calendario y los intervalos definidos por los cortes. Para dos años distintos, cada serie se acumula desde enero del año correspondiente hasta el corte seleccionado; en vista mensual se presentan volúmenes individuales de los meses.
- CSV exporta la vista activa y las fechas de referencia. PPTX y PDF conservan la plantilla institucional; reportan la fecha de corte.
- El GeoJSON local `assets/mexico_estados.geojson` no estaba incluido en el archivo recibido. Si está disponible en tu proyecto, consérvalo. La aplicación conserva su alternativa remota; si no hay conexión o el recurso falla, el mapa no se muestra, pero las barras siguen funcionando.
- Dependencias web: ECharts, PptxGenJS, jsPDF y fuentes por CDN.

## Fuentes configurables

Se aceptan CSV, Excel y Parquet. SINBA / SEUL usan `paths` por año; EDS / PHEDS usan `path`. Las rutas pueden usar `/` en Windows. El lector detecta separador y codificación de CSV, con la posibilidad de fijarlos mediante `separator` y `encoding` en una fuente.

| Fuente | Fecha |
|---|---|
| SINBA CE, PF, SB, SM | fecha_consulta |
| SINBA procedimientos y procedimientos dentro de quirófano | fecha_egreso_x (según configuración) |
| SINBA egresos | fecha_egreso |
| EDS MoCE | fecha_atencion |
| EDS Cirugías | Fecha de Realización |
| EDS Hospitalizaciones | fecha_hora_egreso |
| SEUL Urgencias | fecha_alta |
| PHEDS Urgencias | fecha_hora_egreso |

## Validación

Ejecuta `python tests/test_build.py`: prueba fuentes sintéticas, cierre parcial, fecha de referencia 2025, datos del propio día de corte, exclusión de días posteriores, CLUES sin histórico, auditoría y conciliación semanal/mensual. Se aceptan fechas día/mes/año, ISO, con hora y a. m./p. m.

## Publicación responsable

No subas CSV, Excel, Parquet, diagnósticos, archivos con datos personales o fuentes clínicas. Los JSON desglosados por CLUES contienen información operativa de establecimientos: publica solo en un entorno autorizado. Si el repositorio es público, verifica la autorización de publicación de los agregados y no publiques las rutas privadas de tus insumos innecesariamente.

Los archivos CAMBIOS_V*.md y README_V4.md describen versiones anteriores; para este corte manda el presente README.
