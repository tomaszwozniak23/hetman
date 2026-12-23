"""Kompozytowy Zegar Cyklu Koniunkturalnego Polski oparty na realnych danych miesiecznych GUS DBW."""
from __future__ import annotations

import json
import math
import statistics
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
MACRO_BUNDLE = ROOT / "web" / "data" / "macro_lab_bundle.json"
STOCKS_BUNDLE = ROOT / "web" / "data" / "stocks_bundle.json"
CYCLE_OUT = ROOT / "web" / "data" / "cycle_clock_gus.json"

# 6 zweryfikowanych komponentow GUS DBW (bez podejrzanego PPI, z odpornym Z-score na outliery 2020-2021)
COMPONENTS_SPEC = [
    {
        "key": "ind_prod_yoy",
        "series_id": "GUS_DBW_INDPROD_YOY",
        "label": "Produkcja przemysłowa r/r",
        "unit": "%",
        "weight": 0.25,
        "sign": 1.0,
        "role": "Twarda aktywność",
    },
    {
        "key": "orders_yoy",
        "series_id": "GUS_DBW_ORDERS_YOY",
        "label": "Nowe zamówienia w przemyśle r/r",
        "unit": "%",
        "weight": 0.20,
        "sign": 1.0,
        "role": "Wskaźnik wyprzedzający",
    },
    {
        "key": "retail_yoy",
        "series_id": "GUS_DBW_RETAIL_YOY",
        "label": "Sprzedaż detaliczna r/r",
        "unit": "%",
        "weight": 0.20,
        "sign": 1.0,
        "role": "Popyt konsumpcyjny",
    },
    {
        "key": "wwuk",
        "series_id": "GUS_DBW_WWUK",
        "label": "Ufność konsumencka · WWUK",
        "unit": "pkt",
        "weight": 0.15,
        "sign": 1.0,
        "role": "Nastroje wyprzedzające",
    },
    {
        "key": "bwuk",
        "series_id": "GUS_DBW_BWUK",
        "label": "Ufność konsumencka · BWUK",
        "unit": "pkt",
        "weight": 0.10,
        "sign": 1.0,
        "role": "Nastroje bieżące",
    },
    {
        "key": "unemp_inv",
        "series_id": "GUS_DBW_UNEMP_M",
        "label": "Bezrobocie rejestrowane (odwr.)",
        "unit": "%",
        "weight": 0.10,
        "sign": -1.0,
        "role": "Rynek pracy (kontrcykliczny)",
    },
]

PHASE_PLAYBOOK = {
    "OZYWIENIE": {
        "phase_label": "1. Ożywienie (Recovery)",
        "phase_description": "Aktywność nadal poniżej wieloletniego trendu, ale 3-miesięczne momentum zawraca w górę — rynek zaczyna dyskontować poprawę wyników.",
        "sector_alignment": "ROZGRZEWKA CYKLICZNA (AKUMULACJA BETA)",
        "alignment_code": "BULLISH_EARLY",
        "favorable_sectors": "Handel i konsumpcja dyskrecjonalna, IT / software, deweloperzy, mWIG40/sWIG80 o wysokiej wrażliwości na popyt",
        "neutral_sectors": "Banki, przemysł eksportowy, logistyka",
        "unfavorable_sectors": "Czysto defensywna energetyka i spółki o sztywnej marży bez dźwigni operacyjnej",
    },
    "EKSPANSJA": {
        "phase_label": "2. Ekspansja (Expansion)",
        "phase_description": "Aktywność gospodarcza przekracza wieloletni trend i dalej przyspiesza — szerokie środowisko wzrostu zysków spółek GPW.",
        "sector_alignment": "PRO-CYKLICZNE PRZEWAŻENIE (RISK-ON)",
        "alignment_code": "BULLISH",
        "favorable_sectors": "Przemysł, surowce (KGH), banki (rosnący kredyt i stabilne marże), budownictwo, handel detaliczny",
        "neutral_sectors": "IT, ochrona zdrowia, telekomunikacja",
        "unfavorable_sectors": "Defensywa czysto dywidendowa zostająca w tyle za szerokim rynkiem",
    },
    "SPOWOLNIENIE": {
        "phase_label": "3. Spowolnienie (Slowdown)",
        "phase_description": "Aktywność pozostaje powyżej wieloletniego trendu, ale 3-miesięczne momentum hamuje — kluczowa selekcja spółek o silnych marżach i FCF.",
        "sector_alignment": "SELEKCJA JAKOŚCI I MARŻ (QUALITY / FCF)",
        "alignment_code": "NEUTRAL",
        "favorable_sectors": "MedTech / ochrona zdrowia (powtarzalne przychody), spółki Quality z mocnym FCF, handel spożywczy, niskolewarowane IT",
        "neutral_sectors": "Banki z wysoką bazą kapitałową, ubezpieczenia (PZU), telekomy",
        "unfavorable_sectors": "Mocno cykliczny przemysł, zadłużona deweloperka i spółki wrażliwe na hamowanie zamówień",
    },
    "RECESJA": {
        "phase_label": "4. Recesja / Dołek (Contraction)",
        "phase_description": "Aktywność znajduje się poniżej trendu, a momentum nadal spada — priorytetem jest ochrona kapitału, bilans gotówkowy i dywidendy.",
        "sector_alignment": "DEFENSYWA I OCHRONA BILANSU (RISK-OFF)",
        "alignment_code": "DEFENSIVE",
        "favorable_sectors": "Ochrona zdrowia, telekomy, stabilne spółki dywidendowe bez długu netto, obligacje skarbowe",
        "neutral_sectors": "Handel podstawowy, wybrani eksporterzy z silnym bilansem",
        "unfavorable_sectors": "Wysokolewarowana cykliczność, surowce, deweloperzy i mniejsze spółki bez pokrycia odsetek",
    },
}


def extract_monthly(series_map: dict[str, dict[str, Any]], sid: str) -> dict[str, float]:
    s = series_map.get(sid)
    if not s:
        return {}
    out: dict[str, float] = {}
    for pt in s.get("values") or []:
        dt = str(pt.get("date") or "")[:7]
        val = pt.get("value")
        if len(dt) == 7 and val is not None:
            try:
                f = float(val)
                if math.isfinite(f):
                    out[dt] = f
            except (TypeError, ValueError):
                pass
    return out


def prev_month(ym: str) -> str:
    y, m = int(ym[:4]), int(ym[5:7])
    return f"{y - 1}-12" if m == 1 else f"{y}-{m - 1:02d}"


def shift_month(ym: str, delta: int) -> str:
    y, m = int(ym[:4]), int(ym[5:7])
    total = y * 12 + (m - 1) + delta
    return f"{total // 12}-{(total % 12) + 1:02d}"


def robust_z_map(monthly: dict[str, float], sign: float = 1.0) -> tuple[dict[str, float], float, float]:
    vals = list(monthly.values())
    if len(vals) < 12:
        return {}, 0.0, 1.0
    med = statistics.median(vals)
    abs_devs = [abs(v - med) for v in vals]
    mad = statistics.median(abs_devs)
    scale = 1.4826 * mad
    if scale < 1e-6:
        scale = statistics.pstdev(vals) or 1.0
    z_out: dict[str, float] = {}
    for ym, v in monthly.items():
        z = sign * ((v - med) / scale)
        z_out[ym] = max(-3.0, min(3.0, z))
    return z_out, med, scale


def classify_phase(level: float, momentum: float) -> str:
    if level >= 0 and momentum >= 0:
        return "EKSPANSJA"
    if level >= 0 and momentum < 0:
        return "SPOWOLNIENIE"
    if level < 0 and momentum >= 0:
        return "OZYWIENIE"
    return "RECESJA"


def build_gus_cycle_clock() -> dict[str, Any]:
    mb = json.loads(MACRO_BUNDLE.read_text(encoding="utf-8"))
    series_map = {s["id"]: s for s in (mb.get("series") or [])}

    # Wczytaj surowe miesieczne szeregi i odporne Z-score
    raw_maps: dict[str, dict[str, float]] = {}
    z_maps: dict[str, dict[str, float]] = {}
    stats_meta: dict[str, tuple[float, float]] = {}

    for spec in COMPONENTS_SPEC:
        m = extract_monthly(series_map, spec["series_id"])
        raw_maps[spec["key"]] = m
        zm, med, scale = robust_z_map(m, sign=spec["sign"])
        z_maps[spec["key"]] = zm
        stats_meta[spec["key"]] = (med, scale)

    # Wspolna os miesiecy: wymagamy co najmniej 4 aktywnych komponentow (w tym produkcji lub sprzedazy)
    all_months = sorted({ym for m in raw_maps.values() for ym in m.keys()})
    valid_months: list[str] = []
    comp_raw_series: dict[str, float] = {}

    for ym in all_months:
        # Pozwol na 1-miesieczny carry-forward dla serii z opozniona publikacja (np. bezrobocie GUS)
        w_sum = 0.0
        z_sum = 0.0
        n_active = 0
        has_hard = False
        for spec in COMPONENTS_SPEC:
            key = spec["key"]
            zm = z_maps[key]
            val = zm.get(ym)
            if val is None and key == "unemp_inv":
                val = zm.get(prev_month(ym))
            if val is not None:
                z_sum += spec["weight"] * val
                w_sum += spec["weight"]
                n_active += 1
                if key in ("ind_prod_yoy", "retail_yoy"):
                    has_hard = True
        if n_active >= 4 and has_hard and w_sum > 0.55:
            valid_months.append(ym)
            comp_raw_series[ym] = z_sum / w_sum

    if len(valid_months) < 12:
        raise RuntimeError("Za malo wspolnych miesiecy GUS DBW do wyliczenia zegara cyklu.")

    # Wygładzenie EMA(3M) zeby usunac jednorazowy szum miesieczny, a potem Momentum 3M
    alpha = 2.0 / (3.0 + 1.0)
    smooth: dict[str, float] = {}
    prev_val: float | None = None
    for ym in valid_months:
        v = comp_raw_series[ym]
        s = v if prev_val is None else (alpha * v + (1.0 - alpha) * prev_val)
        smooth[ym] = s
        prev_val = s

    # Budowa pelnej sciezki cyklu
    trail_all: list[dict[str, Any]] = []
    for i, ym in enumerate(valid_months):
        if i < 3:
            continue
        lvl = round(smooth[ym], 3)
        mom = round(smooth[ym] - smooth[valid_months[i - 3]], 3)
        ph = classify_phase(lvl, mom)
        trail_all.append({
            "date": ym,
            "level": lvl,
            "momentum": mom,
            "raw_composite": round(comp_raw_series[ym], 3),
            "phase": ph,
        })

    latest_pt = trail_all[-1]
    as_of_month = latest_pt["date"]
    phase_code = latest_pt["phase"]
    pb = PHASE_PLAYBOOK[phase_code]

    # Szczegolowa tabela 6 komponentow na ostatni miesiac (z realna data odczytu, Z-score i zmiana 3M)
    components_out: list[dict[str, Any]] = []
    for spec in COMPONENTS_SPEC:
        key = spec["key"]
        rm = raw_maps[key]
        zm = z_maps[key]
        obs_m = as_of_month if as_of_month in rm else (prev_month(as_of_month) if prev_month(as_of_month) in rm else (max(rm.keys()) if rm else None))
        cur_v = rm.get(obs_m) if obs_m else None
        prev3_m = shift_month(obs_m, -3) if obs_m else None
        prev3_v = rm.get(prev3_m) if prev3_m else None
        cur_z = zm.get(obs_m) if obs_m else None
        med, _ = stats_meta[key]
        components_out.append({
            "key": key,
            "series_id": spec["series_id"],
            "label": spec["label"],
            "role": spec["role"],
            "unit": spec["unit"],
            "weight_pct": round(spec["weight"] * 100),
            "sign": spec["sign"],
            "obs_month": obs_m,
            "value": round(cur_v, 2) if cur_v is not None else None,
            "median_hist": round(med, 2),
            "delta_3m": round(cur_v - prev3_v, 2) if (cur_v is not None and prev3_v is not None) else None,
            "z_score": round(cur_z, 2) if cur_z is not None else None,
            "contribution": round(cur_z * spec["weight"], 3) if cur_z is not None else None,
        })

    # Kontekst makro (CPI GUS, NBP stopa referencyjna, realna dynamika plac GUS)
    cpi_map = extract_monthly(series_map, "GUS_DBW_CPI_YOY")
    wages_map = extract_monthly(series_map, "GUS_DBW_WAGES_PLN")
    cpi_m = max(cpi_map.keys()) if cpi_map else None
    cpi_val = round(cpi_map[cpi_m], 2) if cpi_m else None

    real_wage_yoy = None
    wage_m = max(wages_map.keys()) if wages_map else None
    if wage_m:
        y_prev = shift_month(wage_m, -12)
        if y_prev in wages_map and wages_map[y_prev] > 0:
            nom_w_yoy = ((wages_map[wage_m] / wages_map[y_prev]) - 1.0) * 100.0
            cpi_ref = cpi_map.get(wage_m, cpi_val)
            if cpi_ref is not None:
                real_wage_yoy = round(nom_w_yoy - cpi_ref, 2)

    nbp_s = series_map.get("NBP_REF") or {}
    nbp_vals = nbp_s.get("values") or []
    nbp_rate = round(float(nbp_vals[-1]["value"]), 2) if nbp_vals else None
    nbp_date = str(nbp_vals[-1]["date"])[:10] if nbp_vals else None
    real_rate = round(nbp_rate - cpi_val, 2) if (nbp_rate is not None and cpi_val is not None) else None

    # Zachowaj kompatybilnosc ze starszymi kluczami indicator_history / current_indicators
    last12 = valid_months[-12:]
    ind_hist = []
    for ym in last12:
        ind_hist.append({
            "date": f"{ym}-01",
            "ind_prod": round(raw_maps["ind_prod_yoy"].get(ym, 0.0), 2) if ym in raw_maps["ind_prod_yoy"] else None,
            "retail_sales": round(raw_maps["retail_yoy"].get(ym, 0.0), 2) if ym in raw_maps["retail_yoy"] else None,
            "orders": round(raw_maps["orders_yoy"].get(ym, 0.0), 2) if ym in raw_maps["orders_yoy"] else None,
            "sentiment": round(raw_maps["wwuk"].get(ym, 0.0), 2) if ym in raw_maps["wwuk"] else None,
            "composite_raw": round(comp_raw_series[ym], 4),
        })

    # Najnowsza data wsrod komponentow (uwzglednia np. WWUK/BWUK z 2026-12)
    latest_obs_any = max((c["obs_month"] for c in components_out if c["obs_month"]), default=as_of_month)

    payload = {
        "status": "OK",
        "as_of_date": f"{as_of_month}-01",
        "as_of_month": as_of_month,
        "latest_sentiment_month": latest_obs_any,
        "data_source": "GUS DBW API (6 szeregów miesięcznych: przemysł, zamówienia, detal, WWUK, BWUK, bezrobocie)",
        "engine": "GUS DBW Composite · Robust Z-Score (MAD, ±3σ) + EMA(3M)",
        "n_months": len(valid_months),
        "cycle_level_z": latest_pt["level"],
        "cycle_momentum_3m": latest_pt["momentum"],
        "phase": phase_code,
        "phase_code": phase_code,
        "phase_label": pb["phase_label"],
        "phase_description": pb["phase_description"],
        "sector": "GPW_WIDE",
        "sector_alignment": pb["sector_alignment"],
        "alignment_code": pb["alignment_code"],
        "favorable_sectors": pb["favorable_sectors"],
        "neutral_sectors": pb["neutral_sectors"],
        "unfavorable_sectors": pb["unfavorable_sectors"],
        "trail_24m": trail_all[-24:],
        "components": components_out,
        "macro_context": {
            "cpi_yoy_pct": cpi_val,
            "cpi_month": cpi_m,
            "nbp_rate_pct": nbp_rate,
            "nbp_date": nbp_date,
            "real_policy_rate_pct": real_rate,
            "real_wage_yoy_pct": real_wage_yoy,
            "wages_month": wage_m,
        },
        "current_indicators": ind_hist[-1],
        "indicator_history": ind_hist,
        "methodology": "Odporna standaryzacja Robust Z-Score (mediana i 1,4826×MAD, winsoryzacja ±3σ w celu eliminacji szoków pandemicznych 2020–2021) na 6 miesięcznych szeregach GUS DBW, wygładzona EMA(3M). Momentum 3M = różnica wygładzonego poziomu względem stanu sprzed 3 miesięcy. Wyłączono GUS_DBW_PPI_YOY z powodu niezgodności skali bazowej.",
    }
    return payload


def main() -> None:
    cycle = build_gus_cycle_clock()
    CYCLE_OUT.write_text(json.dumps(cycle, ensure_ascii=False, indent=2), encoding="utf-8")

    sb = json.loads(STOCKS_BUNDLE.read_text(encoding="utf-8"))
    sb["macro_cycle"] = cycle
    STOCKS_BUNDLE.write_text(json.dumps(sb, ensure_ascii=False), encoding="utf-8")

    print(f"[OK] Zegar Cyklu GUS DBW przeliczony (n={cycle['n_months']} mies., stan na {cycle['as_of_month']})")
    print(f"     Faza: {cycle['phase_label']} | Poziom Z = {cycle['cycle_level_z']:+.3f} | Momentum 3M = {cycle['cycle_momentum_3m']:+.3f}")
    print("     Komponenty GUS DBW:")
    for c in cycle["components"]:
        print(f"       - {c['label']:<34} {str(c['value']):>6} {c['unit']:<3} (med={c['median_hist']:>5}) | Z={str(c['z_score']):>5} | waga {c['weight_pct']:>2}% | wkład={str(c['contribution']):>6} | {c['obs_month']}")
    ctx = cycle["macro_context"]
    print(f"     Kontekst: CPI GUS={ctx['cpi_yoy_pct']}% ({ctx['cpi_month']}) | NBP={ctx['nbp_rate_pct']}% | Realna stopa={ctx['real_policy_rate_pct']} p.p. | Realne płace r/r={ctx['real_wage_yoy_pct']}%")


if __name__ == "__main__":
    main()