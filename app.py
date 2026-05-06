"""
DiaCare - Flask application
---------------------------
Routes:
    GET  /                -> index.html (single-page UI)
    POST /predict/adult   -> run prediction for age >= 18
    POST /predict/child   -> run prediction for age < 18 (with warnings)

Child path forces Pregnancies = 0 and adds screening-only notes.
Backend imputes missing Insulin / SkinThickness with dataset medians.
"""

from flask import Flask, render_template, request, jsonify
from predict import predict_all, FEATURES

app = Flask(__name__)
# Disable static-file caching during development so CSS/JS changes show up
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0


@app.route("/")
def home():
    return render_template("index.html")


def _collect_payload(data, force_pregnancies_zero=False):
    """Build a dict in the order FEATURES expects from the incoming JSON."""
    row = {}
    for f in FEATURES:
        row[f] = data.get(f, "")
    if force_pregnancies_zero:
        row["Pregnancies"] = 0
    return row


def _validate_required(row):
    """Only the 6 always-visible fields are mandatory."""
    required = ["Glucose", "BloodPressure", "BMI", "Age", "DiabetesPedigreeFunction"]
    for k in required:
        v = row.get(k)
        if v in (None, ""):
            return f"Missing field: {k}"
        try:
            if float(v) <= 0 and k != "DiabetesPedigreeFunction":
                return f"Invalid value for {k}"
        except (TypeError, ValueError):
            return f"Invalid number for {k}"
    return None


@app.route("/predict/adult", methods=["POST"])
def predict_adult():
    data = request.get_json(silent=True) or {}
    row = _collect_payload(data)
    err = _validate_required(row)
    if err:
        return jsonify({"ok": False, "error": err}), 400

    result = predict_all(row)
    result["ok"] = True
    result["mode"] = "adult"
    result["glucose_estimated"] = bool(data.get("glucose_estimated", False))
    return jsonify(result)


@app.route("/predict/child", methods=["POST"])
def predict_child():
    data = request.get_json(silent=True) or {}
    # Children cannot have pregnancies; force 0 regardless of input
    row = _collect_payload(data, force_pregnancies_zero=True)
    err = _validate_required(row)
    if err:
        return jsonify({"ok": False, "error": err}), 400

    result = predict_all(row)
    result["ok"] = True
    result["mode"] = "child"
    result["glucose_estimated"] = bool(data.get("glucose_estimated", False))
    result["child_warnings"] = [
        "This prediction is based on adult data and may not be fully accurate for children.",
        "This is a rough indication, not a medical diagnosis.",
        "Please consult a pediatrician for proper evaluation.",
    ]
    return jsonify(result)


if __name__ == "__main__":
    app.run(debug=True, port=5000)
