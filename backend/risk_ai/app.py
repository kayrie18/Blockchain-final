"""Risk prediction API for document uploads.

Run:  python app.py        (listens on http://127.0.0.1:5000)
POST /predict  JSON: file_size_kb, duplicate_hash_count, account_age_days,
                     uploads_last_hour, rejected_ratio, hour
"""
import os
import joblib
import pandas as pd
from flask import Flask, jsonify, request

HERE = os.path.dirname(os.path.abspath(__file__))
FEATURES = [
    "file_size_kb", "duplicate_hash_count", "account_age_days",
    "uploads_last_hour", "rejected_ratio", "hour",
]
LABELS = {0: "LOW", 1: "MEDIUM", 2: "HIGH"}

app = Flask(__name__)
model = joblib.load(os.path.join(HERE, "risk_model.joblib"))
# No CORS header on purpose: only your Node backend calls this API (server to server).


def explain(d):
    """Plain-language reasons shown next to the prediction."""
    r = []
    if d["duplicate_hash_count"] >= 1: r.append("Document hash was submitted before")
    if d["account_age_days"] < 3: r.append("Very new account")
    elif d["account_age_days"] < 30: r.append("New account")
    if d["uploads_last_hour"] > 4: r.append("Many uploads in the last hour")
    if d["rejected_ratio"] >= 0.3: r.append("High share of past documents rejected")
    if d["file_size_kb"] > 20000: r.append("Unusually large file")
    if d["file_size_kb"] < 5: r.append("Unusually small file")
    if 0 <= d["hour"] < 5: r.append("Upload at an unusual hour")
    return r


@app.route("/health")
def health():
    return jsonify(status="ok")


@app.route("/predict", methods=["POST"])
def predict():
    data = request.get_json(silent=True) or {}
    try:
        clean = {f: float(data[f]) for f in FEATURES}
    except (KeyError, ValueError, TypeError) as e:
        return jsonify(error=f"Missing or invalid field: {e}", required=FEATURES), 400

    row = pd.DataFrame([clean])[FEATURES]
    probs = model.predict_proba(row)[0]
    pred = int(model.predict(row)[0])
    return jsonify(
        risk=LABELS[pred],
        confidence=round(float(probs[list(model.classes_).index(pred)]), 3),
        probabilities={LABELS[int(c)]: round(float(p), 3)
                       for c, p in zip(model.classes_, probs)},
        reasons=explain(clean),
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
