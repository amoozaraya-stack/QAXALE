/**
 * Verification Suite: QAXALE Independent Intelligence Ecosystem
 * Tests:
 *  1. 5-state Operational Readiness (READY, RECOVERING, LIMITED, DEGRADED, UNAVAILABLE)
 *  2. Provider-Independent AI Router & Transparent Local Degraded Fallback
 *  3. 7 Formal Categories & 11-Stage Preparation Protocol Gate
 *  4. Durable Task Continuity, User-Isolated Checkpoints & Idempotency
 *  5. Honest Completion Reporting (7 completion outcomes)
 *  6. Specialist Module Failure Isolation & Capability Registry
 */

import assert from "node:assert";
import {
  AIProviderRouter,
  CompatibleExternalProvider,
  GeminiPrimaryProvider,
  LocalDegradedFallbackProvider,
} from "../src/services/aiProvider";
import { readinessManager } from "../src/services/readinessManager";
import {
  buildTaskCompletionReport,
  classifyMissionCategory,
  prepareMission,
  taskContinuityManager,
} from "../src/services/missionControl";
import { moduleRegistry } from "../src/services/platform/moduleRegistry";
import { AutonomousStepLog } from "../src/types";

function makeStep(index: number, status: AutonomousStepLog["status"], title: string): AutonomousStepLog {
  return {
    id: `s_${index}`,
    stepIndex: index,
    title: { om: title, en: title },
    tool: "system_architect",
    status,
    durationMs: 25,
    thoughtReasoning: "Test trace",
    inputParameters: {},
    outputSummary: `${title} (${status})`,
    timestamp: Date.now(),
  };
}

async function run() {
  console.log("=== [VERIFY] QAXALE Independent Intelligence Ecosystem Suite ===");

  // -------------------------------------------------------------------------
  // 1. 5-State Operational Readiness Transitions & Maintenance
  // -------------------------------------------------------------------------
  readinessManager.resetIncidents();
  const readyProvider = new GeminiPrimaryProvider(() => true, () => true);
  const backupUnconfigured = new CompatibleExternalProvider();
  const localProvider = new LocalDegradedFallbackProvider();

  const readyReport = readinessManager.evaluateReadiness({
    backendOk: true,
    providers: [readyProvider.checkHealth(), backupUnconfigured.checkHealth(), localProvider.checkHealth()],
    authConfigured: true,
    databaseConfigured: true,
    databaseReachable: true,
    memoryEntriesCount: 4,
    fileProcessorReady: true,
    externalIntegrationsAvailable: true,
    networkOnline: true,
    activeTasksCount: 1,
    failedTasksCount: 0,
    recoverableTasksCount: 0,
  });
  assert.strictEqual(readyReport.overallState, "READY");
  assert.strictEqual(readyReport.components.length, 11);

  // Simulate cooldown -> RECOVERING
  readyProvider.markCooldown(30000);
  const recoveringReport = readinessManager.evaluateReadiness({
    backendOk: true,
    providers: [readyProvider.checkHealth(), backupUnconfigured.checkHealth(), localProvider.checkHealth()],
    authConfigured: true,
    databaseConfigured: true,
    databaseReachable: true,
    memoryEntriesCount: 4,
    networkOnline: true,
    activeTasksCount: 0,
    failedTasksCount: 0,
    recoverableTasksCount: 0,
  });
  assert.strictEqual(recoveringReport.overallState, "RECOVERING");
  readyProvider.clearCooldown();

  // Simulate missing key -> LIMITED (tools remain usable)
  const missingKeyProvider = new GeminiPrimaryProvider(() => false, () => false);
  const limitedReport = readinessManager.evaluateReadiness({
    backendOk: true,
    providers: [missingKeyProvider.checkHealth(), backupUnconfigured.checkHealth(), localProvider.checkHealth()],
    authConfigured: true,
    databaseConfigured: true,
    databaseReachable: true,
    memoryEntriesCount: 0,
    networkOnline: true,
    activeTasksCount: 0,
    failedTasksCount: 0,
    recoverableTasksCount: 0,
  });
  assert.strictEqual(limitedReport.overallState, "LIMITED");

  // Simulate DB unreachable -> DEGRADED
  const degradedReport = readinessManager.evaluateReadiness({
    backendOk: true,
    providers: [readyProvider.checkHealth(), backupUnconfigured.checkHealth(), localProvider.checkHealth()],
    authConfigured: true,
    databaseConfigured: true,
    databaseReachable: false,
    memoryEntriesCount: 2,
    networkOnline: true,
    activeTasksCount: 0,
    failedTasksCount: 0,
    recoverableTasksCount: 0,
  });
  assert.strictEqual(degradedReport.overallState, "DEGRADED");

  // Simulate offline -> UNAVAILABLE
  const offlineReport = readinessManager.evaluateReadiness({
    backendOk: true,
    providers: [readyProvider.checkHealth(), backupUnconfigured.checkHealth(), localProvider.checkHealth()],
    authConfigured: true,
    databaseConfigured: true,
    databaseReachable: true,
    memoryEntriesCount: 0,
    networkOnline: false,
    activeTasksCount: 0,
    failedTasksCount: 0,
    recoverableTasksCount: 0,
  });
  assert.strictEqual(offlineReport.overallState, "UNAVAILABLE");

  const maint = readinessManager.runMaintenanceNow(() => 3);
  assert.strictEqual(maint.cleaned, 3);
  console.log("[PASS] 1. 5-state Operational Readiness transitions + zero-AI maintenance");

  // -------------------------------------------------------------------------
  // 2. AI Provider Abstraction Hierarchy & Honest Fallback
  // -------------------------------------------------------------------------
  const failingPrimary = new GeminiPrimaryProvider(
    () => true,
    () => true,
    async () => {
      throw new Error("Simulated primary 503");
    }
  );
  const router = new AIProviderRouter([
    failingPrimary,
    new CompatibleExternalProvider(),
    new LocalDegradedFallbackProvider(),
  ]);
  const backupStatus = router.getProviderStatuses().find((p) => p.id === "compatible-external");
  assert.strictEqual(backupStatus?.configured, Boolean(process.env.ALT_AI_API_URL && process.env.ALT_AI_API_KEY));

  const degradedRes = await router.executeWithHierarchy([{ role: "user", text: "Explain photosynthesis" }]);
  assert.strictEqual(degradedRes.providerId, "local-degraded");
  assert.strictEqual(degradedRes.degraded, true);
  assert.ok(degradedRes.text.includes("Limited Local Mode") || degradedRes.text.includes("Hubannoo Muraasaa"));
  console.log("[PASS] 2. AIProviderRouter fails over cleanly to honest local degraded fallback");

  // -------------------------------------------------------------------------
  // 3. 7 Formal Task Categories & 11-Stage Preparation Gate
  // -------------------------------------------------------------------------
  assert.strictEqual(classifyMissionCategory("What is inflation?").category, "informational");
  assert.strictEqual(classifyMissionCategory("Investigate solar battery research", "applied-science").category, "research_analytical");
  assert.strictEqual(classifyMissionCategory("Debug TypeScript API architecture", "tech").category, "technical_dev");
  assert.strictEqual(classifyMissionCategory("Extract summary from attached document").category, "document_knowledge");
  assert.strictEqual(classifyMissionCategory("Compare trade-offs for launch roadmap", "decision-science").category, "strategic_planning");
  assert.strictEqual(classifyMissionCategory("Conduct compliance security review").category, "specialized_professional");
  assert.strictEqual(classifyMissionCategory("Publish live production deploy and transfer funds").category, "critical_high_consequence");

  const blockedDoc = prepareMission({
    taskId: "t_doc_1",
    objective: "Summarize this document accurately",
    domain: "knowledge",
    systemState: "READY",
    availableCapabilities: ["backend", "ai_provider", "file_processing"],
    hasContext: false,
  });
  assert.strictEqual(blockedDoc.canProceed, false);
  assert.ok(blockedDoc.missingDependencies.some((d) => d.includes("Document content")));
  assert.ok(blockedDoc.safestAlternative && blockedDoc.safestAlternative.length > 10);

  const blockedApproval = prepareMission({
    taskId: "t_crit_1",
    objective: "Delete production database records immediately",
    domain: "tech",
    systemState: "READY",
    availableCapabilities: ["backend", "ai_provider"],
    userApprovedConsequential: false,
  });
  assert.strictEqual(blockedApproval.canProceed, false);
  assert.strictEqual(blockedApproval.requiresApproval, true);

  const approvedCritical = prepareMission({
    taskId: "t_crit_2",
    objective: "Publish live announcement after confirmation",
    domain: "tech",
    systemState: "READY",
    availableCapabilities: ["backend", "ai_provider"],
    userApprovedConsequential: true,
  });
  assert.strictEqual(approvedCritical.canProceed, true);
  assert.strictEqual(approvedCritical.stageReached, "VALIDATE_RESOURCES");
  console.log("[PASS] 3. 7 formal categories & 11-stage preparation gate verified");

  // -------------------------------------------------------------------------
  // 4. Durable Task Continuity, User Isolation & Idempotency
  // -------------------------------------------------------------------------
  taskContinuityManager.clearUserCheckpoints("user_alpha");
  taskContinuityManager.clearUserCheckpoints("user_beta");

  const keyA = taskContinuityManager.computeIdempotencyKey("user_alpha", "Analyze climate resilience", "applied-science");
  assert.ok(keyA.length <= 120);

  taskContinuityManager.saveCheckpoint("user_alpha", {
    taskId: "task_alpha_1",
    idempotencyKey: keyA,
    durableState: "interrupted",
    lastCompletedStepIndex: 2,
    completedStepIds: ["s_1", "s_2"],
    accumulatedSteps: [makeStep(1, "success", "Perceive"), makeStep(2, "success", "Grounding")],
    errorHistory: [],
    updatedAt: Date.now(),
  });
  taskContinuityManager.registerIdempotency("user_alpha", keyA, "task_alpha_1", "running");

  const dupHit = taskContinuityManager.findDuplicateByIdempotency("user_alpha", keyA);
  assert.strictEqual(dupHit?.taskId, "task_alpha_1");
  assert.strictEqual(taskContinuityManager.listRecoverableTasks("user_alpha").length, 1);
  assert.strictEqual(taskContinuityManager.listRecoverableTasks("user_beta").length, 0);
  console.log("[PASS] 4. Durable checkpoint isolation & idempotency verified");

  // -------------------------------------------------------------------------
  // 5. Honest Task Completion Reports
  // -------------------------------------------------------------------------
  const okReport = buildTaskCompletionReport({
    taskId: "r1",
    durableState: "completed",
    steps: [makeStep(1, "success", "Step 1")],
  });
  assert.strictEqual(okReport.outcome, "completed");

  const partialReport = buildTaskCompletionReport({
    taskId: "r2",
    durableState: "completed",
    steps: [makeStep(1, "success", "Step 1"), makeStep(2, "warning", "Grounding unavailable")],
    degradedProviderUsed: true,
  });
  assert.strictEqual(partialReport.outcome, "partially_completed");
  assert.strictEqual(partialReport.unfinishedWork.length, 1);

  const unverifiedReport = buildTaskCompletionReport({
    taskId: "r3",
    durableState: "completed",
    steps: [],
    degradedProviderUsed: true,
  });
  assert.strictEqual(unverifiedReport.outcome, "unverified");

  const interruptedReport = buildTaskCompletionReport({
    taskId: "r4",
    durableState: "interrupted",
    steps: [makeStep(1, "success", "Step 1")],
  });
  assert.strictEqual(interruptedReport.outcome, "interrupted");
  assert.strictEqual(interruptedReport.recoverable, true);
  console.log("[PASS] 5. Honest completion reports verified across outcomes");

  // -------------------------------------------------------------------------
  // 6. Specialist Failure Isolation & Capability Registry
  // -------------------------------------------------------------------------
  // Re-evaluate as READY first
  readinessManager.evaluateReadiness({
    backendOk: true,
    providers: [readyProvider.checkHealth(), backupUnconfigured.checkHealth(), localProvider.checkHealth()],
    authConfigured: true,
    databaseConfigured: true,
    databaseReachable: true,
    memoryEntriesCount: 1,
    networkOnline: true,
    activeTasksCount: 0,
    failedTasksCount: 0,
    recoverableTasksCount: 0,
  });

  const registry = moduleRegistry.getCapabilityRegistry();
  assert.ok(registry.length >= 12);

  // Fault-inject one specialist module into error state -> other specialists remain healthy
  const researchMod = moduleRegistry.getModule("research-intelligence");
  assert.ok(researchMod);
  researchMod!.status = "error";
  const aggHealth = await moduleRegistry.performAggregatedHealthCheck();
  assert.strictEqual(aggHealth.results["research-intelligence"].readinessState, "unavailable");
  assert.strictEqual(aggHealth.results["data-analysis-intelligence"].healthy, true);
  researchMod!.status = "active";
  console.log("[PASS] 6. Specialist failure containment & capability registry verified");

  console.log("=== ALL ECOSYSTEM READINESS VERIFICATIONS PASSED ===");
}

run().catch((err) => {
  console.error("[VERIFY FAILED]:", err);
  process.exit(1);
});
