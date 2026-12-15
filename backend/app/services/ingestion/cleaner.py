"""Pandas-powered CSV/Excel ingestion, column auto-mapping, cleaning, and validation engine."""

import io
import json
import re
from typing import Any, Optional

import pandas as pd

from app.services.matching.normalizer import normalize_spec_value
from app.services.matching.taxonomy import canonicalize_category

HEADER_ALIASES: dict[str, list[str]] = {
    "sku": ["sku", "item_code", "part_code", "internal_sku", "stock_id", "code"],
    "part_name": ["part_name", "part_desc", "description", "item_name", "part", "name", "spare_part"],
    "category_code": ["category", "category_code", "part_category", "type", "group"],
    "manufacturer": ["manufacturer", "brand", "make", "oem", "vendor"],
    "manufacturer_part_no": ["manufacturer_part_no", "mpn", "part_no", "part_number", "oem_part_no", "model_no"],
    "condition": ["condition", "state", "grade"],
    "quantity_on_hand": ["quantity_on_hand", "qty_on_hand", "qty", "quantity", "stock", "available_qty", "count"],
    "unit_of_measure": ["unit_of_measure", "uom", "unit"],
    "unit_price_estimate": ["unit_price_estimate", "unit_price", "price", "cost", "rate"],
    "visibility_tier": ["visibility_tier", "visibility", "sharing"],
    "is_critical_safety_stock": ["is_critical_safety_stock", "safety_stock", "critical"],
    "handling_lead_time_mins": ["handling_lead_time_mins", "lead_time_mins", "dispatch_mins"],
    "warehouse_zone": ["warehouse_zone", "bin", "location", "rack"],
    "specs_inline": ["specs", "specifications", "technical_specs", "tech_specs"],
}

SPEC_COLUMN_ALIASES: dict[str, str] = {
    "bore": "bore_mm",
    "bore_mm": "bore_mm",
    "inner_dia": "bore_mm",
    "od": "outer_diameter_mm",
    "outer_diameter": "outer_diameter_mm",
    "outer_diameter_mm": "outer_diameter_mm",
    "width": "width_mm",
    "width_mm": "width_mm",
    "bearing_type": "bearing_type",
    "seal": "seal_type",
    "seal_type": "seal_type",
    "power": "power_kw",
    "power_kw": "power_kw",
    "kw": "power_kw",
    "voltage": "voltage_v",
    "voltage_v": "voltage_v",
    "phase": "phase",
    "rpm": "rpm",
    "frame_size": "frame_size",
    "mounting": "mounting_type",
    "mounting_type": "mounting_type",
    "shaft_diameter_mm": "shaft_diameter_mm",
    "port_size": "port_size_inch",
    "way_position": "way_position",
    "coil_voltage": "coil_voltage_v",
    "max_pressure": "max_pressure_bar",
    "output_type": "output_type",
    "thread_size": "thread_size",
    "sensing_distance": "sensing_distance_mm",
    "supply_voltage": "supply_voltage_v",
    "ip_rating": "ip_rating",
}

CONDITION_ALIASES: dict[str, str] = {
    "new": "NEW",
    "brand new": "NEW",
    "oem new": "NEW",
    "unused": "NEW",
    "refurbished": "REFURBISHED_TESTED",
    "refurb": "REFURBISHED_TESTED",
    "tested": "REFURBISHED_TESTED",
    "refurbished_tested": "REFURBISHED_TESTED",
    "used": "USED_SERVICEABLE",
    "serviceable": "USED_SERVICEABLE",
    "used_serviceable": "USED_SERVICEABLE",
}

VISIBILITY_ALIASES: dict[str, str] = {
    "private": "PRIVATE_INTERNAL",
    "private_internal": "PRIVATE_INTERNAL",
    "internal": "PRIVATE_INTERNAL",
    "rfq": "RFQ_ONLY",
    "rfq_only": "RFQ_ONLY",
    "cluster": "CLUSTER_PARTNERS",
    "partners": "CLUSTER_PARTNERS",
    "cluster_partners": "CLUSTER_PARTNERS",
    "public": "NETWORK_PUBLIC",
    "network": "NETWORK_PUBLIC",
    "network_public": "NETWORK_PUBLIC",
}


def read_tabular_bytes(file_bytes: bytes, filename: str, max_rows: int = 5000) -> tuple[pd.DataFrame, str]:
    """Read CSV or Excel bytes into a Pandas DataFrame with strict format validation."""
    lower = filename.lower()
    if lower.endswith(".csv"):
        file_type = "CSV"
        try:
            df = pd.read_csv(io.BytesIO(file_bytes), dtype=str, keep_default_na=False)
        except UnicodeDecodeError:
            df = pd.read_csv(io.BytesIO(file_bytes), dtype=str, encoding="latin-1", keep_default_na=False)
    elif lower.endswith(".xlsx") or lower.endswith(".xls"):
        file_type = "XLSX"
        df = pd.read_excel(io.BytesIO(file_bytes), dtype=str, keep_default_na=False)
    else:
        raise ValueError("Unsupported file format. Please upload a .csv or .xlsx spreadsheet.")

    if df.empty:
        raise ValueError("Uploaded file contains no data rows.")
    if len(df) > max_rows:
        raise ValueError(f"Row limit exceeded: {len(df)} rows found (max {max_rows}).")

    # Drop completely empty rows
    df = df.dropna(how="all")
    return df, file_type


def detect_column_mapping(columns: list[str]) -> dict[str, str]:
    """Map raw spreadsheet headers to canonical inventory fields and spec keys."""
    mapping: dict[str, str] = {}
    for col in columns:
        norm_col = re.sub(r"[^a-z0-9]+", "_", str(col).strip().lower()).strip("_")
        matched = False
        for canonical_field, aliases in HEADER_ALIASES.items():
            if norm_col in aliases:
                mapping[col] = canonical_field
                matched = True
                break
        if not matched and norm_col in SPEC_COLUMN_ALIASES:
            mapping[col] = f"spec:{SPEC_COLUMN_ALIASES[norm_col]}"
    return mapping


def _clean_text(val: Any) -> str:
    return " ".join(str(val or "").replace("\xa0", " ").strip().split())


def _parse_inline_specs(raw_specs: str) -> dict[str, str]:
    """Parse semicolon/comma-separated 'key=value' pairs."""
    parsed: dict[str, str] = {}
    if not raw_specs:
        return parsed
    for token in re.split(r"[;|,]", raw_specs):
        if "=" in token or ":" in token:
            sep = "=" if "=" in token else ":"
            k, v = token.split(sep, 1)
            k_norm = re.sub(r"[^a-z0-9_]+", "_", k.strip().lower()).strip("_")
            k_canon = SPEC_COLUMN_ALIASES.get(k_norm, k_norm)
            if k_canon and _clean_text(v):
                parsed[k_canon] = _clean_text(v)
    return parsed


def clean_and_validate_dataframe(
    df: pd.DataFrame,
    column_mapping: Optional[dict[str, str]] = None,
    visibility_default: str = "CLUSTER_PARTNERS",
) -> dict[str, Any]:
    """Clean every row via Pandas/Python rules and return staged preview + row-level issues."""
    detected_cols = [str(c) for c in df.columns]
    mapping = column_mapping or detect_column_mapping(detected_cols)
    reverse_map: dict[str, str] = {}
    spec_cols: dict[str, str] = {}
    for raw_col, target in mapping.items():
        if target.startswith("spec:"):
            spec_cols[raw_col] = target.split(":", 1)[1]
        elif target not in reverse_map:
            reverse_map[target] = raw_col

    preview_rows: list[dict[str, Any]] = []
    all_issues: list[dict[str, Any]] = []
    seen_skus: set[str] = set()

    valid_count = 0
    cleaned_count = 0
    error_count = 0

    for idx, row in df.iterrows():
        row_num = int(idx) + 2  # 1-indexed + header row
        row_issues: list[dict[str, Any]] = []
        has_error = False
        was_cleaned = False

        def _get(field: str) -> str:
            col = reverse_map.get(field)
            return _clean_text(row[col]) if col and col in row else ""

        def _raw(field: str) -> str:
            col = reverse_map.get(field)
            return str(row[col]) if col and col in row else ""

        # 1. Part Name (mandatory)
        raw_part = _raw("part_name")
        part_name = _clean_text(raw_part)
        if not part_name:
            has_error = True
            row_issues.append({
                "row_number": row_num,
                "severity": "ERROR",
                "field_name": "part_name",
                "original_value": raw_part,
                "cleaned_value": None,
                "message": "Missing part_name; cannot import unnamed part.",
            })
        elif raw_part != part_name:
            was_cleaned = True
            row_issues.append({
                "row_number": row_num,
                "severity": "INFO_CLEANED",
                "field_name": "part_name",
                "original_value": raw_part,
                "cleaned_value": part_name,
                "message": "Trimmed excess whitespace/control chars.",
            })

        # 2. SKU (auto-generate warning if missing, warn on duplicate)
        raw_sku = _raw("sku")
        sku = _clean_text(raw_sku).upper()
        if not sku:
            sku = f"AUTO-ROW-{row_num}"
            was_cleaned = True
            row_issues.append({
                "row_number": row_num,
                "severity": "WARNING",
                "field_name": "sku",
                "original_value": raw_sku,
                "cleaned_value": sku,
                "message": "Missing SKU; generated fallback SKU.",
            })
        elif sku in seen_skus:
            row_issues.append({
                "row_number": row_num,
                "severity": "WARNING",
                "field_name": "sku",
                "original_value": raw_sku,
                "cleaned_value": sku,
                "message": "Duplicate SKU in file; commit will update with latest row.",
            })
        seen_skus.add(sku)

        # 3. Category canonicalization
        raw_cat = _raw("category_code")
        cat_code = canonicalize_category(raw_cat)
        if not _clean_text(raw_cat):
            cat_code = "GENERAL"
            row_issues.append({
                "row_number": row_num,
                "severity": "WARNING",
                "field_name": "category_code",
                "original_value": raw_cat,
                "cleaned_value": "GENERAL",
                "message": "Missing category; assigned GENERAL (specs may require manual mapping).",
            })
        elif _clean_text(raw_cat).upper() != cat_code:
            was_cleaned = True
            row_issues.append({
                "row_number": row_num,
                "severity": "INFO_CLEANED",
                "field_name": "category_code",
                "original_value": raw_cat,
                "cleaned_value": cat_code,
                "message": f"Canonicalized category '{raw_cat.strip()}' -> '{cat_code}'.",
            })

        # 4. Quantity parsing & negative/non-numeric rejection
        raw_qty = _raw("quantity_on_hand")
        qty_str = _clean_text(raw_qty)
        qty_val = 0
        qty_match = re.match(r"^([+-]?\d+(?:\.\d+)?)\s*([a-zA-Z]*)$", qty_str)
        if not qty_str:
            has_error = True
            row_issues.append({
                "row_number": row_num,
                "severity": "ERROR",
                "field_name": "quantity_on_hand",
                "original_value": raw_qty,
                "cleaned_value": None,
                "message": "Missing quantity_on_hand.",
            })
        elif not qty_match:
            has_error = True
            row_issues.append({
                "row_number": row_num,
                "severity": "ERROR",
                "field_name": "quantity_on_hand",
                "original_value": raw_qty,
                "cleaned_value": None,
                "message": f"Invalid non-numeric quantity '{raw_qty}'.",
            })
        else:
            parsed_num = float(qty_match.group(1))
            if parsed_num < 0:
                has_error = True
                row_issues.append({
                    "row_number": row_num,
                    "severity": "ERROR",
                    "field_name": "quantity_on_hand",
                    "original_value": raw_qty,
                    "cleaned_value": None,
                    "message": "Negative quantity is not allowed.",
                })
            else:
                qty_val = int(round(parsed_num))
                if qty_match.group(2) or str(qty_val) != qty_str:
                    was_cleaned = True
                    row_issues.append({
                        "row_number": row_num,
                        "severity": "INFO_CLEANED",
                        "field_name": "quantity_on_hand",
                        "original_value": raw_qty,
                        "cleaned_value": str(qty_val),
                        "message": f"Normalized quantity '{raw_qty}' -> {qty_val}.",
                    })

        # 5. Condition, Visibility, Price, UOM
        raw_cond = _get("condition").lower()
        condition = CONDITION_ALIASES.get(raw_cond, "NEW")
        if raw_cond and condition != _get("condition").upper():
            was_cleaned = True
            row_issues.append({
                "row_number": row_num,
                "severity": "INFO_CLEANED",
                "field_name": "condition",
                "original_value": _raw("condition"),
                "cleaned_value": condition,
                "message": f"Normalized condition -> {condition}.",
            })

        raw_vis = _get("visibility_tier").lower()
        visibility = VISIBILITY_ALIASES.get(raw_vis, visibility_default)

        raw_uom = _get("unit_of_measure").lower()
        uom = "EA" if raw_uom in ("", "pc", "pcs", "nos", "no", "unit", "units", "ea") else raw_uom.upper()
        if raw_uom and uom != _get("unit_of_measure"):
            was_cleaned = True
            row_issues.append({
                "row_number": row_num,
                "severity": "INFO_CLEANED",
                "field_name": "unit_of_measure",
                "original_value": _raw("unit_of_measure"),
                "cleaned_value": uom,
                "message": f"Normalized UOM '{raw_uom}' -> '{uom}'.",
            })

        price_val: Optional[float] = None
        raw_price = _get("unit_price_estimate")
        if raw_price:
            p_clean = re.sub(r"[^0-9.]", "", raw_price)
            if p_clean:
                price_val = round(float(p_clean), 2)

        safety_raw = _get("is_critical_safety_stock").lower()
        is_safety = safety_raw in ("true", "yes", "1", "y", "critical")

        lead_raw = _get("handling_lead_time_mins")
        lead_mins = 30
        if lead_raw and re.search(r"\d+", lead_raw):
            lead_mins = max(5, int(re.search(r"\d+", lead_raw).group(0)))

        # 6. Technical Specs from dedicated columns + inline spec string
        specs_dict: dict[str, str] = {}
        for raw_col, s_key in spec_cols.items():
            val = _clean_text(row[raw_col]) if raw_col in row else ""
            if val:
                specs_dict[s_key] = val
        inline_raw = _get("specs_inline")
        if inline_raw:
            specs_dict.update(_parse_inline_specs(inline_raw))

        normalized_specs: list[dict[str, Any]] = []
        for s_key, s_val in specs_dict.items():
            nv, tv, cu, norm_ok = normalize_spec_value(s_key, s_val)
            canon_disp = f"{nv} {cu}".strip() if nv is not None and cu else (str(nv) if nv is not None else (tv or s_val))
            if canon_disp.lower() != s_val.lower():
                was_cleaned = True
                row_issues.append({
                    "row_number": row_num,
                    "severity": "INFO_CLEANED",
                    "field_name": f"spec:{s_key}",
                    "original_value": s_val,
                    "cleaned_value": canon_disp,
                    "message": f"Unit-normalized {s_key}: '{s_val}' -> '{canon_disp}'.",
                })
            normalized_specs.append({
                "spec_key": s_key,
                "spec_value_raw": s_val,
                "spec_value_num": nv,
                "spec_value_text": tv,
                "unit_canonical": cu,
                "is_normalized": norm_ok,
            })

        if has_error:
            row_status = "ERROR"
            error_count += 1
        elif was_cleaned:
            row_status = "CLEANED"
            cleaned_count += 1
            valid_count += 1
        else:
            row_status = "VALID"
            valid_count += 1

        cleaned_data = {
            "sku": sku,
            "part_name": part_name,
            "category_code": cat_code,
            "manufacturer": _get("manufacturer") or None,
            "manufacturer_part_no": _get("manufacturer_part_no") or None,
            "condition": condition,
            "quantity_on_hand": qty_val,
            "unit_of_measure": uom,
            "unit_price_estimate": price_val,
            "visibility_tier": visibility,
            "is_critical_safety_stock": is_safety,
            "handling_lead_time_mins": lead_mins,
            "warehouse_zone": _get("warehouse_zone") or None,
        }

        preview_rows.append({
            "row_number": row_num,
            "status": row_status,
            "cleaned_data": cleaned_data,
            "specs": normalized_specs,
            "issues": row_issues,
        })
        all_issues.extend(row_issues)

    return {
        "detected_columns": detected_cols,
        "column_mapping": mapping,
        "total_rows": len(preview_rows),
        "valid_rows": valid_count,
        "cleaned_rows": cleaned_count,
        "error_rows": error_count,
        "preview_rows": preview_rows,
        "issues": all_issues,
    }
