"""Deterministic specification value and unit normalization utilities."""

import re
from typing import Optional

from app.services.matching.taxonomy import CATEGORY_SCHEMAS

_NUM_UNIT_RE = re.compile(
    r"^\s*([+-]?\d+(?:[.,]\d+)?)\s*([a-zA-Z°/%\"']+)?\s*(?:vdc|vac|dc|ac|ph)?\s*$",
    re.IGNORECASE,
)


def _canonical_unit_for_key(spec_key: str) -> Optional[str]:
    for schema in CATEGORY_SCHEMAS.values():
        for spec in schema["required_specs"] + schema["optional_specs"]:
            if spec["key"] == spec_key:
                return spec.get("unit")
    return None


def _spec_type_for_key(spec_key: str) -> str:
    for schema in CATEGORY_SCHEMAS.values():
        for spec in schema["required_specs"] + schema["optional_specs"]:
            if spec["key"] == spec_key:
                return spec.get("type", "text")
    return "text"


def normalize_spec_value(
    spec_key: str,
    raw_value: str | float | int,
    declared_unit: Optional[str] = None,
) -> tuple[Optional[float], Optional[str], Optional[str], bool]:
    """
    Normalize a raw specification value into canonical numeric/text representation.

    Returns: (spec_value_num, spec_value_text, unit_canonical, is_normalized)
    """
    raw_str = str(raw_value).strip()
    expected_unit = declared_unit or _canonical_unit_for_key(spec_key)
    spec_type = _spec_type_for_key(spec_key)

    # Special handling for port sizes like 1/4", 1/4 inch, G1/4
    if spec_key == "port_size_inch":
        cleaned_port = raw_str.upper().replace("INCH", "").replace('"', "").replace("BSP", "").strip()
        return None, cleaned_port, "inch", True

    if spec_type == "text":
        normalized_text = " ".join(raw_str.upper().split())
        return None, normalized_text, expected_unit, True

    # Numeric specs
    match = _NUM_UNIT_RE.match(raw_str)
    if not match:
        # Handle cases like "24VDC", "3-Ph", "1.5 HP"
        hp_match = re.search(r"(\d+(?:\.\d+)?)\s*hp\b", raw_str, re.IGNORECASE)
        if hp_match and spec_key == "power_kw":
            kw = round(float(hp_match.group(1)) * 0.7457, 2)
            return kw, None, "kW", True
        v_match = re.search(r"(\d+(?:\.\d+)?)\s*v(?:dc|ac)?\b", raw_str, re.IGNORECASE)
        if v_match:
            return float(v_match.group(1)), None, "V", True
        ph_match = re.search(r"(\d)\s*[-]?\s*ph(?:ase)?\b", raw_str, re.IGNORECASE)
        if ph_match:
            return float(ph_match.group(1)), None, None, True
        plain_num = re.search(r"([+-]?\d+(?:\.\d+)?)", raw_str)
        if plain_num:
            return float(plain_num.group(1)), None, expected_unit, False
        return None, raw_str.upper(), expected_unit, False

    num_val = float(match.group(1).replace(",", "."))
    unit_token = (match.group(2) or declared_unit or expected_unit or "").strip().lower()

    # Length conversions -> mm
    if expected_unit == "mm":
        if unit_token in ("cm",):
            return round(num_val * 10.0, 4), None, "mm", True
        if unit_token in ("m",):
            return round(num_val * 1000.0, 4), None, "mm", True
        if unit_token in ("in", "inch", "inches", '"'):
            return round(num_val * 25.4, 4), None, "mm", True
        return round(num_val, 4), None, "mm", True

    # Power conversions -> kW
    if expected_unit == "kW":
        if unit_token == "hp":
            return round(num_val * 0.7457, 2), None, "kW", True
        if unit_token == "w":
            return round(num_val / 1000.0, 3), None, "kW", True
        return round(num_val, 3), None, "kW", True

    # Pressure conversions -> bar
    if expected_unit == "bar":
        if unit_token == "psi":
            return round(num_val * 0.0689476, 2), None, "bar", True
        if unit_token == "mpa":
            return round(num_val * 10.0, 2), None, "bar", True
        return round(num_val, 2), None, "bar", True

    # Temperature conversions -> C
    if expected_unit == "C":
        if unit_token in ("f", "°f"):
            return round((num_val - 32.0) * 5.0 / 9.0, 1), None, "C", True
        return round(num_val, 1), None, "C", True

    return round(num_val, 4), None, expected_unit, True


def compute_spec_completeness(category_code: str, spec_keys: set[str]) -> float:
    """Compute percentage of required category specifications present on an item."""
    schema = CATEGORY_SCHEMAS.get(category_code)
    if not schema:
        return 100.0 if spec_keys else 0.0
    required = {s["key"] for s in schema["required_specs"]}
    if not required:
        return 100.0
    matched = len(required.intersection(spec_keys))
    return round((matched / len(required)) * 100.0, 1)
