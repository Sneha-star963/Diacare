"""
DiaCare - Prediction helpers
----------------------------
Loads both models, fills missing Insulin / SkinThickness with dataset
medians, and returns results from Logistic Regression (primary) and
Random Forest (comparison). Adult and child paths share the model;
child path forces Pregnancies = 0 and adds screening-only notes.
"""

import os
import json
import joblib
import numpy as np

MODEL_DIR = "models"

_lr = joblib.load(os.path.join(MODEL_DIR, "lr_model.pkl"))
_rf = joblib.load(os.path.join(MODEL_DIR, "rf_model.pkl"))
_scaler = joblib.load(os.path.join(MODEL_DIR, "scaler.pkl"))
with open(os.path.join(MODEL_DIR, "meta.json")) as f:
    _meta = json.load(f)

FEATURES = _meta["features"]
MEDIANS = _meta["medians"]
METRICS = _meta["metrics"]


def _risk_from_prob(prob):
    """Return (label, bucket) from probability."""
    if prob < 0.30:
        return "Low Risk", "low"
    if prob <= 0.60:
        return "Moderate Risk", "moderate"
    return "High Risk", "high"


def _impute(row, auto_filled):
    """Fill missing optional fields with dataset medians."""
    for col in ("Insulin", "SkinThickness"):
        v = row.get(col)
        if v is None or v == "" or float(v) <= 0:
            row[col] = MEDIANS[col]
            auto_filled.append(col)
        else:
            row[col] = float(v)
    return row


def _vector(row):
    """Build the feature vector in training-time order."""
    return np.array([[float(row[f]) for f in FEATURES]])


def predict_all(raw_input):
    """
    Run both models and return a full result payload for the UI.

    raw_input: dict with keys matching FEATURES. Insulin / SkinThickness
    may be missing or zero; they get imputed with medians.
    """
    auto_filled = []
    row = _impute(dict(raw_input), auto_filled)
    x = _vector(row)

    x_scaled = _scaler.transform(x)

    lr_prob = float(_lr.predict_proba(x_scaled)[0][1])
    rf_prob = float(_rf.predict_proba(x)[0][1])

    lr_label = int(lr_prob >= 0.5)
    rf_label = int(rf_prob >= 0.5)

    risk_label, risk_bucket = _risk_from_prob(lr_prob)

    return {
        "risk": risk_label,
        "risk_bucket": risk_bucket,
        "probability": round(lr_prob * 100, 1),
        "primary": {
            "name": "Logistic Regression",
            "label": "Diabetic" if lr_label == 1 else "Non-Diabetic",
            "probability": round(lr_prob * 100, 1),
            "metrics": METRICS["logistic_regression"],
        },
        "comparison": {
            "name": "Random Forest",
            "label": "Diabetic" if rf_label == 1 else "Non-Diabetic",
            "probability": round(rf_prob * 100, 1),
            "metrics": METRICS["random_forest"],
        },
        "models_agree": lr_label == rf_label,
        "auto_filled": auto_filled,         # names of fields filled with medians
        "medians_used": {k: MEDIANS[k] for k in auto_filled},
        "inputs_used": {f: row[f] for f in FEATURES},
    }
