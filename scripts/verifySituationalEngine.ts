/**
 * QAXALE — Advanced Situational Intelligence, Conceptual Framing, Caching,
 * Engagement Privacy & Adaptive Performance Verification Suite
 */

import assert from "assert";
import {
  analyzeConcept,
  assessSituation,
  buildLayeredContextPackage,
} from "../src/services/intelligenceEngine";
import { contextCache } from "../src/services/contextCache";
import {
  recordInteractionSignal,
  clearEngagementProfile,
  createDefaultEngagementProfile,
} from "../src/services/engagementService";
import { evaluateSituationalAlerts } from "../src/services/alertsService";
import { performanceMonitor } from "../src/services/performanceMonitor";
import {
  EpisodicMemory,
  HttpTelemetryEvent,
  SemanticMemoryItem,
  UserMemoryProfile,
} from "../src/types";

// Mock localStorage cleanly for Node execution if unavailable
if (typeof (globalThis as any).localStorage === "undefined") {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
  };
}

async function runTests() {
  console.log("==================================================================");
  console.log("   QAXALE SITUATIONAL INTELLIGENCE & SPEED ENGINE VERIFICATION");
  console.log("==================================================================\n");

  let passed = 0;
  async function check(name: string, fn: () => void | Promise<void>) {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  }

  const baseProfile: UserMemoryProfile = {
    knowledgeLevel: "intermediate",
    focusInterests: ["Artificial Intelligence", "Afaan Oromoo"],
    riskTolerance: "educational-only",
    bankrollLimitPct: 2.0,
    preferredTone: "concise-scientific",
    rememberedFacts: ["Prefers concise conceptual connections"],
    alertsEnabled: true,
    engagementTrackingEnabled: true,
    updatedAt: Date.now(),
  };

  const sampleMemories: SemanticMemoryItem[] = [
    {
      id: "m1",
      userId: "user-alpha",
      category: "projects",
      content: "User builds Node.js and React platforms in TypeScript.",
      confidence: 0.9,
      source: "manual",
      tags: ["typescript", "react", "api"],
      isActive: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: "m2",
      userId: "user-alpha",
      category: "learning",
      content: "Studying historical philosophy and modernity movements.",
      confidence: 0.85,
      source: "manual",
      tags: ["modernity", "philosophy", "history"],
      isActive: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ];

  const sampleEpisodes: EpisodicMemory[] = [
    {
      id: "ep1",
      userId: "user-alpha",
      conversationId: "c1",
      title: "Enlightenment & Social Institutions",
      summary: "Explored how rationalism reshaped civic institutions.",
      topics: ["modernity", "enlightenment"],
      keyTakeaways: ["Structural institutions evolved alongside industrialization."],
      timestamp: Date.now() - 3600000,
    },
  ];

  await check("1. Conceptual Intelligence maps Modernity to Enlightenment, Industrialization & Institutions", () => {
    const concept = analyzeConcept("Explain Modernity", [], baseProfile, sampleMemories);
    assert.ok(concept.centralConcept.toLowerCase().includes("modernity"));
    const joined = concept.relatedConcepts.join(" ").toLowerCase();
    assert.ok(joined.includes("enlightenment"), "Should connect to Enlightenment");
    assert.ok(joined.includes("industrialization"), "Should connect to Industrialization");
    assert.ok(joined.includes("institutions"), "Should connect to Institutions");
    assert.ok(concept.relationalFramingHint.length > 20);
  });

  await check("2. Situational Awareness routes Mode A (instant), Mode B (contextual), Mode C (deep), Mode D (tool_assisted)", () => {
    const modeA = assessSituation({
      userMessage: "What is HTTP?",
      history: [],
      brevity: "concise",
    });
    assert.strictEqual(modeA.recommendedMode, "instant");

    const modeB = assessSituation({
      userMessage: "Can you relate that to what we discussed earlier?",
      history: [
        { role: "user", content: "Explain Enlightenment ideas." },
        { role: "assistant", content: "Enlightenment emphasized rational inquiry." },
      ],
      brevity: "balanced",
    });
    assert.strictEqual(modeB.isFollowUp, true);
    assert.strictEqual(modeB.recommendedMode, "contextual");

    const modeC = assessSituation({
      userMessage: "Analyze and compare the architecture trade-offs between microservices and modular monoliths in depth",
      history: [],
      brevity: "in-depth",
    });
    assert.strictEqual(modeC.recommendedMode, "deep");

    const modeD = assessSituation({
      userMessage: "What is the latest 2026 release update on TypeScript?",
      history: [],
    });
    assert.strictEqual(modeD.requiresCurrentData, true);
    assert.strictEqual(modeD.recommendedMode, "tool_assisted");
  });

  await check("3. Missing-info detection triggers when user asks to debug/analyze without snippet or attachment", () => {
    const assessment = assessSituation({
      userMessage: "Please fix this error in my code",
      history: [],
      attachments: [],
    });
    assert.ok(assessment.missingInformation.length > 0, "Should detect missing code snippet/error details");
  });

  await check("4. Layered context package enforces user-isolated caching and bypasses cache for time-sensitive queries", () => {
    contextCache.clearAll();
    const pkg1 = buildLayeredContextPackage({
      userMessage: "How does modernity relate to enlightenment and industrialization?",
      history: [{ role: "user", content: "Let us talk about philosophy." }],
      userId: "user-alpha",
      brevity: "balanced",
      userMemory: baseProfile,
      semanticMemories: sampleMemories,
      episodicMemories: sampleEpisodes,
    });
    assert.strictEqual(pkg1.layeredSummary?.cacheHit, false);
    assert.ok((pkg1.layeredSummary?.selectedSemanticCount || 0) >= 1);

    // Same user second call -> cache hit
    const pkg1Cached = buildLayeredContextPackage({
      userMessage: "How does modernity relate to enlightenment and industrialization?",
      history: [{ role: "user", content: "Let us talk about philosophy." }],
      userId: "user-alpha",
      brevity: "balanced",
      userMemory: baseProfile,
      semanticMemories: sampleMemories,
      episodicMemories: sampleEpisodes,
    });
    assert.strictEqual(pkg1Cached.layeredSummary?.cacheHit, true);

    // Different user -> MUST NOT reuse user-alpha's cache entry
    const pkgBeta = buildLayeredContextPackage({
      userMessage: "How does modernity relate to enlightenment and industrialization?",
      history: [{ role: "user", content: "Let us talk about philosophy." }],
      userId: "user-beta",
      brevity: "balanced",
      userMemory: baseProfile,
      semanticMemories: [],
      episodicMemories: [],
    });
    assert.strictEqual(pkgBeta.layeredSummary?.cacheHit, false);
    assert.strictEqual(pkgBeta.layeredSummary?.selectedSemanticCount, 0);

    // Time-sensitive query -> never cached
    const pkgLive = buildLayeredContextPackage({
      userMessage: "What happened today in AI news?",
      history: [],
      userId: "user-alpha",
      userMemory: baseProfile,
    });
    const pkgLive2 = buildLayeredContextPackage({
      userMessage: "What happened today in AI news?",
      history: [],
      userId: "user-alpha",
      userMemory: baseProfile,
    });
    assert.strictEqual(pkgLive2.layeredSummary?.cacheHit, false);

    // Invalidation clears user-alpha cleanly
    contextCache.invalidateUser("user-alpha");
    const pkgAfterInvalidate = buildLayeredContextPackage({
      userMessage: "How does modernity relate to enlightenment and industrialization?",
      history: [{ role: "user", content: "Let us talk about philosophy." }],
      userId: "user-alpha",
      brevity: "balanced",
      userMemory: baseProfile,
      semanticMemories: sampleMemories,
      episodicMemories: sampleEpisodes,
    });
    assert.strictEqual(pkgAfterInvalidate.layeredSummary?.cacheHit, false);
  });

  await check("5. Engagement Service separates explicit_preference, uncertain_inference, temporary_interest & observed_pattern", () => {
    clearEngagementProfile("user-eng", "en");

    // 1st occurrence -> uncertain_inference (<0.45 confidence)
    let prof = recordInteractionSignal({
      userId: "user-eng",
      language: "en",
      topic: "Quantum Computing",
      brevity: "concise",
      userMemory: baseProfile,
    });
    const sig1 = prof.signals.find((s) => s.label === "Quantum Computing");
    assert.strictEqual(sig1?.tier, "uncertain_inference");

    // 2nd occurrence -> temporary_interest (with expiration TTL)
    prof = recordInteractionSignal({
      userId: "user-eng",
      language: "en",
      topic: "Quantum Computing",
      userMemory: baseProfile,
    });
    const sig2 = prof.signals.find((s) => s.label === "Quantum Computing");
    assert.strictEqual(sig2?.tier, "temporary_interest");
    assert.ok(typeof sig2?.expiresAt === "number");

    // 3rd occurrence -> observed_pattern
    prof = recordInteractionSignal({
      userId: "user-eng",
      language: "en",
      topic: "Quantum Computing",
      userMemory: baseProfile,
    });
    const sig3 = prof.signals.find((s) => s.label === "Quantum Computing");
    assert.strictEqual(sig3?.tier, "observed_pattern");

    // Explicit preference always distinguished
    const explicitSig = prof.signals.find((s) => s.tier === "explicit_preference");
    assert.ok(explicitSig, "Explicit preference signal should be stored separately");

    // Disabled tracking respects user privacy
    const pausedProfile: UserMemoryProfile = { ...baseProfile, engagementTrackingEnabled: false };
    const beforeCount = prof.signals.length;
    const afterPaused = recordInteractionSignal({
      userId: "user-eng",
      language: "en",
      topic: "Blocked Topic",
      userMemory: pausedProfile,
    });
    assert.strictEqual(afterPaused.signals.length, beforeCount);
  });

  await check("6. Evidence-Based Situational Alerts are deduplicated, permission-gated & never fabricated", () => {
    // Clean state produces 0 alerts
    const emptyAlerts = evaluateSituationalAlerts({
      alertsEnabled: true,
      assessment: assessSituation({ userMessage: "Explain photosynthesis", history: [] }),
      messages: [],
      recentTelemetry: [],
    });
    assert.strictEqual(emptyAlerts.length, 0, "Normal state must produce zero synthetic alerts");

    // Real evidence triggers deduplicated alerts
    const fakeFailTelemetry: HttpTelemetryEvent[] = [
      {
        id: "t1",
        timestamp: Date.now(),
        endpoint: "/api/chat",
        method: "POST",
        status: 503,
        durationMs: 250,
        requestPayload: {},
        responsePayload: {},
        step: 4,
        stageName: "Err",
        success: false,
      },
      {
        id: "t2",
        timestamp: Date.now(),
        endpoint: "/api/chat",
        method: "POST",
        status: 503,
        durationMs: 240,
        requestPayload: {},
        responsePayload: {},
        step: 4,
        stageName: "Err",
        success: false,
      },
    ];

    const missingAssessment = assessSituation({
      userMessage: "Please fix this error in my code",
      history: [],
    });
    const liveMissingAssessment = { ...missingAssessment, requiresCurrentData: true };

    const activeAlerts = evaluateSituationalAlerts({
      alertsEnabled: true,
      assessment: liveMissingAssessment,
      messages: [{ id: "u1", role: "user", content: "Actually that's wrong", timestamp: Date.now() }],
      recentTelemetry: fakeFailTelemetry,
      lastResponseUsedFallback: true,
    });

    assert.ok(activeAlerts.some((a) => a.category === "missing_info"));
    assert.ok(activeAlerts.some((a) => a.category === "outdated_info"));
    assert.ok(activeAlerts.some((a) => a.category === "workflow_error"));
    assert.ok(activeAlerts.some((a) => a.category === "inconsistency"));

    // Permission gate turns off all alerts
    const gatedAlerts = evaluateSituationalAlerts({
      alertsEnabled: false,
      assessment: liveMissingAssessment,
      recentTelemetry: fakeFailTelemetry,
      lastResponseUsedFallback: true,
    });
    assert.strictEqual(gatedAlerts.length, 0);
  });

  await check("7. PerformanceMonitor accurately computes TTFT, latencies by mode, failure & cache rates", () => {
    performanceMonitor.clear();
    performanceMonitor.record({
      endpoint: "/api/chat/stream",
      routingMode: "instant",
      ttftMs: 120,
      totalLatencyMs: 320,
      contextRetrievalMs: 2,
      cacheHit: true,
      streamInterrupted: false,
      success: true,
      fallbackUsed: false,
    });
    performanceMonitor.record({
      endpoint: "/api/chat/stream",
      routingMode: "deep",
      ttftMs: 360,
      totalLatencyMs: 1200,
      contextRetrievalMs: 6,
      cacheHit: false,
      streamInterrupted: false,
      success: true,
      fallbackUsed: false,
    });

    const summary = performanceMonitor.getSummary();
    assert.strictEqual(summary.totalRequests, 2);
    assert.strictEqual(summary.avgTtftMs, 240);
    assert.strictEqual(summary.avgLatencyMs, 760);
    assert.strictEqual(summary.cacheHitRate, 0.5);
    assert.strictEqual(summary.failureRate, 0);
    assert.strictEqual(summary.byMode["instant"]?.avgLatencyMs, 320);
    assert.strictEqual(summary.byMode["deep"]?.avgLatencyMs, 1200);
  });

  console.log(`\n==================================================================`);
  console.log(`   ALL SITUATIONAL ENGINE CHECKS PASSED: ${passed}/${passed}`);
  console.log(`==================================================================`);
}

runTests().catch((err) => {
  console.error("Situational engine verification failed:", err);
  process.exit(1);
});
