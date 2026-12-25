from __future__ import annotations

from pathlib import Path

import pytest

from modules.config import SAMPLE_LITE_DIR, get_espi_feed_path, get_hetman_lite_dir

REPO_ROOT = Path(__file__).resolve().parents[1]


def test_config_defaults_to_sample_dir_and_honors_env_override(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.delenv("HETMAN_LITE_DIR", raising=False)
    monkeypatch.delenv("HETMAN_ESPI_PATH", raising=False)
    custom = tmp_path / "custom_lite"
    monkeypatch.setenv("HETMAN_LITE_DIR", str(custom))

    assert get_hetman_lite_dir() == custom
    assert get_espi_feed_path() == custom / "data_cache" / "espi_feed_ALL.json"
    assert get_hetman_lite_dir(tmp_path / "explicit") == tmp_path / "explicit"
    assert SAMPLE_LITE_DIR == REPO_ROOT / "data" / "sample_hetman_lite"


def test_no_hardcoded_c_hetmanlite_paths_in_python_sources() -> None:
    offenders: list[str] = []
    for folder in ("modules", "tests"):
        for pyf in (REPO_ROOT / folder).rglob("*.py"):
            if pyf.name == "test_config.py":
                continue
            txt = pyf.read_text(encoding="utf-8", errors="ignore")
            if "C:\\HetmanLite" in txt or "C:/HetmanLite" in txt:
                offenders.append(str(pyf.relative_to(REPO_ROOT)))
    assert not offenders, f"Hardcoded C:\\HetmanLite found in: {offenders}"
