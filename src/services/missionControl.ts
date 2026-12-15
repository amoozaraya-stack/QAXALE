/**
 * QAXALE Mission Preparation Protocol, Critical Execution Controls & Durable Task Continuity
 *
 * Implements:
 *   - 7 formal task categories with category-specific verification rules
 *   - 11-stage preparation gate before executing critical missions
 *   - 10-state durable task continuity with user-isolated checkpoints
 *   - Idempotency protection preventing duplicate mission/external executions
 *   - Honest completion reporting (never disguises partial/unverified work as success)
 */

import {
  AutonomousDomain,
  AutonomousMission,
  AutonomousStepLog,
  CompletionOutcome,
  DurableTaskState,
  FormalTaskCategory,
  MissionPreparationReport,
  OperationalState,
  TaskCheckpoint,
  TaskCompletionReport,
} from "../types";

export interface MissionClassificationResult {
  category: FormalTaskCategory;
  priority: "low" | "normal" | "high" | "critical";
  requiresApproval: boolean;
  requiredCapabilities: string[];
  expectedDeliverables: string[];
  verificationCriteria: string[];
}

export function classifyMissionCategory(
  objective: string,
  domain: AutonomousDomain = "knowledge",
  autonomyMode: "full" | "human-in-the-loop" = "full"
): MissionClassificationResult {
  const q = (objective || "").trim().toLowerCase();

  const isCriticalOrHighConsequence =
    /\b(delete|drop database|transfer funds|payment|financial transaction|legal contract|medical diagnosis|prescription|publish live|production deploy|send email|webhook)\b/i.test(
      q
    );
  const isSpecializedProfessional =
    /\b(audit|compliance|clinical|tax|accounting|legal|investment policy|security review)\b/i.test(
      q
    );
  const isDocument =
    /\b(document|pdf|file attached|summarize file|extract from|transcript|contract)\b/i.test(q);
  const isTechnical =
    domain === "tech" ||
    /\b(code|api|architecture|microservice|database|firestore|debug|typescript|python|sql|deploy|algorithm)\b/i.test(
      q
    );
  const isStrategic =
    domain === "decision-science" ||
    /\b(strategy|roadmap|trade-off|compare options|launch plan|business plan|decision)\b/i.test(q);
  const isResearch =
    domain === "applied-science" ||
    /\b(research|analyze|investigate|evidence|history|macroeconomic|quantum|synthesize)\b/i.test(q);

  if (isCriticalOrHighConsequence) {
    return {
      category: "critical_high_consequence",
      priority: "critical",
      requiresApproval: true,
      requiredCapabilities: ["backend", "ai_provider", "human_oversight"],
      expectedDeliverables: ["Verified pre-action risk check", "Explicit confirmation gate", "Audit log"],
      verificationCriteria: [
        "Explicit user authorization recorded before consequential side effects",
        "Appropriate uncertainty and domain disclaimers attached",
      ],
    };
  }

  if (isSpecializedProfessional) {
    return {
      category: "specialized_professional",
      priority: "high",
      requiresApproval: autonomyMode === "human-in-the-loop",
      requiredCapabilities: ["backend", "ai_provider", "tool_registry"],
      expectedDeliverables: ["Evidence-separated structured brief", "Risk & limitation boundaries"],
      verificationCriteria: [
        "Verified facts separated from estimates",
        "Professional oversight boundaries stated explicitly",
      ],
    };
  }

  if (isDocument) {
    return {
      category: "document_knowledge",
      priority: "normal",
      requiresApproval: false,
      requiredCapabilities: ["backend", "file_processing", "ai_provider"],
      expectedDeliverables: ["Extracted structured entities", "Grounded summary"],
      verificationCriteria: ["Boundary-fenced extraction without fabricated sections"],
    };
  }

  if (isTechnical) {
    return {
      category: "technical_dev",
      priority: "high",
      requiresApproval: autonomyMode === "human-in-the-loop",
      requiredCapabilities: ["backend", "ai_provider", "tool_registry"],
      expectedDeliverables: ["Modular technical design or analysis", "Failure & security considerations"],
      verificationCriteria: ["Architectural dependencies and error paths verified"],
    };
  }

  if (isStrategic) {
    return {
      category: "strategic_planning",
      priority: "high",
      requiresApproval: autonomyMode === "human-in-the-loop",
      requiredCapabilities: ["backend", "ai_provider", "tool_registry"],
      expectedDeliverables: ["Trade-off evaluation", "Actionable phased directives"],
      verificationCriteria: ["Assumptions and downside risks explicitly bounded"],
    };
  }

  if (isResearch) {
    return {
      category: "research_analytical",
      priority: "normal",
      requiresApproval: false,
      requiredCapabilities: ["backend", "ai_provider"],
      expectedDeliverables: ["Synthesized evidence brief", "Known vs. uncertain findings"],
      verificationCriteria: ["Provenance and limitations documented"],
    };
  }

  return {
    category: "informational",
    priority: "normal",
    requiresApproval: false,
    requiredCapabilities: ["backend"],
    expectedDeliverables: ["Direct accurate explanation"],
    verificationCriteria: ["Clear, accurate explanation without fabricated certainty"],
  };
}

/**
 * Formal Pre-Execution Preparation Protocol:
 * UNDERSTAND -> CLASSIFY -> ASSESS_READINESS -> IDENTIFY_DEPENDENCIES ->
 * RETRIEVE_CONTEXT -> PLAN -> VALIDATE_RESOURCES
 */
export function prepareMission(params: {
  taskId: string;
  objective: string;
  domain?: AutonomousDomain;
  autonomyMode?: "full" | "human-in-the-loop";
  systemState: OperationalState;
  availableCapabilities: string[];
  hasContext?: boolean;
  userApprovedConsequential?: boolean;
}): MissionPreparationReport {
  const objective = (params.objective || "").trim();
  const classification = classifyMissionCategory(
    objective,
    params.domain || "knowledge",
    params.autonomyMode || "full"
  );

  const missingDependencies: string[] = [];

  if (!objective || objective.length < 4) {
    missingDependencies.push("A clear, non-empty objective is required before execution.");
  }

  if (params.systemState === "UNAVAILABLE") {
    missingDependencies.push("Essential backend or network runtime is currently unavailable.");
  }

  const requiresExternalAi = classification.requiredCapabilities.includes("ai_provider");
  const aiAvailable = params.availableCapabilities.includes("ai_provider");
  if (requiresExternalAi && !aiAvailable && params.systemState !== "READY") {
    missingDependencies.push("Primary AI provider is degraded or in cooldown; live synthesis is limited.");
  }

  if (
    classification.category === "document_knowledge" &&
    /\b(this file|this document|attached pdf|faayila kana)\b/i.test(objective) &&
    !params.hasContext
  ) {
    missingDependencies.push("Document content was referenced but no file text or attachment was provided.");
  }

  if (classification.requiresApproval && !params.userApprovedConsequential) {
    missingDependencies.push(
      "Explicit human authorization is required before executing consequential or irreversible actions."
    );
  }

  const canProceed =
    objective.length >= 4 &&
    params.systemState !== "UNAVAILABLE" &&
    !(classification.category === "document_knowledge" && missingDependencies.some((d) => d.includes("Document content"))) &&
    !(classification.requiresApproval && !params.userApprovedConsequential);

  let safestAlternative: string | undefined;
  if (!canProceed) {
    if (classification.requiresApproval && !params.userApprovedConsequential) {
      safestAlternative =
        "Prepare a non-destructive dry-run analysis and wait for explicit user confirmation before external execution.";
    } else if (missingDependencies.some((d) => d.includes("Document content"))) {
      safestAlternative =
        "Attach or paste the document excerpt first so QAXALE can analyze verified text without guessing.";
    } else if (params.systemState === "UNAVAILABLE" || !aiAvailable) {
      safestAlternative =
        "Use local deterministic tools (Monte Carlo / Probability calculator) or retry once AI connectivity recovers.";
    } else {
      safestAlternative = "Clarify the objective and required constraints, then re-run preparation.";
    }
  }

  return {
    taskId: params.taskId,
    category: classification.category,
    priority: classification.priority,
    readinessAtStart: params.systemState,
    canProceed,
    requiresApproval: classification.requiresApproval,
    requiredCapabilities: classification.requiredCapabilities,
    missingDependencies,
    safestAlternative,
    verificationCriteria: classification.verificationCriteria,
    expectedDeliverables: classification.expectedDeliverables,
    stageReached: canProceed ? "VALIDATE_RESOURCES" : "ASSESS_READINESS",
    preparedAt: Date.now(),
  };
}

/**
 * Generates an honest Task Completion Report reflecting actual verified outcomes.
 */
export function buildTaskCompletionReport(params: {
  taskId: string;
  durableState: DurableTaskState;
  steps: AutonomousStepLog[];
  verifiedClaimsCount?: number;
  failureReason?: string;
  degradedProviderUsed?: boolean;
}): TaskCompletionReport {
  const succeededSteps = params.steps.filter((s) => s.status === "success");
  const warningOrFailedSteps = params.steps.filter(
    (s) => s.status === "error" || s.status === "warning"
  );
  const completedWork = succeededSteps.map(
    (s) => `${s.title.en}: ${s.outputSummary.slice(0, 120)}`
  );
  const unfinishedWork = warningOrFailedSteps.map(
    (s) => `${s.title.en} (${s.status}): ${s.error?.message || s.outputSummary}`
  );

  let outcome: CompletionOutcome = "completed";
  let recoverable = false;
  let recommendedAction = "Review synthesized deliverables and verify key assumptions.";

  if (params.durableState === "waiting_for_approval") {
    outcome = "awaiting_approval";
    recoverable = true;
    recommendedAction = "Approve or decline the pending consequential action to continue.";
  } else if (params.durableState === "waiting_for_input") {
    outcome = "waiting_for_resources";
    recoverable = true;
    recommendedAction = "Provide the missing input or document content to resume.";
  } else if (params.durableState === "interrupted" || params.durableState === "cancelled") {
    outcome = "interrupted";
    recoverable = true;
    recommendedAction = "Resume from the last saved checkpoint or restart the mission.";
  } else if (params.durableState === "failed") {
    outcome = succeededSteps.length > 0 ? "partially_completed" : "failed";
    recoverable = true;
    recommendedAction = "Inspect the failed step details, check provider readiness, and retry from checkpoint.";
  } else if (params.degradedProviderUsed || warningOrFailedSteps.length > 0) {
    outcome = params.degradedProviderUsed && succeededSteps.length === 0 ? "unverified" : "partially_completed";
    recoverable = true;
    recommendedAction = "Some steps ran in degraded or warning state; verify external facts once full service is ready.";
  }

  const summary =
    outcome === "completed"
      ? `Completed all ${succeededSteps.length} verified step(s).`
      : outcome === "partially_completed"
      ? `Completed ${succeededSteps.length} step(s), with ${unfinishedWork.length} incomplete or degraded item(s).`
      : outcome === "awaiting_approval"
      ? "Paused prior to consequential action; awaiting explicit user authorization."
      : outcome === "waiting_for_resources"
      ? "Prepared but paused because required input or dependencies are missing."
      : outcome === "interrupted"
      ? `Interrupted after ${succeededSteps.length} completed step(s); checkpoint preserved for safe recovery.`
      : outcome === "unverified"
      ? "Executed in limited degraded mode; outputs require manual or live verification."
      : `Task failed${params.failureReason ? `: ${params.failureReason}` : "."}`;

  return {
    taskId: params.taskId,
    outcome,
    summary,
    completedWork,
    unfinishedWork,
    failureReason: params.failureReason,
    recoverable,
    recommendedAction,
    verifiedClaimsCount: params.verifiedClaimsCount ?? succeededSteps.length,
    reportedAt: Date.now(),
  };
}

// ============================================================================
// Durable Task Continuity, Checkpoint & Idempotency Store (User-Isolated)
// ============================================================================

const STORAGE_PREFIX = "qaxale_task_checkpoints_v1_";

export class TaskContinuityManager {
  private memoryStore = new Map<string, Map<string, TaskCheckpoint>>();
  private idempotencyIndex = new Map<string, { taskId: string; status: DurableTaskState; createdAt: number }>();

  private getUserMap(userId: string): Map<string, TaskCheckpoint> {
    const safeUid = (userId || "local-guest").trim() || "local-guest";
    let map = this.memoryStore.get(safeUid);
    if (!map) {
      map = new Map<string, TaskCheckpoint>();
      if (typeof localStorage !== "undefined") {
        try {
          const raw = localStorage.getItem(`${STORAGE_PREFIX}${safeUid}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              for (const cp of parsed) {
                if (cp?.taskId) map.set(cp.taskId, cp);
              }
            }
          }
        } catch {
          // Ignore malformed local storage
        }
      }
      this.memoryStore.set(safeUid, map);
    }
    return map;
  }

  private persistUserMap(userId: string): void {
    const safeUid = (userId || "local-guest").trim() || "local-guest";
    const map = this.memoryStore.get(safeUid);
    if (!map || typeof localStorage === "undefined") return;
    try {
      const items = Array.from(map.values())
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 30);
      localStorage.setItem(`${STORAGE_PREFIX}${safeUid}`, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }

  public computeIdempotencyKey(userId: string, goal: string, domain: string): string {
    const safeUid = (userId || "local-guest").slice(0, 36);
    const safeDom = (domain || "custom").slice(0, 20);
    const normGoal = (goal || "").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 60);
    return `${safeUid}::${safeDom}::${normGoal}`.slice(0, 120);
  }

  /**
   * Prevents duplicate execution of an identical active or recently completed mission.
   */
  public findDuplicateByIdempotency(
    userId: string,
    idempotencyKey: string,
    withinMs = 30000
  ): { taskId: string; status: DurableTaskState } | null {
    const scopedKey = `${userId || "local-guest"}::${idempotencyKey}`;
    const existing = this.idempotencyIndex.get(scopedKey);
    if (!existing) return null;
    if (Date.now() - existing.createdAt > withinMs && existing.status !== "running") {
      this.idempotencyIndex.delete(scopedKey);
      return null;
    }
    if (existing.status === "running" || existing.status === "completed" || existing.status === "waiting_for_approval") {
      return { taskId: existing.taskId, status: existing.status };
    }
    return null;
  }

  public registerIdempotency(
    userId: string,
    idempotencyKey: string,
    taskId: string,
    status: DurableTaskState
  ): void {
    const scopedKey = `${userId || "local-guest"}::${idempotencyKey}`;
    this.idempotencyIndex.set(scopedKey, {
      taskId,
      status,
      createdAt: Date.now(),
    });
  }

  public saveCheckpoint(userId: string, checkpoint: TaskCheckpoint): void {
    const map = this.getUserMap(userId);
    map.set(checkpoint.taskId, {
      ...checkpoint,
      updatedAt: Date.now(),
    });
    this.registerIdempotency(userId, checkpoint.idempotencyKey, checkpoint.taskId, checkpoint.durableState);
    this.persistUserMap(userId);
  }

  public getCheckpoint(userId: string, taskId: string): TaskCheckpoint | null {
    return this.getUserMap(userId).get(taskId) || null;
  }

  public listCheckpoints(userId: string): TaskCheckpoint[] {
    return Array.from(this.getUserMap(userId).values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public listRecoverableTasks(userId: string): TaskCheckpoint[] {
    return this.listCheckpoints(userId).filter(
      (cp) =>
        cp.durableState === "interrupted" ||
        cp.durableState === "failed" ||
        cp.durableState === "waiting_for_approval" ||
        cp.durableState === "waiting_for_input"
    );
  }

  public clearUserCheckpoints(userId: string): void {
    const safeUid = (userId || "local-guest").trim() || "local-guest";
    this.memoryStore.delete(safeUid);
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(`${STORAGE_PREFIX}${safeUid}`);
    }
  }
}

export const taskContinuityManager = new TaskContinuityManager();

/**
 * Helper to derive durable continuity state from legacy mission status.
 */
export function mapMissionToDurableState(mission: Partial<AutonomousMission>): DurableTaskState {
  if (mission.durableState) return mission.durableState;
  switch (mission.status) {
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    case "paused":
      return "interrupted";
    case "awaiting_approval":
      return "waiting_for_approval";
    case "perceiving":
    case "planning":
      return "prepared";
    case "executing":
    case "critiquing":
      return "running";
    default:
      return "pending";
  }
}
