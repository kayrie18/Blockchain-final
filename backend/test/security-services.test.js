const { afterEach, test } = require("node:test");
const assert = require("node:assert/strict");

const {
  buildDocumentRiskQueries,
  getRisk,
  mapDocumentRecordToRiskInput,
  validateRiskInput,
  validateRiskResponse,
} = require("../src/services/aiAnalysisService");
const { sendSha256HashEmail, sendSha256HashesEmail } = require("../src/services/emailService");

const environmentKeys = ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"];
const previousEnvironment = Object.fromEntries(environmentKeys.map((key) => [key, process.env[key]]));
const originalFetch = global.fetch;
const originalAbortSignalTimeout = AbortSignal.timeout;

afterEach(() => {
  for (const key of environmentKeys) {
    if (previousEnvironment[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnvironment[key];
  }
  global.fetch = originalFetch;
  AbortSignal.timeout = originalAbortSignalTimeout;
});

test("risk requests send the document-upload features to the Flask API", async () => {
  let requestUrl;
  let requestOptions;
  let timeoutMs;
  AbortSignal.timeout = (milliseconds) => {
    timeoutMs = milliseconds;
    return originalAbortSignalTimeout(milliseconds);
  };
  global.fetch = async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return {
      ok: true,
      json: async () => ({
        risk: "MEDIUM",
        confidence: 0.8,
        probabilities: { LOW: 0.1, MEDIUM: 0.8, HIGH: 0.1 },
        reasons: ["Several uploads were submitted recently"],
      }),
    };
  };

  const result = await getRisk({
    fileSizeKb: 12.5,
    duplicateHashCount: 2,
    accountAgeDays: 12,
    uploadsLastHour: 3,
    rejectedRatio: 0.25,
    hour: 9,
  });

  assert.equal(requestUrl, "http://127.0.0.1:5000/predict");
  assert.equal(requestOptions.method, "POST");
  assert.equal(requestOptions.headers["Content-Type"], "application/json");
  assert.equal(timeoutMs, 5000);
  assert.ok(requestOptions.signal);
  assert.deepEqual(JSON.parse(requestOptions.body), {
    file_size_kb: 12.5,
    duplicate_hash_count: 2,
    account_age_days: 12,
    uploads_last_hour: 3,
    rejected_ratio: 0.25,
    hour: 9,
  });
  assert.deepEqual(result, {
    risk: "MEDIUM",
    confidence: 0.8,
    probabilities: { LOW: 0.1, MEDIUM: 0.8, HIGH: 0.1 },
    reasons: ["Several uploads were submitted recently"],
  });
});

test("risk service failures are reported without fabricating a prediction", async () => {
  global.fetch = async () => {
    throw new Error("connection refused");
  };

  await assert.rejects(
    getRisk({
      fileSizeKb: 1,
      duplicateHashCount: 0,
      accountAgeDays: 1,
      uploadsLastHour: 1,
      rejectedRatio: 0,
      hour: 9,
    }),
    (error) => error.statusCode === 503 && error.message === "Risk service unavailable"
  );
});

test("risk API HTTP errors become a clear unavailable error", async () => {
  global.fetch = async () => ({ ok: false, status: 400 });

  await assert.rejects(
    getRisk({
      fileSizeKb: 1,
      duplicateHashCount: 0,
      accountAgeDays: 1,
      uploadsLastHour: 1,
      rejectedRatio: 0,
      hour: 9,
    }),
    (error) => error.statusCode === 503 && error.message === "Risk service unavailable"
  );
});

test("risk validation rejects invalid inputs and malformed service output", () => {
  assert.throws(() => validateRiskInput({
    fileSizeKb: 1,
    duplicateHashCount: 0,
    accountAgeDays: 1,
    uploadsLastHour: 0,
    rejectedRatio: 1.5,
    hour: 24,
  }));
  assert.throws(() => validateRiskResponse({
    risk: "UNKNOWN",
    confidence: 0.8,
    probabilities: { LOW: 0.1, MEDIUM: 0.8, HIGH: 0.1 },
    reasons: [],
  }));
  assert.throws(() => validateRiskResponse({
    risk: "LOW",
    confidence: 0.8,
    probabilities: { LOW: 0.8, MEDIUM: 0.1, HIGH: 0.1 },
    reasons: "invalid",
  }));
  assert.equal(validateRiskResponse({
    risk: "LOW",
    confidence: 0.8,
    probabilities: { LOW: 0.8, MEDIUM: 0.1, HIGH: 0.1 },
    reasons: ["No unusual upload behavior"],
  }).risk, "LOW");
});

test("document and user records map to all six risk input fields", () => {
  const now = new Date("2026-11-13T13:00:00.000Z");
  const documentCreatedAt = new Date("2026-11-03T02:00:00.000Z");
  assert.deepEqual(mapDocumentRecordToRiskInput({
    fileSizeBytes: 2048,
    duplicateHashCount: 2,
    accountCreatedAt: new Date("2026-11-03T13:00:00.000Z"),
    documentCreatedAt,
    uploadsLastHour: 4,
    rejectedDocumentCount: 1,
    totalDocumentCount: 4,
    now,
  }), {
    fileSizeKb: 2,
    duplicateHashCount: 2,
    accountAgeDays: 10,
    uploadsLastHour: 4,
    rejectedRatio: 0.25,
    hour: documentCreatedAt.getHours(),
  });
  assert.throws(
    () => mapDocumentRecordToRiskInput({
      fileSizeBytes: 1,
      duplicateHashCount: 0,
      accountCreatedAt: null,
      documentCreatedAt: now,
      uploadsLastHour: 0,
      rejectedDocumentCount: 0,
      totalDocumentCount: 0,
      now,
    }),
    (error) => error.statusCode === 409
  );
  assert.equal(mapDocumentRecordToRiskInput({
    fileSizeBytes: 1,
    duplicateHashCount: 0,
    accountCreatedAt: new Date("2026-11-03T13:00:00.000Z"),
    documentCreatedAt,
    uploadsLastHour: 1,
    rejectedDocumentCount: 0,
    totalDocumentCount: 0,
    now,
  }).rejectedRatio, 0);
});

test("document risk queries use the document upload hour and exclude the current record", () => {
  const uploadAt = new Date("2026-11-13T10:30:00.000Z");
  const document = {
    _id: "current-document",
    uploadedBy: "uploader",
    sha256Hash: "same-hash",
    createdAt: uploadAt,
  };
  const queries = buildDocumentRiskQueries({ document, uploaderId: document.uploadedBy });

  assert.deepEqual(queries.uploadsLastHour, {
    uploadedBy: "uploader",
    _id: { $ne: "current-document" },
    createdAt: {
      $gte: new Date(uploadAt.getTime() - 60 * 60 * 1000),
      $lt: uploadAt,
    },
  });
  assert.deepEqual(queries.totalDocuments, {
    uploadedBy: "uploader",
    _id: { $ne: "current-document" },
  });
  assert.deepEqual(queries.rejectedDocuments, {
    uploadedBy: "uploader",
    _id: { $ne: "current-document" },
    status: "rejected",
  });
  assert.deepEqual(queries.duplicateHash, {
    _id: { $ne: "current-document" },
    sha256Hash: "same-hash",
    $or: [
      { createdAt: { $lt: uploadAt } },
      { createdAt: uploadAt, _id: { $lt: "current-document" } },
    ],
  });
});

test("hash email fails clearly when SMTP is not configured", async () => {
  process.env.SMTP_HOST = "";
  process.env.SMTP_USER = "";
  process.env.SMTP_PASSWORD = "";
  await assert.rejects(
    sendSha256HashEmail({
      to: "recipient@example.test",
      documentId: "0123456789abcdef01234567",
      documentTitle: "Test",
      sha256Hash: "a".repeat(64),
      verificationUrl: "https://chainverify.invalid/?verify=test",
    }),
    (error) => error.statusCode === 503 && /not configured/.test(error.message)
  );
});

test("batch hash email fails clearly when SMTP is not configured or list is empty", async () => {
  process.env.SMTP_HOST = "";
  process.env.SMTP_USER = "";
  process.env.SMTP_PASSWORD = "";
  await assert.rejects(
    sendSha256HashesEmail({
      to: "recipient@example.test",
      items: [
        {
          documentId: "0123456789abcdef01234567",
          documentTitle: "Test 1",
          sha256Hash: "a".repeat(64),
          verificationUrl: "https://chainverify.invalid/?verify=test1",
        },
      ],
    }),
    (error) => error.statusCode === 503 && /not configured/.test(error.message)
  );

  await assert.rejects(
    sendSha256HashesEmail({
      to: "recipient@example.test",
      items: [],
    }),
    (error) => error.statusCode === 400 && /required/.test(error.message)
  );
});