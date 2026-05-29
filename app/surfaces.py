from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Surface:
    id: str
    label: str
    viewport: tuple[int, int]
    device_scale_factor: float
    user_agent: str | None
    is_mobile: bool


DESKTOP = Surface(
    id="desktop",
    label="Desktop web",
    viewport=(1440, 900),
    device_scale_factor=1.0,
    user_agent=None,
    is_mobile=False,
)

MOBILE_WEB_IPHONE = Surface(
    id="mobile_web",
    label="Mobile web (iPhone)",
    viewport=(390, 844),
    device_scale_factor=3.0,
    user_agent=(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) "
        "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"
    ),
    is_mobile=True,
)

SURFACES: dict[str, Surface] = {
    DESKTOP.id: DESKTOP,
    MOBILE_WEB_IPHONE.id: MOBILE_WEB_IPHONE,
}


def get_surface(surface_id: str) -> Surface:
    surface = SURFACES.get(surface_id)
    if not surface:
        raise ValueError(f"Unknown surface: {surface_id}. Known: {list(SURFACES.keys())}")
    return surface


def list_surfaces() -> list[dict]:
    return [
        {
            "id": s.id,
            "label": s.label,
            "viewport": list(s.viewport),
            "is_mobile": s.is_mobile,
        }
        for s in SURFACES.values()
    ]
