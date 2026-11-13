"""Train a Random Forest that scores a DOCUMENT UPLOAD as LOW / MEDIUM / HIGH risk.

Run:    python train_model.py
Output: risk_model.joblib  (overwrites the old model)

NOTE: the training data is SIMULATED (no real labeled fraud history exists yet).
State this in your write-up. If you later export real records with an outcome,
replace make_dataset() with a CSV load and keep everything else the same.
"""
import os
import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, confusion_matrix

HERE = os.path.dirname(os.path.abspath(__file__))

FEATURES = [
    "file_size_kb",          # size of the uploaded document
    "duplicate_hash_count",  # times this exact hash was submitted before
    "account_age_days",      # age of the uploader's account
    "uploads_last_hour",     # uploads by this user in the past hour
    "rejected_ratio",        # share (0-1) of this user's past documents rejected
    "hour",                  # hour of day (0-23)
]
LABELS = {0: "LOW", 1: "MEDIUM", 2: "HIGH"}

rng = np.random.default_rng(42)


def make_dataset(n=9000):
    """Three simulated user profiles: normal, somewhat suspicious, clearly suspicious."""
    profile = rng.choice(["normal", "odd", "bad"], n, p=[0.65, 0.2, 0.15])
    normal, odd, bad = (profile == "normal"), (profile == "odd"), (profile == "bad")

    def pick(a, b, c):
        return np.where(normal, a, np.where(odd, b, c))

    df = pd.DataFrame({
        "file_size_kb": pick(rng.lognormal(6.0, 1.0, n), rng.lognormal(6.5, 1.8, n),
                             rng.choice([rng.uniform(1, 4), rng.uniform(25000, 60000)], n)).round(1),
        "duplicate_hash_count": pick(rng.poisson(0.1, n), rng.poisson(1.0, n), rng.poisson(3.0, n)),
        "account_age_days": pick(rng.integers(30, 1200, n), rng.integers(0, 60, n), rng.integers(0, 5, n)),
        "uploads_last_hour": pick(rng.poisson(1.2, n), rng.poisson(4, n), rng.poisson(10, n)),
        "rejected_ratio": pick(rng.beta(1, 12, n), rng.beta(2, 6, n), rng.beta(5, 3, n)).round(3),
        "hour": pick(rng.integers(6, 23, n), rng.integers(0, 24, n), rng.integers(0, 6, n)),
    })

    # Simulated risk score used ONLY to label the training rows
    score = (
        np.clip(df.duplicate_hash_count, 0, 5) * 10
        + (df.account_age_days < 3) * 18
        + (df.account_age_days < 30) * 8
        + np.clip(df.uploads_last_hour - 4, 0, 12) * 4
        + df.rejected_ratio * 55
        + (df.file_size_kb > 20000) * 8
        + (df.file_size_kb < 5) * 8
        + df.hour.isin([0, 1, 2, 3, 4]) * 8
        + rng.normal(0, 6, n)  # noise so the model must generalise
    )
    df["risk"] = np.select([score >= 55, score >= 28], [2, 1], default=0)
    return df


if __name__ == "__main__":
    df = make_dataset()
    print("Class counts:\n", df.risk.map(LABELS).value_counts(), "\n")

    X, y = df[FEATURES], df["risk"]
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    model = RandomForestClassifier(
        n_estimators=150, max_depth=12, min_samples_leaf=5, class_weight="balanced", random_state=42
    )
    model.fit(X_train, y_train)

    pred = model.predict(X_test)
    print(classification_report(y_test, pred, target_names=list(LABELS.values())))
    print("Confusion matrix (rows=true, cols=predicted: LOW, MEDIUM, HIGH):")
    print(confusion_matrix(y_test, pred), "\n")

    print("Feature importance:")
    for name, imp in sorted(zip(FEATURES, model.feature_importances_), key=lambda t: -t[1]):
        print(f"  {name:22s} {imp:.3f}")

    joblib.dump(model, os.path.join(HERE, "risk_model.joblib"))
    print("\nSaved risk_model.joblib")
