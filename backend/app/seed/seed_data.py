"""Deterministic simulated industrial cluster seeder.

All seeded factory and inventory records are explicitly marked with `is_simulated=True`
so users and admins can clearly distinguish simulated benchmark records from real factories.
"""

import json
from app.config import get_settings
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.admin import AuditLog, CategorySpecSchema
from app.models.breakdown import BreakdownRequest, BreakdownRequiredSpec, MatchReport
from app.models.factory import Factory, User
from app.models.inventory import InventoryItem, InventorySpec
from app.models.sourcing import (
    EngineeringSignoff,
    SourcingEvent,
    SourcingRequest,
    SupplierConfirmation,
    SupplierQuotation,
)
from app.services.auth_service import hash_password
from app.services.matching.normalizer import compute_spec_completeness, normalize_spec_value
from app.services.matching.taxonomy import CATEGORY_SCHEMAS

SIMULATED_DEMO_PASSWORD = "RescueDemo2027!"


def _add_inventory_item(
    db: Session,
    *,
    factory: Factory,
    sku: str,
    part_name: str,
    category_code: str,
    manufacturer: str,
    mpn: str,
    condition: str,
    qty: int,
    unit: str,
    price: float,
    visibility: str,
    safety_stock: bool,
    lead_mins: int,
    zone: str,
    notes: str,
    specs: dict[str, str],
) -> InventoryItem:
    item = InventoryItem(
        factory_id=factory.id,
        sku=sku,
        part_name=part_name,
        category_code=category_code,
        manufacturer=manufacturer,
        manufacturer_part_no=mpn,
        condition=condition,
        quantity_on_hand=qty,
        quantity_reserved=0,
        unit_of_measure=unit,
        unit_price_estimate=price,
        currency=factory.currency,
        visibility_tier=visibility,
        is_critical_safety_stock=safety_stock,
        handling_lead_time_mins=lead_mins,
        warehouse_zone=zone,
        internal_notes=notes,
        is_simulated=True,
    )
    db.add(item)
    db.flush()

    spec_keys: set[str] = set()
    for key, raw_val in specs.items():
        num_v, txt_v, canon_unit, norm_ok = normalize_spec_value(key, raw_val)
        db.add(
            InventorySpec(
                item_id=item.id,
                spec_key=key,
                spec_value_raw=str(raw_val),
                spec_value_num=num_v,
                spec_value_text=txt_v,
                unit_canonical=canon_unit,
                is_normalized=norm_ok,
            )
        )
        spec_keys.add(key)

    item.spec_completeness_pct = compute_spec_completeness(category_code, spec_keys)
    return item


def seed_database(db: Session, force: bool = False) -> dict[str, int]:
    """Populate category schemas and simulated cluster records if empty (or forced)."""
    # Always ensure category schemas exist
    for code, schema in CATEGORY_SCHEMAS.items():
        existing_schema = db.scalar(select(CategorySpecSchema).where(CategorySpecSchema.category_code == code))
        if not existing_schema:
            db.add(
                CategorySpecSchema(
                    category_code=code,
                    display_name=schema["display_name"],
                    required_specs_json=json.dumps(schema["required_specs"]),
                    optional_specs_json=json.dumps(schema["optional_specs"]),
                    tolerance_rules_json=json.dumps(schema["tolerance_rules"]),
                )
            )
    db.flush()

    existing_factory = db.scalar(select(Factory).limit(1))
    if existing_factory and not force:
        db.commit()
        return {"seeded": 0}

    if force:
        # Clear simulated records only when explicitly requested by admin
        for br in db.scalars(select(BreakdownRequest)).all():
            db.delete(br)
        for f in db.scalars(select(Factory).where(Factory.is_simulated.is_(True))).all():
            db.delete(f)
        db.flush()

    now = datetime.now(timezone.utc)

    factories_data = [
        {
            "key": "apex",
            "name": "Apex Precision Components [SIM]",
            "registration_code": "SIM-MSME-101",
            "industry_sector": "CNC Machining & Automotive Tier-2",
            "city": "Bhosari MIDC",
            "state": "Maharashtra",
            "address": "Plot J-42, MIDC Bhosari Industrial Estate",
            "latitude": 18.6298,
            "longitude": 73.8415,
            "operating_hours": "24x7 (3 Shifts)",
            "emergency_dispatch_available": True,
            "default_downtime_cost_per_hr": 1450.0,
            "contact_name": "Rajesh Kulkarni",
            "contact_phone": "+91-20-5550-0101",
            "contact_email": "ops@apex-sim.example",
        },
        {
            "key": "zenith",
            "name": "Zenith Auto Ancillaries [SIM]",
            "registration_code": "SIM-MSME-102",
            "industry_sector": "Precision Turned Parts & Bearings",
            "city": "Chikhali Industrial Belt",
            "state": "Maharashtra",
            "address": "Sector 7, Plot 18, Chikhali",
            "latitude": 18.6725,
            "longitude": 73.8120,
            "operating_hours": "07:00-23:00 Mon-Sat",
            "emergency_dispatch_available": True,
            "default_downtime_cost_per_hr": 980.0,
            "contact_name": "Meera Deshmukh",
            "contact_phone": "+91-20-5550-0102",
            "contact_email": "stores@zenith-sim.example",
        },
        {
            "key": "bharat",
            "name": "Bharat Motion & Drives [SIM]",
            "registration_code": "SIM-SUP-103",
            "industry_sector": "Industrial Motors, Drives & Transmission",
            "city": "Pimpri Industrial Area",
            "state": "Maharashtra",
            "address": "D-II Block, Plot 112, Pimpri",
            "latitude": 18.6185,
            "longitude": 73.7980,
            "operating_hours": "08:00-21:00 Mon-Sat",
            "emergency_dispatch_available": True,
            "default_downtime_cost_per_hr": 650.0,
            "contact_name": "Vikram Joshi",
            "contact_phone": "+91-20-5550-0103",
            "contact_email": "dispatch@bharat-sim.example",
        },
        {
            "key": "kaveri",
            "name": "Kaveri Hydraulics & Pneumatics [SIM]",
            "registration_code": "SIM-SUP-104",
            "industry_sector": "Fluid Power, Valves & Seals",
            "city": "Chakan Phase II",
            "state": "Maharashtra",
            "address": "Plot B-19, Chakan Industrial Area Phase II",
            "latitude": 18.7580,
            "longitude": 73.8290,
            "operating_hours": "08:00-20:00 Mon-Sat",
            "emergency_dispatch_available": True,
            "default_downtime_cost_per_hr": 720.0,
            "contact_name": "Ananya Nair",
            "contact_phone": "+91-20-5550-0104",
            "contact_email": "spares@kaveri-sim.example",
        },
        {
            "key": "metro",
            "name": "Metro Automation Systems [SIM]",
            "registration_code": "SIM-SUP-105",
            "industry_sector": "PLC Controls, Sensors & VFDs",
            "city": "Talegaon MIDC",
            "state": "Maharashtra",
            "address": "Plot C-8, Talegaon Floriculture & Engg Park",
            "latitude": 18.7370,
            "longitude": 73.6810,
            "operating_hours": "09:00-19:00 Mon-Sat",
            "emergency_dispatch_available": False,
            "default_downtime_cost_per_hr": 800.0,
            "contact_name": "Siddharth Rao",
            "contact_phone": "+91-20-5550-0105",
            "contact_email": "controls@metro-sim.example",
        },
        {
            "key": "shakti",
            "name": "Shakti Steel Fasteners [SIM]",
            "registration_code": "SIM-MSME-106",
            "industry_sector": "Cold Forging & Fasteners",
            "city": "Mosha Industrial Zone",
            "state": "Maharashtra",
            "address": "Gate 412, Moshi-Alandi Road",
            "latitude": 18.6785,
            "longitude": 73.8540,
            "operating_hours": "08:00-20:00 Mon-Sat",
            "emergency_dispatch_available": False,
            "default_downtime_cost_per_hr": 900.0,
            "contact_name": "Prakash Patil",
            "contact_phone": "+91-20-5550-0106",
            "contact_email": "maint@shakti-sim.example",
        },
        {
            "key": "vanguard",
            "name": "Vanguard Packaging Plant [SIM]",
            "registration_code": "SIM-MSME-107",
            "industry_sector": "Automated Carton & Film Packaging",
            "city": "Ranjangaon MIDC",
            "state": "Maharashtra",
            "address": "Plot E-54, Ranjangaon Industrial Area",
            "latitude": 18.7540,
            "longitude": 74.2410,
            "operating_hours": "24x7 (3 Shifts)",
            "emergency_dispatch_available": True,
            "default_downtime_cost_per_hr": 1600.0,
            "contact_name": "Neha Verma",
            "contact_phone": "+91-20-5550-0107",
            "contact_email": "reliability@vanguard-sim.example",
        },
    ]

    factories: dict[str, Factory] = {}
    for fdata in factories_data:
        key = fdata.pop("key")
        f = Factory(
            **fdata,
            currency="USD",
            verification_status="SIMULATED_DEMO",
            selected_plan="GROWTH",
            is_simulated=True,
        )
        db.add(f)
        db.flush()
        factories[key] = f

    is_production = get_settings().environment.lower() == "production"
    pw_hash = hash_password(SIMULATED_DEMO_PASSWORD)
    users_spec = [
        ("operator@apex.sim", "Arjun Mehta", "FACTORY_OPERATOR", factories["apex"].id),
        ("engineer@apex.sim", "Kavita Sharma", "MAINTENANCE_ENGINEER", factories["apex"].id),
        ("supplier@zenith.sim", "Meera Deshmukh", "SUPPLIER_MANAGER", factories["zenith"].id),
        ("supplier@bharat.sim", "Vikram Joshi", "SUPPLIER_MANAGER", factories["bharat"].id),
        ("supplier@kaveri.sim", "Ananya Nair", "SUPPLIER_MANAGER", factories["kaveri"].id),
        ("supplier@metro.sim", "Siddharth Rao", "SUPPLIER_MANAGER", factories["metro"].id),
        ("admin@clusterrescue.sim", "Platform Operations Admin", "PLATFORM_ADMIN", None),
    ]
    users_by_email: dict[str, User] = {}
    for email, name, role, fid in users_spec:
        u = User(
    factory_id=fid,
    full_name=name,
    email=email,
    password_hash=pw_hash,
    role=role,
    is_active=not (is_production and role == "PLATFORM_ADMIN"),
)
        db.add(u)
        db.flush()
        users_by_email[email] = u

    # Seed rich inventory across all 7 categories and visibility/match edge cases
    items_created: list[InventoryItem] = []

    # 1. EXACT MATCH for BRK-2027-0101 (6205-2RS bearing) at Zenith (very close!)
    items_created.append(_add_inventory_item(
        db, factory=factories["zenith"], sku="ZEN-BRG-6205-2RS",
        part_name="SKF Deep Groove Ball Bearing 6205-2RS1", category_code="BEARING",
        manufacturer="SKF", mpn="6205-2RS1", condition="NEW", qty=6, unit="EA",
        price=14.50, visibility="NETWORK_PUBLIC", safety_stock=False, lead_mins=15,
        zone="Rack B2-04 (Private Bin)", notes="Surplus OEM batch from Q3 lathe overhaul",
        specs={
            "bore_mm": "25 mm", "outer_diameter_mm": "52 mm", "width_mm": "15 mm",
            "bearing_type": "DEEP_GROOVE_BALL", "seal_type": "2RS",
            "dynamic_load_kn": "14.8 kN", "max_rpm": "7500 rpm",
        },
    ))

    # 2. EXACT MATCH at Bharat Motion (further & slightly higher handling time)
    items_created.append(_add_inventory_item(
        db, factory=factories["bharat"], sku="BMD-BRG-6205-2RS",
        part_name="FAG 6205-2RSR Deep Groove Ball Bearing", category_code="BEARING",
        manufacturer="FAG", mpn="6205-2RSR", condition="NEW", qty=12, unit="EA",
        price=13.90, visibility="NETWORK_PUBLIC", safety_stock=False, lead_mins=25,
        zone="Aisle 4-Shelf C", notes="Ready for counter pickup",
        specs={
            "bore_mm": "25", "outer_diameter_mm": "52", "width_mm": "15",
            "bearing_type": "DEEP_GROOVE_BALL", "seal_type": "2RS",
            "dynamic_load_kn": "14.0", "max_rpm": "7200",
        },
    ))

    # 3. POTENTIAL ALTERNATIVE (ZZ metal shield instead of 2RS rubber seal)
    items_created.append(_add_inventory_item(
        db, factory=factories["shakti"], sku="SHK-BRG-6205-ZZ",
        part_name="NTN Deep Groove Ball Bearing 6205-ZZ (Metal Shield)", category_code="BEARING",
        manufacturer="NTN", mpn="6205ZZ", condition="NEW", qty=8, unit="EA",
        price=11.80, visibility="CLUSTER_PARTNERS", safety_stock=False, lead_mins=30,
        zone="Store Room 1", notes="Dry machining spares",
        specs={
            "bore_mm": "25 mm", "outer_diameter_mm": "52 mm", "width_mm": "15 mm",
            "bearing_type": "DEEP_GROOVE_BALL", "seal_type": "ZZ",
            "dynamic_load_kn": "14.0", "max_rpm": "11000",
        },
    ))

    # 4. POTENTIAL ALTERNATIVE (Missing seal_type & max_rpm -> forces engineering signoff!)
    items_created.append(_add_inventory_item(
        db, factory=factories["vanguard"], sku="VNG-BRG-6205-UNV",
        part_name="NSK 6205 Series Ball Bearing (Unverified Seal Spec)", category_code="BEARING",
        manufacturer="NSK", mpn="6205", condition="NEW", qty=3, unit="EA",
        price=12.20, visibility="CLUSTER_PARTNERS", safety_stock=True, lead_mins=20,
        zone="Emergency Cage", notes="Critical conveyor safety stock",
        specs={
            "bore_mm": "25 mm", "outer_diameter_mm": "52 mm", "width_mm": "15 mm",
            "bearing_type": "DEEP_GROOVE_BALL",
        },
    ))

    # 5. INCOMPATIBLE BEARING (6206 -> 30mm bore)
    items_created.append(_add_inventory_item(
        db, factory=factories["zenith"], sku="ZEN-BRG-6206-2RS",
        part_name="SKF 6206-2RS1 Ball Bearing (30mm Bore)", category_code="BEARING",
        manufacturer="SKF", mpn="6206-2RS1", condition="NEW", qty=5, unit="EA",
        price=18.00, visibility="NETWORK_PUBLIC", safety_stock=False, lead_mins=15,
        zone="Rack B2-08", notes="Spindle size 6206",
        specs={
            "bore_mm": "30 mm", "outer_diameter_mm": "62 mm", "width_mm": "16 mm",
            "bearing_type": "DEEP_GROOVE_BALL", "seal_type": "2RS",
        },
    ))

    # 6. PRIVATE_INTERNAL item (must NEVER appear in external search)
    items_created.append(_add_inventory_item(
        db, factory=factories["shakti"], sku="SHK-PVT-6205-2RS",
        part_name="SKF 6205-2RS1 Reserved Internal Line Spares", category_code="BEARING",
        manufacturer="SKF", mpn="6205-2RS1", condition="NEW", qty=10, unit="EA",
        price=14.00, visibility="PRIVATE_INTERNAL", safety_stock=True, lead_mins=10,
        zone="Locked Vault A", notes="Confidential internal buffer - do not share externally",
        specs={
            "bore_mm": "25 mm", "outer_diameter_mm": "52 mm", "width_mm": "15 mm",
            "bearing_type": "DEEP_GROOVE_BALL", "seal_type": "2RS",
        },
    ))

    # Electric Motors (Bharat & Zenith & Metro)
    items_created.append(_add_inventory_item(
        db, factory=factories["bharat"], sku="BMD-MTR-55KW-B3",
        part_name="Siemens 1LE1 5.5 kW 415V 3-Ph 1450 RPM IE3 Foot Motor", category_code="ELECTRIC_MOTOR",
        manufacturer="Siemens", mpn="1LE1003-1CB23-4AA4", condition="NEW", qty=2, unit="EA",
        price=640.0, visibility="NETWORK_PUBLIC", safety_stock=False, lead_mins=35,
        zone="Bay 1 Heavy Pallet", notes="Forklift loading ready",
        specs={
            "power_kw": "5.5 kW", "voltage_v": "415 V", "phase": "3", "rpm": "1450",
            "frame_size": "132S", "mounting_type": "B3", "shaft_diameter_mm": "38 mm",
            "frequency_hz": "50", "ip_rating": "IP55",
        },
    ))
    items_created.append(_add_inventory_item(
        db, factory=factories["metro"], sku="MTR-MTR-75KW-B35",
        part_name="ABB M2BAX 7.5 kW 415V 3-Ph 1460 RPM IP65 Motor (B35)", category_code="ELECTRIC_MOTOR",
        manufacturer="ABB", mpn="3GBA132220-ADC", condition="NEW", qty=1, unit="EA",
        price=790.0, visibility="CLUSTER_PARTNERS", safety_stock=False, lead_mins=45,
        zone="Motor Mezzanine", notes="Dual B35 foot+flange frame",
        specs={
            "power_kw": "7.5 kW", "voltage_v": "415 V", "phase": "3", "rpm": "1460",
            "frame_size": "132M", "mounting_type": "B35", "shaft_diameter_mm": "38 mm",
            "frequency_hz": "50", "ip_rating": "IP65",
        },
    ))
    items_created.append(_add_inventory_item(
        db, factory=factories["zenith"], sku="ZEN-MTR-22KW-230V",
        part_name="Crompton 2.2 kW 230V Single-Phase Motor", category_code="ELECTRIC_MOTOR",
        manufacturer="Crompton", mpn="CG-2.2-1PH", condition="REFURBISHED_TESTED", qty=1, unit="EA",
        price=210.0, visibility="CLUSTER_PARTNERS", safety_stock=False, lead_mins=25,
        zone="Rewind Bay", notes="Megger tested OK",
        specs={
            "power_kw": "2.2 kW", "voltage_v": "230 V", "phase": "1", "rpm": "1440",
            "frame_size": "100L", "mounting_type": "B3", "shaft_diameter_mm": "28 mm",
            "ip_rating": "IP54",
        },
    ))

    # VFD Drives
    items_created.append(_add_inventory_item(
        db, factory=factories["metro"], sku="MTR-VFD-55KW-415",
        part_name="Danfoss VLT FC-302 5.5 kW 3-Ph 415V VFD Drive", category_code="VFD_DRIVE",
        manufacturer="Danfoss", mpn="FC-302P5K5T5", condition="NEW", qty=3, unit="EA",
        price=580.0, visibility="NETWORK_PUBLIC", safety_stock=False, lead_mins=30,
        zone="ESD Cabinet 2", notes="Factory sealed with LCP keypad",
        specs={
            "power_kw": "5.5 kW", "input_voltage_v": "415 V", "input_phase": "3",
            "output_current_a": "13 A", "control_mode": "SENSORLESS_VECTOR", "ip_rating": "IP20",
        },
    ))
    items_created.append(_add_inventory_item(
        db, factory=factories["bharat"], sku="BMD-VFD-55KW-VF",
        part_name="Delta VFD-EL 5.5 kW 415V 3-Ph Scalar Drive", category_code="VFD_DRIVE",
        manufacturer="Delta", mpn="VFD055EL43A", condition="NEW", qty=2, unit="EA",
        price=430.0, visibility="NETWORK_PUBLIC", safety_stock=False, lead_mins=20,
        zone="Panel Shelf 1", notes="DIN/panel mount",
        specs={
            "power_kw": "5.5 kW", "input_voltage_v": "415 V", "input_phase": "3",
            "output_current_a": "13 A", "control_mode": "V/F", "ip_rating": "IP20",
        },
    ))

    # Pneumatic Valves (Kaveri & Vanguard)
    kaveri_valve = _add_inventory_item(
        db, factory=factories["kaveri"], sku="KVR-PNV-52-G14",
        part_name="Festo VUVG 5/2 Solenoid Valve G1/4 24VDC", category_code="PNEUMATIC_VALVE",
        manufacturer="Festo", mpn="VUVG-B14-M52-ZT-F-1T1L", condition="NEW", qty=9, unit="EA",
        price=85.0, visibility="NETWORK_PUBLIC", safety_stock=False, lead_mins=15,
        zone="Bin P-14", notes="Standard manifold or inline",
        specs={
            "port_size_inch": "1/4", "way_position": "5/2", "coil_voltage_v": "24 V",
            "max_pressure_bar": "10 bar", "actuation_type": "SOLENOID_SPRING", "normal_state": "CLOSED",
        },
    )
    items_created.append(kaveri_valve)
    items_created.append(_add_inventory_item(
        db, factory=factories["vanguard"], sku="VNG-PNV-52-G14-RF",
        part_name="SMC SY5120 5/2 Solenoid Valve 1/4 24VDC (Tested Spare)", category_code="PNEUMATIC_VALVE",
        manufacturer="SMC", mpn="SY5120-5DZ-02", condition="REFURBISHED_TESTED", qty=4, unit="EA",
        price=62.0, visibility="CLUSTER_PARTNERS", safety_stock=True, lead_mins=20,
        zone="Pneumatic Drawer 3", notes="Bench-tested at 8 bar",
        specs={
            "port_size_inch": "1/4", "way_position": "5/2", "coil_voltage_v": "24 V",
            "max_pressure_bar": "7 bar", "actuation_type": "SOLENOID_SPRING",
        },
    ))

    # Proximity Sensors
    items_created.append(_add_inventory_item(
        db, factory=factories["metro"], sku="MTR-SEN-M12-PNP",
        part_name="Omron E2B M12 Inductive Proximity Sensor 4mm PNP 24VDC", category_code="PROXIMITY_SENSOR",
        manufacturer="Omron", mpn="E2B-M12KN04-M1-B1", condition="NEW", qty=14, unit="EA",
        price=26.0, visibility="NETWORK_PUBLIC", safety_stock=False, lead_mins=20,
        zone="Sensor Drawer A4", notes="M12 4-pin connector",
        specs={
            "sensing_type": "INDUCTIVE", "thread_size": "M12", "sensing_distance_mm": "4 mm",
            "output_type": "PNP", "supply_voltage_v": "24 V", "pin_count": "4", "ip_rating": "IP67",
        },
    ))
    items_created.append(_add_inventory_item(
        db, factory=factories["zenith"], sku="ZEN-SEN-M12-NPN",
        part_name="Autonics PR12 M12 Inductive Sensor 4mm NPN 24VDC", category_code="PROXIMITY_SENSOR",
        manufacturer="Autonics", mpn="PR12-4DN", condition="NEW", qty=7, unit="EA",
        price=19.0, visibility="NETWORK_PUBLIC", safety_stock=False, lead_mins=15,
        zone="Elec Bin 2", notes="NPN output logic",
        specs={
            "sensing_type": "INDUCTIVE", "thread_size": "M12", "sensing_distance_mm": "4 mm",
            "output_type": "NPN", "supply_voltage_v": "24 V", "pin_count": "3", "ip_rating": "IP67",
        },
    ))

    # Belts & Seals
    items_created.append(_add_inventory_item(
        db, factory=factories["bharat"], sku="BMD-BLT-HTD5M-750",
        part_name="Gates PowerGrip HTD 5M Timing Belt 750mm x 15mm", category_code="BELT_PULLEY",
        manufacturer="Gates", mpn="750-5M-15", condition="NEW", qty=10, unit="EA",
        price=22.0, visibility="NETWORK_PUBLIC", safety_stock=False, lead_mins=20,
        zone="Belt Rack 2", notes="150 teeth",
        specs={"profile_code": "HTD-5M", "pitch_length_mm": "750 mm", "top_width_mm": "15 mm", "rib_count": "150"},
    ))
    items_created.append(_add_inventory_item(
        db, factory=factories["kaveri"], sku="KVR-SEAL-35527-NBR",
        part_name="Freudenberg Oil Seal 35x52x7mm NBR", category_code="SEAL_GASKET",
        manufacturer="Freudenberg", mpn="BA-35-52-7-NBR", condition="NEW", qty=20, unit="EA",
        price=6.50, visibility="NETWORK_PUBLIC", safety_stock=False, lead_mins=15,
        zone="Seal Cabinet 1", notes="Standard nitrile lip seal",
        specs={"inner_diameter_mm": "35 mm", "outer_diameter_mm": "52 mm", "thickness_mm": "7 mm", "material_code": "NBR", "temp_max_c": "100 C"},
    ))
    items_created.append(_add_inventory_item(
        db, factory=factories["kaveri"], sku="KVR-SEAL-35527-VIT",
        part_name="SKF CRW1V Oil Seal 35x52x7mm Viton (FKM)", category_code="SEAL_GASKET",
        manufacturer="SKF", mpn="35X52X7-CRW1V", condition="NEW", qty=8, unit="EA",
        price=14.20, visibility="RFQ_ONLY", safety_stock=False, lead_mins=15,
        zone="Seal Cabinet 2", notes="High-temp Viton upgrade (RFQ only)",
        specs={"inner_diameter_mm": "35 mm", "outer_diameter_mm": "52 mm", "thickness_mm": "7 mm", "material_code": "VITON", "temp_max_c": "200 C"},
    ))
    stale_belt = _add_inventory_item(
        db, factory=factories["shakti"], sku="SHK-BLT-B52-OLD",
        part_name="Fenner B52 Classical V-Belt (Unverified Audit)", category_code="BELT_PULLEY",
        manufacturer="Fenner", mpn="B52", condition="NEW", qty=4, unit="EA",
        price=18.00, visibility="CLUSTER_PARTNERS", safety_stock=False, lead_mins=30,
        zone="Rack Z-9", notes="Last audited 45 days ago - marked stale",
        specs={"profile_code": "B", "pitch_length_mm": "1320 mm", "top_width_mm": "17 mm"},
    )
    stale_belt.updated_at = now - timedelta(days=45)
    items_created.append(stale_belt)

    # Apex own internal inventory so operator sees own stock & private items immediately
    items_created.append(_add_inventory_item(
        db, factory=factories["apex"], sku="APX-BRG-6004-2RS",
        part_name="SKF 6004-2RS1 Ball Bearing (20x42x12mm)", category_code="BEARING",
        manufacturer="SKF", mpn="6004-2RS1", condition="NEW", qty=4, unit="EA",
        price=11.00, visibility="CLUSTER_PARTNERS", safety_stock=False, lead_mins=20,
        zone="CNC Crib Shelf A", notes="Available for cluster partners",
        specs={
            "bore_mm": "20 mm", "outer_diameter_mm": "42 mm", "width_mm": "12 mm",
            "bearing_type": "DEEP_GROOVE_BALL", "seal_type": "2RS",
        },
    ))
    items_created.append(_add_inventory_item(
        db, factory=factories["apex"], sku="APX-SEN-M18-PNP",
        part_name="Pepperl+Fuchs M18 Inductive Sensor 8mm PNP (Internal Only)", category_code="PROXIMITY_SENSOR",
        manufacturer="Pepperl+Fuchs", mpn="NBN8-18GM50-E2", condition="NEW", qty=2, unit="EA",
        price=38.00, visibility="PRIVATE_INTERNAL", safety_stock=True, lead_mins=15,
        zone="Tool Crib Locked", notes="Dedicated to Line 2 turret",
        specs={
            "sensing_type": "INDUCTIVE", "thread_size": "M18", "sensing_distance_mm": "8 mm",
            "output_type": "PNP", "supply_voltage_v": "24 V",
        },
    ))

    db.flush()

    # Active Breakdown ready for live match-to-recovery demo
    active_brk = BreakdownRequest(
        factory_id=factories["apex"].id,
        reported_by=users_by_email["operator@apex.sim"].id,
        request_code="BRK-2027-0101",
        machine_name="CNC Turning Center #4 (Haas ST-20)",
        machine_model="ST-20Y",
        production_line="Line A — Precision Shafts",
        part_name_requested="Deep Groove Ball Bearing 6205-2RS",
        category_code="BEARING",
        manufacturer_part_no_preferred="6205-2RS1",
        quantity_needed=2,
        urgency="CRITICAL_LINE_DOWN",
        downtime_cost_per_hr=1450.0,
        currency="USD",
        max_search_radius_km=65.0,
        allow_alternatives=True,
        status="OPEN",
        notes="Main coolant-exposed feed screw bearing seized during shift handover.",
        breakdown_started_at=now - timedelta(minutes=35),
    )
    db.add(active_brk)
    db.flush()

    for key, raw, unit, mandatory in [
        ("bore_mm", "25 mm", "mm", True),
        ("outer_diameter_mm", "52 mm", "mm", True),
        ("width_mm", "15 mm", "mm", True),
        ("bearing_type", "DEEP_GROOVE_BALL", None, True),
        ("seal_type", "2RS", None, True),
        ("dynamic_load_kn", "14.0 kN", "kN", False),
    ]:
        nv, tv, cu, _ = normalize_spec_value(key, raw, unit)
        db.add(
            BreakdownRequiredSpec(
                breakdown_id=active_brk.id,
                spec_key=key,
                spec_value_num=nv,
                spec_value_text=tv,
                unit_canonical=cu,
                is_mandatory=mandatory,
            )
        )

    # Historical recovered breakdown so Dashboard displays genuine DB-computed savings
    recovered_start = now - timedelta(days=3, hours=4)
    recovered_end = recovered_start + timedelta(minutes=78)
    hist_brk = BreakdownRequest(
        factory_id=factories["apex"].id,
        reported_by=users_by_email["operator@apex.sim"].id,
        request_code="BRK-2027-0084",
        machine_name="Hydraulic Chuck Loader #2",
        machine_model="HCL-200",
        production_line="Line B — Flanges",
        part_name_requested="5/2 Solenoid Valve G1/4 24VDC",
        category_code="PNEUMATIC_VALVE",
        manufacturer_part_no_preferred="VUVG-B14-M52-ZT-F-1T1L",
        quantity_needed=1,
        urgency="CRITICAL_LINE_DOWN",
        downtime_cost_per_hr=1200.0,
        currency="USD",
        max_search_radius_km=50.0,
        allow_alternatives=True,
        status="RECOVERED",
        notes="Solenoid coil burnt out; recovered via Kaveri Hydraulics cluster transfer.",
        breakdown_started_at=recovered_start,
        recovered_at=recovered_end,
    )
    db.add(hist_brk)
    db.flush()

    hist_report = MatchReport(
        breakdown_id=hist_brk.id,
        inventory_item_id=kaveri_valve.id,
        supplier_factory_id=factories["kaveri"].id,
        match_tier="EXACT_MATCH",
        compatibility_score=100.0,
        recovery_score=93.4,
        distance_km=18.2,
        estimated_transit_mins=29,
        estimated_total_recovery_mins=59,
        estimated_downtime_saved=56420.0,
        requires_engineering_signoff=False,
        report_json=json.dumps({
            "matched_specs": [
                {"spec_key": "port_size_inch", "required_display": "1/4", "candidate_display": "1/4", "status": "MATCH", "is_mandatory": True, "impact_note": "Exact match"},
                {"spec_key": "way_position", "required_display": "5/2", "candidate_display": "5/2", "status": "MATCH", "is_mandatory": True, "impact_note": "Exact match"},
                {"spec_key": "coil_voltage_v", "required_display": "24 V", "candidate_display": "24 V", "status": "MATCH", "is_mandatory": True, "impact_note": "Exact match"},
            ],
            "technical_differences": [],
            "missing_specs": [],
            "disqualifiers": [],
            "stock_and_safety_flags": [],
            "verification_checklist": [],
        }),
    )
    db.add(hist_report)
    db.flush()

    hist_sourcing = SourcingRequest(
        breakdown_id=hist_brk.id,
        requester_factory_id=factories["apex"].id,
        supplier_factory_id=factories["kaveri"].id,
        inventory_item_id=kaveri_valve.id,
        match_report_id=hist_report.id,
        rfq_group_code="RFQ-2027-0041",
        urgency="CRITICAL_LINE_DOWN",
        quantity_requested=1,
        status="RECEIVED",
        requires_engineering_signoff=False,
        hold_expires_at=recovered_start + timedelta(hours=4),
        pickup_or_courier="EMERGENCY_PICKUP",
        agreed_unit_price=85.0,
        notes="Dispatched via emergency pickup runner.",
        created_at=recovered_start + timedelta(minutes=12),
        updated_at=recovered_end,
    )
    db.add(hist_sourcing)
    db.flush()

    db.add(
        SupplierQuotation(
            sourcing_request_id=hist_sourcing.id,
            supplier_user_id=users_by_email["supplier@kaveri.sim"].id,
            confirmed_quantity=1,
            unit_price=85.0,
            total_price=85.0,
            currency="USD",
            estimated_dispatch_mins=15,
            valid_until=recovered_start + timedelta(hours=6),
            notes="OEM Festo valve available on shelf; runner gate ready.",
            status="SELECTED",
            created_at=recovered_start + timedelta(minutes=19),
        )
    )

    db.add(
        SupplierConfirmation(
            sourcing_request_id=hist_sourcing.id,
            confirmed_by=users_by_email["supplier@kaveri.sim"].id,
            physical_stock_verified=True,
            confirmed_quantity=1,
            confirmed_condition="NEW",
            ready_for_dispatch_mins=15,
            hold_valid_until=recovered_start + timedelta(hours=4),
            supplier_remarks="Bin P-14 verified on shelf; packed at gate.",
            decision="CONFIRMED",
            created_at=recovered_start + timedelta(minutes=22),
        )
    )
    db.add(
        EngineeringSignoff(
            sourcing_request_id=hist_sourcing.id,
            engineer_user_id=users_by_email["engineer@apex.sim"].id,
            decision="APPROVED",
            checklist_verified_json=json.dumps(["Coil voltage 24VDC verified", "Port G1/4 manifold fit verified"]),
            justification_notes="OEM exact replacement verified prior to installation.",
            created_at=recovered_start + timedelta(minutes=30),
        )
    )
    for from_s, to_s, msg, offset_m in [
        (None, "REQUESTED", "Sourcing request submitted for Festo 5/2 Solenoid Valve.", 12),
        ("REQUESTED", "SUPPLIER_CONFIRMED", "Kaveri Hydraulics confirmed 1 unit physical stock ready in 15 mins.", 22),
        ("SUPPLIER_CONFIRMED", "RESERVED", "Stock reserved atomically.", 25),
        ("RESERVED", "DISPATCHED", "Part handed over to emergency runner.", 45),
        ("DISPATCHED", "RECEIVED", "Received, installed, and line production recovered.", 78),
    ]:
        db.add(
            SourcingEvent(
                sourcing_request_id=hist_sourcing.id,
                actor_user_id=users_by_email["operator@apex.sim"].id,
                from_status=from_s,
                to_status=to_s,
                summary=msg,
                created_at=recovered_start + timedelta(minutes=offset_m),
            )
        )

    db.add(
        AuditLog(
            actor_user_id=users_by_email["admin@clusterrescue.sim"].id,
            factory_id=None,
            action="SIMULATED_CLUSTER_SEEDED",
            entity_type="system",
            entity_id="seed-v1",
            details_json=json.dumps({"factories": len(factories), "inventory_items": len(items_created)}),
        )
    )
    db.commit()
    return {"seeded": 1, "factories": len(factories), "inventory_items": len(items_created)}
