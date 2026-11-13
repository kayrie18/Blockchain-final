const { Document } = require("../models/Document");
const { User } = require("../models/User");
const { logAction } = require("./auditController");
const {
  buildDocumentRiskQueries,
  getRisk,
  mapDocumentRecordToRiskInput,
} = require("../services/aiAnalysisService");

async function predictDocumentRisk(req, res, next) {
  const documentId = String(req.body?.documentId || "").trim();
  if (!/^[a-f0-9]{24}$/i.test(documentId)) {
    return res.status(400).json({ success: false, message: "A valid documentId is required" });
  }

  let document;
  try {
    document = await Document.findById(documentId)
      .select("uploadedBy issuingOrganization sizeBytes sha256Hash createdAt")
      .lean()
      .exec();
    if (!document) return res.status(404).json({ success: false, message: "Document not found" });

    const isOwner = String(document.uploadedBy) === String(req.auth.userId);
    const isAdmin = req.auth.role === "Admin";
    const verifierStatus = req.user?.verifierStatus || (req.user?.isVerifierApproved ? "APPROVED" : "PENDING");
    const isApprovedVerifier = req.auth.role === "Verifier" && verifierStatus === "APPROVED" &&
      req.user?.organization === document.issuingOrganization;
    if (!isOwner && !isAdmin && !isApprovedVerifier) {
      return res.status(404).json({ success: false, message: "Document not found" });
    }

    await logAction({
      userId: req.auth.userId,
      userName: req.user?.name,
      action: "RISK_PREDICTION_REQUESTED",
      details: `Risk prediction requested for document ${documentId}`,
      type: "info",
      metadata: { documentId },
    });

    const now = new Date();
    const riskQueries = buildDocumentRiskQueries({
      document,
      uploaderId: document.uploadedBy,
    });
    const [uploader, uploadsLastHour, totalDocumentCount, rejectedDocumentCount, duplicateHashCount] = await Promise.all([
      User.findById(document.uploadedBy).select("createdAt").lean().exec(),
      Document.countDocuments(riskQueries.uploadsLastHour).exec(),
      Document.countDocuments(riskQueries.totalDocuments).exec(),
      Document.countDocuments(riskQueries.rejectedDocuments).exec(),
      Document.countDocuments(riskQueries.duplicateHash).exec(),
    ]);

    const prediction = await getRisk(mapDocumentRecordToRiskInput({
      fileSizeBytes: document.sizeBytes,
      duplicateHashCount,
      accountCreatedAt: uploader?.createdAt,
      documentCreatedAt: document.createdAt,
      uploadsLastHour,
      rejectedDocumentCount,
      totalDocumentCount,
      now,
    }));

    await logAction({
      userId: req.auth.userId,
      userName: req.user?.name,
      action: "RISK_PREDICTION_COMPLETED",
      details: `Document upload risk prediction completed for document ${documentId}`,
      type: "success",
      metadata: { documentId, risk: prediction.risk, confidence: prediction.confidence },
    });
    return res.status(200).json({ success: true, data: prediction });
  } catch (error) {
    if (document) {
      await logAction({
        userId: req.auth.userId,
        userName: req.user?.name,
        action: "RISK_PREDICTION_FAILED",
        details: `Risk prediction failed for document ${documentId}`,
        type: "error",
        metadata: { documentId, statusCode: error.statusCode || 500 },
      });
    }
    if (
      [502, 503].includes(error?.statusCode) &&
      typeof error.message === "string" &&
      error.message.startsWith("Risk service")
    ) {
      return res.status(error.statusCode).json({ error: { message: error.message } });
    }
    return next(error);
  }
}

module.exports = { predictDocumentRisk };
