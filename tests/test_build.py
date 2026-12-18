"""Pruebas de regresión del corte inclusivo, sin datos institucionales."""
import json
import sys
import tempfile
from datetime import date
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from build_data import build, DATES, historical_end, parse_dates


def load(root, name):
    return json.loads((root / "data" / name).read_text(encoding="utf-8"))


def test():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "config").mkdir()
        (root / "insumos").mkdir()
        cfg = {"fecha_corte": "2026-12-17", "output_dir": "data", "sources": {}}
        for key, dt in DATES.items():
            eds = key.startswith("eds_") or key == "pheds_urgencias"
            records = [
                {"CLUES": "SRTEST001", dt: "13/12/2026 23:59:59"},
                {"CLUES": "SRTEST001", dt: "14/12/2026"},
                {"CLUES": "SRTEST001", dt: "17/12/2026 11:59:59 p. m."},
                {"CLUES": "SRTEST001", dt: "18/12/2026 00:00:00"},
                {"CLUES": "SRTEST001", dt: "01/01/2026"},
                {"CLUES": "SRTEST001", dt: None},
                {"CLUES": "", dt: "17/12/2026"},
            ]
            if eds:
                records += [{"CLUES": "SRTESTEDS", dt: "17/12/2026 19:07"}]
                cfg_source = {}
            else:
                hist = [
                    {"CLUES": "SRTEST001", dt: "01/01/2025"},
                    {"CLUES": "SRTEST001", dt: "18/12/2025 23:59:59"},
                    {"CLUES": "SRTEST001", dt: "19/12/2025"},
                    {"CLUES": "SRTEST001", dt: "29/12/2025"},
                    {"CLUES": "SRTESTSINBA", dt: "18/12/2025"},
                ]
                hp = root / "insumos" / f"{key}_2025.csv"
                pd.DataFrame(hist).to_csv(hp, index=False)
                cfg_source = {"paths": {"2025": f"insumos/{hp.name}"}}
            path = root / "insumos" / (f"{key}.xlsx" if key == "eds_moce" else f"{key}.csv")
            if path.suffix == ".xlsx":
                pd.DataFrame(records).to_excel(path, index=False)
            else:
                pd.DataFrame(records).to_csv(path, index=False)
            if eds:
                cfg_source["path"] = f"insumos/{path.name}"
            else:
                cfg_source["paths"]["2026"] = f"insumos/{path.name}"
            cfg_source.update(clues_column="clues", date_column=dt)
            cfg["sources"][key] = cfg_source
        cp = root / "config" / "sources.json"
        cp.write_text(json.dumps(cfg), encoding="utf-8")

        results = build(cp)
        assert len(results) == 12
        assert all(x["eds_total"] == 5 and x["clues_universo_eds"] == 2 for x in results)
        assert all(x["sinba_total"] == len(x["sinba_sources"]) * (2 if x["sinba_year"] == 2025 else 4) for x in results)
        assert all(x["series"][-1]["week"] == 51 and x["series"][-1]["eds"] == 3 for x in results)
        weekly = load(root, "series_semanales.json")
        meta = weekly["metadata"]
        assert meta["fecha_corte"] == "2026-12-17"
        assert meta["fecha_corte_2025"] == "2025-12-18"
        assert meta["ultima_semana_completa"] == "2026-12-13"
        assert meta["semana_final_parcial"] is True
        audit = load(root, "resumen_calidad.json")
        assert audit["fuentes"]["eds_moce"]["fuera_periodo"] == 1
        assert audit["fuentes"]["eds_moce"]["fecha_nula"] == 1
        assert audit["fuentes"]["eds_moce"]["fecha_formato_invalido"] == 0
        assert audit["fuentes"]["eds_moce"]["registros_fecha_valida_clues_valida_periodo"] == 5
        assert audit["fuentes"]["sinba_ce"]["fuera_periodo"] == 3
        assert audit["auditoria_clues"]["Consulta externa"]["eds_sin_sinba_2025"] == 1
        for area in ("Consulta externa", "Cirugías", "Hospitalizaciones", "Urgencias"):
            assert audit["cohortes"][area] == 2
        detail = load(root, "detalle_clues.json")["areas"]
        month = load(root, "detalle_mensual.json")["areas"]
        for area, clues in detail.items():
            assert "SRTESTEDS" in clues and "SRTESTSINBA" not in clues
            for clue, sources in clues.items():
                for source, weeks in sources.items():
                    assert sum(weeks.values()) == sum(month[area][clue][source].values())
                    for yw, n in weeks.items():
                        y, w = map(int, yw.split("-"))
                        assert n == sum(v for k, v in month[area][clue][source].items()
                                        if int(k.split("-")[0]) == y and int(k.split("-")[2]) == w)
        for filename in ("detalle_clues.json", "detalle_mensual.json", "auditoria_clues.json", "resumen_calidad.json"):
            assert load(root, filename)["metadata"]["id_proceso"] == meta["id_proceso"]

        # Un corte anterior no incluye ningún registro de S51.
        assert all(x["eds_total"] == 2 for x in build(cp, "2026-12-13"))
        assert load(root, "series_semanales.json")["metadata"]["semana_final_parcial"] is False
        # Cortes especiales: S01 desde el 1 de enero y S53 sin referencia 2025.
        assert historical_end(date(2026, 1, 1)) == date(2025, 1, 2)
        assert historical_end(date(2026, 12, 31)) == date(2025, 12, 28)
        assert parse_dates(pd.Series(["09/09/2026  07:07:00 p. m.", "17/12/2026 19:07", "2026-12-17T23:59:59.123456", None])).notna().tolist() == [True, True, True, False]
    print("OK: 12 escenarios; corte inclusivo/semana parcial; histórico equivalente; CLUES sin histórico; auditoría; conciliación semanal/mensual; formatos de fecha.")


if __name__ == "__main__":
    test()
