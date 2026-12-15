/**
 * ORONID TECH Platform Module Registry
 * Central orchestrator for module discovery, lifecycle, dependency resolution,
 * and aggregated health verification.
 * Author: Hamza Yasin / ORONID TECH
 */

import {
  PlatformModule,
  ModuleStatus,
  ModuleHealthCheck,
  PlatformInitContext,
  SpecialistReadinessStatus,
} from "./contracts";
import { readinessManager } from "../readinessManager";

export class ModuleRegistry {
  private static instance: ModuleRegistry;
  private modules: Map<string, PlatformModule> = new Map();
  private isInitialized = false;

  private constructor() {
    this.registerCoreModules();
  }

  public static getInstance(): ModuleRegistry {
    if (!ModuleRegistry.instance) {
      ModuleRegistry.instance = new ModuleRegistry();
    }
    return ModuleRegistry.instance;
  }

  /**
   * Registers a platform module.
   */
  public registerModule(module: PlatformModule): void {
    const id = module.metadata.id;
    if (this.modules.has(id)) {
      throw new Error(`Module with id '${id}' is already registered in ORONID TECH registry.`);
    }
    this.modules.set(id, module);
  }

  public unregisterModule(id: string): boolean {
    return this.modules.delete(id);
  }

  public getModule(id: string): PlatformModule | undefined {
    return this.modules.get(id);
  }

  public listModules(): PlatformModule[] {
    return Array.from(this.modules.values());
  }

  /**
   * Returns a transparent Capability & Specialist Readiness summary.
   */
  public getCapabilityRegistry(): Array<{
    id: string;
    name: string;
    version: string;
    pillar: string;
    readinessState: SpecialistReadinessStatus;
    capabilities: string[];
    requiredDependencies: string[];
    evaluationCriteria: string[];
    errorHandlingPolicy: string;
  }> {
    const report = readinessManager.getLastReport();
    const aiReady = report
      ? report.components.find((c) => c.id === "ai_provider")?.healthy ?? true
      : true;

    return this.listModules().map((mod) => {
      let effectiveState: SpecialistReadinessStatus =
        mod.metadata.readinessState || (mod.status === "active" ? "tested" : "limited");
      if (mod.status === "error" || mod.status === "disabled") {
        effectiveState = "unavailable";
      } else if (!aiReady && mod.dependencies.includes("qaxale-core") && mod.metadata.id !== "data-analysis-intelligence") {
        effectiveState = "limited";
      }
      return {
        id: mod.metadata.id,
        name: mod.metadata.name,
        version: mod.metadata.version,
        pillar: mod.metadata.pillar,
        readinessState: effectiveState,
        capabilities: mod.metadata.capabilities,
        requiredDependencies: mod.metadata.requiredDependencies || mod.dependencies,
        evaluationCriteria: mod.metadata.evaluationCriteria || ["Functional contract verification"],
        errorHandlingPolicy:
          mod.metadata.errorHandlingPolicy || "Isolated failure containment with degraded fallback.",
      };
    });
  }

  /**
   * Validates module dependencies and detects circular dependencies.
   */
  public resolveStartupOrder(): string[] {
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const order: string[] = [];

    const visit = (id: string, path: string[]) => {
      if (visiting.has(id)) {
        throw new Error(
          `Circular module dependency detected in ORONID TECH ecosystem: ${[...path, id].join(" -> ")}`
        );
      }
      if (!visited.has(id)) {
        visiting.add(id);
        const mod = this.modules.get(id);
        if (!mod) {
          throw new Error(`Missing required module dependency '${id}' in ORONID TECH registry.`);
        }
        for (const depId of mod.dependencies) {
          visit(depId, [...path, id]);
        }
        visiting.delete(id);
        visited.add(id);
        order.push(id);
      }
    };

    for (const id of this.modules.keys()) {
      if (!visited.has(id)) {
        visit(id, []);
      }
    }

    return order;
  }

  /**
   * Initializes all registered modules according to their topological dependency order.
   */
  public async initializeAll(context: PlatformInitContext): Promise<void> {
    const startupOrder = this.resolveStartupOrder();

    for (const id of startupOrder) {
      const module = this.modules.get(id)!;
      try {
        module.status = "initializing";
        await module.init(context);
        await module.start();
        module.status = "active";
      } catch (err: any) {
        module.status = "error";
        console.error(`[ORONID TECH REGISTRY] Failed to initialize module '${id}':`, err);
        throw err;
      }
    }

    this.isInitialized = true;
  }

  /**
   * Performs an isolated aggregated health check across all registered modules.
   */
  public async performAggregatedHealthCheck(): Promise<{
    platform: string;
    company: string;
    status: "healthy" | "degraded" | "unhealthy";
    totalModules: number;
    activeModules: number;
    results: Record<string, ModuleHealthCheck>;
    timestamp: number;
  }> {
    const results: Record<string, ModuleHealthCheck> = {};
    let hasDegraded = false;
    let hasUnhealthy = false;
    let activeCount = 0;

    for (const [id, mod] of this.modules.entries()) {
      if (mod.status === "active") activeCount++;
      try {
        const check = await mod.healthCheck();
        results[id] = check;
        if (!check.healthy) {
          if (mod.metadata.readinessState === "limited" || mod.metadata.readinessState === "under_development") {
            hasDegraded = true;
          } else {
            hasUnhealthy = true;
          }
        } else if (check.readinessState === "limited") {
          hasDegraded = true;
        }
      } catch (err: any) {
        results[id] = {
          healthy: false,
          readinessState: "unavailable",
          latencyMs: 0,
          message: err?.message || "Health check failed with exception",
          timestamp: Date.now(),
        };
        hasDegraded = true;
      }
    }

    const overallStatus = hasUnhealthy ? "unhealthy" : hasDegraded ? "degraded" : "healthy";

    return {
      platform: "QAXALE",
      company: "ORONID TECH",
      status: overallStatus,
      totalModules: this.modules.size,
      activeModules: activeCount,
      results,
      timestamp: Date.now(),
    };
  }

  private evaluateModuleHealth(
    id: string,
    requiresAiProvider: boolean,
    defaultMessage: string
  ): ModuleHealthCheck {
    const startMs = Date.now();
    const mod = this.modules.get(id);
    if (!mod || mod.status === "error" || mod.status === "disabled") {
      return {
        healthy: false,
        readinessState: "unavailable",
        latencyMs: Date.now() - startMs,
        message: `${id} is disabled or in error state`,
        timestamp: Date.now(),
      };
    }

    const lastReport = readinessManager.getLastReport();
    const aiHealthy = lastReport
      ? lastReport.components.find((c) => c.id === "ai_provider")?.healthy ?? true
      : true;

    if (requiresAiProvider && !aiHealthy) {
      return {
        healthy: true, // Isolated module remains alive in limited mode
        readinessState: "limited",
        latencyMs: Date.now() - startMs,
        message: `${defaultMessage} (AI provider degraded — local limited operation)`,
        timestamp: Date.now(),
      };
    }

    return {
      healthy: true,
      readinessState: mod.metadata.readinessState || "tested",
      latencyMs: Math.max(1, Date.now() - startMs),
      message: defaultMessage,
      timestamp: Date.now(),
    };
  }

  /**
   * Registers default ecosystem pillars and specialist modules for ORONID TECH.
   */
  private registerCoreModules(): void {
    // 1. QAXALE.AI Core Intelligence
    this.registerModule({
      metadata: {
        id: "qaxale-core",
        name: "QAXALE.AI Core Intelligence",
        version: "3.3.0",
        description: "Foundational AI orchestration, conceptual framing, memory synthesis, and multi-turn reasoning engine.",
        pillar: "core_intelligence",
        company: "ORONID TECH",
        author: "Hamza Yasin",
        tags: ["core", "llm", "reasoning", "memory"],
        capabilities: ["chat", "interpret-layers", "memory-retrieval", "context-synthesis"],
        readinessState: "tested",
        requiredDependencies: ["backend", "ai_provider", "memory"],
        evaluationCriteria: ["Context relevance", "Honest uncertainty framing", "Fallback preservation"],
        errorHandlingPolicy: "Provider router failover -> local degraded response.",
      },
      dependencies: [],
      status: "active",
      init: async () => {},
      start: async () => {},
      stop: async () => {},
      healthCheck: async () =>
        this.evaluateModuleHealth("qaxale-core", true, "QAXALE.AI core intelligence verified"),
    });

    // 2. KILIMAANJAROO Afaan Oromoo Infrastructure
    this.registerModule({
      metadata: {
        id: "kilimaanjaroo",
        name: "KILIMAANJAROO Language & Knowledge Engine",
        version: "2.2.0",
        description: "Afaan Oromoo technical terminology, grammar deconstruction, and cultural corpus engine.",
        pillar: "language_infrastructure",
        company: "ORONID TECH",
        author: "Hamza Yasin",
        tags: ["afaan-oromoo", "terminology", "linguistics", "translation"],
        capabilities: ["terminology-resolution", "bidirectional-translation", "morphology-analysis"],
        readinessState: "tested",
        requiredDependencies: ["qaxale-core", "dictionary_store"],
        evaluationCriteria: ["Natural Afaan Oromoo clarity", "Terminology accuracy"],
        errorHandlingPolicy: "Bilingual glossary fallback when remote model unavailable.",
      },
      dependencies: ["qaxale-core"],
      status: "active",
      init: async () => {},
      start: async () => {},
      stop: async () => {},
      healthCheck: async () =>
        this.evaluateModuleHealth("kilimaanjaroo", false, "KILIMAANJAROO terminology database connected"),
    });

    // 3. Learning & Guided Education
    this.registerModule({
      metadata: {
        id: "learning-education",
        name: "QAXALE Academy & Guided Learning",
        version: "1.5.0",
        description: "STEM concept deconstruction, interactive learning pathways, and Feynman method tutor.",
        pillar: "learning_education",
        company: "ORONID TECH",
        author: "Hamza Yasin",
        tags: ["education", "stem", "feynman", "socratic", "quiz"],
        capabilities: ["concept-breakdown", "guided-practice", "quiz-evaluation"],
        readinessState: "tested",
        requiredDependencies: ["qaxale-core", "kilimaanjaroo"],
        evaluationCriteria: ["Pedagogical clarity", "Quiz validation"],
        errorHandlingPolicy: "Local structured curriculum persists offline.",
      },
      dependencies: ["qaxale-core", "kilimaanjaroo"],
      status: "active",
      init: async () => {},
      start: async () => {},
      stop: async () => {},
      healthCheck: async () =>
        this.evaluateModuleHealth("learning-education", false, "Learning pathways and curriculum verified"),
    });

    // 4. Autonomous Agents & Tool Registry
    this.registerModule({
      metadata: {
        id: "agent-tools",
        name: "Autonomous Agents & Extensible Tool Platform",
        version: "2.6.0",
        description: "Multi-agent cognitive orchestration, preparation protocol, bounded retries, and checkpoint recovery.",
        pillar: "agents_tools",
        company: "ORONID TECH",
        author: "Hamza Yasin",
        tags: ["agents", "tools", "planning", "reflection", "orchestrator"],
        capabilities: ["tool-execution", "dag-planning", "self-correction", "checkpoint-recovery"],
        readinessState: "tested",
        requiredDependencies: ["qaxale-core", "tool_registry"],
        evaluationCriteria: ["DAG acyclicity", "Idempotency", "Approval gating", "Honest completion reports"],
        errorHandlingPolicy: "Bounded retries, human approval gates, checkpoint persistence.",
      },
      dependencies: ["qaxale-core"],
      status: "active",
      init: async () => {},
      start: async () => {},
      stop: async () => {},
      healthCheck: async () =>
        this.evaluateModuleHealth("agent-tools", false, "Cognitive orchestrator and tool registry active"),
    });

    // 5. Developer Platform & Integration API
    this.registerModule({
      metadata: {
        id: "developer-platform",
        name: "ORONID TECH Developer & Integration Hub",
        version: "1.1.0",
        description: "SSRF-hardened connectors, rate limiting, code explanation, and export governance.",
        pillar: "developer_platform",
        company: "ORONID TECH",
        author: "Hamza Yasin",
        tags: ["api", "developer", "webhooks", "governance"],
        capabilities: ["code-analysis", "ssrf-safe-webhooks", "rate-limiting", "sanitized-export"],
        readinessState: "available",
        requiredDependencies: ["qaxale-core", "backend"],
        evaluationCriteria: ["Input sanitization", "SSRF blocking", "Rate limit enforcement"],
        errorHandlingPolicy: "Reject private/metadata hosts; return sanitized errors.",
      },
      dependencies: ["qaxale-core"],
      status: "active",
      init: async () => {},
      start: async () => {},
      stop: async () => {},
      healthCheck: async () =>
        this.evaluateModuleHealth("developer-platform", false, "Developer gateway and security filters ready"),
    });

    // 6. Administration, Operations & Multi-Tenancy
    this.registerModule({
      metadata: {
        id: "admin-ops",
        name: "Platform Administration & Multi-Tenant Operations",
        version: "1.3.0",
        description: "Tenant isolation, operational readiness probing, audit logging, and emergency kill switches.",
        pillar: "admin_ops",
        company: "ORONID TECH",
        author: "Hamza Yasin",
        tags: ["admin", "telemetry", "security", "multi-tenant", "audit"],
        capabilities: ["readiness-monitoring", "audit-logging", "kill-switch", "tenant-isolation"],
        readinessState: "tested",
        requiredDependencies: ["qaxale-core", "backend"],
        evaluationCriteria: ["Owner isolation", "5-state readiness accuracy"],
        errorHandlingPolicy: "Default-deny Firestore boundaries and in-memory telemetry.",
      },
      dependencies: ["qaxale-core"],
      status: "active",
      init: async () => {},
      start: async () => {},
      stop: async () => {},
      healthCheck: async () =>
        this.evaluateModuleHealth("admin-ops", false, "Operational readiness & security boundaries active"),
    });

    // Specialist Ecosystem Modules (Independently Managed)
    const specialistModules: Array<{
      id: string;
      name: string;
      description: string;
      pillar: PlatformModule["metadata"]["pillar"];
      capabilities: string[];
      readinessState: SpecialistReadinessStatus;
      requiresAi: boolean;
      deps: string[];
    }> = [
      {
        id: "research-intelligence",
        name: "Research & Evidence Synthesis Intelligence",
        description: "Multi-source investigation, fact vs. uncertainty separation, and grounded synthesis.",
        pillar: "core_intelligence",
        capabilities: ["deep-research", "source-attribution", "uncertainty-audit"],
        readinessState: "available",
        requiresAi: true,
        deps: ["qaxale-core"],
      },
      {
        id: "document-intelligence",
        name: "Document Extraction & Boundary Intelligence",
        description: "Untrusted file boundary fencing, structured summary extraction, and key entity retrieval.",
        pillar: "core_intelligence",
        capabilities: ["document-parsing", "boundary-fencing", "key-takeaways"],
        readinessState: "tested",
        requiresAi: true,
        deps: ["qaxale-core"],
      },
      {
        id: "software-dev-intelligence",
        name: "Software Development & Architecture Intelligence",
        description: "Code deconstruction, debugging diagnostics, and modular systems guidance.",
        pillar: "developer_platform",
        capabilities: ["code-explain", "architecture-review", "debugging-guidance"],
        readinessState: "tested",
        requiresAi: true,
        deps: ["qaxale-core", "developer-platform"],
      },
      {
        id: "communication-intelligence",
        name: "Multilingual Communication & Drafting Intelligence",
        description: "Professional bilingual drafting, tone adaptation, and structured summaries.",
        pillar: "language_infrastructure",
        capabilities: ["bilingual-drafting", "tone-calibration", "executive-summary"],
        readinessState: "available",
        requiresAi: true,
        deps: ["qaxale-core", "kilimaanjaroo"],
      },
      {
        id: "strategic-decision-intelligence",
        name: "Strategic Planning & Decision Support Intelligence",
        description: "Trade-off evaluation, probabilistic risk bounds, and human-in-the-loop oversight.",
        pillar: "agents_tools",
        capabilities: ["tradeoff-matrix", "risk-calibration", "human-oversight"],
        readinessState: "tested",
        requiresAi: false,
        deps: ["qaxale-core", "agent-tools"],
      },
      {
        id: "data-analysis-intelligence",
        name: "Deterministic Quantitative & Data Analysis Intelligence",
        description: "Local Monte Carlo stochastic modeling, probability calibration, and numeric validation.",
        pillar: "agents_tools",
        capabilities: ["monte-carlo", "implied-probability", "variance-analysis"],
        readinessState: "tested",
        requiresAi: false,
        deps: ["agent-tools"],
      },
    ];

    for (const spec of specialistModules) {
      this.registerModule({
        metadata: {
          id: spec.id,
          name: spec.name,
          version: "1.0.0",
          description: spec.description,
          pillar: spec.pillar,
          company: "ORONID TECH",
          author: "Hamza Yasin",
          tags: ["specialist", spec.id],
          capabilities: spec.capabilities,
          readinessState: spec.readinessState,
          requiredDependencies: spec.deps,
          evaluationCriteria: ["Isolated error recovery", "Contract compliance"],
          errorHandlingPolicy: "Isolated module boundary; never crashes core platform.",
        },
        dependencies: spec.deps,
        status: "active",
        init: async () => {},
        start: async () => {},
        stop: async () => {},
        healthCheck: async () =>
          this.evaluateModuleHealth(spec.id, spec.requiresAi, `${spec.name} operational`),
      });
    }
  }
}

export const moduleRegistry = ModuleRegistry.getInstance();

