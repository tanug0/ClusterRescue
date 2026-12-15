"""Canonical industrial part taxonomy, required/optional specs, and deterministic tolerance rules."""

from typing import Any

CATEGORY_SCHEMAS: dict[str, dict[str, Any]] = {
    "BEARING": {
        "display_name": "Industrial Bearings",
        "required_specs": [
            {"key": "bore_mm", "label": "Bore Diameter", "unit": "mm", "type": "number", "rule": "exact_fit"},
            {"key": "outer_diameter_mm", "label": "Outer Diameter", "unit": "mm", "type": "number", "rule": "exact_fit"},
            {"key": "width_mm", "label": "Width", "unit": "mm", "type": "number", "rule": "exact_fit"},
            {"key": "bearing_type", "label": "Bearing Type", "unit": None, "type": "text", "rule": "interface"},
            {"key": "seal_type", "label": "Seal / Shield Type", "unit": None, "type": "text", "rule": "substitutable"},
        ],
        "optional_specs": [
            {"key": "dynamic_load_kn", "label": "Dynamic Load Rating", "unit": "kN", "type": "number", "rule": "min_upgrade"},
            {"key": "max_rpm", "label": "Limiting Speed", "unit": "rpm", "type": "number", "rule": "min_upgrade"},
        ],
        "tolerance_rules": {
            "exact_epsilon_mm": 0.05,
            "substitutable_pairs": {
                "seal_type": [
                    ("2RS", "2RSH", "rubber double contact seal variant — verify grease/speed rating"),
                    ("2RS", "ZZ", "rubber seal vs metal shield — verify washdown/dust ingress protection"),
                    ("ZZ", "2RS", "rubber seal replaces metal shield — verify max RPM thermal limit"),
                    ("OPEN", "ZZ", "shielded bearing replaces open — check oil-bath lubrication flow"),
                ]
            },
        },
    },
    "ELECTRIC_MOTOR": {
        "display_name": "AC Induction & Servo Motors",
        "required_specs": [
            {"key": "power_kw", "label": "Rated Power", "unit": "kW", "type": "number", "rule": "min_upgrade"},
            {"key": "voltage_v", "label": "Rated Voltage", "unit": "V", "type": "number", "rule": "exact_fit"},
            {"key": "phase", "label": "Phase", "unit": None, "type": "number", "rule": "exact_fit"},
            {"key": "rpm", "label": "Rated Speed", "unit": "rpm", "type": "number", "rule": "tolerance_5pct"},
            {"key": "frame_size", "label": "IEC / NEMA Frame", "unit": None, "type": "text", "rule": "interface"},
            {"key": "mounting_type", "label": "Mounting (B3/B5/B14)", "unit": None, "type": "text", "rule": "interface"},
            {"key": "shaft_diameter_mm", "label": "Shaft Diameter", "unit": "mm", "type": "number", "rule": "exact_fit"},
        ],
        "optional_specs": [
            {"key": "frequency_hz", "label": "Frequency", "unit": "Hz", "type": "number", "rule": "exact_fit"},
            {"key": "ip_rating", "label": "Ingress Protection", "unit": None, "type": "text", "rule": "ip_upgrade"},
        ],
        "tolerance_rules": {
            "rpm_tolerance_pct": 0.05,
            "substitutable_pairs": {
                "mounting_type": [
                    ("B3", "B35", "B35 foot+flange motor fits B3 foot base; confirm flange clearance"),
                    ("B5", "B35", "B35 foot+flange motor fits B5 flange; confirm foot clearance"),
                ]
            },
        },
    },
    "VFD_DRIVE": {
        "display_name": "Variable Frequency Drives (VFDs)",
        "required_specs": [
            {"key": "power_kw", "label": "Motor Rating", "unit": "kW", "type": "number", "rule": "min_upgrade"},
            {"key": "input_voltage_v", "label": "Input Voltage", "unit": "V", "type": "number", "rule": "exact_fit"},
            {"key": "input_phase", "label": "Input Phase", "unit": None, "type": "number", "rule": "exact_fit"},
            {"key": "output_current_a", "label": "Output Current", "unit": "A", "type": "number", "rule": "min_upgrade"},
        ],
        "optional_specs": [
            {"key": "control_mode", "label": "Control Mode", "unit": None, "type": "text", "rule": "substitutable"},
            {"key": "ip_rating", "label": "Enclosure IP", "unit": None, "type": "text", "rule": "ip_upgrade"},
        ],
        "tolerance_rules": {
            "substitutable_pairs": {
                "control_mode": [
                    ("V/F", "SENSORLESS_VECTOR", "Vector drive supports V/F mode — verify parameter commissioning"),
                    ("SCALAR", "VECTOR", "Vector drive supports scalar mode — verify commissioning profile"),
                ]
            }
        },
    },
    "PNEUMATIC_VALVE": {
        "display_name": "Pneumatic Solenoid Valves",
        "required_specs": [
            {"key": "port_size_inch", "label": "Port Size", "unit": "inch", "type": "text", "rule": "interface"},
            {"key": "way_position", "label": "Way / Position", "unit": None, "type": "text", "rule": "interface"},
            {"key": "coil_voltage_v", "label": "Coil Voltage", "unit": "V", "type": "number", "rule": "exact_fit"},
            {"key": "max_pressure_bar", "label": "Max Pressure", "unit": "bar", "type": "number", "rule": "min_upgrade"},
        ],
        "optional_specs": [
            {"key": "actuation_type", "label": "Actuation Type", "unit": None, "type": "text", "rule": "substitutable"},
            {"key": "normal_state", "label": "Normal State", "unit": None, "type": "text", "rule": "interface"},
        ],
        "tolerance_rules": {"substitutable_pairs": {}},
    },
    "PROXIMITY_SENSOR": {
        "display_name": "Industrial Proximity & Photo Sensors",
        "required_specs": [
            {"key": "sensing_type", "label": "Sensing Technology", "unit": None, "type": "text", "rule": "interface"},
            {"key": "thread_size", "label": "Barrel / Thread Size", "unit": None, "type": "text", "rule": "interface"},
            {"key": "sensing_distance_mm", "label": "Sensing Range", "unit": "mm", "type": "number", "rule": "min_upgrade"},
            {"key": "output_type", "label": "Output Logic (PNP/NPN)", "unit": None, "type": "text", "rule": "interface"},
            {"key": "supply_voltage_v", "label": "Supply Voltage", "unit": "V", "type": "number", "type": "exact_fit"},
        ],
        "optional_specs": [
            {"key": "pin_count", "label": "Connector Pins", "unit": None, "type": "number", "rule": "exact_fit"},
            {"key": "ip_rating", "label": "IP Rating", "unit": None, "type": "text", "rule": "ip_upgrade"},
        ],
        "tolerance_rules": {"substitutable_pairs": {}},
    },
    "BELT_PULLEY": {
        "display_name": "Timing Belts & V-Belts",
        "required_specs": [
            {"key": "profile_code", "label": "Belt Profile", "unit": None, "type": "text", "rule": "interface"},
            {"key": "pitch_length_mm", "label": "Pitch Length", "unit": "mm", "type": "number", "rule": "exact_fit"},
            {"key": "top_width_mm", "label": "Belt Width", "unit": "mm", "type": "number", "rule": "exact_fit"},
        ],
        "optional_specs": [
            {"key": "rib_count", "label": "Rib / Tooth Count", "unit": None, "type": "number", "rule": "exact_fit"},
        ],
        "tolerance_rules": {"exact_epsilon_mm": 1.0, "substitutable_pairs": {}},
    },
    "SEAL_GASKET": {
        "display_name": "Oil Seals, O-Rings & Mechanical Seals",
        "required_specs": [
            {"key": "inner_diameter_mm", "label": "Inner Diameter", "unit": "mm", "type": "number", "rule": "exact_fit"},
            {"key": "outer_diameter_mm", "label": "Outer Diameter", "unit": "mm", "type": "number", "rule": "exact_fit"},
            {"key": "thickness_mm", "label": "Thickness / Height", "unit": "mm", "type": "number", "rule": "exact_fit"},
            {"key": "material_code", "label": "Elastomer Material", "unit": None, "type": "text", "rule": "substitutable"},
        ],
        "optional_specs": [
            {"key": "temp_max_c", "label": "Max Operating Temp", "unit": "C", "type": "number", "rule": "min_upgrade"},
        ],
        "tolerance_rules": {
            "exact_epsilon_mm": 0.1,
            "substitutable_pairs": {
                "material_code": [
                    ("NBR", "VITON", "Viton (FKM) upgrades chemical & thermal resistance over NBR"),
                    ("NBR", "FKM", "FKM upgrades chemical & thermal resistance over NBR"),
                ]
            },
        },
    },
}

CATEGORY_ALIASES: dict[str, str] = {
    "bearing": "BEARING",
    "bearings": "BEARING",
    "ball bearing": "BEARING",
    "deep groove bearing": "BEARING",
    "roller bearing": "BEARING",
    "electric motor": "ELECTRIC_MOTOR",
    "motor": "ELECTRIC_MOTOR",
    "ac motor": "ELECTRIC_MOTOR",
    "induction motor": "ELECTRIC_MOTOR",
    "vfd": "VFD_DRIVE",
    "vfd drive": "VFD_DRIVE",
    "inverter": "VFD_DRIVE",
    "frequency drive": "VFD_DRIVE",
    "pneumatic valve": "PNEUMATIC_VALVE",
    "solenoid valve": "PNEUMATIC_VALVE",
    "valve": "PNEUMATIC_VALVE",
    "proximity sensor": "PROXIMITY_SENSOR",
    "inductive sensor": "PROXIMITY_SENSOR",
    "sensor": "PROXIMITY_SENSOR",
    "belt": "BELT_PULLEY",
    "timing belt": "BELT_PULLEY",
    "v-belt": "BELT_PULLEY",
    "belt pulley": "BELT_PULLEY",
    "seal": "SEAL_GASKET",
    "oil seal": "SEAL_GASKET",
    "o-ring": "SEAL_GASKET",
    "gasket": "SEAL_GASKET",
}


def canonicalize_category(raw_category: str) -> str:
    """Map messy category strings into canonical ClusterRescue category codes."""
    cleaned = " ".join(str(raw_category or "").strip().lower().split())
    if cleaned.upper() in CATEGORY_SCHEMAS:
        return cleaned.upper()
    if cleaned in CATEGORY_ALIASES:
        return CATEGORY_ALIASES[cleaned]
    for alias, canonical in CATEGORY_ALIASES.items():
        if alias in cleaned:
            return canonical
    return cleaned.upper().replace(" ", "_") if cleaned else "GENERAL"
