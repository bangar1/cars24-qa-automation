"""Helpers for working with APK files: detecting if a build_url is an APK,
extracting package name + launchable activity via `aapt`.
"""

from __future__ import annotations

import json as _json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from urllib.parse import urlparse

from .config import logger

ANDROID_HOME = os.environ.get(
    "ANDROID_HOME", "/opt/homebrew/share/android-commandlinetools"
)


def is_apk_target(build_url: str) -> bool:
    """True if the build_url points to a local APK file (vs. a web URL)."""
    if not build_url:
        return False
    parsed = urlparse(build_url)
    if parsed.scheme in ("http", "https"):
        return False
    if build_url.lower().endswith((".apk", ".apkm", ".apks", ".xapk")):
        return True
    expanded = os.path.expanduser(build_url)
    return Path(expanded).exists() and Path(expanded).suffix.lower() == ".apk"


def resolve_apk_path(build_url: str) -> str:
    """Return an absolute path for the APK, expanding ~ and resolving symlinks."""
    return str(Path(os.path.expanduser(build_url)).resolve())


def _find_aapt() -> str | None:
    """Locate the aapt binary inside ANDROID_HOME/build-tools/*."""
    bt_root = Path(ANDROID_HOME) / "build-tools"
    if not bt_root.exists():
        return shutil.which("aapt")
    candidates = sorted(bt_root.glob("*/aapt"), reverse=True)
    if candidates:
        return str(candidates[0])
    return shutil.which("aapt")


def _extract_xapk_base(xapk_path: str) -> tuple[str, dict | None]:
    """Open an .xapk archive, extract the base APK to a temp file, return its path + xapk manifest.

    A .xapk is a zip containing a base apk + per-language/density/abi split apks.
    The base APK is the largest .apk that isn't named `config.*.apk`.
    """
    temp_dir = tempfile.mkdtemp(prefix="xapk_")
    with zipfile.ZipFile(xapk_path) as zf:
        names = zf.namelist()
        meta: dict | None = None
        if "manifest.json" in names:
            with zf.open("manifest.json") as f:
                try:
                    meta = _json.load(f)
                except Exception:
                    meta = None

        bases = [n for n in names if n.endswith(".apk") and not n.startswith("config.")]
        if not bases:
            bases = [n for n in names if n.endswith(".apk")]
        if not bases:
            raise ValueError("no apk inside xapk")
        bases.sort(key=lambda n: zf.getinfo(n).file_size, reverse=True)
        zf.extract(bases[0], temp_dir)
        return str(Path(temp_dir) / bases[0]), meta


def parse_apk_metadata(apk_path: str) -> dict[str, str | None]:
    """Run `aapt dump badging` on the APK and pull out package + launchable activity.

    Supports .apk and .xapk. For .xapk we transparently extract the base APK first.
    """
    aapt = _find_aapt()
    if not aapt:
        logger.warning("aapt not found — cannot parse APK metadata")
        return {"package": None, "activity": None, "label": None, "version": None}

    actual_apk = apk_path
    temp_root: str | None = None
    xapk_meta: dict | None = None
    if apk_path.lower().endswith((".xapk", ".apkm", ".apks")):
        try:
            actual_apk, xapk_meta = _extract_xapk_base(apk_path)
            temp_root = str(Path(actual_apk).parent)
        except Exception as exc:
            logger.error("failed to extract xapk %s: %s", apk_path, exc)
            return {"package": None, "activity": None, "label": None, "version": None}

    try:
        out = subprocess.check_output(
            [aapt, "dump", "badging", actual_apk],
            text=True,
            stderr=subprocess.STDOUT,
            timeout=20,
        )
    except subprocess.CalledProcessError as exc:
        logger.error("aapt dump badging failed: %s", exc.output[:300])
        if temp_root:
            shutil.rmtree(temp_root, ignore_errors=True)
        return {"package": None, "activity": None, "label": None, "version": None}
    except subprocess.TimeoutExpired:
        logger.error("aapt timed out reading %s", apk_path)
        if temp_root:
            shutil.rmtree(temp_root, ignore_errors=True)
        return {"package": None, "activity": None, "label": None, "version": None}

    package = activity = label = version = None
    for line in out.splitlines():
        if line.startswith("package:"):
            m = re.search(r"name='([^']+)'", line)
            if m:
                package = m.group(1)
            v = re.search(r"versionName='([^']+)'", line)
            if v:
                version = v.group(1)
        elif line.startswith("launchable-activity:"):
            m = re.search(r"name='([^']+)'", line)
            if m:
                activity = m.group(1)
        elif line.startswith("application-label:") or line.startswith("application:"):
            m = re.search(r"label='([^']+)'", line)
            if m and not label:
                label = m.group(1)

    if temp_root:
        shutil.rmtree(temp_root, ignore_errors=True)

    # XAPK manifest can fill in missing fields
    if xapk_meta:
        package = package or xapk_meta.get("package_name")
        version = version or xapk_meta.get("version_name")
        label = label or xapk_meta.get("name")

    return {"package": package, "activity": activity, "label": label, "version": version}
