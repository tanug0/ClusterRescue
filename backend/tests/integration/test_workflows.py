"""Integration tests for RBAC, inventory visibility isolation, engineering gates, and full recovery workflow."""

from fastapi.testclient import TestClient


def _login(client: TestClient, email: str, password: str = "RescueDemo2027!") -> dict:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    data = resp.json()
    return {"Authorization": f"Bearer {data['access_token']}"}


def test_visibility_isolation_and_redaction(client: TestClient):
    apex_headers = _login(client, "operator@apex.sim")

    # Network scope must NOT expose Shakti's PRIVATE_INTERNAL item and must redact warehouse_zone
    net_resp = client.get("/api/v1/inventory?scope=network", headers=apex_headers)
    assert net_resp.status_code == 200
    items = net_resp.json()
    skus = {i["sku"] for i in items}
    assert "SHK-PVT-6205-2RS" not in skus
    assert "ZEN-BRG-6205-2RS" in skus
    assert all(i["warehouse_zone"] is None and i["internal_notes"] is None for i in items)

    # Own scope DOES include Apex's own PRIVATE_INTERNAL item and warehouse_zone
    own_resp = client.get("/api/v1/inventory?scope=own", headers=apex_headers)
    assert own_resp.status_code == 200
    own_skus = {i["sku"]: i for i in own_resp.json()}
    assert "APX-SEN-M18-PNP" in own_skus
    assert own_skus["APX-SEN-M18-PNP"]["warehouse_zone"] is not None


def test_upload_stage_and_commit_flow(client: TestClient):
    apex_headers = _login(client, "operator@apex.sim")
    csv_content = (
        "sku,part_name,category,manufacturer,mpn,condition,qty,uom,unit_price,visibility,bore,od,width,seal\n"
        "UP-6207-NEW,SKF 6207-2RS Bearing,Bearing,SKF,6207-2RS,Brand New,4 pcs,pcs,21.0,public,3.5 cm,72 mm,17 mm,2RS\n"
        ",Bad Row Negative,Bearing,SKF,6204,New,-2,EA,10.0,public,20 mm,47 mm,14 mm,ZZ\n"
    )
    stage_resp = client.post(
        "/api/v1/uploads/stage",
        headers=apex_headers,
        files={"file": ("plant_upload.csv", csv_content.encode("utf-8"), "text/csv")},
    )
    assert stage_resp.status_code == 201, stage_resp.text
    batch = stage_resp.json()
    assert batch["total_rows"] == 2
    assert batch["valid_rows"] == 1
    assert batch["error_rows"] == 1

    commit_resp = client.post(
        f"/api/v1/uploads/{batch['id']}/commit",
        headers=apex_headers,
        json={"skip_error_rows": True, "visibility_tier_default": "CLUSTER_PARTNERS"},
    )
    assert commit_resp.status_code == 200, commit_resp.text
    assert commit_resp.json()["status"] == "COMMITTED"

    own_resp = client.get("/api/v1/inventory?scope=own&search=UP-6207-NEW", headers=apex_headers)
    assert len(own_resp.json()) == 1
    assert own_resp.json()[0]["quantity_available"] == 4


def test_full_end_to_end_breakdown_to_recovery_with_signoff_gate(client: TestClient):
    apex_op = _login(client, "operator@apex.sim")
    apex_eng = _login(client, "engineer@apex.sim")
    zenith_sup = _login(client, "supplier@zenith.sim")

    # 1. Create a fresh breakdown requesting 2x 6205-2RS bearings
    brk_resp = client.post(
        "/api/v1/breakdowns",
        headers=apex_op,
        json={
            "machine_name": "VMC Machining Center #7",
            "part_name_requested": "6205-2RS Spindle Feed Bearing",
            "category_code": "BEARING",
            "quantity_needed": 2,
            "urgency": "CRITICAL_LINE_DOWN",
            "downtime_cost_per_hr": 1500.0,
            "max_search_radius_km": 50.0,
            "allow_alternatives": True,
            "required_specs": [
                {"spec_key": "bore_mm", "spec_value_raw": "25 mm", "is_mandatory": True},
                {"spec_key": "outer_diameter_mm", "spec_value_raw": "52 mm", "is_mandatory": True},
                {"spec_key": "width_mm", "spec_value_raw": "15 mm", "is_mandatory": True},
                {"spec_key": "bearing_type", "spec_value_raw": "DEEP_GROOVE_BALL", "is_mandatory": True},
                {"spec_key": "seal_type", "spec_value_raw": "2RS", "is_mandatory": True},
            ],
        },
    )
    assert brk_resp.status_code == 201, brk_resp.text
    brk_id = brk_resp.json()["id"]

    # 2. Run deterministic matching
    match_resp = client.post(f"/api/v1/breakdowns/{brk_id}/match", headers=apex_op)
    assert match_resp.status_code == 200
    matches = match_resp.json()
    alt = matches["potential_alternatives"][0]
    exact = matches["exact_matches"][0]

    # 3. Verify engineering sign-off gate blocks reserving an alternative without sign-off
    src_alt = client.post(
        "/api/v1/sourcing",
        headers=apex_op,
        json={"breakdown_id": brk_id, "match_report_id": alt["report_id"], "quantity_requested": 1},
    ).json()

    # Even if supplier confirms (using admin or appropriate supplier), let's test on Zenith exact match + signoff on alt
    # First test exact match full lifecycle: Request -> Supplier Confirm -> Atomic Reserve -> Dispatch -> Receive
    src_exact_resp = client.post(
        "/api/v1/sourcing",
        headers=apex_op,
        json={
            "breakdown_id": brk_id,
            "match_report_id": exact["report_id"],
            "quantity_requested": 2,
            "pickup_or_courier": "EMERGENCY_PICKUP",
        },
    )
    assert src_exact_resp.status_code == 201
    sourcing_id = src_exact_resp.json()["id"]

    # Operator at Apex cannot confirm on behalf of Zenith
    forbidden_confirm = client.post(
        f"/api/v1/sourcing/{sourcing_id}/confirm",
        headers=apex_op,
        json={"decision": "CONFIRMED", "physical_stock_verified": True, "confirmed_quantity": 2, "confirmed_condition": "NEW"},
    )
    assert forbidden_confirm.status_code == 403

    # Zenith supplier confirms physical stock
    conf_resp = client.post(
        f"/api/v1/sourcing/{sourcing_id}/confirm",
        headers=zenith_sup,
        json={
            "decision": "CONFIRMED",
            "physical_stock_verified": True,
            "confirmed_quantity": 2,
            "confirmed_condition": "NEW",
            "ready_for_dispatch_mins": 15,
            "hold_duration_mins": 180,
            "supplier_remarks": "Verified 2 sealed boxes in Rack B2-04.",
        },
    )
    assert conf_resp.status_code == 200
    assert conf_resp.json()["status"] == "SUPPLIER_CONFIRMED"

    # Atomic reserve
    res_resp = client.post(f"/api/v1/sourcing/{sourcing_id}/reserve", headers=apex_op)
    assert res_resp.status_code == 200
    assert res_resp.json()["status"] == "RESERVED"

    # Verify Zenith's stock reflects reserved=2 (6 on_hand -> 4 available)
    zen_inv = client.get("/api/v1/inventory?scope=own&search=ZEN-BRG-6205-2RS", headers=zenith_sup).json()[0]
    assert zen_inv["quantity_reserved"] == 2
    assert zen_inv["quantity_available"] == 4

    # Dispatch -> Receive -> Breakdown becomes RECOVERED & stock deducted
    disp_resp = client.post(f"/api/v1/sourcing/{sourcing_id}/dispatch", headers=zenith_sup)
    assert disp_resp.status_code == 200
    assert disp_resp.json()["status"] == "DISPATCHED"

    rec_resp = client.post(f"/api/v1/sourcing/{sourcing_id}/receive", headers=apex_op)
    assert rec_resp.status_code == 200
    assert rec_resp.json()["status"] == "RECEIVED"

    brk_final = client.get(f"/api/v1/breakdowns/{brk_id}", headers=apex_op).json()
    assert brk_final["status"] == "RECOVERED"
    assert brk_final["recovered_at"] is not None

    zen_inv_after = client.get("/api/v1/inventory?scope=own&search=ZEN-BRG-6205-2RS", headers=zenith_sup).json()[0]
    assert zen_inv_after["quantity_on_hand"] == 4
    assert zen_inv_after["quantity_reserved"] == 0

    # Verify alternative engineering sign-off gate using admin as supplier confirm
    admin_hdr = _login(client, "admin@clusterrescue.sim")
    client.post(
        f"/api/v1/sourcing/{src_alt['id']}/confirm",
        headers=admin_hdr,
        json={"decision": "CONFIRMED", "physical_stock_verified": True, "confirmed_quantity": 1, "confirmed_condition": "NEW"},
    )
    # Reserving before engineering sign-off MUST fail with 409
    blocked_res = client.post(f"/api/v1/sourcing/{src_alt['id']}/reserve", headers=apex_op)
    assert blocked_res.status_code == 409

    # Operator cannot sign off; Maintenance Engineer can
    op_signoff = client.post(
        f"/api/v1/sourcing/{src_alt['id']}/signoff",
        headers=apex_op,
        json={"decision": "APPROVED", "checklist_verified": ["Checked"], "justification_notes": "Attempt"},
    )
    assert op_signoff.status_code == 403

    eng_signoff = client.post(
        f"/api/v1/sourcing/{src_alt['id']}/signoff",
        headers=apex_eng,
        json={
            "decision": "APPROVED",
            "checklist_verified": ["Verified ZZ shield acceptable for dry housing"],
            "justification_notes": "Temporary 72h run approved pending OEM 2RS delivery.",
        },
    )
    assert eng_signoff.status_code == 200
    assert eng_signoff.json()["status"] == "ENGINEERING_APPROVED"


def test_atomic_reservation_prevents_double_booking(client: TestClient):
    apex_op = _login(client, "operator@apex.sim")
    metro_sup = _login(client, "supplier@metro.sim")

    # Metro has qty=1 of MTR-MTR-75KW-B35 (7.5 kW 415V 3-Ph motor)
    brk = client.post(
        "/api/v1/breakdowns",
        headers=apex_op,
        json={
            "machine_name": "Press Line #1 Main Drive",
            "part_name_requested": "7.5 kW 415V 3-Ph Motor B35",
            "category_code": "ELECTRIC_MOTOR",
            "quantity_needed": 1,
            "urgency": "CRITICAL_LINE_DOWN",
            "downtime_cost_per_hr": 2000.0,
            "max_search_radius_km": 60.0,
            "allow_alternatives": True,
            "required_specs": [
                {"spec_key": "power_kw", "spec_value_raw": "7.5 kW", "is_mandatory": True},
                {"spec_key": "voltage_v", "spec_value_raw": "415 V", "is_mandatory": True},
                {"spec_key": "phase", "spec_value_raw": "3", "is_mandatory": True},
                {"spec_key": "rpm", "spec_value_raw": "1460", "is_mandatory": True},
                {"spec_key": "frame_size", "spec_value_raw": "132M", "is_mandatory": True},
                {"spec_key": "mounting_type", "spec_value_raw": "B35", "is_mandatory": True},
                {"spec_key": "shaft_diameter_mm", "spec_value_raw": "38 mm", "is_mandatory": True},
            ],
        },
    ).json()

    matches = client.post(f"/api/v1/breakdowns/{brk['id']}/match", headers=apex_op).json()
    exact_motor = matches["exact_matches"][0]
    assert exact_motor["part_sku"] == "MTR-MTR-75KW-B35"

    # Two competing sourcing requests for the last 1 motor
    s1 = client.post(
        "/api/v1/sourcing",
        headers=apex_op,
        json={"breakdown_id": brk["id"], "match_report_id": exact_motor["report_id"], "quantity_requested": 1, "pickup_or_courier": "EMERGENCY_PICKUP"},
    ).json()
    s2 = client.post(
        "/api/v1/sourcing",
        headers=apex_op,
        json={"breakdown_id": brk["id"], "match_report_id": exact_motor["report_id"], "quantity_requested": 1, "pickup_or_courier": "DEDICATED_COURIER"},
    ).json()

    for sid in (s1["id"], s2["id"]):
        client.post(
            f"/api/v1/sourcing/{sid}/confirm",
            headers=metro_sup,
            json={"decision": "CONFIRMED", "physical_stock_verified": True, "confirmed_quantity": 1, "confirmed_condition": "NEW"},
        )

    r1 = client.post(f"/api/v1/sourcing/{s1['id']}/reserve", headers=apex_op)
    assert r1.status_code == 200
    r2 = client.post(f"/api/v1/sourcing/{s2['id']}/reserve", headers=apex_op)
    assert r2.status_code == 409


def test_full_rfq_quotation_comparison_and_verification_workflow(client: TestClient):
    apex_op = _login(client, "operator@apex.sim")
    zenith_sup = _login(client, "supplier@zenith.sim")
    bharat_sup = _login(client, "supplier@bharat.sim")
    admin_hdr = _login(client, "admin@clusterrescue.sim")

    # 1. Verify simulated factories are marked SIMULATED_DEMO, never VERIFIED
    facs = client.get("/api/v1/factories", headers=apex_op).json()
    assert all(f["verification_status"] == "SIMULATED_DEMO" for f in facs if f["is_simulated"])

    # Admin cannot mark a simulated factory as VERIFIED
    sim_id = facs[0]["id"]
    bad_verify = client.patch(
        f"/api/v1/admin/factories/{sim_id}/verify",
        headers=admin_hdr,
        json={"verification_status": "VERIFIED"},
    )
    assert bad_verify.status_code == 409

    # 2. Register a real factory -> starts UNVERIFIED -> request verification -> admin verifies
    reg_resp = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Priya Menon",
            "email": "priya@realmsme.com",
            "password": "StrongPassword2027!",
            "role": "FACTORY_OPERATOR",
            "factory_name": "Menon Precision Gears",
            "registration_code": "MSME-REAL-901",
            "industry_sector": "Gear Cutting",
            "city": "Bhosari",
            "state": "Maharashtra",
            "address": "Plot 901, Bhosari",
            "latitude": 18.631,
            "longitude": 73.842,
            "contact_phone": "+91-20-9999-0901",
        },
    )
    assert reg_resp.status_code == 201
    real_user = reg_resp.json()
    assert real_user["user"]["factory"]["verification_status"] == "UNVERIFIED"
    real_hdr = {"Authorization": f"Bearer {real_user['access_token']}"}
    real_fid = real_user["user"]["factory"]["id"]

    req_ver = client.post(f"/api/v1/factories/{real_fid}/request-verification", headers=real_hdr)
    assert req_ver.status_code == 200
    assert req_ver.json()["verification_status"] == "VERIFICATION_PENDING"

    adm_ver = client.patch(
        f"/api/v1/admin/factories/{real_fid}/verify",
        headers=admin_hdr,
        json={"verification_status": "VERIFIED"},
    )
    assert adm_ver.status_code == 200
    assert adm_ver.json()["verification_status"] == "VERIFIED"

    # 3. Multi-supplier RFQ -> Supplier Quotations -> Comparison -> Selection -> Confirm -> Reserve -> Receive
    match_res = client.post("/api/v1/breakdowns/1/match", headers=apex_op).json()
    exact_ids = [m["report_id"] for m in match_res["exact_matches"]]
    assert len(exact_ids) == 2

    rfq_batch = client.post(
        "/api/v1/rfqs",
        headers=apex_op,
        json={
            "breakdown_id": 1,
            "match_report_ids": exact_ids,
            "quantity_requested": 2,
            "urgency": "CRITICAL_LINE_DOWN",
            "pickup_or_courier": "EMERGENCY_PICKUP",
            "notes": "Urgent CNC spindle bearing replacement",
        },
    )
    assert rfq_batch.status_code == 201, rfq_batch.text
    rfqs = rfq_batch.json()
    assert len(rfqs) == 2
    assert all(r["status"] == "RFQ_CREATED" for r in rfqs)

    zen_rfq = next(r for r in rfqs if "Zenith" in r["supplier_factory_name"])
    bharat_rfq = next(r for r in rfqs if "Bharat" in r["supplier_factory_name"])

    # Both suppliers respond with quotations
    q1 = client.post(
        f"/api/v1/sourcing/{zen_rfq['id']}/quote",
        headers=zenith_sup,
        json={
            "decision": "QUOTED",
            "confirmed_quantity": 2,
            "unit_price": 14.5,
            "currency": "USD",
            "estimated_dispatch_mins": 15,
            "valid_duration_mins": 240,
            "notes": "In stock Rack B2-04",
        },
    )
    assert q1.status_code == 200
    assert q1.json()["status"] == "SUPPLIER_RESPONDED"

    q2 = client.post(
        f"/api/v1/sourcing/{bharat_rfq['id']}/quote",
        headers=bharat_sup,
        json={
            "decision": "QUOTED",
            "confirmed_quantity": 2,
            "unit_price": 13.5,
            "currency": "USD",
            "estimated_dispatch_mins": 40,
            "valid_duration_mins": 240,
            "notes": "Counter pickup",
        },
    )
    assert q2.status_code == 200

    # Compare quotations
    comp = client.get("/api/v1/rfqs/compare?breakdown_id=1", headers=apex_op).json()
    assert len(comp) >= 2
    assert any(len(r["quotations"]) == 1 for r in comp)

    # Select Zenith quotation (faster dispatch)
    sel = client.post(f"/api/v1/sourcing/{zen_rfq['id']}/select-quotation", headers=apex_op)
    assert sel.status_code == 200
    assert sel.json()["status"] == "QUOTATION_SELECTED"

    # Supplier confirms -> Reserve -> Dispatch -> Receive
    conf = client.post(
        f"/api/v1/sourcing/{zen_rfq['id']}/confirm",
        headers=zenith_sup,
        json={"decision": "CONFIRMED", "physical_stock_verified": True, "confirmed_quantity": 2, "confirmed_condition": "NEW"},
    )
    assert conf.status_code == 200
    assert conf.json()["status"] == "SUPPLIER_CONFIRMED"

    res = client.post(f"/api/v1/sourcing/{zen_rfq['id']}/reserve", headers=apex_op)
    assert res.status_code == 200
    assert res.json()["status"] == "RESERVED"

    disp = client.post(f"/api/v1/sourcing/{zen_rfq['id']}/dispatch", headers=zenith_sup)
    assert disp.status_code == 200
    rec = client.post(f"/api/v1/sourcing/{zen_rfq['id']}/receive", headers=apex_op)
    assert rec.status_code == 200
    assert rec.json()["status"] == "RECEIVED"

    # Transaction history reflects all events
    hist = client.get("/api/v1/sourcing/history", headers=apex_op).json()
    assert any(h["id"] == zen_rfq["id"] and len(h["events"]) >= 6 for h in hist)


def test_inventory_crud_operational_states_and_rfq_rejection_expiry(client: TestClient, db_session):
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import select
    from app.models.sourcing import SourcingRequest

    apex_op = _login(client, "operator@apex.sim")
    zenith_sup = _login(client, "supplier@zenith.sim")

    # 1. Inventory CRUD + operational states (AVAILABLE, LOW_STOCK, STALE)
    create_resp = client.post(
        "/api/v1/inventory",
        headers=apex_op,
        json={
            "sku": "APX-CRUD-01",
            "part_name": "Test Centrifugal Coolant Pump",
            "category_code": "PNEUMATIC_VALVE",
            "quantity_on_hand": 2,
            "visibility_tier": "RFQ_ONLY",
            "specs": [{"spec_key": "port_size_inch", "spec_value_raw": "1/4"}],
        },
    )
    assert create_resp.status_code == 201
    created_item = create_resp.json()
    assert created_item["operational_state"] == "LOW_STOCK"

    patch_resp = client.patch(
        f"/api/v1/inventory/{created_item['id']}",
        headers=apex_op,
        json={"quantity_on_hand": 5},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["operational_state"] == "AVAILABLE"

    # RFQ_ONLY item must not appear in general network catalog browsing
    net_inv = client.get("/api/v1/inventory?scope=network", headers=zenith_sup).json()
    assert all(i["sku"] != "APX-CRUD-01" for i in net_inv)

    # Stale inventory item seeded at Shakti appears as STALE
    shk_stale = client.get("/api/v1/inventory?scope=network&search=SHK-BLT-B52-OLD", headers=apex_op).json()
    assert len(shk_stale) == 1
    assert shk_stale[0]["operational_state"] == "STALE"

    # 2. RFQ rejection & hold expiry
    match_res = client.post("/api/v1/breakdowns/1/match", headers=apex_op).json()
    zen_rep = next(m for m in match_res["exact_matches"] if "Zenith" in m["supplier_factory_name"])

    rfq1 = client.post(
        "/api/v1/sourcing",
        headers=apex_op,
        json={"breakdown_id": 1, "match_report_id": zen_rep["report_id"], "quantity_requested": 1, "pickup_or_courier": "EMERGENCY_PICKUP", "mode": "RFQ"},
    ).json()
    rej = client.post(
        f"/api/v1/sourcing/{rfq1['id']}/quote",
        headers=zenith_sup,
        json={"decision": "REJECTED", "notes": "Out for calibration"},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "REJECTED"

    # Test reservation expiry automatically releases held quantity
    rfq2 = client.post(
        "/api/v1/sourcing",
        headers=apex_op,
        json={"breakdown_id": 1, "match_report_id": zen_rep["report_id"], "quantity_requested": 2, "pickup_or_courier": "EMERGENCY_PICKUP", "mode": "DIRECT"},
    ).json()
    client.post(
        f"/api/v1/sourcing/{rfq2['id']}/confirm",
        headers=zenith_sup,
        json={"decision": "CONFIRMED", "physical_stock_verified": True, "confirmed_quantity": 2, "confirmed_condition": "NEW"},
    )
    res_ok = client.post(f"/api/v1/sourcing/{rfq2['id']}/reserve", headers=apex_op)
    assert res_ok.status_code == 200

    # Fast-forward hold_expires_at in DB to trigger expiry on read
    sr = db_session.scalar(select(SourcingRequest).where(SourcingRequest.id == rfq2["id"]))
    sr.hold_expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    db_session.commit()

    after_exp = client.get(f"/api/v1/sourcing/{rfq2['id']}", headers=apex_op).json()
    assert after_exp["status"] == "EXPIRED"
    zen_inv_after = client.get("/api/v1/inventory?scope=own&search=ZEN-BRG-6205-2RS", headers=zenith_sup).json()[0]
    assert zen_inv_after["quantity_reserved"] == 0
