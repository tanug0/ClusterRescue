"""CSV/Excel inventory upload staging, cleaning preview, and commit endpoints."""

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, record_audit_log
from app.config import get_settings
from app.database import get_db
from app.models.factory import Factory, User
from app.models.inventory import InventoryItem, InventorySpec, UploadBatch, UploadRowIssue
from app.schemas.upload import UploadBatchOut, UploadCommitRequest, UploadIssueOut
from app.services.ingestion.cleaner import clean_and_validate_dataframe, read_tabular_bytes
from app.services.matching.normalizer import compute_spec_completeness

router = APIRouter(prefix="/uploads", tags=["Inventory Uploads"])


def _serialize_batch(batch: UploadBatch) -> UploadBatchOut:
    staged_rows = json.loads(batch.staged_rows_json or "[]")
    col_mapping = json.loads(batch.column_mapping_json or "{}")
    detected_cols = list(col_mapping.keys())
    return UploadBatchOut(
        id=batch.id,
        factory_id=batch.factory_id,
        filename=batch.filename,
        file_type=batch.file_type,
        status=batch.status,
        total_rows=batch.total_rows,
        valid_rows=batch.valid_rows,
        cleaned_rows=batch.cleaned_rows,
        error_rows=batch.error_rows,
        detected_columns=detected_cols,
        column_mapping=col_mapping,
        preview_rows=staged_rows,
        issues=[UploadIssueOut.model_validate(i) for i in batch.issues],
        created_at=batch.created_at,
        committed_at=batch.committed_at,
    )


@router.get("/template/sample")
def download_sample_template() -> Response:
    """Download a clean CSV inventory upload template."""
    csv_content = (
        "sku,part_name,category,manufacturer,mpn,condition,qty,uom,unit_price,visibility,safety_stock,specs\n"
        "DEMO-BRG-01,SKF Deep Groove Bearing 6205-2RS,BEARING,SKF,6205-2RS1,NEW,5,EA,14.50,NETWORK_PUBLIC,false,"
        "\"bore_mm=25 mm;outer_diameter_mm=52 mm;width_mm=15 mm;bearing_type=DEEP_GROOVE_BALL;seal_type=2RS\"\n"
    )
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=clusterrescue_inventory_template.csv"},
    )


@router.post("/stage", response_model=UploadBatchOut, status_code=status.HTTP_201_CREATED)
async def stage_inventory_upload(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UploadBatchOut:
    """Upload a CSV or Excel file, run Pandas cleaning/validation, and return staged preview."""
    if current_user.factory_id is None:
        raise HTTPException(status_code=400, detail="User must belong to a factory to upload inventory")

    settings = get_settings()
    file_bytes = await file.read()
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if len(file_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(file_bytes) > max_bytes:
        raise HTTPException(status_code=413, detail=f"File exceeds {settings.max_upload_mb} MB limit")

    try:
        df, file_type = read_tabular_bytes(
            file_bytes,
            file.filename or "upload.csv",
            max_rows=settings.max_upload_rows,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to parse spreadsheet: {exc}") from exc

    result = clean_and_validate_dataframe(df)

    batch = UploadBatch(
        factory_id=current_user.factory_id,
        uploaded_by=current_user.id,
        filename=file.filename or "upload.csv",
        file_type=file_type,
        status="VALIDATED",
        total_rows=result["total_rows"],
        valid_rows=result["valid_rows"],
        cleaned_rows=result["cleaned_rows"],
        error_rows=result["error_rows"],
        column_mapping_json=json.dumps(result["column_mapping"]),
        staged_rows_json=json.dumps(result["preview_rows"]),
    )
    db.add(batch)
    db.flush()

    for issue in result["issues"]:
        db.add(
            UploadRowIssue(
                batch_id=batch.id,
                row_number=issue["row_number"],
                severity=issue["severity"],
                field_name=issue["field_name"],
                original_value=issue["original_value"],
                cleaned_value=issue["cleaned_value"],
                message=issue["message"],
            )
        )

    db.commit()
    loaded = db.scalar(
        select(UploadBatch).options(joinedload(UploadBatch.issues)).where(UploadBatch.id == batch.id)
    )
    return _serialize_batch(loaded)


@router.post("/{batch_id}/commit", response_model=UploadBatchOut)
def commit_upload_batch(
    batch_id: int,
    payload: UploadCommitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UploadBatchOut:
    """Commit validated rows from a staged upload batch into the factory's inventory."""
    batch = db.scalar(
        select(UploadBatch).options(joinedload(UploadBatch.issues)).where(UploadBatch.id == batch_id)
    )
    if not batch:
        raise HTTPException(status_code=404, detail="Upload batch not found")
    if current_user.role != "PLATFORM_ADMIN" and batch.factory_id != current_user.factory_id:
        raise HTTPException(status_code=403, detail="Cannot commit another factory's upload batch")
    if batch.status == "COMMITTED":
        raise HTTPException(status_code=409, detail="Upload batch has already been committed")

    if batch.error_rows > 0 and not payload.skip_error_rows:
        raise HTTPException(
            status_code=400,
            detail="Batch contains validation errors; fix errors or set skip_error_rows=true",
        )

    factory = db.get(Factory, batch.factory_id)
    staged_rows = json.loads(batch.staged_rows_json or "[]")
    committed_count = 0

    for row in staged_rows:
        if row["status"] == "ERROR":
            continue
        data = row["cleaned_data"]
        specs = row.get("specs", [])

        existing_item = db.scalar(
            select(InventoryItem).where(
                InventoryItem.factory_id == batch.factory_id,
                InventoryItem.sku == data["sku"],
            )
        )
        if existing_item:
            if data["quantity_on_hand"] < existing_item.quantity_reserved:
                continue  # Protect active reservations
            existing_item.part_name = data["part_name"]
            existing_item.category_code = data["category_code"]
            existing_item.manufacturer = data["manufacturer"]
            existing_item.manufacturer_part_no = data["manufacturer_part_no"]
            existing_item.condition = data["condition"]
            existing_item.quantity_on_hand = data["quantity_on_hand"]
            existing_item.unit_of_measure = data["unit_of_measure"]
            existing_item.unit_price_estimate = data["unit_price_estimate"]
            existing_item.visibility_tier = data["visibility_tier"] or payload.visibility_tier_default
            existing_item.is_critical_safety_stock = data["is_critical_safety_stock"]
            existing_item.handling_lead_time_mins = data["handling_lead_time_mins"]
            existing_item.warehouse_zone = data["warehouse_zone"]
            existing_item.upload_batch_id = batch.id
            target_item = existing_item
            target_item.specs.clear()
            db.flush()
        else:
            target_item = InventoryItem(
                factory_id=batch.factory_id,
                upload_batch_id=batch.id,
                sku=data["sku"],
                part_name=data["part_name"],
                category_code=data["category_code"],
                manufacturer=data["manufacturer"],
                manufacturer_part_no=data["manufacturer_part_no"],
                condition=data["condition"],
                quantity_on_hand=data["quantity_on_hand"],
                quantity_reserved=0,
                unit_of_measure=data["unit_of_measure"],
                unit_price_estimate=data["unit_price_estimate"],
                currency=factory.currency if factory else "USD",
                visibility_tier=data["visibility_tier"] or payload.visibility_tier_default,
                is_critical_safety_stock=data["is_critical_safety_stock"],
                handling_lead_time_mins=data["handling_lead_time_mins"],
                warehouse_zone=data["warehouse_zone"],
                is_simulated=factory.is_simulated if factory else False,
            )
            db.add(target_item)
            db.flush()

        spec_keys: set[str] = set()
        for sp in specs:
            db.add(
                InventorySpec(
                    item_id=target_item.id,
                    spec_key=sp["spec_key"],
                    spec_value_raw=sp["spec_value_raw"],
                    spec_value_num=sp["spec_value_num"],
                    spec_value_text=sp["spec_value_text"],
                    unit_canonical=sp["unit_canonical"],
                    is_normalized=sp["is_normalized"],
                )
            )
            spec_keys.add(sp["spec_key"])

        target_item.spec_completeness_pct = compute_spec_completeness(target_item.category_code, spec_keys)
        committed_count += 1

    batch.status = "COMMITTED"
    batch.committed_at = datetime.now(timezone.utc)
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        factory_id=batch.factory_id,
        action="UPLOAD_BATCH_COMMITTED",
        entity_type="upload_batch",
        entity_id=str(batch.id),
        details={"filename": batch.filename, "committed_rows": committed_count},
    )
    db.commit()
    db.refresh(batch)
    return _serialize_batch(batch)


@router.get("", response_model=list[UploadBatchOut])
def list_uploads(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[UploadBatchOut]:
    """List upload batches for the current factory (or all for admin)."""
    stmt = select(UploadBatch).options(joinedload(UploadBatch.issues)).order_by(UploadBatch.created_at.desc())
    if current_user.role != "PLATFORM_ADMIN":
        stmt = stmt.where(UploadBatch.factory_id == current_user.factory_id)
    batches = db.scalars(stmt).unique().all()
    return [_serialize_batch(b) for b in batches]


@router.get("/{batch_id}", response_model=UploadBatchOut)
def get_upload_batch(
    batch_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UploadBatchOut:
    """Fetch a single staged or committed upload batch."""
    batch = db.scalar(
        select(UploadBatch).options(joinedload(UploadBatch.issues)).where(UploadBatch.id == batch_id)
    )
    if not batch:
        raise HTTPException(status_code=404, detail="Upload batch not found")
    if current_user.role != "PLATFORM_ADMIN" and batch.factory_id != current_user.factory_id:
        raise HTTPException(status_code=403, detail="Access denied")
    return _serialize_batch(batch)
