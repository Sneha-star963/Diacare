# DiaCare — Smart Diabetes Risk Checker

A friendly diabetes-risk screening web app built with Flask + scikit-learn.
Works for adults (18+) and children (<18) using separate logic paths.

---

## Folder structure

```
DiaCare/
├── app.py                  # Flask app (routes + /predict API)
├── model_training.py       # Trains LR + RF, picks best, saves model
├── predict.py              # Adult/child prediction helpers
├── requirements.txt
├── diabetes.csv            # Pima dataset (you must download — see below)
├── models/                 # Saved model + scaler (created by training)
│   ├── best_model.pkl
│   ├── scaler.pkl
│   └── model_info.txt
├── templates/
│   └── index.html          # Single-page UI
└── static/
    ├── style.css           # Warm health-startup styling
    └── script.js           # Form logic + BMI calc + fetch /predict
```

---

## Dataset

Uses the **Pima Indians Diabetes Dataset**.
Download `diabetes.csv` and place it in the project root (same folder as `app.py`).

Common sources:
- Kaggle: https://www.kaggle.com/datasets/uciml/pima-indians-diabetes-database

Expected columns:

```
Pregnancies, Glucose, BloodPressure, SkinThickness, Insulin,
BMI, DiabetesPedigreeFunction, Age, Outcome
```

The training script auto-derives a `FamilyHistory` flag from
`DiabetesPedigreeFunction > 0.5`, since Pima has no direct family-history column.

---

## How to run

```bash
# 1. Install dependencies
pip install -r requirements.txt

# 2. Train the models (prints accuracy + confusion matrix)
python model_training.py

# 3. Start the Flask server
python app.py
```

Then open: **http://127.0.0.1:5000**

---

## How the frontend connects to the backend

1. `app.py` serves `templates/index.html` on `GET /`.
2. The user fills the form; `static/script.js` builds a JSON payload.
3. JS calls `fetch("/predict", { method: "POST", body: JSON... })`.
4. `app.py → /predict` validates inputs, calls `predict.py` (adult or child),
   and returns JSON `{ risk, probability, explanation, bmi_used, model_used }`.
5. `script.js` renders the result card with colors for Low / Medium / High risk.

---

## Notes on the child path

- The Pima dataset is built from adult female records.
- The child path reuses the trained model but **forces `pregnancies = 0`**
  and adds a clear disclaimer that it is a screening tool, not a diagnosis.

---

## Disclaimer

> This app is only a screening tool and **not a medical diagnosis**.
> Please consult a qualified doctor for proper advice.
