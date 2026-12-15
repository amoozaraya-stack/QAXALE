import {
  AutonomousMission,
  ChatMessage,
  HttpTelemetryEvent,
  SituationalAlert,
  SituationalAssessment,
} from "../types";

export interface AlertGenerationInput {
  alertsEnabled: boolean;
  assessment?: SituationalAssessment | null;
  messages?: ChatMessage[];
  activeMission?: AutonomousMission | null;
  recentTelemetry?: HttpTelemetryEvent[];
  lastResponseUsedFallback?: boolean;
}

/**
 * Generates strictly evidence-based, deduplicated situational alerts.
 * Never fabricates external events or background monitoring claims.
 */
export function evaluateSituationalAlerts(input: AlertGenerationInput): SituationalAlert[] {
  if (!input.alertsEnabled) {
    return [];
  }

  const alerts: SituationalAlert[] = [];
  const seenKeys = new Set<string>();
  const now = Date.now();

  const pushAlert = (alert: SituationalAlert) => {
    const dedupeKey = `${alert.category}:${alert.source}:${alert.title.en}`;
    if (!seenKeys.has(dedupeKey)) {
      seenKeys.add(dedupeKey);
      alerts.push(alert);
    }
  };

  // 1. Missing information blocking accurate response
  if (input.assessment && input.assessment.missingInformation.length > 0) {
    pushAlert({
      id: `alert-missing-${now}`,
      category: "missing_info",
      severity: "warning",
      title: {
        om: "Odeeffannoon Barbaachisaan Hir'ateera",
        en: "Missing Information Needed for Precision",
      },
      message: {
        om: input.assessment.missingInformation.join(" "),
        en: input.assessment.missingInformation.join(" "),
      },
      whyItMatters: {
        om: "Ragaa guutuu malee deebiin kennamu tilmaama irratti hundaa'uu danda'a.",
        en: "Without the missing context or snippet, answers rely on general assumptions rather than your exact case.",
      },
      source: "Situational Awareness Engine",
      timestamp: now,
      actionTab: "chat",
    });
  }

  // 2. Time-sensitive query answered via offline/fallback without live verification
  if (input.assessment?.requiresCurrentData && input.lastResponseUsedFallback) {
    pushAlert({
      id: `alert-outdated-${now}`,
      category: "outdated_info",
      severity: "warning",
      title: {
        om: "Ragaa Yeroo Ammaa Mirkanaa'e Hin Arganne",
        en: "Live Web Verification Unavailable for Time-Sensitive Query",
      },
      message: {
        om: "Gaaffiin kun odeeffannoo ammayyaa barbaada; garuu tajaajilli qorannoo yeroo ammaa hin argamne.",
        en: "This query depends on current information, but live web grounding was unavailable for this turn.",
      },
      whyItMatters: {
        om: "Odeeffannoon yeroo darbee yeroo ammaaf jijjiiramuu danda'a.",
        en: "Time-sensitive facts may have changed; verify with a live source before acting.",
      },
      source: "Data-Informed Intelligence Gate",
      timestamp: now,
      actionTab: "tools",
    });
  }

  // 3. Critical / workflow failures in recent telemetry
  const recentFailures = (input.recentTelemetry || []).filter(
    (t) => !t.success && now - t.timestamp < 1000 * 60 * 10
  );
  if (recentFailures.length >= 2) {
    const latestFail = recentFailures[0];
    pushAlert({
      id: `alert-telemetry-${latestFail.id}`,
      category: "workflow_error",
      severity: "critical",
      title: {
        om: "Dogoggorri Wal-qunnamtii API Mul'ateera",
        en: "Repeated API Workflow Failure Detected",
      },
      message: {
        om: `Sarara ${latestFail.endpoint} irratti dogoggorri (${latestFail.status}) deddeebi'ee mul'ate.`,
        en: `Endpoint ${latestFail.endpoint} failed ${recentFailures.length} times recently (status ${latestFail.status}).`,
      },
      whyItMatters: {
        om: "Tajaajilli AI yeroof gara offline/fallback ce'uu danda'a.",
        en: "Live AI synthesis or tools may degrade to offline fallback until connectivity recovers.",
      },
      source: `Telemetry (${latestFail.endpoint})`,
      timestamp: latestFail.timestamp,
      actionTab: "tools",
    });
  }

  // 4. Unfinished or paused autonomous project/mission
  if (
    input.activeMission &&
    (input.activeMission.status === "paused" || input.activeMission.status === "awaiting_approval")
  ) {
    pushAlert({
      id: `alert-mission-${input.activeMission.id}`,
      category: "project_change",
      severity: "info",
      title: {
        om: "Pirojektiin Otoonoomasii Xumura Eegaa Jira",
        en: "Active Autonomous Workflow Pending Completion",
      },
      message: {
        om: `"${input.activeMission.title}" sadarkaa "${input.activeMission.status}" irra jira.`,
        en: `"${input.activeMission.title}" is currently "${input.activeMission.status}".`,
      },
      whyItMatters: {
        om: "Hojii jalqabame xumuruuf ykn dhaabuuf murtee kee barbaada.",
        en: "Resuming or reviewing this workflow keeps your project state consistent.",
      },
      source: "Autonomous Agent Engine",
      timestamp: input.activeMission.createdAt || now,
      actionTab: "autonomous",
    });
  }

  // 5. User correction detected in recent conversation
  const recentMsgs = (input.messages || []).slice(-3);
  const hasCorrection = recentMsgs.some(
    (m) =>
      m.role === "user" &&
      /(actually|not what i meant|that's wrong|correction|sirrii miti|lakki akkas miti)/i.test(m.content)
  );
  if (hasCorrection) {
    pushAlert({
      id: `alert-inconsistency-${now}`,
      category: "inconsistency",
      severity: "info",
      title: {
        om: "Sirreeffamni Haasaa Galmaa'eera",
        en: "Conversation Correction Captured",
      },
      message: {
        om: "QAXALE sirreeffama keessan qabachuun deebii itti aanu keessatti fayyadama.",
        en: "QAXALE detected your correction and prioritizes it over earlier assumptions.",
      },
      whyItMatters: {
        om: "Dogoggorri duraa akka hin irra deebi'amne eega.",
        en: "Prevents stale assumptions from repeating in follow-up turns.",
      },
      source: "Conversational Context Layer",
      timestamp: now,
    });
  }

  return alerts;
}
