const { rateLimit } = require("express-rate-limit");

function createLimiter(windowMs, limit, message) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { message } },
    skipSuccessfulRequests: true,
  });
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: "Too many login attempts. Try again later." } },
  skipSuccessfulRequests: true,
});
const registrationLimiter = createLimiter(60 * 60 * 1000, 5, "Too many registration attempts. Try again later.");
const passwordResetLimiter = createLimiter(60 * 60 * 1000, 5, "Too many password reset requests. Try again later.");
const hashEmailLimiter = createLimiter(60 * 60 * 1000, 10, "Too many hash-sharing requests. Try again later.");
const aiAnalysisLimiter = createLimiter(60 * 60 * 1000, 10, "Too many risk prediction requests. Try again later.");

module.exports = {
  loginLimiter,
  registrationLimiter,
  passwordResetLimiter,
  hashEmailLimiter,
  aiAnalysisLimiter,
};