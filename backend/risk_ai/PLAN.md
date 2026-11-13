# Risk AI v2 - plan

Goal: replace the payment-style risk model with one that fits the document-integrity project, and wire it into the existing Node backend and React UI.

## What changes
| Step | What | Who |
|---|---|---|
| 1 | Replace the files in `v1/backend/risk_ai/` with the four files in this folder | you |
| 2 | Retrain: `python train_model.py` (optional, a trained `risk_model.joblib` is included) | you |
| 3 | Start the AI: `python app.py` (port 5000) | you |
| 4 | Paste `AGENT_PROMPT.md` into the VS Code agent so the Node backend and UI use the new fields | agent |
| 5 | Start Node backend (port 5001) and frontend, upload a test document, check the risk label and reasons | you |
| 6 | Test the failure case: stop Flask, confirm the UI shows "Risk service unavailable" | you |

## New model inputs (all computable from the database)
file_size_kb, duplicate_hash_count, account_age_days, uploads_last_hour, rejected_ratio, hour

## API
POST http://127.0.0.1:5000/predict returns:
{ risk, confidence, probabilities: {LOW, MEDIUM, HIGH}, reasons: [..] }
GET /health returns {"status":"ok"}

## Results (simulated test set, 1800 rows)
Accuracy about 93%. HIGH precision 1.00 / recall 0.92. MEDIUM is weakest (precision about 0.61, recall 0.94).

## What to say in your write-up
- The training data is simulated: labels come from a scoring rule plus noise, because no real labeled fraud history exists. Accuracy therefore shows the model learned the pattern, not that it catches real fraud.
- Model: Random Forest (150 trees), class-balanced. Report the confusion matrix and feature importances that train_model.py prints.
- The Flask API is only called by the Node backend (no open CORS).
- Future work: retrain on real exported records (approved/rejected outcomes) with the same features.

## Before submitting
- Revoke the old Gemini key in Google AI Studio (it stays in git history if it was ever pushed).
- Fix the 4 lint errors in QRCodeDisplay.tsx and UI.tsx.
- Make sure risk_model.joblib and requirements.txt are committed.
