"""Unit tests for unit normalization, Pandas messy CSV cleaning, deterministic matching, and ranking."""

import io

import pandas as pd

from app.services.ingestion.cleaner import clean_and_validate_dataframe, read_tabular_bytes
from app.services.matching.assistant import parse_part_hint
from app.services.matching.engine import run_deterministic_matching
from app.services.matching.normalizer import normalize_spec_value
from app.models.breakdown import BreakdownRequest


def test_unit_normalization():
    num, txt, unit, ok = normalize_spec_value("bore_mm", "2.5 cm")
    assert num == 25.0
    assert unit == "mm"
    assert ok is True

    kw, _, unit_kw, _ = normalize_spec_value("power_kw", "2.0 HP")
    assert kw == 1.49
    assert unit_kw == "kW"

    volt, _, unit_v, _ = normalize_spec_value("coil_voltage_v", "24VDC")
    assert volt == 24.0
    assert unit_v == "V"


def test_pandas_messy_csv_cleaning_and_quarantine():
    csv_bytes = (
        "Part Code,Part Desc,Group,Brand,MPN,State,Qty On Hand,UOM,Price,Sharing,Bore,OD,Width,Seal\n"
        "SP-100,  SKF 6205   Bearing ,Deep Groove Bearing,SKF,6205-2RS,Brand New,5 pcs,pcs,14.5,public,2.5 cm,5.2 cm,15 mm,2RS\n"
        ",Faulty Unnamed Part,Bearing,NTN,6204,New,-4,EA,10.0,public,20 mm,47 mm,14 mm,ZZ\n"
        "SP-BAD-QTY,Valve G1/4,Valve,Festo,VUVG,New,not_a_number,EA,50,public,,,,\n"
    ).encode("utf-8")

    df, ftype = read_tabular_bytes(csv_bytes, "messy.csv")
    assert ftype == "CSV"
    result = clean_and_validate_dataframe(df)

    assert result["total_rows"] == 3
    assert result["valid_rows"] == 1
    assert result["cleaned_rows"] == 1
    assert result["error_rows"] == 2

    row1 = result["preview_rows"][0]
    assert row1["status"] == "CLEANED"
    assert row1["cleaned_data"]["quantity_on_hand"] == 5
    assert row1["cleaned_data"]["category_code"] == "BEARING"
    bore_spec = next(s for s in row1["specs"] if s["spec_key"] == "bore_mm")
    assert bore_spec["spec_value_num"] == 25.0


def test_deterministic_matching_separates_tiers(db_session):
    from sqlalchemy import select
    brk = db_session.scalar(select(BreakdownRequest).where(BreakdownRequest.request_code == "BRK-2027-0101"))
    assert brk is not None

    result = run_deterministic_matching(db_session, brk.id)
    assert len(result["exact_matches"]) == 2
    assert len(result["potential_alternatives"]) == 2
    assert len(result["incompatible_summary"]) >= 1

    # Private internal item (SHK-PVT-6205-2RS) must NEVER appear in any candidate list
    all_skus = (
        [c["part_sku"] for c in result["exact_matches"]]
        + [c["part_sku"] for c in result["potential_alternatives"]]
        + [c["part_sku"] for c in result["incompatible_summary"]]
    )
    assert "SHK-PVT-6205-2RS" not in all_skus

    # Exact matches require no signoff; potential alternatives always require signoff
    assert all(not c["requires_engineering_signoff"] for c in result["exact_matches"])
    assert all(c["requires_engineering_signoff"] for c in result["potential_alternatives"])

    # Ranking: Zenith (closer & faster) should outrank Bharat Motion
    assert result["exact_matches"][0]["part_sku"] == "ZEN-BRG-6205-2RS"
    assert result["exact_matches"][0]["recovery_score"] > result["exact_matches"][1]["recovery_score"]


def test_parse_part_hint_deterministic():
    res = parse_part_hint("6205-2RS deep groove bearing")
    assert res.suggested_category == "BEARING"
    assert res.requires_human_confirmation is True
    keys = {s.spec_key: s.spec_value_raw for s in res.suggested_specs}
    assert keys["bore_mm"] == "25 mm"
    assert keys["outer_diameter_mm"] == "52 mm"
    assert keys["seal_type"] == "2RS"
