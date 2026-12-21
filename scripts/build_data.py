"""SINBA–EDS v2: CSV, XLSX/XLS, Parquet -> weekly privacy-safe JSON.
Run from project root: python scripts/build_data.py --config config/sources.json --as-of 2026-10-08
"""

import argparse, json, glob, re, uuid
from pathlib import Path
from datetime import date, timedelta
import pandas as pd

SINBA_CE = ["sinba_ce", "sinba_pf", "sinba_sm", "sinba_sb"]
SINBA_PROC = ["sinba_proc", "sinba_proc_q"]
AREA = {
    "Consulta externa": (SINBA_CE, "eds_moce"),
    "Cirugías": (SINBA_PROC, "eds_cir"),
    "Hospitalizaciones": (["sinba_egr"], "eds_hosp"),
}
SCENARIOS = [
    ("ce_2025", "Consulta externa", ["sinba_ce"], 2025, "eds_moce"),
    ("integral_2025", "Consulta externa", SINBA_CE, 2025, "eds_moce"),
    ("ce_2026", "Consulta externa", ["sinba_ce"], 2026, "eds_moce"),
    ("integral_2026", "Consulta externa", SINBA_CE, 2026, "eds_moce"),
    ("proc_2025", "Cirugías", ["sinba_proc"], 2025, "eds_cir"),
    ("proc_total_2025", "Cirugías", SINBA_PROC, 2025, "eds_cir"),
    ("proc_2026", "Cirugías", ["sinba_proc"], 2026, "eds_cir"),
    ("proc_total_2026", "Cirugías", SINBA_PROC, 2026, "eds_cir"),
    ("egr_2025", "Hospitalizaciones", ["sinba_egr"], 2025, "eds_hosp"),
    ("egr_2026", "Hospitalizaciones", ["sinba_egr"], 2026, "eds_hosp"),
]
DATES = {
    k: (
        "fecha_consulta"
        if k in SINBA_CE
        else (
            "fecha_egreso"
            if k.startswith("sinba_")
            else (
                "fecha_atencion"
                if k == "eds_moce"
                else "Fecha de Realización" if k == "eds_cir" else "fecha_hora_egreso"
            )
        )
    )
    for k in {x for v in AREA.values() for x in v[0] + [v[1]]}
}

AREA["Urgencias"] = (["seul_urgencias"], "pheds_urgencias")
SCENARIOS.extend(
    [
        ("urg_2025", "Urgencias", ["seul_urgencias"], 2025, "pheds_urgencias"),
        ("urg_2026", "Urgencias", ["seul_urgencias"], 2026, "pheds_urgencias"),
    ]
)
DATES.update(seul_urgencias="fecha_alta", pheds_urgencias="fecha_hora_egreso")


def normalizar_fecha_urgencias(serie):

    fechas = (
        serie.astype("string")
        .str.strip()
        .str.lower()
        .str.replace(r"a\s*\.?\s*m\.?\s*$", "AM", regex=True)
        .str.replace(r"p\s*\.?\s*m\.?\s*$", "PM", regex=True)
        .str.replace(r"\s+", " ", regex=True)
        .str.replace(r"(?<=\d)t(?=\d)", "T", regex=True)
    )

    formatos = [
        "%d/%m/%Y %H:%M",
        "%d/%m/%Y %H:%M:%S",
        "%d/%m/%Y %I:%M:%S %p",
        "%d/%m/%Y %I:%M %p",
        "%d/%m/%Y",
        "%Y-%m-%d",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d %H:%M:%S.%f",
        "%Y-%m-%d %H:%M",
        "%Y-%m-%dT%H:%M",
        "%Y-%m-%dT%H:%M:%S",
        "%Y-%m-%dT%H:%M:%S.%f",
    ]

    resultado = pd.Series(pd.NaT, index=serie.index, dtype="datetime64[ns]")

    for formato in formatos:

        pendientes = resultado.isna() & fechas.notna()

        if not pendientes.any():
            break

        resultado.loc[pendientes] = pd.to_datetime(
            fechas.loc[pendientes], format=formato, errors="coerce"
        )

    return resultado


def colname(columns, requested):
    norm = lambda s: re.sub(r"\s+", " ", str(s).strip()).casefold()
    matches = [x for x in columns if norm(x) == norm(requested)]
    if len(matches) != 1:
        raise ValueError(
            f"Columna {requested!r}: coincidencias {matches}; disponibles: {list(columns)}"
        )
    return matches[0]


def csv_chunks(path, cfg):
    """Read CSV in chunks, validating encoding over the whole file first."""
    import csv

    specified = cfg.get("encoding")
    candidates = (
        [specified] if specified else ["utf-8-sig", "utf-8", "cp1252", "latin-1"]
    )
    encoding = None
    for candidate in candidates:
        try:
            with open(path, "r", encoding=candidate, errors="strict", newline="") as fh:
                for block in iter(lambda: fh.read(1024 * 1024), ""):
                    pass
            encoding = candidate
            break
        except UnicodeError:
            continue
    if encoding is None:
        raise ValueError(
            f"No se pudo decodificar CSV {path} con las codificaciones {candidates}"
        )

    sep = cfg.get("separator")
    if not sep:
        with open(path, "r", encoding=encoding, newline="") as fh:
            sample = fh.read(65536)
        try:
            sep = csv.Sniffer().sniff(sample, delimiters=",;\t|").delimiter
        except csv.Error:
            sep = ","
    print(f"CSV: {path.name} | encoding={encoding} | separador={sep!r}", flush=True)
    return pd.read_csv(
        path,
        sep=sep,
        encoding=encoding,
        dtype=str,
        chunksize=int(cfg.get("chunksize", 100000)),
        low_memory=False,
        on_bad_lines="error",
    )


def frames(path, cfg):
    suffix = path.suffix.lower()
    if suffix == ".csv":
        yield from csv_chunks(path, cfg)
    elif suffix in (".xlsx", ".xls"):
        # Excel is read in memory; for very large inputs prefer CSV or Parquet.
        yield pd.read_excel(path, sheet_name=cfg.get("sheet", 0), dtype=str)
    elif suffix == ".parquet":
        import pyarrow.parquet as pq

        pf = pq.ParquetFile(path)
        for batch in pf.iter_batches(batch_size=int(cfg.get("chunksize", 100000))):
            yield batch.to_pandas()
    else:
        raise ValueError(f"Formato no soportado: {path}")


def parse_dates(series):
    # Ruta rápida para fechas comunes (en particular Parquet).
    # Las variantes con hora, minutos o a. m./p. m. usan el mismo
    # analizador explícito de Urgencias; no se intercambian día y mes.
    strings = series.astype("string").str.strip()
    out = pd.Series(pd.NaT, index=series.index, dtype="datetime64[ns]")
    for fmt in ("%Y-%m-%d", "%Y-%m-%d %H:%M:%S", "%d/%m/%Y",
                "%d/%m/%Y %H:%M:%S", "%Y-%m-%d %H:%M:%S.%f"):
        mask = out.isna() & strings.notna() & strings.ne("")
        if not mask.any():
            break
        out.loc[mask] = pd.to_datetime(strings.loc[mask], format=fmt, errors="coerce")
    mask = out.isna() & strings.notna() & strings.ne("")
    if mask.any():
        out.loc[mask] = normalizar_fecha_urgencias(strings.loc[mask])
    return out


def historical_end(end):
    """Hasta el mismo día de la misma semana ISO de 2025.
    2025 tiene 52 semanas; no existe una referencia ISO S53 para ese año.
    """
    week, weekday = end.isocalendar().week, end.isoweekday()
    if week > date(2025, 12, 28).isocalendar().week:
        return date(2025, 12, 28)
    return date.fromisocalendar(2025, week, weekday)


def period_mask(dates, end, eds_only=False):
    """Límites inclusivos por fecha clínica, no por fecha de procesamiento."""
    current = dates.ge(pd.Timestamp("2026-01-01")) & dates.lt(
        pd.Timestamp(end) + pd.Timedelta(days=1)
    )
    if eds_only:
        return current
    historical = dates.ge(pd.Timestamp("2025-01-01")) & dates.lt(
        pd.Timestamp("2026-01-01")
    )
    return current | historical


def read_source(key, cfg, root, end):
    # SINBA: paths por año; EDS y configuraciones anteriores: path.
    specs = cfg.get("paths")
    if specs is not None:
        if not isinstance(specs, dict) or not all(y in specs for y in ("2025", "2026")):
            raise ValueError(f"{key}: paths debe incluir 2025 y 2026")
        candidates = [(int(year), spec) for year, spec in specs.items()]
    elif "path" in cfg:
        candidates = [(2026 if key == "pheds_urgencias" else None, cfg["path"])]
    else:
        raise ValueError(f"{key}: define path o paths")
    paths = []
    for expected_year, spec in candidates:
        if not isinstance(spec, str) or not spec.strip():
            raise ValueError(f"{key}: ruta vacía para {expected_year}")
        pattern = Path(spec)
        pat = str(pattern if pattern.is_absolute() else root / pattern)
        found = [Path(x) for x in sorted(glob.glob(pat))]
        if not found:
            raise FileNotFoundError(
                f"{key} ({expected_year}): no se encontraron archivos: {pat}"
            )
        paths.extend((x, expected_year) for x in found)
    if len({str(p.resolve()) for p, _ in paths}) != len(paths):
        raise ValueError(f"{key}: un mismo archivo está declarado más de una vez")
    counts = {}
    monthly_counts = {}
    equivalent_monthly = {}
    eds_only = key.startswith("eds_") or key == "pheds_urgencias"
    stats = {
        "total": 0,
        "clues_faltante": 0,
        "fecha_invalida": 0,
        "ambas_faltantes": 0,
        "fuera_periodo": 0,
        "registros_fecha_valida_clues_valida_periodo": 0,
    }
    stats["anio_no_corresponde_archivo"] = 0
    stats["fecha_nula"] = 0
    stats["fecha_formato_invalido"] = 0
    audit_by_clues = {}
    for path, expected_year in paths:
        for df in frames(path, cfg):
            try:
                cc = colname(df.columns, cfg.get("clues_column", "clues"))
                dc = colname(df.columns, cfg.get("date_column", DATES[key]))
            except ValueError as exc:
                raise ValueError(f"{key} | {path}: {exc}") from exc
            clues = (
                df[cc]
                .astype("string")
                .str.strip()
                .str.upper()
                .str.replace(r"\s+", "", regex=True)
            )
            bad_clues = clues.isna() | clues.isin(["", "NAN", "NONE", "NULL", "<NA>"])
            raw_dates = df[dc].astype("string").str.strip()
            missing_dates = raw_dates.isna() | raw_dates.str.casefold().isin(
                ["", "nan", "none", "null", "<na>", "nat"]
            )
            if key in ("pheds_urgencias", "seul_urgencias"):
                dates = normalizar_fecha_urgencias(raw_dates.mask(missing_dates))
            else:
                dates = parse_dates(df[dc])
            bad_dates = dates.isna()
            # Auditoría por CLUES antes de excluir fechas: necesaria para filtros coherentes.
            audit_frame = pd.DataFrame(
                {
                    "clues": clues,
                    "bad_clues": bad_clues,
                    "bad_dates": bad_dates,
                    "dates": dates,
                }
            )
            for c, group in audit_frame.loc[~bad_clues].groupby("clues", sort=False):
                a = audit_by_clues.setdefault(
                    str(c),
                    {
                        "total": 0,
                        "fecha_invalida": 0,
                        "fuera_periodo": 0,
                        "anio_no_corresponde_archivo": 0,
                        "validos": 0,
                    },
                )
                a["total"] += len(group)
                a["fecha_invalida"] += int(group.bad_dates.sum())
                valid = ~group.bad_dates
                wrong = (
                    (group.dates.dt.year.ne(expected_year) & valid)
                    if expected_year is not None
                    else pd.Series(False, index=group.index)
                )
                a["anio_no_corresponde_archivo"] += int(wrong.sum())
                within = valid & ~wrong & period_mask(group.dates, end, eds_only)
                a["fuera_periodo"] += int((valid & ~wrong & ~within).sum())
                a["validos"] += int(within.sum())
            stats["total"] += len(df)
            stats["clues_faltante"] += int(bad_clues.sum())
            stats["fecha_invalida"] += int(bad_dates.sum())
            stats["fecha_nula"] += int((bad_dates & missing_dates).sum())
            stats["fecha_formato_invalido"] += int((bad_dates & ~missing_dates).sum())
            stats["ambas_faltantes"] += int((bad_clues & bad_dates).sum())
            good = ~bad_clues & ~bad_dates
            if expected_year is not None:
                wrong_year = good & dates.dt.year.ne(expected_year)
                stats["anio_no_corresponde_archivo"] += int(wrong_year.sum())
                good = good & ~wrong_year
            inrange = good & period_mask(dates, end, eds_only)
            stats["fuera_periodo"] += int((good & ~inrange).sum())
            stats["registros_fecha_valida_clues_valida_periodo"] += int(inrange.sum())
            if inrange.any():
                d = pd.DataFrame(
                    {"clues": clues.loc[inrange], "fecha": dates.loc[inrange]}
                )
                iso = d["fecha"].dt.isocalendar()
                d["year"] = d["fecha"].dt.year.astype(int)
                d["week"] = iso.week.astype(int)
                # 29–31 diciembre 2025 son ISO 2026-S01. Mantenerlos en 2025
                # en un cierre anual separado; NO presentarlos como S53 ISO.
                d.loc[(d["year"] == 2025) & (iso.year != 2025), "week"] = 53
                for (c, y, w), n in (
                    d.groupby(["clues", "year", "week"], sort=False).size().items()
                ):
                    counts[(str(c), int(y), int(w))] = counts.get(
                        (str(c), int(y), int(w)), 0
                    ) + int(n)
                d["calendar_year"] = d["fecha"].dt.year.astype(int)
                d["month"] = d["fecha"].dt.month.astype(int)
                for (c, y, m, w), n in (
                    d.groupby(["clues", "calendar_year", "month", "week"], sort=False)
                    .size()
                    .items()
                ):
                    monthly_counts[(str(c), int(y), int(m), int(w))] = monthly_counts.get(
                        (str(c), int(y), int(m), int(w)), 0
                    ) + int(n)
                # Para la vista de semanas equivalentes de 2026 conservamos
                # únicamente el detalle del tramo de la semana 2025 parcial.
                ref_end = historical_end(end)
                if end.isoweekday() != 7 and end.isocalendar().week <= 52:
                    ref_week = ref_end.isocalendar().week
                    partial = d.loc[(d["year"] == 2025) & (d["week"] == ref_week) &
                                    (d["fecha"] < pd.Timestamp(ref_end) + pd.Timedelta(days=1))]
                    for (c, y, m, w), n in partial.groupby(
                        ["clues", "calendar_year", "month", "week"], sort=False
                    ).size().items():
                        k = (str(c), int(y), int(m), int(w))
                        equivalent_monthly[k] = equivalent_monthly.get(k, 0) + int(n)
        print(f"{key}: {path.name} leído")
    if stats["total"] > stats["fecha_nula"] and stats["fecha_invalida"] == stats["total"]:
        raise ValueError(
            f"{key}: ninguna fecha no nula pudo interpretarse; no se actualizarán los JSON"
        )
    return counts, stats, audit_by_clues, monthly_counts, equivalent_monthly


def last_full_sunday(today):
    return today - timedelta(days=(today.weekday() + 1) % 7)


def build(config_path, as_of=None):
    config_path = Path(config_path).resolve()
    if not config_path.is_file():
        raise FileNotFoundError(f"No se encontró la configuración: {config_path}")
    print(f"Configuración: {config_path}", flush=True)
    cfg = json.loads(config_path.read_text(encoding="utf-8-sig"))
    root = config_path.parent.parent
    today = date.today()
    cut_value = as_of or cfg.get("fecha_corte")
    if not cut_value:
        raise ValueError("Define fecha_corte (AAAA-MM-DD) en config/sources.json o usa --as-of.")
    end = date.fromisoformat(cut_value)
    if not date(2026, 1, 1) <= end <= date(2026, 12, 31):
        raise ValueError("fecha_corte debe pertenecer a 2026")
    maxweek = end.isocalendar().week
    end25 = historical_end(end)
    cut_meta = {
        "version_corte": 3,
        "id_proceso": uuid.uuid4().hex,
        "fecha_corte": end.isoformat(),
        "fecha_corte_2025": end25.isoformat(),
        "fecha_fin_historico_2025": "2025-12-31",
        "ultima_semana_iso_2025": 52,
        "cierre_anual_2025": 53,
        "ultima_semana_iso": maxweek,
        "semana_final_parcial": end.isoweekday() != 7,
    }
    print(f"Corte inclusivo 2026: {end} (S{maxweek:02d}); referencia 2025: {end25}", flush=True)
    sources = cfg["sources"]
    missing = set(DATES) - set(sources)
    if missing:
        raise ValueError("Faltan fuentes: " + ", ".join(sorted(missing)))
    grouped = {}
    quality = {}
    audit_clues = {}
    monthly_grouped = {}
    equivalent_grouped = {}
    # Validar todas las rutas antes de leer registros.
    errors = []
    for k in sorted(DATES):
        source = sources[k]
        for year, spec in source.get(
            "paths", {"único": source.get("path", "")}
        ).items():
            if not spec or not any(
                Path(x).is_file() for x in glob.glob(str(root / spec))
            ):
                errors.append(f"{k} ({year}): {spec}")
    if errors:
        raise FileNotFoundError("Fuentes faltantes:\n" + "\n".join(errors))
    for k in sorted(DATES):
        grouped[k], quality[k], audit_clues[k], monthly_grouped[k], equivalent_grouped[k] = read_source(
            k, sources[k], root, end
        )
    cohorts = {}
    audit = {}
    weekly = {}
    exclusions = {}
    catalogos_clues = {}
    for area, (left, right) in AREA.items():
        s = set().union(*(set(c for c, y, w in grouped[k] if y == 2026) for k in left))
        e = set(c for c, y, w in grouped[right] if y == 2026)
        cohort = e
        cohorts[area] = cohort
        audit[area] = {
            "clues_sinba": len(s),
            "clues_eds": len(e),
            "clues_compartidas": len(s & e),
            "clues_universo_eds": len(e),
            "clues_solo_sinba": len(s - e),
            "clues_solo_eds": len(e - s),
            "eds_con_sinba_2025": len(
                e
                & set().union(
                    *(set(c for c, y, w in grouped[k] if y == 2025) for k in left)
                )
            ),
            "eds_sin_sinba_2025": len(
                e
                - set().union(
                    *(set(c for c, y, w in grouped[k] if y == 2025) for k in left)
                )
            ),
        }
        catalogos_clues[area] = {
            "sinba": sorted(s),
            "eds": sorted(e),
            "coincidentes": sorted(s & e),
            "universo_eds": sorted(e),
            "sinba_2025": sorted(
                set().union(
                    *(set(c for c, y, w in grouped[k] if y == 2025) for k in left)
                )
            ),
            "sinba_2026": sorted(s),
        }
        for k in left + [right]:
            counter = {}
            excluded = 0
            for (c, y, w), n in grouped[k].items():
                if c in cohort:
                    counter[(y, w)] = counter.get((y, w), 0) + n
                else:
                    excluded += n
            weekly[k] = counter
            exclusions[k] = {"registros_excluidos_por_no_pertenecer_al_cruce": excluded}
    # Desglose por todas las CLUES EDS, conservando ceros en semanas sin actividad.
    detalle_clues = {}
    for area, (left, right) in AREA.items():
        detalle_clues[area] = {}
        for clues in sorted(cohorts[area]):
            detalle_clues[area][clues] = {}
            for key in left + [right]:
                values = {}
                for (c, y, w), n in grouped[key].items():
                    if c == clues and y in (2025, 2026) and 1 <= w <= (53 if y == 2025 else maxweek):
                        values[f"{y}-{w}"] = n
                if values:
                    detalle_clues[area][clues][key] = values
    out = Path(cfg.get("output_dir", "data"))
    out = out if out.is_absolute() else root / out
    out.mkdir(parents=True, exist_ok=True)
    # Meses calendario exactos; no se infieren a partir de semanas ISO.
    detalle_mensual = {}
    equivalente_2025 = {}
    for area, (left, right) in AREA.items():
        detalle_mensual[area] = {}
        equivalente_2025[area] = {}
        for clue in sorted(cohorts[area]):
            detalle_mensual[area][clue] = {}
            equivalente_2025[area][clue] = {}
            for key in left + [right]:
                values = {}
                for (c, y, m, w), n in monthly_grouped[key].items():
                    if c == clue and y in (2025, 2026):
                        values[f"{y}-{m:02d}-{w:02d}"] = n
                if values:
                    detalle_mensual[area][clue][key] = values
                equiv = {
                    f"{y}-{m:02d}-{w:02d}": n
                    for (c, y, m, w), n in equivalent_grouped[key].items()
                    if c == clue
                }
                if equiv:
                    equivalente_2025[area][clue][key] = equiv
    (out / "detalle_mensual.json").write_text(
        json.dumps(
            {
                "metadata": cut_meta,
                "areas": detalle_mensual,
                "equivalente_2025": equivalente_2025,
                "nota": "Conteos por mes calendario y semana ISO (AAAA-MM-SS). En 2025, 53 representa exclusivamente el cierre anual 29–31 diciembre, no una semana ISO. equivalente_2025 guarda el tramo parcial de la semana de referencia.",
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    results = []
    for sid, area, left, year, right in SCENARIOS:
        series = [
            {
                "week": w,
                "sinba": sum(weekly[k].get((year, w), 0) for k in left),
                "eds": weekly[right].get((2026, w), 0) if w <= maxweek else None,
            }
            for w in range(1, (53 if year == 2025 else maxweek) + 1)
        ]
        results.append(
            {
                "id": sid,
                "area": area,
                "sinba_sources": left,
                "sinba_year": year,
                "eds_source": right,
                "eds_year": 2026,
                "clues_compartidas": len(cohorts[area]),
                "clues_universo_eds": len(cohorts[area]),
                "series": series,
                "sinba_total": sum(r["sinba"] for r in series),
                "eds_total": sum(r["eds"] or 0 for r in series),
            }
        )
    meta = {
        **cut_meta,
        "fecha_proceso": today.isoformat(),
        "ultima_semana_completa": (last_full_sunday(end).isoformat() if last_full_sunday(end).year == 2026 else None),
        "semana_iso_anio": 2026,
        "metodo_cruce": "Universo EDS por área: todas las CLUES con actividad EDS 2026, sin exigir histórico SINBA",
        "nota": "Se cuentan filas, no eventos clínicos deduplicados; escenarios CE simples conservados para auditoría",
    }
    # Auditoría por CLUES filtrable; sin CLUES se informa por separado como dato global.
    quality_by_clues = {}
    for area, (left, right) in AREA.items():
        quality_by_clues[area] = {}
        for c in sorted(cohorts[area]):
            quality_by_clues[area][c] = {}
            for k in left + [right]:
                entry = dict(
                    audit_clues[k].get(
                        c,
                        {
                            "total": 0,
                            "fecha_invalida": 0,
                            "fuera_periodo": 0,
                            "anio_no_corresponde_archivo": 0,
                            "validos": 0,
                        },
                    )
                )
                entry["clues_faltante"] = 0
                entry["excluidas_cruce"] = 0
                quality_by_clues[area][c][k] = entry
    (out / "auditoria_clues.json").write_text(
        json.dumps(
            {
                "metadata": cut_meta,
                "areas": quality_by_clues,
                "nota": "La auditoría filtrada incluye todas las CLUES con actividad EDS. Registros sin CLUES no pueden asignarse a entidad o unidad.",
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    (out / "detalle_clues.json").write_text(
        json.dumps(
            {
                "metadata": {
                    **cut_meta,
                    "nota": "Conteos por CLUES y semana; publicar únicamente en un entorno autorizado",
                },
                "areas": detalle_clues,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    (out / "series_semanales.json").write_text(
        json.dumps(
            {"metadata": meta, "escenarios": results}, ensure_ascii=False, indent=2
        ),
        encoding="utf-8",
    )
    (out / "resumen_calidad.json").write_text(
        json.dumps(
            {
                "metadata": cut_meta,
                "fuentes": quality,
                "exclusiones_cruce": exclusions,
                "cohortes": {a: len(c) for a, c in cohorts.items()},
                "catalogos_clues": catalogos_clues,
                "auditoria_clues": audit,
                "advertencias": [
                    "Módulos SINBA sumados pueden contener eventos repetidos.",
                    "El universo se establece por actividad EDS 2026; SINBA no condiciona la inclusión.",
                    "Las exclusiones por CLUES y fecha pueden solaparse.",
                ],
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print("JSON generados en", out)
    return results


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--config", default=str(Path(__file__).resolve().parent.parent / "config" / "sources.json"))
    p.add_argument("--as-of", help="Fecha de corte inclusiva (AAAA-MM-DD), prevalece sobre fecha_corte de la configuración")
    a = p.parse_args()
    build(a.config, a.as_of)
