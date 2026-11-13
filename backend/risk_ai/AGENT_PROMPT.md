I replaced my risk model. The Flask API in `v1/backend/risk_ai/` (app.py, risk_model.joblib) now scores a DOCUMENT UPLOAD, not a payment. Please update the Node backend and the React UI to use it. Do NOT modify app.py, train_model.py or risk_model.joblib.

API (Flask, port 5000, called only from the Node backend):
POST http://127.0.0.1:5000/predict, JSON body with 6 numeric fields:
- file_size_kb: size of the uploaded document in KB
- duplicate_hash_count: how many earlier documents in the database have the same document hash
- account_age_days: age of the uploader's account in days
- uploads_last_hour: the uploader's documents created in the hour before the document's createdAt, excluding the document being assessed
- rejected_ratio: rejected documents / total documents for this uploader, excluding the document being assessed (0 to 1, use 0 if none remain)
- hour: the local server hour from the document's createdAt (0-23)
Response: { "risk": "LOW"|"MEDIUM"|"HIGH", "confidence": 0-1, "probabilities": {...}, "reasons": ["..."] }
Missing/invalid fields return HTTP 400. GET /health returns {"status":"ok"}.

Tasks:
1. In the existing risk integration (aiAnalysisService.js, aiController.js and related files), remove the old fields (amount, wallet_age_days, tx_last_hour, is_blacklisted) and send the 6 fields above instead. Compute each from the existing Document and User models. Look at the models and tell me the exact field you used for each, especially "rejected" status and file size. If a field truly cannot be computed, tell me and do not invent it.
2. Return risk, confidence, probabilities and reasons to the frontend through the existing authenticated route.
3. In the UI (SearchPage.tsx or wherever the risk result is shown): show LOW/MEDIUM/HIGH with green/orange/red, the confidence as a percentage, and the reasons as a short bulleted list. Remove the old "proxy-based estimate" note about wallets and replace it with: "Risk estimated from upload behaviour by a machine-learning model trained on simulated data."
4. Keep the error handling: if Flask is down or returns an error, show "Risk service unavailable" and do not crash. Add a 5 second timeout to the request.
5. Keep ports as they are: Flask 5000, Node 5001.
6. Update README: how to start the risk AI (cd risk_ai, pip install -r requirements.txt, python app.py), that it must be running with the backend, and what the six inputs mean.
7. Update the existing backend test if it references the old fields, then run backend tests and the frontend build and tell me the results.

At the end, list every file you changed and the field mapping you used.
