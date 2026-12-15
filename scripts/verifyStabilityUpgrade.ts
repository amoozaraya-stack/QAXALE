/**
 * QAXALE — Stability, Security & Operational Resilience Verification Suite
 *
 * Tests real runtime modules introduced/hardened in the stability upgrade:
 *  1. Backend history sanitization & role alternation (sanitizeHistory)
 *  2. Exponential backoff with jitter bounds (computeExponentialBackoffWithJitter)
 *  3. Promise timeout & AbortSignal enforcement (withTimeout)
 *  4. Structured AI JSON parsing & schema validation (parseModelJsonSafely)
 *  5. Telemetry PII/secret redaction & categorized error tracking (performanceMonitor)
 *  6. Diagram SVG XSS sanitization (sanitizeSvgMarkup)
 *  7. Owner-scoped welcome IDs, Firestore payload bounding & localStorage compaction
 */

import assert from "node:assert";
import { performanceMonitor, sanitizeTelemetryText, estimateTokenCount, estimateApiCostUsd } from "../src/services/performanceMonitor";
import {
  sanitizeSvgMarkup,
  makeWelcomeConversationId,
  sanitizeConversationForFirestore,
  compactConversationsForLocalStorage,
  stripUndefinedValues,
} from "../src/utils/safeBrowser";
import { Conversation } from "../src/types";

let passed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  [FAIL] ${name}:`, err?.message || err);
    throw err;
  }
}

async function run() {
  console.log("==================================================================");
  console.log("   QAXALE STABILITY & RELIABILITY UPGRADE VERIFICATION SUITE");
  console.log("==================================================================");

  // Prevent server.ts auto-listen during unit test import
  process.env.QAXALE_DISABLE_AUTO_START = "1";
  const serverMod = await import("../server");

  console.log("\n--- 1. Backend AI Resilience Helpers ---");

  await test("sanitizeHistory drops invalid entries, avoids assistant-first, and merges consecutive roles", () => {
    const raw: any[] = [
      null,
      { role: "assistant", content: "Leading assistant message should be dropped" },
      { role: "user", content: "First user turn" },
      { role: "user", content: "Second user turn" },
      { role: "model", content: "Model reply" },
      { role: "unknown", content: "Should default/sanitize" },
    ];
    const clean = serverMod.sanitizeHistory(raw);
    assert.ok(clean.length >= 2, "Expected sanitized conversation turns");
    assert.strictEqual(clean[0].role, "user", "Conversation must start with user role");
    for (let i = 1; i < clean.length; i++) {
      assert.notStrictEqual(clean[i].role, clean[i - 1].role, "Roles must strictly alternate");
    }
  });

  await test("computeExponentialBackoffWithJitter stays bounded and scales upward", () => {
    const samples0 = Array.from({ length: 10 }, () =>
      serverMod.computeExponentialBackoffWithJitter(0, 500, 8000)
    );
    const samples2 = Array.from({ length: 10 }, () =>
      serverMod.computeExponentialBackoffWithJitter(2, 500, 8000)
    );
    for (const ms of samples0) {
      assert.ok(ms >= 200 && ms <= 700, `Attempt 0 backoff out of expected range: ${ms}`);
    }
    for (const ms of samples2) {
      assert.ok(ms >= 500 && ms <= 3000, `Attempt 2 backoff out of expected range: ${ms}`);
    }
  });

  await test("withTimeout resolves fast promises and rejects stalled promises with 504/ETIMEDOUT", async () => {
    const fast = await serverMod.withTimeout(Promise.resolve("ok"), 500, "fast-op");
    assert.strictEqual(fast, "ok");

    let caught: any = null;
    try {
      await serverMod.withTimeout(new Promise((resolve) => setTimeout(resolve, 400)), 40, "stalled-op");
    } catch (err) {
      caught = err;
    }
    assert.ok(caught, "Expected timeout rejection");
    assert.strictEqual(caught.status, 504);
    assert.strictEqual(caught.code, "ETIMEDOUT");
  });

  await test("withTimeout aborts immediately when external AbortSignal triggers", async () => {
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 20);
    let caught: any = null;
    try {
      await serverMod.withTimeout(
        new Promise((resolve) => setTimeout(resolve, 400)),
        1000,
        "abortable-op",
        ac.signal
      );
    } catch (err) {
      caught = err;
    }
    assert.ok(caught, "Expected abort rejection");
    assert.strictEqual(caught.name, "AbortError");
  });

  await test("parseModelJsonSafely handles clean, fenced, prose-wrapped, and malformed JSON", () => {
    const clean = serverMod.parseModelJsonSafely<{ a: number }>('{"a": 1}', (v) => typeof v.a === "number");
    assert.strictEqual(clean.ok, true);
    assert.strictEqual(clean.data?.a, 1);

    const fenced = serverMod.parseModelJsonSafely<{ title: string }>(
      'Here is your answer:\n```json\n{"title": "QAXALE"}\n```',
      (v) => typeof v.title === "string"
    );
    assert.strictEqual(fenced.ok, true);
    assert.strictEqual(fenced.data?.title, "QAXALE");

    const invalidSchema = serverMod.parseModelJsonSafely('{"title": 123}', (v) => typeof v.title === "string");
    assert.strictEqual(invalidSchema.ok, false);

    const malformed = serverMod.parseModelJsonSafely("not json at all {{{");
    assert.strictEqual(malformed.ok, false);
  });

  console.log("\n--- 2. Telemetry Sanitization & Categorized Error Monitoring ---");

  await test("sanitizeTelemetryText strips emails, Bearer tokens, API keys, and passwords", () => {
    const raw =
      "Auth failed for user alice.tester@example.com with Bearer eyJhbGciOi.secret123, key AIzaSyD1234567890abcdefghij12345 and password=superSecretValue";
    const safe = sanitizeTelemetryText(raw);
    assert.ok(!safe.includes("alice.tester@example.com"), "Email must be redacted");
    assert.ok(!safe.includes("eyJhbGciOi.secret123"), "Bearer token must be redacted");
    assert.ok(!safe.includes("AIzaSyD1234567890"), "API key must be redacted");
    assert.ok(!safe.includes("superSecretValue"), "Password value must be redacted");
  });

  await test("performanceMonitor records categorized errors and estimated token/cost totals", () => {
    performanceMonitor.clear();
    const inTokens = estimateTokenCount("Explain odds and probability safely.");
    const outTokens = estimateTokenCount("Implied probability equals 1 divided by decimal odds.");
    const cost = estimateApiCostUsd("gemini-2.5-flash", inTokens, outTokens);

    performanceMonitor.record({
      endpoint: "/api/chat",
      routingMode: "contextual",
      model: "gemini-2.5-flash",
      totalLatencyMs: 420,
      ttftMs: 110,
      success: true,
      fallbackUsed: false,
      estimatedInputTokens: inTokens,
      estimatedOutputTokens: outTokens,
      estimatedCostUsd: cost,
    });

    performanceMonitor.recordError({
      category: "ai",
      endpoint: "/api/translate",
      code: "TIMEOUT",
      message: "Timeout calling model with bearer secret_token_abc",
    });
    performanceMonitor.recordError({
      category: "db",
      endpoint: "firestore:saveConversation",
      code: "unavailable",
      message: "User bob@example.org offline",
    });

    const summary = performanceMonitor.getSummary();
    assert.strictEqual(summary.totalRequests, 1);
    assert.strictEqual(summary.errorCounts?.ai, 1);
    assert.strictEqual(summary.errorCounts?.db, 1);
    assert.strictEqual(summary.errorCounts?.network, 0);
    assert.ok((summary.totalEstimatedTokens || 0) >= inTokens + outTokens);
    assert.ok((summary.totalEstimatedCostUsd || 0) >= 0);
    assert.strictEqual(summary.recentErrors?.length, 2);
    assert.ok(!JSON.stringify(summary.recentErrors).includes("bob@example.org"));
  });

  console.log("\n--- 3. Browser XSS Sanitization & Firestore/Storage Hardening ---");

  await test("sanitizeSvgMarkup strips dangerous scripts/handlers while keeping SVG shapes", () => {
    const hostile =
      '<svg viewBox="0 0 100 100" onload="alert(1)"><script>fetch("https://evil.test")</script><foreignObject><div>xss</div></foreignObject><a href="javascript:alert(2)"><rect width="20" height="20" onclick="steal()" /></a></svg>';
    const clean = sanitizeSvgMarkup(hostile);
    assert.ok(clean.includes("<svg"), "Valid svg root should remain");
    assert.ok(clean.includes("<rect"), "Valid rect geometry should remain");
    assert.ok(!/script/i.test(clean), "Script tag must be removed");
    assert.ok(!/foreignObject/i.test(clean), "foreignObject must be removed");
    assert.ok(!/onload|onclick/i.test(clean), "Inline event handlers must be removed");
    assert.ok(!/javascript:/i.test(clean), "javascript: URI must be removed");
    assert.strictEqual(sanitizeSvgMarkup("<div>not svg</div>"), "");
  });

  await test("makeWelcomeConversationId isolates conversations per user", () => {
    const guestId = makeWelcomeConversationId(null);
    const userA = makeWelcomeConversationId("uid-alpha-123");
    const userB = makeWelcomeConversationId("uid-beta-456");
    assert.strictEqual(guestId, "conv-welcome-guest");
    assert.notStrictEqual(userA, userB);
    assert.ok(userA.startsWith("conv-welcome-"));
  });

  await test("sanitizeConversationForFirestore & compactConversationsForLocalStorage bound payloads and strip base64 blobs", () => {
    const oversizedConv: Conversation = {
      id: "conv/unsafe*id",
      title: "T".repeat(300),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      language: "om",
      summary: "S".repeat(5000),
      keyTakeaways: Array.from({ length: 45 }, (_, i) => `Takeaway ${i}`),
      messages: Array.from({ length: 550 }, (_, i) => ({
        id: `msg-${i}`,
        role: i % 2 === 0 ? "user" : "assistant",
        content: `Message ${i}`,
        timestamp: Date.now(),
        attachments:
          i === 549
            ? [
                {
                  name: "photo.png",
                  type: "image",
                  size: 2048000,
                  dataUrl: "data:image/png;base64," + "A".repeat(10000),
                  textSnippet: "X".repeat(2500),
                },
              ]
            : undefined,
      })),
    };

    const cloudPayload = sanitizeConversationForFirestore(oversizedConv, "user-123");
    assert.strictEqual(cloudPayload.userId, "user-123");
    assert.ok(cloudPayload.title.length <= 200);
    assert.ok(cloudPayload.summary.length <= 4000);
    assert.ok(cloudPayload.messages.length <= 500);
    assert.ok(cloudPayload.keyTakeaways.length <= 30);
    const lastCloudMsg = cloudPayload.messages[cloudPayload.messages.length - 1];
    assert.strictEqual(lastCloudMsg.attachments[0].dataUrl, undefined);

    const strippedObj = stripUndefinedValues({ a: 1, b: undefined, nested: { c: "ok", d: undefined } });
    assert.strictEqual("b" in strippedObj, false);
    assert.strictEqual("d" in strippedObj.nested, false);

    const compacted = compactConversationsForLocalStorage([oversizedConv]);
    assert.strictEqual(compacted[0].messages.length, 120);
    const lastCompactedMsg = compacted[0].messages[compacted[0].messages.length - 1];
    assert.strictEqual(lastCompactedMsg.attachments?.[0].dataUrl, undefined);
    assert.ok((lastCompactedMsg.attachments?.[0].textSnippet?.length || 0) <= 1200);
  });

  console.log(`\n=== ALL ${passed} STABILITY UPGRADE CHECKS PASSED ===`);
}

run().catch((err) => {
  console.error("Stability verification failed:", err);
  process.exit(1);
});
