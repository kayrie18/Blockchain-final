const RISK_SERVICE_URL = "http://127.0.0.1:5000/predict";
const RISK_LEVELS = new Set(["LOW", "MEDIUM", "HIGH"]);
const PROBABILITY_KEYS = ["LOW", "MEDIUM", "HIGH"];

function createRiskError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function validateRiskInput(input) {
  const values = {
    file_size_kb: input?.fileSizeKb,
    duplicate_hash_count: input?.duplicateHashCount,
    account_age_days: input?.accountAgeDays,
    uploads_last_hour: input?.uploadsLastHour,
    rejected_ratio: input?.rejectedRatio,
    hour: input?.hour ?? new Date().getHours(),
  };

  if (
    !Number.isFinite(values.file_size_kb) ||
    values.file_size_kb < 0 ||
    !Number.isInteger(values.duplicate_hash_count) ||
    values.duplicate_hash_count < 0 ||
    !Number.isFinite(values.account_age_days) ||
    values.account_age_days < 0 ||
    !Number.isInteger(values.uploads_last_hour) ||
    values.uploads_last_hour < 0 ||
    !Number.isFinite(values.rejected_ratio) ||
    values.rejected_ratio < 0 ||
    values.rejected_ratio > 1 ||
    !Number.isInteger(values.hour) ||
    values.hour < 0 ||
    values.hour > 23
  ) {
    throw createRiskError("Risk prediction inputs are invalid", 400);
  }

  return values;
}

function mapDocumentRecordToRiskInput({
  fileSizeBytes,
  duplicateHashCount,
  accountCreatedAt,
  documentCreatedAt,
  uploadsLastHour,
  rejectedDocumentCount,
  totalDocumentCount,
  now = new Date(),
}) {
  const accountCreatedTime = accountCreatedAt == null ? Number.NaN : new Date(accountCreatedAt).getTime();
  const documentCreatedTime = documentCreatedAt == null ? Number.NaN : new Date(documentCreatedAt).getTime();
  if (
    !Number.isFinite(fileSizeBytes) ||
    fileSizeBytes < 0 ||
    !Number.isInteger(duplicateHashCount) ||
    duplicateHashCount < 0 ||
    !Number.isFinite(accountCreatedTime) ||
    !Number.isFinite(documentCreatedTime) ||
    !Number.isInteger(uploadsLastHour) ||
    uploadsLastHour < 0 ||
    !Number.isInteger(rejectedDocumentCount) ||
    rejectedDocumentCount < 0 ||
    !Number.isInteger(totalDocumentCount) ||
    totalDocumentCount < 0 ||
    rejectedDocumentCount > totalDocumentCount
  ) {
    throw createRiskError("Risk prediction inputs are unavailable for this document", 409);
  }

  return {
    fileSizeKb: fileSizeBytes / 1024,
    duplicateHashCount,
    accountAgeDays: Math.max(0, (now.getTime() - accountCreatedTime) / (24 * 60 * 60 * 1000)),
    uploadsLastHour,
    rejectedRatio: totalDocumentCount === 0 ? 0 : rejectedDocumentCount / totalDocumentCount,
    hour: new Date(documentCreatedTime).getHours(),
  };
}

function buildDocumentRiskQueries({ document, uploaderId }) {
  const documentCreatedAt = new Date(document.createdAt);
  if (!Number.isFinite(documentCreatedAt.getTime())) {
    throw createRiskError("Risk prediction inputs are unavailable for this document", 409);
  }

  return {
    uploadsLastHour: {
      uploadedBy: uploaderId,
      _id: { $ne: document._id },
      createdAt: {
        $gte: new Date(documentCreatedAt.getTime() - 60 * 60 * 1000),
        $lt: documentCreatedAt,
      },
    },
    totalDocuments: {
      uploadedBy: uploaderId,
      _id: { $ne: document._id },
    },
    rejectedDocuments: {
      uploadedBy: uploaderId,
      _id: { $ne: document._id },
      status: "rejected",
    },
    duplicateHash: {
      _id: { $ne: document._id },
      sha256Hash: document.sha256Hash,
      $or: [
        { createdAt: { $lt: documentCreatedAt } },
        { createdAt: documentCreatedAt, _id: { $lt: document._id } },
      ],
    },
  };
}

function validateRiskResponse(value) {
  const confidence = value?.confidence;
  const probabilities = value?.probabilities;

  if (
    !RISK_LEVELS.has(value?.risk) ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 1 ||
    !probabilities ||
    !Array.isArray(value?.reasons) ||
    value.reasons.some((reason) => typeof reason !== "string") ||
    PROBABILITY_KEYS.some(
      (key) =>
        !Number.isFinite(probabilities[key]) ||
        probabilities[key] < 0 ||
        probabilities[key] > 1
    )
  ) {
    throw createRiskError("Risk service returned an invalid response", 502);
  }

  return {
    risk: value.risk,
    confidence,
    probabilities: Object.fromEntries(
      PROBABILITY_KEYS.map((key) => [key, probabilities[key]])
    ),
    reasons: value.reasons,
  };
}

async function getRisk(tx) {
  const body = validateRiskInput(tx);
  let response;

  try {
    response = await fetch(RISK_SERVICE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
  } catch (error) {
    console.error("Risk service request failed:", error.message);
    throw createRiskError("Risk service unavailable", 503);
  }

  if (!response.ok) {
    console.error(`Risk service returned HTTP ${response.status}`);
    throw createRiskError("Risk service unavailable", 503);
  }

  let prediction;
  try {
    prediction = await response.json();
    return validateRiskResponse(prediction);
  } catch (error) {
    console.error("Risk service returned an invalid response:", error.message);
    throw createRiskError("Risk service unavailable", 503);
  }
}

module.exports = {
  buildDocumentRiskQueries,
  getRisk,
  mapDocumentRecordToRiskInput,
  validateRiskInput,
  validateRiskResponse,
};
