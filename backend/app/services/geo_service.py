"""Geospatial distance and regional industrial corridor transit estimation."""

import math

from app.config import get_settings

EARTH_RADIUS_KM = 6371.0


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance between two WGS84 coordinates in kilometers."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return EARTH_RADIUS_KM * c


def estimate_road_distance_and_transit(
    lat1: float,
    lon1: float,
    lat2: float,
    lon2: float,
) -> tuple[float, int]:
    """Estimate road distance (km) and transit duration (minutes) without paid routing APIs."""
    settings = get_settings()
    crow_km = haversine_km(lat1, lon1, lat2, lon2)
    road_km = round(crow_km * settings.road_tortuosity_factor, 2)
    if road_km < 0.2:
        return 0.2, 5
    transit_mins = max(8, int(round((road_km / settings.average_corridor_speed_kmh) * 60.0)))
    return road_km, transit_mins
