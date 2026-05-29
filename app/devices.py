from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Device:
    id: str
    label: str
    kind: str  # "desktop_browser" | "mobile_browser" | "android_emulator" (parked)
    viewport: tuple[int, int]
    user_agent: str | None
    is_mobile: bool = False
    device_scale_factor: float = 1.0


DESKTOP_CHROME = Device(
    id="desktop_chrome",
    label="Desktop Chrome",
    kind="desktop_browser",
    viewport=(1024, 768),
    user_agent=None,
    is_mobile=False,
    device_scale_factor=1.0,
)

MOBILE_CHROME = Device(
    id="mobile_chrome",
    label="Mobile Chrome (iPhone 14)",
    kind="mobile_browser",
    viewport=(390, 844),
    user_agent=(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) "
        "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"
    ),
    is_mobile=True,
    device_scale_factor=3.0,
)

# Parked: Android emulator support exists in mobile_tools.py + the older
# runner code path. Re-enable by adding to DEVICES below.
PIXEL_7_AVD = Device(
    id="pixel_7_api34",
    label="Pixel 7 · Android 14",
    kind="android_emulator",
    viewport=(1080, 2400),
    user_agent=None,
)


DEVICES: dict[str, Device] = {
    DESKTOP_CHROME.id: DESKTOP_CHROME,
    MOBILE_CHROME.id: MOBILE_CHROME,
}


def get_device(device_id: str) -> Device:
    if device_id not in DEVICES:
        raise ValueError(f"Unknown device: {device_id}. Known: {list(DEVICES.keys())}")
    return DEVICES[device_id]


def list_devices() -> list[dict]:
    return [
        {
            "id": d.id,
            "label": d.label,
            "kind": d.kind,
            "viewport": list(d.viewport),
            "is_mobile": d.is_mobile,
        }
        for d in DEVICES.values()
    ]
