import {
  OperationalErrorCategory,
  OperationalErrorEvent,
  PerformanceMetricSample,
  PerformanceSummary,
  ResponseRoutingMode,
} from "../types";

const MAX_SAMPLES = 200;
const MAX_ERRORS = 50;

/**
 * Redact emails, Bearer/JWT tokens, and common API keys before storing operational logs.
 */
export function sanitizeTelemetryText(input: unknown, maxLen = 200): string {
  if (input === null || input === undefined) return "";
  let text = typeof input === "string" ? input : String(input);
  text = text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [redacted-token]")
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, "[redacted-key]")
    .replace(/(api[_-]?key|password|passwd|secret|token|authorization)\s*[:=]\s*["']?[^\s"',;}{]+/gi, "$1=[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, maxLen);
}

export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function estimateApiCostUsd(
  model: string | undefined,
  inputTokens: number,
  outputTokens: number
): number {
  if (!model || model === "user-context-cache" || model.includes("fallback")) return 0;
  const isLite = model.includes("lite") || model.includes("flash");
  // Conservative blended reference estimate per 1M tokens (approximate operational telemetry only)
  const inputRatePerM = isLite ? 0.1 : 0.35;
  const outputRatePerM = isLite ? 0.4 : 1.05;
  const cost = (inputTokens / 1_000_000) * inputRatePerM + (outputTokens / 1_000_000) * outputRatePerM;
  return Number(cost.toFixed(6));
}

class PerformanceMonitor {
  private samples: PerformanceMetricSample[] = [];
  private errors: OperationalErrorEvent[] = [];
  private errorCounts: Record<OperationalErrorCategory, number> = {
    app: 0,
    backend: 0,
    ai: 0,
    db: 0,
    network: 0,
  };

  public recordError(params: {
    category: OperationalErrorCategory;
    endpoint: string;
    code?: string;
    message: unknown;
  }): OperationalErrorEvent {
    const category: OperationalErrorCategory = this.errorCounts[params.category] !== undefined
      ? params.category
      : "backend";
    this.errorCounts[category] += 1;

    const event: OperationalErrorEvent = {
      id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      category,
      endpoint: sanitizeTelemetryText(params.endpoint || "unknown", 80),
      code: params.code ? sanitizeTelemetryText(params.code, 48) : undefined,
      message: sanitizeTelemetryText(params.message || "Unexpected failure", 180),
    };

    this.errors.unshift(event);
    if (this.errors.length > MAX_ERRORS) {
      this.errors.pop();
    }
    return event;
  }

  public record(sample: Omit<PerformanceMetricSample, "id" | "timestamp">): PerformanceMetricSample {
    const sanitizedErrorMessage = sample.errorMessage
      ? sanitizeTelemetryText(sample.errorMessage, 180)
      : undefined;

    const entry: PerformanceMetricSample = {
      id: `perf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      ...sample,
      errorMessage: sanitizedErrorMessage,
    };

    if (!entry.success && entry.errorCategory) {
      this.recordError({
        category: entry.errorCategory,
        endpoint: entry.endpoint,
        code: entry.errorCode,
        message: sanitizedErrorMessage || "Operation failed",
      });
    }

    this.samples.unshift(entry);
    if (this.samples.length > MAX_SAMPLES) {
      this.samples.pop();
    }
    return entry;
  }

  public getRecentSamples(limit: number = 30): PerformanceMetricSample[] {
    return this.samples.slice(0, limit);
  }

  public getRecentErrors(limit: number = 15): OperationalErrorEvent[] {
    return this.errors.slice(0, limit);
  }

  public getSummary(): PerformanceSummary {
    const total = this.samples.length;
    if (total === 0) {
      return {
        totalRequests: 0,
        avgLatencyMs: 0,
        avgTtftMs: 0,
        avgContextRetrievalMs: 0,
        failureRate: 0,
        streamInterruptionRate: 0,
        cacheHitRate: 0,
        byMode: {},
        errorCounts: { ...this.errorCounts },
        totalEstimatedTokens: 0,
        totalEstimatedCostUsd: 0,
        recentErrors: this.getRecentErrors(10),
      };
    }

    let sumLatency = 0;
    let sumTtft = 0;
    let ttftCount = 0;
    let sumContext = 0;
    let contextCount = 0;
    let failures = 0;
    let interruptions = 0;
    let cacheHits = 0;
    let totalTokens = 0;
    let totalCostUsd = 0;

    const modeAcc: Record<string, { count: number; sumLat: number; sumTtft: number; ttftCount: number }> = {};

    for (const s of this.samples) {
      sumLatency += s.totalLatencyMs;
      if (typeof s.ttftMs === "number") {
        sumTtft += s.ttftMs;
        ttftCount++;
      }
      if (typeof s.contextRetrievalMs === "number") {
        sumContext += s.contextRetrievalMs;
        contextCount++;
      }
      if (!s.success) failures++;
      if (s.streamInterrupted) interruptions++;
      if (s.cacheHit) cacheHits++;
      if (typeof s.estimatedInputTokens === "number") totalTokens += s.estimatedInputTokens;
      if (typeof s.estimatedOutputTokens === "number") totalTokens += s.estimatedOutputTokens;
      if (typeof s.estimatedCostUsd === "number") totalCostUsd += s.estimatedCostUsd;

      const modeKey: ResponseRoutingMode | "standard" = s.routingMode || "standard";
      if (!modeAcc[modeKey]) {
        modeAcc[modeKey] = { count: 0, sumLat: 0, sumTtft: 0, ttftCount: 0 };
      }
      modeAcc[modeKey].count++;
      modeAcc[modeKey].sumLat += s.totalLatencyMs;
      if (typeof s.ttftMs === "number") {
        modeAcc[modeKey].sumTtft += s.ttftMs;
        modeAcc[modeKey].ttftCount++;
      }
    }

    const byMode: PerformanceSummary["byMode"] = {};
    for (const [mode, m] of Object.entries(modeAcc)) {
      byMode[mode] = {
        count: m.count,
        avgLatencyMs: Math.round(m.sumLat / m.count),
        avgTtftMs: m.ttftCount > 0 ? Math.round(m.sumTtft / m.ttftCount) : 0,
      };
    }

    return {
      totalRequests: total,
      avgLatencyMs: Math.round(sumLatency / total),
      avgTtftMs: ttftCount > 0 ? Math.round(sumTtft / ttftCount) : 0,
      avgContextRetrievalMs: contextCount > 0 ? Math.round(sumContext / contextCount) : 0,
      failureRate: Number((failures / total).toFixed(3)),
      streamInterruptionRate: Number((interruptions / total).toFixed(3)),
      cacheHitRate: Number((cacheHits / total).toFixed(3)),
      byMode,
      errorCounts: { ...this.errorCounts },
      totalEstimatedTokens: totalTokens,
      totalEstimatedCostUsd: Number(totalCostUsd.toFixed(6)),
      recentErrors: this.getRecentErrors(10),
    };
  }

  public clear(): void {
    this.samples = [];
    this.errors = [];
    this.errorCounts = { app: 0, backend: 0, ai: 0, db: 0, network: 0 };
  }
}

export const performanceMonitor = new PerformanceMonitor();

