"""Optional local deterministic part-name interpreter.

Extracts structured specification suggestions from free-text descriptions.
Never certifies compatibility; every suggestion requires human engineer confirmation.
"""

import re
from typing import Optional

from app.schemas.breakdown import ParseHintResponse, RequiredSpecIn

ISO_BEARING_DIMENSIONS: dict[str, tuple[int, int, int]] = {
    "6004": (20, 42, 12),
    "6005": (25, 47, 12),
    "6204": (20, 47, 14),
    "6205": (25, 52, 15),
    "6206": (30, 62, 16),
    "6207": (35, 72, 17),
    "6305": (25, 62, 17),
    "6306": (30, 72, 19),
}


def parse_part_hint(raw_text: str) -> ParseHintResponse:
    """Parse free-text part description into candidate category & specs."""
    text = raw_text.strip()
    lower = text.lower()
    specs: list[RequiredSpecIn] = []
    suggested_cat: Optional[str] = None
    suggested_mpn: Optional[str] = None

    # Bearing detection
    brg_code_match = re.search(r"\b(6[023]\d{2})(?:[-\s]*(2RS1?|2RSH|ZZ|OPEN))?\b", text, re.IGNORECASE)
    if brg_code_match or "bearing" in lower:
        suggested_cat = "BEARING"
        if brg_code_match:
            base = brg_code_match.group(1)
            seal = brg_code_match.group(2)
            suggested_mpn = brg_code_match.group(0).upper().replace(" ", "-")
            if base in ISO_BEARING_DIMENSIONS:
                bore, od, width = ISO_BEARING_DIMENSIONS[base]
                specs.extend([
                    RequiredSpecIn(spec_key="bore_mm", spec_value_raw=f"{bore} mm", unit_canonical="mm", is_mandatory=True),
                    RequiredSpecIn(spec_key="outer_diameter_mm", spec_value_raw=f"{od} mm", unit_canonical="mm", is_mandatory=True),
                    RequiredSpecIn(spec_key="width_mm", spec_value_raw=f"{width} mm", unit_canonical="mm", is_mandatory=True),
                ])
            specs.append(RequiredSpecIn(spec_key="bearing_type", spec_value_raw="DEEP_GROOVE_BALL", is_mandatory=True))
            if seal:
                norm_seal = "2RS" if "2RS" in seal.upper() else seal.upper()
                specs.append(RequiredSpecIn(spec_key="seal_type", spec_value_raw=norm_seal, is_mandatory=True))

        dim_match = re.search(r"\b(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)\b", text)
        if dim_match and not any(s.spec_key == "bore_mm" for s in specs):
            specs.extend([
                RequiredSpecIn(spec_key="bore_mm", spec_value_raw=f"{dim_match.group(1)} mm", unit_canonical="mm", is_mandatory=True),
                RequiredSpecIn(spec_key="outer_diameter_mm", spec_value_raw=f"{dim_match.group(2)} mm", unit_canonical="mm", is_mandatory=True),
                RequiredSpecIn(spec_key="width_mm", spec_value_raw=f"{dim_match.group(3)} mm", unit_canonical="mm", is_mandatory=True),
            ])

    # VFD vs Electric Motor
    elif any(k in lower for k in ("vfd", "inverter", "frequency drive")):
        suggested_cat = "VFD_DRIVE"
        kw_m = re.search(r"(\d+(?:\.\d+)?)\s*kw\b", lower)
        v_m = re.search(r"(\d{3})\s*v", lower)
        ph_m = re.search(r"([13])\s*[-]?\s*ph", lower)
        if kw_m:
            specs.append(RequiredSpecIn(spec_key="power_kw", spec_value_raw=f"{kw_m.group(1)} kW", unit_canonical="kW", is_mandatory=True))
        if v_m:
            specs.append(RequiredSpecIn(spec_key="input_voltage_v", spec_value_raw=f"{v_m.group(1)} V", unit_canonical="V", is_mandatory=True))
        if ph_m:
            specs.append(RequiredSpecIn(spec_key="input_phase", spec_value_raw=ph_m.group(1), is_mandatory=True))

    elif "motor" in lower:
        suggested_cat = "ELECTRIC_MOTOR"
        kw_m = re.search(r"(\d+(?:\.\d+)?)\s*kw\b", lower)
        hp_m = re.search(r"(\d+(?:\.\d+)?)\s*hp\b", lower)
        v_m = re.search(r"(\d{3})\s*v", lower)
        ph_m = re.search(r"([13])\s*[-]?\s*ph", lower)
        rpm_m = re.search(r"(\d{3,4})\s*rpm\b", lower)
        mnt_m = re.search(r"\b(B35|B3|B5|B14)\b", text, re.IGNORECASE)
        if kw_m:
            specs.append(RequiredSpecIn(spec_key="power_kw", spec_value_raw=f"{kw_m.group(1)} kW", unit_canonical="kW", is_mandatory=True))
        elif hp_m:
            specs.append(RequiredSpecIn(spec_key="power_kw", spec_value_raw=f"{hp_m.group(1)} HP", unit_canonical="kW", is_mandatory=True))
        if v_m:
            specs.append(RequiredSpecIn(spec_key="voltage_v", spec_value_raw=f"{v_m.group(1)} V", unit_canonical="V", is_mandatory=True))
        if ph_m:
            specs.append(RequiredSpecIn(spec_key="phase", spec_value_raw=ph_m.group(1), is_mandatory=True))
        if rpm_m:
            specs.append(RequiredSpecIn(spec_key="rpm", spec_value_raw=f"{rpm_m.group(1)} rpm", unit_canonical="rpm", is_mandatory=True))
        if mnt_m:
            specs.append(RequiredSpecIn(spec_key="mounting_type", spec_value_raw=mnt_m.group(1).upper(), is_mandatory=True))

    elif any(k in lower for k in ("valve", "solenoid", "pneumatic")):
        suggested_cat = "PNEUMATIC_VALVE"
        way_m = re.search(r"\b([35]/[23])\b", text)
        port_m = re.search(r"\bG?(1/[248]|3/8)\b", text, re.IGNORECASE)
        coil_m = re.search(r"(\d{2,3})\s*v(?:dc|ac)?\b", lower)
        if port_m:
            specs.append(RequiredSpecIn(spec_key="port_size_inch", spec_value_raw=port_m.group(1), unit_canonical="inch", is_mandatory=True))
        if way_m:
            specs.append(RequiredSpecIn(spec_key="way_position", spec_value_raw=way_m.group(1), is_mandatory=True))
        if coil_m:
            specs.append(RequiredSpecIn(spec_key="coil_voltage_v", spec_value_raw=f"{coil_m.group(1)} V", unit_canonical="V", is_mandatory=True))

    elif any(k in lower for k in ("sensor", "proximity", "inductive")):
        suggested_cat = "PROXIMITY_SENSOR"
        thr_m = re.search(r"\b(M\d{1,2})\b", text, re.IGNORECASE)
        out_m = re.search(r"\b(PNP|NPN)\b", text, re.IGNORECASE)
        v_m = re.search(r"(\d{2})\s*v(?:dc|ac)?\b", lower)
        dist_m = re.search(r"(\d+(?:\.\d+)?)\s*mm\b", lower)
        specs.append(RequiredSpecIn(spec_key="sensing_type", spec_value_raw="INDUCTIVE", is_mandatory=True))
        if thr_m:
            specs.append(RequiredSpecIn(spec_key="thread_size", spec_value_raw=thr_m.group(1).upper(), is_mandatory=True))
        if dist_m:
            specs.append(RequiredSpecIn(spec_key="sensing_distance_mm", spec_value_raw=f"{dist_m.group(1)} mm", unit_canonical="mm", is_mandatory=True))
        if out_m:
            specs.append(RequiredSpecIn(spec_key="output_type", spec_value_raw=out_m.group(1).upper(), is_mandatory=True))
        if v_m:
            specs.append(RequiredSpecIn(spec_key="supply_voltage_v", spec_value_raw=f"{v_m.group(1)} V", unit_canonical="V", is_mandatory=True))

    elif any(k in lower for k in ("seal", "o-ring", "gasket")):
        suggested_cat = "SEAL_GASKET"
        dim_match = re.search(r"\b(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)\b", text)
        if dim_match:
            specs.extend([
                RequiredSpecIn(spec_key="inner_diameter_mm", spec_value_raw=f"{dim_match.group(1)} mm", unit_canonical="mm", is_mandatory=True),
                RequiredSpecIn(spec_key="outer_diameter_mm", spec_value_raw=f"{dim_match.group(2)} mm", unit_canonical="mm", is_mandatory=True),
                RequiredSpecIn(spec_key="thickness_mm", spec_value_raw=f"{dim_match.group(3)} mm", unit_canonical="mm", is_mandatory=True),
            ])
        mat_m = re.search(r"\b(NBR|VITON|FKM|EPDM|PTFE)\b", text, re.IGNORECASE)
        if mat_m:
            specs.append(RequiredSpecIn(spec_key="material_code", spec_value_raw=mat_m.group(1).upper(), is_mandatory=True))

    note = (
        f"Deterministic parser extracted {len(specs)} structured specs for {suggested_cat or 'unknown category'}. "
        "Verify every dimension and electrical rating before running matching."
    )
    return ParseHintResponse(
        suggested_category=suggested_cat,
        suggested_mpn=suggested_mpn,
        suggested_specs=specs,
        confidence_note=note,
        requires_human_confirmation=True,
    )
