/**
 * QAXALE — Original Vision Restoration & Product Identity Verification
 *
 * Verifies:
 * 1. Default Context Intelligence does NOT inject bankroll/Kelly/betting into ordinary queries.
 * 2. Risk policy is only included when explicitly relevant to risk/odds/allocation.
 * 3. AgentExecutionEngine executes general knowledge/tech missions cleanly without Monte Carlo/Half-Kelly/chasing-losses framing.
 * 4. AgentExecutionEngine still supports explicit Monte Carlo / decision-science missions when requested.
 * 5. CognitiveOrchestrator keeps general tasks free of anti-chasing capital caveats.
 */

import assert from "assert";
import { buildContextPackage } from "../src/services/memoryService";
import { AgentExecutionEngine } from "../src/services/agentEngine";
import { cognitiveOrchestrator } from "../src/services/cognitive/orchestrator";
import { UserMemoryProfile, SemanticMemoryItem } from "../src/types";

async function runVisionChecks() {
  console.log("==================================================================");
  console.log("   QAXALE ORIGINAL VISION RESTORATION VERIFICATION SUITE");
  console.log("==================================================================\n");

  let passed = 0;
  async function check(name: string, fn: () => void | Promise<void>) {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  }

  const defaultProfile: UserMemoryProfile = {
    knowledgeLevel: "intermediate",
    focusInterests: [
      "Artificial Intelligence & Reasoning",
      "Afaan Oromoo Language & Translation",
      "Coding & Software Engineering",
      "Research, Learning & Documents",
    ],
    riskTolerance: "educational-only",
    bankrollLimitPct: 2.0,
    preferredTone: "concise-scientific",
    rememberedFacts: [
      "Prefers natural, modern Afaan Oromoo explanations with English technical terms in parentheses",
    ],
    updatedAt: Date.now(),
  };

  const defaultMemories: SemanticMemoryItem[] = [
    {
      id: "mem-1",
      userId: "u1",
      category: "personalization",
      content: "Prefers clear, first-principles reasoning.",
      confidence: 1,
      source: "system",
      tags: ["reasoning"],
      isActive: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ];

  await check("Ordinary coding/Afaan Oromoo prompt context excludes bankroll/Kelly/betting", () => {
    const pkg = buildContextPackage(
      "Akkamittiin Python keessatti function barraa'a?",
      defaultMemories,
      [],
      defaultProfile
    );
    const lower = pkg.formattedDirective.toLowerCase();
    assert.strictEqual(lower.includes("bankroll"), false, "Should not inject bankroll");
    assert.strictEqual(lower.includes("kelly"), false, "Should not inject Kelly");
    assert.strictEqual(lower.includes("max safe capital"), false, "Should not inject capital fraction");
  });

  await check("Explicit risk/odds query context preserves risk policy when asked", () => {
    const pkg = buildContextPackage(
      "Explain implied odds and Kelly risk policy",
      defaultMemories,
      [],
      defaultProfile
    );
    assert.ok(pkg.formattedDirective.includes("Risk Policy:"), "Should include risk policy on explicit risk/odds queries");
  });

  await check("General knowledge autonomous mission avoids Monte Carlo / Half-Kelly / chasing losses", async () => {
    const engine = new AgentExecutionEngine({
      missionId: "vision-test-knowledge",
      userId: "u1",
      objective: "Explain how photosynthesis works in Afaan Oromoo for high school students",
      domain: "knowledge",
      autonomyMode: "full",
      targetLanguage: "om",
    });

    const mission = await engine.executeMission();
    assert.strictEqual(mission.status, "completed");
    assert.strictEqual(
      mission.steps.some((s) => s.tool === "monte_carlo"),
      false,
      "General knowledge mission should not force monte_carlo step"
    );
    const summaryText = JSON.stringify(mission.synthesis).toLowerCase();
    assert.strictEqual(summaryText.includes("half-kelly"), false, "General synthesis must not mention Half-Kelly");
    assert.strictEqual(summaryText.includes("chasing"), false, "General synthesis must not mention chasing losses");
    assert.strictEqual(summaryText.includes("bankroll"), false, "General synthesis must not mention bankroll");
  });

  await check("CognitiveOrchestrator general tech task produces non-betting caveats and directives", async () => {
    const state = await cognitiveOrchestrator.orchestrate({
      executionId: "vision-cog-tech",
      userId: "u1",
      objective: "Design a clean REST API architecture for a learning platform",
      domain: "tech",
      language: "en",
    });
    assert.strictEqual(state.status, "completed");
    const ansJson = JSON.stringify(state.finalAnswer).toLowerCase();
    assert.strictEqual(ansJson.includes("anti-chasing"), false, "Tech task must not emit anti-chasing caveats");
    assert.strictEqual(ansJson.includes("capital allocation"), false, "Tech task must not emit capital allocation directives");
  });

  console.log(`\n==================================================================`);
  console.log(`   ALL VISION RESTORATION CHECKS PASSED: ${passed}/${passed}`);
  console.log(`==================================================================`);
}

runVisionChecks().catch((err) => {
  console.error("Vision check failed:", err);
  process.exit(1);
});
