/**
 * QAXALE Provider-Independent AI Abstraction Layer
 *
 * Decouples orchestration from any single model vendor:
 *   1. Primary Provider: Google Gemini (@google/genai, configured via GEMINI_API_KEY)
 *   2. Compatible Alternative Provider: External OpenAI-compatible HTTP endpoint
 *      (activated ONLY when ALT_AI_API_URL & ALT_AI_API_KEY are explicitly configured)
 *   3. Local Degraded Fallback: Deterministic structural & conceptual responder
 *      that transparently states limitations and never fabricates live facts.
 */

import { OperationalState } from "../types";

export interface ProviderMessage {
  role: "user" | "model";
  text: string;
}

export interface ProviderGenerateOptions {
  systemInstruction?: string;
  endpoint?: string;
  routingMode?: string;
  timeoutMs?: number;
  preferredModels?: string[];
}

export interface ProviderExecutionResult {
  providerId: string;
  providerKind: "primary" | "compatible_external" | "local_degraded";
  modelUsed: string;
  text: string;
  degraded: boolean;
  limitations?: string[];
  latencyMs: number;
}

export interface ProviderHealthStatus {
  id: string;
  name: string;
  kind: "primary" | "compatible_external" | "local_degraded";
  configured: boolean;
  available: boolean;
  state: OperationalState;
  reason?: string;
  lastCheckedAt: number;
}

export interface IntelligenceProvider {
  id: string;
  name: string;
  kind: "primary" | "compatible_external" | "local_degraded";
  isConfigured(): boolean;
  checkHealth(): ProviderHealthStatus;
  generate(
    messages: ProviderMessage[],
    options?: ProviderGenerateOptions
  ): Promise<ProviderExecutionResult>;
}

export type PrimaryExecutorFn = (
  messages: ProviderMessage[],
  options?: ProviderGenerateOptions
) => Promise<{ text: string; modelUsed: string }>;

/**
 * Provider 1: Primary Gemini Adapter (injected with server's @google/genai executor)
 */
export class GeminiPrimaryProvider implements IntelligenceProvider {
  public readonly id = "gemini-primary";
  public readonly name = "Google Gemini (@google/genai)";
  public readonly kind = "primary" as const;

  private cooldownUntil = 0;

  constructor(
    private readonly isApiKeyPresent: () => boolean,
    private readonly isAnyModelAvailable: () => boolean,
    private readonly executor?: PrimaryExecutorFn
  ) {}

  public isConfigured(): boolean {
    return this.isApiKeyPresent();
  }

  public markCooldown(durationMs = 60000): void {
    this.cooldownUntil = Date.now() + durationMs;
  }

  public clearCooldown(): void {
    this.cooldownUntil = 0;
  }

  public checkHealth(): ProviderHealthStatus {
    const now = Date.now();
    if (!this.isConfigured()) {
      return {
        id: this.id,
        name: this.name,
        kind: this.kind,
        configured: false,
        available: false,
        state: "UNAVAILABLE",
        reason: "GEMINI_API_KEY is not configured.",
        lastCheckedAt: now,
      };
    }

    if (now < this.cooldownUntil || !this.isAnyModelAvailable()) {
      return {
        id: this.id,
        name: this.name,
        kind: this.kind,
        configured: true,
        available: false,
        state: "RECOVERING",
        reason: "Primary model is in temporary quota/error cooldown.",
        lastCheckedAt: now,
      };
    }

    return {
      id: this.id,
      name: this.name,
      kind: this.kind,
      configured: true,
      available: true,
      state: "READY",
      lastCheckedAt: now,
    };
  }

  public async generate(
    messages: ProviderMessage[],
    options?: ProviderGenerateOptions
  ): Promise<ProviderExecutionResult> {
    const startMs = Date.now();
    if (!this.isConfigured() || !this.executor) {
      throw new Error("Primary Gemini provider is not configured or executor unbound.");
    }

    const res = await this.executor(messages, options);
    this.clearCooldown();
    return {
      providerId: this.id,
      providerKind: this.kind,
      modelUsed: res.modelUsed,
      text: res.text,
      degraded: false,
      latencyMs: Date.now() - startMs,
    };
  }
}

/**
 * Provider 2: Compatible External Provider (activated ONLY when env vars are set)
 * Never pretends to exist when unconfigured.
 */
export class CompatibleExternalProvider implements IntelligenceProvider {
  public readonly id = "compatible-external";
  public readonly name = "Compatible External LLM Endpoint";
  public readonly kind = "compatible_external" as const;

  public isConfigured(): boolean {
    if (typeof process === "undefined" || !process.env) return false;
    return Boolean(
      process.env.ALT_AI_API_URL?.trim() && process.env.ALT_AI_API_KEY?.trim()
    );
  }

  public checkHealth(): ProviderHealthStatus {
    const configured = this.isConfigured();
    return {
      id: this.id,
      name: this.name,
      kind: this.kind,
      configured,
      available: configured,
      state: configured ? "READY" : "UNAVAILABLE",
      reason: configured
        ? undefined
        : "Optional backup provider not configured (ALT_AI_API_URL / ALT_AI_API_KEY unset).",
      lastCheckedAt: Date.now(),
    };
  }

  public async generate(
    messages: ProviderMessage[],
    options?: ProviderGenerateOptions
  ): Promise<ProviderExecutionResult> {
    if (!this.isConfigured()) {
      throw new Error("Compatible external provider is not configured.");
    }

    const startMs = Date.now();
    const baseUrl = process.env.ALT_AI_API_URL!.trim().replace(/\/$/, "");
    const apiKey = process.env.ALT_AI_API_KEY!.trim();
    const model = process.env.ALT_AI_MODEL?.trim() || "gpt-4o-mini";

    const mappedMessages: Array<{ role: string; content: string }> = [];
    if (options?.systemInstruction) {
      mappedMessages.push({ role: "system", content: options.systemInstruction });
    }
    for (const m of messages) {
      mappedMessages.push({
        role: m.role === "model" ? "assistant" : "user",
        content: m.text,
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options?.timeoutMs || 15000);

    try {
      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: mappedMessages,
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        throw new Error(`Compatible provider HTTP ${resp.status}`);
      }

      const data: any = await resp.json();
      const text = data?.choices?.[0]?.message?.content;
      if (typeof text !== "string" || !text.trim()) {
        throw new Error("Compatible provider returned empty response.");
      }

      return {
        providerId: this.id,
        providerKind: this.kind,
        modelUsed: model,
        text: text.trim(),
        degraded: true,
        limitations: ["Served via configured compatible secondary AI provider."],
        latencyMs: Date.now() - startMs,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Provider 3: Local Transparent Degraded Fallback
 * Never fabricates live facts or claims external model verification.
 */
export class LocalDegradedFallbackProvider implements IntelligenceProvider {
  public readonly id = "local-degraded";
  public readonly name = "Local Structural Degraded Responder";
  public readonly kind = "local_degraded" as const;

  public isConfigured(): boolean {
    return true;
  }

  public checkHealth(): ProviderHealthStatus {
    return {
      id: this.id,
      name: this.name,
      kind: this.kind,
      configured: true,
      available: true,
      state: "LIMITED",
      reason: "Deterministic local guidance only; external LLM reasoning unavailable.",
      lastCheckedAt: Date.now(),
    };
  }

  public async generate(
    messages: ProviderMessage[],
    options?: ProviderGenerateOptions
  ): Promise<ProviderExecutionResult> {
    const startMs = Date.now();
    const lastUser = [...messages].reverse().find((m) => m.role === "user")?.text || "";
    const isOm =
      options?.systemInstruction?.includes("Afaan Oromoo") &&
      !/^[a-zA-Z0-9\s,.?!'"]+$/.test(lastUser.slice(0, 60));

    const text = isOm
      ? `Hubannoo Muraasaa (Degraded Mode): Tajaajilli AI alaa yeroo ammaaf hin argamne. Gaaffii "${lastUser.slice(0, 80)}" irratti ragaa qabatamaa alaa mirkaneessuun hin danda'amne; yaada bu'uuraa qofa qindeessuu ykn yeroo tajaajilli deebi'u irra deebi'ii yaaluu dandeessu.`
      : `Limited Local Mode: Live AI providers are currently unavailable. QAXALE cannot generate live research or verified external analysis for "${lastUser.slice(0, 80)}" right now. Please retry shortly or verify critical inputs manually.`;

    return {
      providerId: this.id,
      providerKind: this.kind,
      modelUsed: "local-degraded-v1",
      text,
      degraded: true,
      limitations: [
        "External AI providers unavailable; output reflects transparent degraded notice without fabricated data.",
      ],
      latencyMs: Date.now() - startMs,
    };
  }
}

export class AIProviderRouter {
  private providers: IntelligenceProvider[] = [];

  constructor(providers?: IntelligenceProvider[]) {
    if (providers) {
      this.providers = providers;
    } else {
      this.providers = [
        new CompatibleExternalProvider(),
        new LocalDegradedFallbackProvider(),
      ];
    }
  }

  public registerPrimary(provider: IntelligenceProvider): void {
    this.providers = [
      provider,
      ...this.providers.filter((p) => p.id !== provider.id),
    ];
  }

  public getProviderStatuses(): ProviderHealthStatus[] {
    return this.providers.map((p) => p.checkHealth());
  }

  public async executeWithHierarchy(
    messages: ProviderMessage[],
    options?: ProviderGenerateOptions
  ): Promise<ProviderExecutionResult> {
    const errors: string[] = [];

    for (const provider of this.providers) {
      if (!provider.isConfigured()) continue;
      const health = provider.checkHealth();
      if (!health.available && provider.kind !== "local_degraded") {
        errors.push(`${provider.id}: ${health.reason || "unavailable"}`);
        continue;
      }

      try {
        const res = await provider.generate(messages, options);
        if (errors.length > 0 && res.providerKind !== "local_degraded") {
          res.limitations = [...(res.limitations || []), `Fallback triggered after: ${errors.join("; ")}`];
          res.degraded = true;
        }
        return res;
      } catch (err: any) {
        errors.push(`${provider.id}: ${err?.message || "execution failed"}`);
      }
    }

    throw new Error(`No AI provider available (${errors.join("; ")})`);
  }
}

export const aiProviderRouter = new AIProviderRouter();
