import assert from "node:assert/strict";
import {
  executeSandboxedJavaScript,
  validateSafePublicUrl,
  verifyFirebaseIdToken,
} from "../src/server/security";
import { lookupCuratedDictionaryTerm } from "../src/server/dictionaryFastPath";
import { QaxaleRateLimiter } from "../src/server/rateLimiter";

async function runTests() {
  console.log("=== QAXALE Security, Quota & Curated Dictionary Verification ===");

  // 1. VM Sandbox Tests
  const safeRes = executeSandboxedJavaScript("const x = 6 * 7; console.log('Answer:', x);");
  assert.equal(safeRes.success, true);
  assert.equal(safeRes.exitCode, 0);
  assert.match(safeRes.stdout, /Answer: 42/);

  const envRes = executeSandboxedJavaScript("console.log(process.env);");
  assert.equal(envRes.success, false);
  assert.equal(envRes.exitCode, 1);

  const reqRes = executeSandboxedJavaScript("const fs = require('fs');");
  assert.equal(reqRes.success, false);
  assert.equal(reqRes.exitCode, 1);

  const loopRes = executeSandboxedJavaScript("while (true) {}");
  assert.equal(loopRes.success, false);
  assert.equal(loopRes.exitCode, 1);
  assert.ok(loopRes.executionTimeMs < 2000, "Infinite loop must terminate via VM timeout");
  console.log("✓ VM Sandbox isolation & timeout verified");

  // 2. SSRF URL Validation Tests
  const blockedTargets = [
    "http://localhost:3000/api/health",
    "http://127.0.0.1:8080/",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.5/internal",
    "http://192.168.1.1/admin",
    "http://user:pass@example.com/hook",
    "file:///etc/passwd",
    "not-a-valid-url",
  ];
  for (const target of blockedTargets) {
    const check = await validateSafePublicUrl(target);
    assert.equal(check.ok, false, `Expected target to be blocked: ${target}`);
  }
  const publicIpCheck = await validateSafePublicUrl("https://8.8.8.8/dns-query");
  assert.equal(publicIpCheck.ok, true, "Public IP URL should pass SSRF guard");
  console.log("✓ SSRF hostname, scheme, credential & private IP guards verified");

  // 3. Curated Dictionary Fast-Path Tests
  for (const term of ["AI", "API", "Algorithm", "Database", "Hubannoo"]) {
    const match = lookupCuratedDictionaryTerm(term);
    assert.ok(match, `Expected curated match for "${term}"`);
    assert.equal(match?.source, "kilimaanjaroo-curated");
    assert.equal(match?.verified, true);
  }
  assert.equal(lookupCuratedDictionaryTerm("xyznonexistentterm999"), null);
  console.log("✓ Curated Afaan Oromoo dictionary fast-path verified");

  // 4. Tiered Rate Limiter & Daily AI Quota Tests
  const limiter = new QaxaleRateLimiter();
  const mockGuestReq = {
    ip: "203.0.113.10",
    socket: { remoteAddress: "203.0.113.10" },
    authUser: null,
  } as any;
  const mockVerifiedReq = {
    ip: "203.0.113.10",
    socket: { remoteAddress: "203.0.113.10" },
    authUser: { uid: "user-123", emailVerified: true, isAnonymous: false, isAdmin: false },
  } as any;

  const guestSnap = limiter.getUsageSnapshot(mockGuestReq);
  const verifiedSnap = limiter.getUsageSnapshot(mockVerifiedReq);
  assert.equal(guestSnap.tier, "anonymous_guest");
  assert.equal(verifiedSnap.tier, "verified");
  assert.ok(verifiedSnap.dailyAiLimit > guestSnap.dailyAiLimit, "Verified tier must have higher daily cap");

  // Simulate quota usage
  let headersSent = false;
  const mockRes: any = {
    setHeader: () => {},
    status: () => ({ json: () => { headersSent = true; } }),
  };
  limiter.aiQuotaMiddleware(mockVerifiedReq, mockRes, () => {});
  assert.equal(headersSent, false);
  const afterSnap = limiter.getUsageSnapshot(mockVerifiedReq);
  assert.equal(afterSnap.dailyAiUsed, 1);
  console.log("✓ Per-user tiered rate limiter and daily AI metering verified");

  // 5. Firebase ID Token Verification Rejection Tests
  await assert.rejects(() => verifyFirebaseIdToken("not.a.jwt.token"), /Malformed ID token/);
  const unsignedHeader = Buffer.from(JSON.stringify({ alg: "none", kid: "fake" })).toString("base64url");
  const fakePayload = Buffer.from(JSON.stringify({ sub: "attacker" })).toString("base64url");
  await assert.rejects(
    () => verifyFirebaseIdToken(`${unsignedHeader}.${fakePayload}.sig`),
    /Unsupported token signing algorithm/
  );
  console.log("✓ Cryptographic Firebase ID token rejection verified");

  console.log("=== ALL LAUNCH SECURITY & ECOSYSTEM CHECKS PASSED ===");
}

runTests().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
