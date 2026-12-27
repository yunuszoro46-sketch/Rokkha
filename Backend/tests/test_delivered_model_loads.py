"""
The delivered model must load with the default settings and the real model folder.

A test fixture writes its own small model, so this check uses the files in data/models directly: if a setting
points the backend at a model file that does not exist, every prediction would quietly become "no model".

Run from the Backend folder:  python -m pytest tests/test_delivered_model_loads.py -v
"""

import json
from pathlib import Path

from app.core.config import Settings, settings
from app.modules.prediction import repository

MODELS = Path(__file__).resolve().parents[1] / "data" / "models"


def test_default_settings_load_the_delivered_model(monkeypatch):

    # The shipped default (the test session itself runs the Bangladesh-day pipeline, see conftest.py).
    assert Settings.model_fields["OBSERVED_DATA_VERSION"].default == "utc"
    monkeypatch.setattr(settings, "OBSERVED_DATA_VERSION", "utc")
    monkeypatch.setattr(repository, "MODEL_DIR", MODELS)
    monkeypatch.setitem(repository._loaded, "key", None)
    meta = json.loads((MODELS / "flood_model.meta.json").read_text())

    loaded = repository.load_model()
    assert loaded is not None, "the backend would serve no model"
    assert loaded["meta"]["model_version"] == meta["model_version"]
