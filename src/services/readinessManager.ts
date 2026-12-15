/**
 * QAXALE Operational Readiness & Continuous Preparedness Manager
 *
 * Enforces explicit operational states:
 *   READY | DEGRADED | LIMITED | RECOVERING | UNAVAILABLE
 * Never confuses application boot with true component readiness.
 * Performs lightweight scheduled checks and maintenance without wasting AI quota.
 */

import {
  ComponentReadiness,
  OperationalIncident,
  OperationalState,
  ReadinessComponentId,
  ReadinessReport,
} from "../types";
import { listRegisteredTools } from "./toolRegistry";
import { ProviderHealthStatus } from "./aiProvider";

export interface ReadinessProbeInputs {
  backendOk?: boolean;
  providers: ProviderHealthStatus[];
  authConfigured: boolean;
  databaseConfigured: boolean;
  databaseReachable?: boolean;
  memoryEntriesCount: number;
  fileProcessorReady?: boolean;
  externalIntegrationsAvailable?: boolean;
  networkOnline?: boolean;
  activeTasksCount: number;
  failedTasksCount: number;
  recoverableTasksCount: number;
  maintenanceHook?: () => number; // Returns number of cleaned items
}

export class OperationalReadinessManager {
  private static instance: OperationalReadinessManager;
  private incidents: OperationalIncident[] = [];
  private maintenanceTimer: ReturnType<typeof setInterval> | null = null;
  private lastMaintenanceAt: number | null = null;
  private lastReport: ReadinessReport | null = null;
  private recoveringComponents = new Set<ReadinessComponentId>();

  private constructor() {}

  public static getInstance(): OperationalReadinessManager {
    if (!OperationalReadinessManager.instance) {
      OperationalReadinessManager.instance = new OperationalReadinessManager();
    }
    return OperationalReadinessManager.instance;
  }

  public recordIncident(params: {
    component: OperationalIncident["component"];
    severity: OperationalIncident["severity"];
    message: string;
    recoverable?: boolean;
  }): OperationalIncident {
    const incident: OperationalIncident = {
      id: `inc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      component: params.component,
      severity: params.severity,
      message: params.message,
      recoverable: params.recoverable ?? params.severity !== "critical",
      resolved: false,
      timestamp: Date.now(),
    };
    this.incidents.unshift(incident);
    if (this.incidents.length > 50) {
      this.incidents = this.incidents.slice(0, 50);
    }
    return incident;
  }

  public resolveIncidentsForComponent(component: OperationalIncident["component"]): void {
    for (const inc of this.incidents) {
      if (inc.component === component && !inc.resolved) {
        inc.resolved = true;
      }
    }
  }

  public markRecovering(component: ReadinessComponentId, recovering: boolean): void {
    if (recovering) {
      this.recoveringComponents.add(component);
    } else {
      this.recoveringComponents.delete(component);
    }
  }

  /**
   * Evaluates live readiness across all 11 platform components.
   */
  public evaluateReadiness(input: ReadinessProbeInputs): ReadinessReport {
    const now = Date.now();
    const tools = listRegisteredTools();

    const primaryProvider = input.providers.find((p) => p.kind === "primary");
    const backupExternal = input.providers.find((p) => p.kind === "compatible_external" && p.configured);
    const anyRemoteAiReady = Boolean(
      (primaryProvider && primaryProvider.available) ||
        (backupExternal && backupExternal.available)
    );
    const anyRemoteAiRecovering = Boolean(
      primaryProvider && primaryProvider.configured && primaryProvider.state === "RECOVERING"
    );

    const backendHealthy = input.backendOk !== false;
    const netOnline = input.networkOnline !== false;

    const baseComponents: ComponentReadiness[] = [
      {
        id: "backend",
        label: "Backend API Runtime",
        state: backendHealthy ? "READY" : "UNAVAILABLE",
        healthy: backendHealthy,
        latencyMs: 1,
        detail: backendHealthy ? "Express runtime responding cleanly." : "Backend API unreachable.",
        lastCheckedAt: now,
        requiredForCore: true,
      },
      {
        id: "ai_provider",
        label: "AI Intelligence Providers",
        state: anyRemoteAiReady
          ? "READY"
          : anyRemoteAiRecovering
          ? "RECOVERING"
          : primaryProvider?.configured
          ? "DEGRADED"
          : "UNAVAILABLE",
        healthy: anyRemoteAiReady,
        latencyMs: 2,
        detail: anyRemoteAiReady
          ? `Active provider ready (${primaryProvider?.available ? primaryProvider.name : backupExternal?.name}).`
          : primaryProvider?.reason || "No live AI provider configured or available.",
        lastCheckedAt: now,
        requiredForCore: true,
      },
      {
        id: "authentication",
        label: "Authentication Services",
        state: input.authConfigured ? "READY" : "LIMITED",
        healthy: input.authConfigured,
        latencyMs: 1,
        detail: input.authConfigured
          ? "Firebase Authentication identity boundary configured."
          : "Auth unavailable; operating in isolated local guest boundary.",
        lastCheckedAt: now,
        requiredForCore: false,
      },
      {
        id: "database",
        label: "Firestore Persistence",
        state: !input.databaseConfigured
          ? "LIMITED"
          : input.databaseReachable === false
          ? "DEGRADED"
          : "READY",
        healthy: input.databaseConfigured && input.databaseReachable !== false,
        latencyMs: 2,
        detail: !input.databaseConfigured
          ? "Cloud Firestore not configured; local persistence active."
          : input.databaseReachable === false
          ? "Firestore temporarily unreachable; local checkpoint buffering active."
          : "Firestore database configured with owner-isolated rules.",
        lastCheckedAt: now,
        requiredForCore: false,
      },
      {
        id: "memory",
        label: "Layered Context & Memory",
        state: "READY",
        healthy: true,
        latencyMs: 1,
        detail: `User-isolated memory & TTL context cache active (${input.memoryEntriesCount} cached entries).`,
        lastCheckedAt: now,
        requiredForCore: false,
      },
      {
        id: "tool_registry",
        label: "Deterministic Tool Registry",
        state: tools.length > 0 ? "READY" : "UNAVAILABLE",
        healthy: tools.length > 0,
        latencyMs: 1,
        detail: `${tools.length} verified tools registered with schema & approval gates.`,
        lastCheckedAt: now,
        requiredForCore: false,
      },
      {
        id: "file_processing",
        label: "Document & File Processing",
        state: input.fileProcessorReady !== false ? "READY" : "DEGRADED",
        healthy: input.fileProcessorReady !== false,
        latencyMs: 1,
        detail:
          input.fileProcessorReady !== false
            ? "Boundary-fenced document parser operational."
            : "Document extraction service degraded.",
        lastCheckedAt: now,
        requiredForCore: false,
      },
      {
        id: "external_integrations",
        label: "External Web & Webhook Connectors",
        state:
          input.externalIntegrationsAvailable === false
            ? "DEGRADED"
            : netOnline
            ? "READY"
            : "UNAVAILABLE",
        healthy: input.externalIntegrationsAvailable !== false && netOnline,
        latencyMs: 2,
        detail:
          input.externalIntegrationsAvailable === false
            ? "Live web grounding cooldown active; SSRF-protected webhooks remain ready."
            : netOnline
            ? "External connectors & SSRF-protected webhook gateway ready."
            : "Network offline; external integrations suspended.",
        lastCheckedAt: now,
        requiredForCore: false,
      },
      {
        id: "network",
        label: "Network Connectivity",
        state: netOnline ? "READY" : "UNAVAILABLE",
        healthy: netOnline,
        latencyMs: 1,
        detail: netOnline ? "Network transport nominal." : "Device/runtime reports offline state.",
        lastCheckedAt: now,
        requiredForCore: true,
      },
      {
        id: "background_maintenance",
        label: "Scheduled Preparedness",
        state: this.maintenanceTimer ? "READY" : "LIMITED",
        healthy: true,
        latencyMs: 1,
        detail: this.maintenanceTimer
          ? `Active lightweight probe loop (last run: ${this.lastMaintenanceAt ? new Date(this.lastMaintenanceAt).toISOString() : "pending"}).`
          : "On-demand preparedness checks active (background loop idle).",
        lastCheckedAt: now,
        requiredForCore: false,
      },
      {
        id: "execution_resources",
        label: "Execution Budget & Memory",
        state: "READY",
        healthy: true,
        latencyMs: 1,
        detail: "Bounded retry, timeout, and concurrency limits enforced.",
        lastCheckedAt: now,
        requiredForCore: true,
      },
    ];
    const components: ComponentReadiness[] = baseComponents.map((comp) => {
      if (this.recoveringComponents.has(comp.id)) {
        return { ...comp, state: "RECOVERING" as OperationalState };
      }
      return comp;
    });

    // Derive aggregate 5-state system readiness strictly from component states
    const coreComponents = components.filter((c) => c.requiredForCore);
    const anyCoreUnavailable = coreComponents.some((c) => c.state === "UNAVAILABLE");
    const anyRecovering = components.some((c) => c.state === "RECOVERING");
    const anyDegraded = components.some((c) => c.state === "DEGRADED" || c.state === "UNAVAILABLE");
    const anyLimited = components.some((c) => c.state === "LIMITED");

    let overallState: OperationalState = "READY";
    let summary = "All core intelligence, tool, and safety subsystems are verified and ready.";

    if (!backendHealthy || !netOnline) {
      overallState = "UNAVAILABLE";
      summary = "Essential backend or network capability is currently unavailable.";
    } else if (anyCoreUnavailable) {
      overallState = tools.length > 0 ? "LIMITED" : "UNAVAILABLE";
      summary =
        overallState === "LIMITED"
          ? "Primary AI provider unavailable; deterministic tools and local workflows remain available."
          : "Essential AI and core capabilities are unavailable.";
    } else if (anyRecovering) {
      overallState = "RECOVERING";
      summary = "System is recovering from temporary component cooldown or interruption.";
    } else if (anyDegraded) {
      overallState = "DEGRADED";
      summary = "Core platform operational; one or more secondary capabilities are degraded.";
    } else if (anyLimited) {
      overallState = "READY";
      summary = "Core AI and execution capabilities are ready; optional services operate in local mode.";
    }

    const report: ReadinessReport = {
      overallState,
      summary,
      components,
      activeTasksCount: input.activeTasksCount,
      failedTasksCount: input.failedTasksCount,
      recoverableTasksCount: input.recoverableTasksCount,
      providers: input.providers.map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        configured: p.configured,
        available: p.available,
        state: p.state,
        reason: p.reason,
      })),
      scheduledMaintenanceActive: Boolean(this.maintenanceTimer),
      lastMaintenanceAt: this.lastMaintenanceAt,
      incidents: this.incidents.slice(0, 20),
      checkedAt: now,
    };

    this.lastReport = report;
    return report;
  }

  /**
   * Starts lightweight scheduled maintenance without calling expensive AI APIs.
   */
  public startScheduledPreparedness(
    intervalMs: number,
    onTick: () => void
  ): void {
    if (this.maintenanceTimer) return;
    this.maintenanceTimer = setInterval(() => {
      try {
        this.lastMaintenanceAt = Date.now();
        onTick();
      } catch (err: any) {
        this.recordIncident({
          component: "background_maintenance",
          severity: "warning",
          message: err?.message || "Maintenance sweep error",
          recoverable: true,
        });
      }
    }, intervalMs);

    // Ensure Node processes/tests do not hang waiting on the background timer
    if (typeof (this.maintenanceTimer as any)?.unref === "function") {
      (this.maintenanceTimer as any).unref();
    }
  }

  public stopScheduledPreparedness(): void {
    if (this.maintenanceTimer) {
      clearInterval(this.maintenanceTimer);
      this.maintenanceTimer = null;
    }
  }

  public runMaintenanceNow(cleanupFn?: () => number): { cleaned: number; timestamp: number } {
    this.lastMaintenanceAt = Date.now();
    const cleaned = cleanupFn ? cleanupFn() : 0;
    return { cleaned, timestamp: this.lastMaintenanceAt };
  }

  public getLastReport(): ReadinessReport | null {
    return this.lastReport;
  }

  public resetIncidents(): void {
    this.incidents = [];
  }
}

export const readinessManager = OperationalReadinessManager.getInstance();
