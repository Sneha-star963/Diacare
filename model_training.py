"""
DiaCare - Model training
------------------------
Trains Logistic Regression (primary, interpretable) and Random Forest
(comparison) on all 8 Pima features. Saves both models, the scaler,
and feature medians used for imputing missing Insulin / SkinThickness
values at predict time. Also saves evaluation metrics (accuracy,
precision, recall) shown on the result page.
"""

import os
import json
import joblib
import numpy as np
import pandas as pd

from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, confusion_matrix
)

DATA_PATH = "diabetes.csv"
MODEL_DIR = "models"
os.makedirs(MODEL_DIR, exist_ok=True)

FEATURES = [
    "Pregnancies", "Glucose", "BloodPressure", "SkinThickness",
    "Insulin", "BMI", "DiabetesPedigreeFunction", "Age",
]


def load_and_clean():
    df = pd.read_csv(DATA_PATH)

    # Physiologically invalid zeros -> median imputation
    for col in ["Glucose", "BloodPressure", "SkinThickness", "Insulin", "BMI"]:
        df[col] = df[col].replace(0, np.nan)
        df[col] = df[col].fillna(df[col].median())

    return df


def main():
    df = load_and_clean()
    X = df[FEATURES]
    y = df["Outcome"]

    # Medians for predict-time imputation of optional fields
    medians = {col: float(X[col].median()) for col in FEATURES}

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    # Logistic Regression (primary) -- needs scaling
    scaler = StandardScaler()
    X_train_s = scaler.fit_transform(X_train)
    X_test_s = scaler.transform(X_test)

    lr = LogisticRegression(max_iter=1000)
    lr.fit(X_train_s, y_train)
    lr_pred = lr.predict(X_test_s)

    # Random Forest (comparison) -- no scaling
    rf = RandomForestClassifier(n_estimators=200, random_state=42)
    rf.fit(X_train, y_train)
    rf_pred = rf.predict(X_test)

    def metrics(y_true, y_pred):
        return {
            "accuracy":  round(accuracy_score(y_true, y_pred), 3),
            "precision": round(precision_score(y_true, y_pred), 3),
            "recall":    round(recall_score(y_true, y_pred), 3),
        }

    lr_m = metrics(y_test, lr_pred)
    rf_m = metrics(y_test, rf_pred)

    print("=" * 50)
    print("DiaCare training results")
    print("=" * 50)
    print("Logistic Regression:", lr_m)
    print("Confusion matrix:\n", confusion_matrix(y_test, lr_pred))
    print("Random Forest     :", rf_m)
    print("Confusion matrix:\n", confusion_matrix(y_test, rf_pred))

    joblib.dump(lr, os.path.join(MODEL_DIR, "lr_model.pkl"))
    joblib.dump(rf, os.path.join(MODEL_DIR, "rf_model.pkl"))
    joblib.dump(scaler, os.path.join(MODEL_DIR, "scaler.pkl"))

    meta = {
        "features": FEATURES,
        "medians":  medians,
        "metrics":  {"logistic_regression": lr_m, "random_forest": rf_m},
    }
    with open(os.path.join(MODEL_DIR, "meta.json"), "w") as f:
        json.dump(meta, f, indent=2)

    print("Saved: models/lr_model.pkl, rf_model.pkl, scaler.pkl, meta.json")


if __name__ == "__main__":
    main()
