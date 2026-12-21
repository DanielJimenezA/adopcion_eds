# Comparación de cortes 2025–2026

## Instalación
Este ZIP es una actualización del tablero existente. Descomprime en la raíz
del proyecto, sustituyendo los archivos indicados, y conserva tu .git, config/,
assets/, data/ e insumos. No se incluye ninguna base clínica ni JSON con
cifras anteriores. Tu configuración de rutas y fecha de corte queda intacta.

**Es imprescindible volver a generar los cinco JSON** porque el procesador
anterior eliminaba las semanas posteriores al corte equivalente de 2025.
Ejecuta desde la raíz:

    python scripts/build_data.py
    python -m http.server 9090

Recarga con Ctrl+F5. El tablero nuevo requiere metadata version_corte = 3.
No mezcles JSON de versiones distintas.

## Selección
- Ambos selectores incluyen 2025 S01–S52, el cierre anual 29–31/12/2025
  (ISO 2026-S01, no S53 de 2025) y 2026 S01 hasta el corte real.
- Ejemplo: inicial 2025 S40 (05/10/2025); final 2026 S51 (17/12/2026).
  SINBA/SEUL 2025 acumula hasta el 05/10/2025; SINBA/SEUL y EDS/PHEDS 2026
  hasta 17/12/2026. Se explicita que son duraciones distintas.
- En cruces de años, el gráfico alinea las semanas desde S01 y termina
  cada serie en su propio corte. Las tarjetas comparan los dos acumulados.
- Si ambas semanas son 2026, se conserva el criterio ISO equivalente
  para el histórico 2025, incluidos los días exactos de una semana parcial.
- Si ambas semanas son 2025, se compara únicamente SINBA/SEUL 2025.
  No se fabrican registros EDS 2025 ni se muestra información 2026.
- La comparación se mantiene sobre el universo EDS 2026 del área y los
  filtros de entidad, CLUES y HRAES. La relación histórica usa únicamente
  CLUES con volumen SINBA/SEUL en el corte histórico elegido.
- El selector territorial inicial/final muestra las fechas utilizadas;
  la escala de barras se mantiene y el mapa indica gris sin relación calculable.

## Pruebas
    python tests/test_build.py
    node tests/test_frontend.cjs

Pruebas sintéticas de lectura, conteos, selección de ambos años, semanas
posteriores al corte 2026, cierre anual, cortes parciales equivalentes,
filtros, comparación mensual/semanal, KPI, barras y estado de exportación.
No se han probado las bases clínicas reales ni renderizado las exportaciones
PPTX/PDF con los CDN de producción.
