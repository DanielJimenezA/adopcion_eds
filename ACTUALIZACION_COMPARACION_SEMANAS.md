# Actualización: comparación de semana inicial y final

Esta actualización es compatible con los cinco JSON de la versión «corte exacto» (version_corte = 2). No modifica el procesador, la fecha de corte de la configuración ni los datos.

## Instalación
1. Haz una copia de seguridad de tus archivos.
2. Descomprime este ZIP **dentro de la raíz del proyecto existente**, sustituyendo index.html, css/styles.css, js/app.js y js/export.js. Conserva data/, config/, assets/, scripts/ y .git/.
3. Si ya generaste los cinco JSON con la versión de corte exacto, no necesitas reprocesar. Si todavía son de una versión anterior, ejecuta python scripts/build_data.py usando el procesador de corte exacto.
4. Recarga el navegador (Ctrl + F5).

## Comportamiento
- Selecciona una semana inicial y una semana final. Ambas representan el cierre (domingo o fecha real del último corte parcial).
- Los mismos números de semana ISO se aplican a 2025 y 2026. Las fechas de cada año se indican en la nota de la gráfica y en cada indicador.
- La cifra grande de cada KPI sigue siendo el acumulado del corte final. Debajo se muestran el acumulado inicial y la variación final menos inicial. La relación histórica añade la variación en puntos porcentuales cuando es calculable.
- Semanal/mensual: grafican el tramo inclusivo de semanas seleccionadas. Acumulada: conserva el conteo desde el 1 de enero en cada punto. Si se selecciona una sola semana, aparece el marcador.
- Para el mapa y las barras hay un selector común de corte inicial/final. El detalle emergente de cada entidad compara ambos acumulados; el eje de las barras usa la misma escala al alternar.
- Los filtros de entidad, CLUES, grupo y área se aplican a ambos cortes. Los establecimientos sin histórico conservan sus registros EDS.
- Los exportables reflejan los cortes seleccionados. El CSV de la vista activa incluye las fechas de los dos cortes; la lectura ejecutiva PPTX/PDF incluye la comparación acumulada. El mapa/barras de esos informes muestra el corte territorial activo.
- No se admiten selecciones posteriores a la fecha de corte procesada. La semana parcial sigue presente.

## Pruebas
node tests/test_frontend.cjs

Se utilizan datos sintéticos (incluidos casos de 2025 con diferentes acumulados inicial y final, una única semana, una CLUES sin histórico, filtros y territorio). No se han validado aquí las cifras clínicas reales ni renderizado las presentaciones con las bibliotecas CDN.
