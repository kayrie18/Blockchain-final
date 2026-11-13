const express = require("express");
const { predictDocumentRisk } = require("../controllers/aiController");
const { requireAuth, attachUser, requireApprovedVerifier } = require("../middleware/auth");
const { aiAnalysisLimiter } = require("../middleware/rateLimiters");

const router = express.Router();

router.post("/predict-risk", requireAuth, attachUser, requireApprovedVerifier, aiAnalysisLimiter, predictDocumentRisk);

module.exports = router;