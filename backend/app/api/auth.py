"""Authentication and factory registration endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, record_audit_log
from app.database import get_db
from app.models.factory import Factory, User
from app.schemas.auth import (
    LoginRequest,
    RegisterFactoryRequest,
    TokenResponse,
    UserResponse,
)
from app.services.auth_service import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_factory_and_user(payload: RegisterFactoryRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Register a new real (non-simulated) MSME factory and its initial user."""
    existing_email = db.scalar(select(User).where(User.email == payload.email.lower()))
    if existing_email:
        raise HTTPException(status_code=400, detail="Email is already registered")

    existing_reg = db.scalar(
        select(Factory).where(Factory.registration_code == payload.registration_code.strip().upper())
    )
    if existing_reg:
        raise HTTPException(status_code=400, detail="Factory registration code already exists")

    factory = Factory(
        name=payload.factory_name.strip(),
        registration_code=payload.registration_code.strip().upper(),
        industry_sector=payload.industry_sector.strip(),
        city=payload.city.strip(),
        state=payload.state.strip(),
        address=payload.address.strip(),
        latitude=payload.latitude,
        longitude=payload.longitude,
        operating_hours=payload.operating_hours.strip(),
        emergency_dispatch_available=payload.emergency_dispatch_available,
        default_downtime_cost_per_hr=payload.default_downtime_cost_per_hr,
        currency=payload.currency.upper(),
        contact_name=payload.full_name.strip(),
        contact_phone=payload.contact_phone.strip(),
        contact_email=payload.email.lower(),
        verification_status="UNVERIFIED",  # New MSMEs start UNVERIFIED until onboarding review
        selected_plan="STARTER",
        is_simulated=False,
    )
    db.add(factory)
    db.flush()

    user = User(
        factory_id=factory.id,
        full_name=payload.full_name.strip(),
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    db.flush()

    record_audit_log(
        db,
        actor_user_id=user.id,
        factory_id=factory.id,
        action="FACTORY_REGISTERED",
        entity_type="factory",
        entity_id=str(factory.id),
        details={"factory_name": factory.name, "is_simulated": False},
    )
    db.commit()

    user_loaded = db.scalar(
        select(User).options(joinedload(User.factory)).where(User.id == user.id)
    )
    token = create_access_token(
        subject=str(user.id),
        extra_claims={"role": user.role, "factory_id": user.factory_id},
    )
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user_loaded))


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Authenticate an existing user and issue a bearer token."""
    user = db.scalar(
        select(User)
        .options(joinedload(User.factory))
        .where(User.email == payload.email.lower())
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")

    token = create_access_token(
        subject=str(user.id),
        extra_claims={"role": user.role, "factory_id": user.factory_id},
    )
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> UserResponse:
    """Return authenticated user profile and associated factory."""
    user_loaded = db.scalar(
        select(User).options(joinedload(User.factory)).where(User.id == current_user.id)
    )
    return UserResponse.model_validate(user_loaded)
