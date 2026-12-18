# Tablero de adopción del EDS — corte por fecha

Tablero estático de seguimiento operativo: Consulta externa (MoCE), Cirugías, Hospitalizaciones y Urgencias (SEUL / PHEDS). Esta versión reemplaza el corte al último domingo por una **fecha de corte clínica explícita e inclusiva**.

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
- 2025: desde el 1 de enero hasta el mismo día de la semana ISO equivalente. Para el 17/12/2026 (jueves S51), la referencia histórica es el 18/12/2025 (jueves S51).
- Si se llega a S53 de 2026, 2025 no tiene S53: el histórico termina el domingo 28/12/2025 y no se representa como cero en la semana 53.
- El universo incluye todas las CLUES con registros EDS válidos en 2026, dentro del corte, incluso si no tienen histórico. En Urgencias se utiliza PHEDS como universo. Los porcentajes excluyen CLUES sin referencia del año comparado.
- Las siete HRAES siguen separadas; los filtros por entidad, grupo y CLUES se conservan.
- Se cuentan filas, no eventos deduplicados. Se descartan fechas nulas/ inválidas, registros fuera del periodo, CLUES faltantes y registros discordantes con el año declarado. Se informan las exclusiones en los JSON de auditoría.
- El corte no garantiza que cada fuente tenga registros de todos los días. No se imputan datos.

## Visualización

- La última semana parcial se marca con *; la opción de cierre muestra la fecha real.
- Las tarjetas, el mapa y las barras comparan acumulados desde el 1 de enero hasta la semana de cierre. El selector de semana inicial permite comparar cortes y limita el tramo visible de la evolución.
- La vista acumulada comienza en el acumulado correspondiente a la semana inicial, no reinicia en cero.
- La vista mensual usa meses calendario y únicamente los registros de las semanas seleccionadas (incluyendo la fracción de la semana final).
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
