"use strict";
// Read-only launch check. Prints what is missing for the chosen mode; never prints secret values.
const { pricedPlans } = require("../src/server/catalog");

const MODES = new Set(["pilot", "paid", "full"]);
const flag = process.argv.find((value) => value.startsWith("--mode="));
const mode = flag ? flag.slice("--mode=".length) : "pilot";
if (!MODES.has(mode)) {
  console.error(`Unknown mode "${mode}". Use --mode=pilot, --mode=paid, or --mode=full.`);
  process.exit(2);
}

const production = process.env.NODE_ENV === "production";
const problems = [];
const warnings = [];
const value = (key) => String(process.env[key] || "").trim();
const requireValue = (key, label) => {
  if (!value(key)) problems.push(`${key} (${label})`);
  return value(key);
};

const baseUrl = requireValue("BASE_URL", "public base URL");
if (baseUrl) {
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    problems.push("BASE_URL is not a valid URL");
  }
  if (parsed && production && parsed.protocol !== "https:")
    problems.push("BASE_URL must use https in production");
}
requireValue("OPERATOR_NAME", "operator legal name");
const support = requireValue("SUPPORT_EMAIL", "support or grievance email");
if (support && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(support))
  problems.push("SUPPORT_EMAIL is not a valid email address");
requireValue("HOSTING_REGION", "hosting region");

const hasPostgres = Boolean(value("DATABASE_URL"));
if (!hasPostgres && !value("DATA_DIR"))
  problems.push("DATABASE_URL or DATA_DIR (storage)");
if (production && !hasPostgres)
  warnings.push(
    "SQLite in production needs DATA_DIR on a persistent disk; ephemeral storage loses data",
  );
if (hasPostgres) {
  for (const key of [
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
  ])
    requireValue(key, key === "SUPABASE_URL" ? "Supabase project origin" : "Supabase key");
  const supabaseUrl = value("SUPABASE_URL");
  if (supabaseUrl) {
    let parsedSupabase;
    try {
      parsedSupabase = new URL(supabaseUrl);
    } catch {
      problems.push("SUPABASE_URL is not a valid URL");
    }
    if (
      parsedSupabase &&
      (parsedSupabase.protocol !== "https:" ||
        parsedSupabase.username ||
        parsedSupabase.password ||
        parsedSupabase.pathname !== "/" ||
        parsedSupabase.search ||
        parsedSupabase.hash)
    )
      problems.push("SUPABASE_URL must be an HTTPS project origin without a path");
  }
}
if (production && value("TRUST_PROXY") !== "true")
  warnings.push(
    "TRUST_PROXY is not true; behind a proxy all clients share one rate-limit bucket",
  );
if (production && !value("SENTRY_DSN"))
  warnings.push("SENTRY_DSN is empty; production errors will not be reported");

if (mode === "paid" || mode === "full") {
  if (value("BILLING_ENABLED") !== "true") problems.push("BILLING_ENABLED=true");
  const prices = requireValue("BILLING_TERM_PRICES", "all 12 approved paise prices");
  if (prices) {
    try {
      pricedPlans(prices);
    } catch (error) {
      problems.push(error.message);
    }
  }
  if (value("TAX_POLICY_CONFIRMED") !== "true")
    problems.push("TAX_POLICY_CONFIRMED=true");
  const keyId = requireValue("RAZORPAY_KEY_ID", "Razorpay key id");
  if (keyId && !/^rzp_(test|live)_/.test(keyId))
    problems.push("RAZORPAY_KEY_ID must start with rzp_test_ or rzp_live_");
  if (production && keyId.startsWith("rzp_test_"))
    warnings.push("RAZORPAY_KEY_ID is a test key while NODE_ENV=production");
  requireValue("RAZORPAY_KEY_SECRET", "Razorpay key secret");
  requireValue("RAZORPAY_WEBHOOK_SECRET", "Razorpay webhook secret");
  requireValue("BILLING_RECEIPT_FOOTER", "receipt footer");
  if (value("JOBS_SECRET").length < 32)
    problems.push("JOBS_SECRET (32+ characters)");
  requireValue("RESEND_API_KEY", "Resend API key");
  requireValue("EMAIL_FROM", "sender email");
}

if (mode === "full") {
  if (value("ADMIN_ENABLED") !== "true") problems.push("ADMIN_ENABLED=true");
  if (value("GOOGLE_BUSINESS_ENABLED") !== "true")
    problems.push("GOOGLE_BUSINESS_ENABLED=true");
  requireValue("GOOGLE_CLIENT_ID", "Google OAuth client id");
  requireValue("GOOGLE_CLIENT_SECRET", "Google OAuth client secret");
  requireValue("GOOGLE_REDIRECT_URI", "Google OAuth redirect URI");
  const encryptionKey = value("TOKEN_ENCRYPTION_KEY");
  if (!encryptionKey) problems.push("TOKEN_ENCRYPTION_KEY (base64 32-byte key)");
  else if (Buffer.from(encryptionKey, "base64").length !== 32)
    problems.push("TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes");
  if (value("GOOGLE_POLICY_VERIFIED") !== "true")
    problems.push("GOOGLE_POLICY_VERIFIED=true");
  if (value("LIFECYCLE_ENABLED") !== "true")
    problems.push("LIFECYCLE_ENABLED=true");
  if (value("AI_DRAFTS_ENABLED") === "true")
    requireValue("OPENROUTER_API_KEY", "OpenRouter API key");
  else warnings.push("AI_DRAFTS_ENABLED is not true; AI drafts stay off");
}

if (mode === "pilot") {
  for (const key of [
    "BILLING_ENABLED",
    "ADMIN_ENABLED",
    "GOOGLE_BUSINESS_ENABLED",
    "AI_DRAFTS_ENABLED",
    "LIFECYCLE_ENABLED",
  ])
    if (value(key) === "true")
      warnings.push(`${key}=true is outside pilot mode; use --mode=paid or --mode=full`);
}

for (const warning of warnings) console.warn("WARN " + warning);
if (problems.length) {
  for (const problem of problems) console.error("MISSING " + problem);
  console.error(`Preflight failed for ${mode} mode: ${problems.length} problem(s).`);
  process.exit(1);
}
console.log(
  `Preflight passed for ${mode} mode${production ? " (production)" : " (development)"}.`,
);
