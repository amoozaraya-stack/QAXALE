import {
  AppLanguage,
  ChatMode,
  ResponseBrevity,
  HttpTelemetryEvent,
  UserMemoryProfile,
  ContextPackage,
  ResponseRoutingMode,
  SituationalAssessment,
  ConceptualAnalysis,
  PerformanceSummary,
  PerformanceMetricSample,
  ReadinessReport,
  SpecialistReadinessStatus,
} from "../types";
import { performanceMonitor } from "./performanceMonitor";
import { auth } from "./firebase";
import {
  reportOperationalClientError,
  safeLocalStorageGet,
  safeLocalStorageSet,
} from "../utils/safeBrowser";
export type { HttpTelemetryEvent };

export class OfflineError extends Error {
  constructor(message = "You appear to be offline. Please check your internet connection.") {
    super(message);
    this.name = "OfflineError";
  }
}

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs: number = 30000
): Promise<Response> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new OfflineError();
  }

  const controller = new AbortController();
  let didTimeout = false;
  const externalSignal = init.signal;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (err: any) {
    if (didTimeout) {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Returns Authorization header with the active Firebase ID token when signed in.
 */
export async function getAuthHeaders(): Promise<Record<string, string>> {
  try {
    const user = auth?.currentUser;
    if (!user) return {};
    const token = await user.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export interface ChatResponseResult {
  reply: string;
  fallback?: boolean;
  quotaExhausted?: boolean;
  quotaMessage?: string;
  toolsInvoked?: string[];
  routingMode?: ResponseRoutingMode;
  modelUsed?: string;
  totalLatencyMs?: number;
  ttftMs?: number;
  cacheHit?: boolean;
  aborted?: boolean;
  situationalAssessment?: SituationalAssessment;
  conceptualAnalysis?: ConceptualAnalysis;
}

export interface StreamChatCallbacks {
  onRouting?: (data: {
    routingMode: ResponseRoutingMode;
    modelCandidate?: string;
    situationalAssessment?: SituationalAssessment;
    conceptualAnalysis?: ConceptualAnalysis;
    toolsInvoked?: string[];
  }) => void;
  onChunk?: (delta: string, accumulated: string) => void;
}

export interface TranslateApiResponse {
  translatedText: string;
  alternativeTranslations?: string[];
  culturalOrGrammarNotes?: string;
  keyVocabulary?: Array<{ term: string; meaning: string; partOfSpeech?: string }>;
  success?: boolean;
}

export interface CodeExplainApiResponse {
  title?: string;
  summary?: string;
  lineByLine?: Array<{ line: string; explanation: string }>;
  conceptLearned?: string;
  outputSimulation?: string;
  tips?: string[];
  explanation?: string;
  success?: boolean;
}

export interface DictionaryApiResponse {
  term: string;
  oromooTerm?: string;
  englishTerm?: string;
  partOfSpeech?: string;
  definitionOromo?: string;
  definitionEnglish?: string;
  exampleOromo?: string;
  exampleEnglish?: string;
  relatedTerms?: string[];
  definition?: string;
  success?: boolean;
}

// Global in-memory telemetry log buffer & event subscribers
const telemetryHistory: HttpTelemetryEvent[] = [];
type TelemetryListener = (event: HttpTelemetryEvent) => void;
const telemetryListeners: Set<TelemetryListener> = new Set();

export function subscribeToTelemetry(listener: TelemetryListener): () => void {
  telemetryListeners.add(listener);
  return () => telemetryListeners.delete(listener);
}

export function getTelemetryHistory(): HttpTelemetryEvent[] {
  return [...telemetryHistory];
}

export function clearTelemetryHistory(): void {
  telemetryHistory.length = 0;
}

function recordTelemetry(event: HttpTelemetryEvent) {
  telemetryHistory.unshift(event);
  if (telemetryHistory.length > 50) {
    telemetryHistory.pop();
  }
  telemetryListeners.forEach((l) => {
    try {
      l(event);
    } catch (e) {
      console.error("Telemetry listener error:", e);
    }
  });
}

function buildOfflineChatFallback(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  language: AppLanguage
): ChatResponseResult {
  const lastUserMessage = [...messages].reverse().find((m) => m.role === "user")?.content || "";
  const isOm = language === "om";
  const lastLower = lastUserMessage.toLowerCase();

  let fallbackReply = "";
  if (lastLower.includes("odds") || lastLower.includes("kelly") || lastLower.includes("bankroll")) {
    fallbackReply = isOm
      ? `### 🔍 QAXALE: Ibsa Bu'uuraa & Herrega Carraa (Offline Mode)
**1. Maal Inni:** Herregni carraa (implied probability) bu'aa tilmaamame herregaan agarsiisa: \`Carraa (%) = (1 / Odds) × 100\`. Fakkeenyaaf, odds 2.00 jechuun carraan isaa 50% dha.
**2. Maal Miti:** Odds yoomiyyuu mirkaneessa (guarantee) miti. Odds 1.20 illee carraa kufuu 16.7% qaba.
**3. Qajeelfama:** Qabeenya jireenyaaf barbaachisu matumaa hin saaxilin.`
      : `### 🔍 QAXALE: Odds & Probability Education (Offline Mode)
**1. What It Is:** Implied probability is mathematically calculated via \`P (%) = (1 / Decimal Odds) * 100\` (e.g. 2.00 odds = 50% implied probability).
**2. What It Is NOT:** Odds are not guarantees. Even at 1.20 odds, an empirical 16.7% failure risk exists.
**3. Responsible Principle:** Never risk essential living capital or treat probability as certainty.`;
  } else if (lastLower.includes("modernity") || lastLower.includes("ammayyummaa")) {
    fallbackReply = isOm
      ? `### 💡 QAXALE: Ammayyummaa (Modernity) — Walitti Dhufeenya Yaadotaa
- **Yaada Ijoo:** Ammayyummaan (Modernity) jijjiirama caasaa hawaasaa, saayinsii, fi dhaabbilee seenaa keessatti uumame agarsiisa malee "yeroo dhiyoo ta'uu" qofa miti.
- **Walitti Dhufeenya:** Yaada Enlightenment (sababa qabeessummaa), Industrialization (warshaalee fi teeknolojii), fi ijaarsa dhaabbilee ammayyaa wajjin kallattiin wal-qabata.
- **Hubachiisa:** Yeroo ammaaf sararri live AI addaan citeera; ijaarsa yaadaa kanarraa itti fufuu dandeessu.`
      : `### 💡 QAXALE: Modernity — Relational Conceptual Frame
- **Core Idea:** Modernity denotes a structural transformation across knowledge, economy, and social institutions—not merely "being recent."
- **Connected Concepts:** Tied directly to Enlightenment rationalism, industrialization, secular/constitutional governance, urbanization, and contemporary critiques of modernity.
- **Note:** Live AI generation is temporarily unavailable; this overview is grounded in local conceptual mapping.`;
  } else {
    fallbackReply = isOm
      ? `### 💡 QAXALE: Ibsa & Qorannoo
Gaaffii keessan "${lastUserMessage.slice(0, 60)}" ilaalchisee:
- **Yaada Bu'uuraa:** Qabxiilee ijoo, walitti dhufeenya yaadotaa fi ragaa qabatamaa adda baasuun barbaachisaadha.
- **Ibsa Dabalataa:** 'Ibsa Taasisi' tuquun caasaa fi fakkeenya dabalataa argachuu dandeessu.`
      : `### 💡 QAXALE: Conceptual Clarification
Regarding "${lastUserMessage.slice(0, 60)}":
- **First Principles:** Isolate verified evidence, map related concepts, and separate facts from estimates.
- **Continuous Clarification:** Click 'Clarify & Demystify' or 'Detailed Description' to continue deconstructing without interruption.`;
  }

  return {
    reply: fallbackReply,
    fallback: true,
    toolsInvoked: ["resilient_offline_mode"],
    routingMode: "contextual",
  };
}

export async function sendChatMessage(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  language: AppLanguage = "om",
  mode: ChatMode = "standard",
  brevity: ResponseBrevity = "concise",
  autonomous: boolean = true,
  userMemory?: UserMemoryProfile,
  conversationSummary?: string,
  contextPackage?: ContextPackage,
  userId?: string,
  signal?: AbortSignal
): Promise<ChatResponseResult> {
  const startTime = Date.now();
  const payload = {
    messages,
    language,
    mode,
    brevity,
    autonomous,
    userMemory,
    conversationSummary,
    contextPackage,
    userId,
  };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/chat",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(payload),
        signal,
      },
      35000
    );

    const durationMs = Date.now() - startTime;

    let data: any;
    try {
      data = await response.json();
    } catch {
      recordTelemetry({
        id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        endpoint: "/api/chat",
        method: "POST",
        status: response.status,
        durationMs,
        requestPayload: payload,
        responsePayload: { error: "Invalid JSON response" },
        step: 6,
        stageName: "Response Parsing Error",
        success: false,
        error: `Server returned invalid JSON (${response.status})`,
      });
      throw new Error(`Server returned invalid JSON (${response.status}).`);
    }

    if (!response.ok) {
      const errorMessage =
        data && typeof data === "object" && typeof data.error === "string"
          ? data.error
          : `Request failed with status ${response.status}`;

      recordTelemetry({
        id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        endpoint: "/api/chat",
        method: "POST",
        status: response.status,
        durationMs,
        requestPayload: payload,
        responsePayload: data,
        step: 4,
        stageName: response.status === 429 ? "Gemini Quota Exhausted (429)" : "Server Error",
        success: false,
        error: errorMessage,
      });

      if (response.status === 429 && data && data.quotaExhausted) {
        performanceMonitor.record({
          endpoint: "/api/chat",
          routingMode: data?.routingMode || "contextual",
          model: "quota-exhausted-fallback",
          totalLatencyMs: durationMs,
          success: false,
          fallbackUsed: true,
        });
        return {
          reply: data.reply || data.message || errorMessage,
          fallback: true,
          quotaExhausted: true,
          quotaMessage: data.quotaMessage || errorMessage,
          toolsInvoked: data.toolsInvoked || [],
          routingMode: data.routingMode,
          modelUsed: "quota-exhausted-fallback",
          totalLatencyMs: data.totalLatencyMs || durationMs,
          situationalAssessment: data.situationalAssessment,
          conceptualAnalysis: data.conceptualAnalysis,
        };
      }

      throw new Error(errorMessage);
    }

    recordTelemetry({
      id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      endpoint: "/api/chat",
      method: "POST",
      status: response.status,
      durationMs,
      requestPayload: payload,
      responsePayload: data,
      step: 7,
      stageName: "Returned to User Display",
      success: true,
    });

    performanceMonitor.record({
      endpoint: "/api/chat",
      routingMode: data?.routingMode || "contextual",
      model: data?.modelUsed,
      totalLatencyMs: durationMs,
      contextRetrievalMs: contextPackage?.layeredSummary?.retrievalLatencyMs,
      cacheHit: contextPackage?.layeredSummary?.cacheHit,
      success: !data?.fallback,
      fallbackUsed: Boolean(data?.fallback),
    });

    const reply = data?.message || data?.reply || "";
    return {
      reply: reply || (language === "om" ? "Deebiin argame." : "Response received."),
      fallback: data?.fallback,
      toolsInvoked: data?.toolsInvoked || [],
      routingMode: data?.routingMode,
      modelUsed: data?.modelUsed,
      totalLatencyMs: data?.totalLatencyMs || durationMs,
      situationalAssessment: data?.situationalAssessment,
      conceptualAnalysis: data?.conceptualAnalysis,
    };
  } catch (err: any) {
    if (signal?.aborted || err?.name === "AbortError") {
      return {
        reply: language === "om" ? "Deebiin addaan kutameera." : "Generation stopped.",
        aborted: true,
        routingMode: contextPackage?.situationalAssessment?.recommendedMode || "contextual",
      };
    }

    const durationMs = Date.now() - startTime;
    const isOffline = err instanceof OfflineError || (typeof navigator !== "undefined" && navigator.onLine === false);
    performanceMonitor.record({
      endpoint: "/api/chat",
      routingMode: contextPackage?.situationalAssessment?.recommendedMode || "contextual",
      totalLatencyMs: durationMs,
      contextRetrievalMs: contextPackage?.layeredSummary?.retrievalLatencyMs,
      success: false,
      fallbackUsed: true,
      errorCategory: isOffline ? "network" : "backend",
      errorMessage: err?.message || "Chat API error",
    });
    reportOperationalClientError({
      category: isOffline ? "network" : "backend",
      endpoint: "/api/chat",
      code: isOffline ? "OFFLINE" : "CHAT_API_FAILED",
      message: err?.message || err,
    });

    console.warn("[QAXALE Client] Chat API call using resilient offline fallback:", err?.message || err);
    return buildOfflineChatFallback(messages, language);
  }
}

/**
 * Progressive SSE streaming client with TTFT measurement, clean abort handling,
 * and automatic fallback to /api/chat if the stream fails before any chunks arrive.
 */
export async function sendChatMessageStream(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  language: AppLanguage = "om",
  mode: ChatMode = "standard",
  brevity: ResponseBrevity = "concise",
  autonomous: boolean = true,
  userMemory?: UserMemoryProfile,
  conversationSummary?: string,
  contextPackage?: ContextPackage,
  userId?: string,
  callbacks?: StreamChatCallbacks,
  signal?: AbortSignal
): Promise<ChatResponseResult> {
  const startTime = Date.now();
  let ttftMs: number | undefined;
  let accumulated = "";
  let routingMeta: {
    routingMode?: ResponseRoutingMode;
    modelUsed?: string;
    situationalAssessment?: SituationalAssessment;
    conceptualAnalysis?: ConceptualAnalysis;
    toolsInvoked?: string[];
  } = {
    routingMode: contextPackage?.situationalAssessment?.recommendedMode,
    situationalAssessment: contextPackage?.situationalAssessment,
    conceptualAnalysis: contextPackage?.conceptualAnalysis,
  };
  let doneMeta: any = null;

  const payload = {
    messages,
    language,
    mode,
    brevity,
    autonomous,
    userMemory,
    conversationSummary,
    contextPackage,
    userId,
  };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/chat/stream",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(payload),
        signal,
      },
      60000
    );

    if (!response.ok || !response.body) {
      throw new Error(`Stream endpoint unavailable (${response.status})`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    const processEventBlock = (block: string) => {
      const lines = block.split("\n");
      let eventType = "message";
      const dataLines: string[] = [];

      for (const line of lines) {
        if (line.startsWith("event:")) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) return;
      const rawData = dataLines.join("\n");
      let parsed: any;
      try {
        parsed = JSON.parse(rawData);
      } catch {
        return;
      }

      if (eventType === "routing") {
        routingMeta = {
          ...routingMeta,
          routingMode: parsed.routingMode || routingMeta.routingMode,
          modelUsed: parsed.modelCandidate || routingMeta.modelUsed,
          situationalAssessment: parsed.situationalAssessment || routingMeta.situationalAssessment,
          conceptualAnalysis: parsed.conceptualAnalysis || routingMeta.conceptualAnalysis,
          toolsInvoked: parsed.toolsInvoked || routingMeta.toolsInvoked,
        };
        callbacks?.onRouting?.({
          routingMode: routingMeta.routingMode || "contextual",
          modelCandidate: parsed.modelCandidate,
          situationalAssessment: routingMeta.situationalAssessment,
          conceptualAnalysis: routingMeta.conceptualAnalysis,
          toolsInvoked: routingMeta.toolsInvoked,
        });
      } else if (eventType === "chunk") {
        const delta = typeof parsed.delta === "string" ? parsed.delta : "";
        if (delta) {
          if (ttftMs === undefined) {
            ttftMs = Math.max(1, Date.now() - startTime);
          }
          accumulated += delta;
          callbacks?.onChunk?.(delta, accumulated);
        }
      } else if (eventType === "error") {
        if (parsed?.code === "QUOTA_EXHAUSTED" || parsed?.status === 429) {
          doneMeta = {
            ...(doneMeta || {}),
            quotaExhausted: true,
            quotaMessage: parsed.message,
          };
        }
      } else if (eventType === "done") {
        doneMeta = parsed;
        if (!accumulated && typeof parsed.reply === "string" && parsed.reply) {
          accumulated = parsed.reply;
          callbacks?.onChunk?.(accumulated, accumulated);
        }
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        if (buffer.trim()) {
          processEventBlock(buffer);
        }
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() || "";

      for (const block of blocks) {
        if (block.trim()) {
          processEventBlock(block);
        }
      }
    }

    const totalLatencyMs = Date.now() - startTime;
    const finalReply = (doneMeta?.reply || accumulated || "").trim();
    const effectiveTtft = doneMeta?.ttftMs ?? ttftMs ?? totalLatencyMs;
    const isQuotaExhausted = Boolean(doneMeta?.quotaExhausted);

    performanceMonitor.record({
      endpoint: "/api/chat/stream",
      routingMode: doneMeta?.routingMode || routingMeta.routingMode || "contextual",
      model: doneMeta?.modelUsed || routingMeta.modelUsed,
      ttftMs: effectiveTtft,
      totalLatencyMs,
      contextRetrievalMs: contextPackage?.layeredSummary?.retrievalLatencyMs,
      cacheHit: Boolean(doneMeta?.cacheHit || contextPackage?.layeredSummary?.cacheHit),
      streamInterrupted: false,
      success: !doneMeta?.fallback && !isQuotaExhausted,
      fallbackUsed: Boolean(doneMeta?.fallback),
    });

    recordTelemetry({
      id: `stream-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      endpoint: "/api/chat/stream",
      method: "POST",
      status: isQuotaExhausted ? 429 : 200,
      durationMs: totalLatencyMs,
      requestPayload: payload,
      responsePayload: {
        routingMode: doneMeta?.routingMode || routingMeta.routingMode,
        modelUsed: doneMeta?.modelUsed || routingMeta.modelUsed,
        ttftMs: effectiveTtft,
        cacheHit: Boolean(doneMeta?.cacheHit),
        fallback: Boolean(doneMeta?.fallback),
        quotaExhausted: isQuotaExhausted,
      },
      step: isQuotaExhausted ? 4 : 7,
      stageName: isQuotaExhausted ? "Gemini Quota Exhausted (429)" : "Streamed to User Display",
      success: !isQuotaExhausted,
      error: isQuotaExhausted ? doneMeta?.quotaMessage : undefined,
    });

    return {
      reply: finalReply || (language === "om" ? "Deebiin argame." : "Response received."),
      fallback: Boolean(doneMeta?.fallback),
      quotaExhausted: isQuotaExhausted,
      quotaMessage: doneMeta?.quotaMessage,
      toolsInvoked: doneMeta?.toolsInvoked || routingMeta.toolsInvoked || [],
      routingMode: doneMeta?.routingMode || routingMeta.routingMode,
      modelUsed: doneMeta?.modelUsed || routingMeta.modelUsed,
      ttftMs: effectiveTtft,
      totalLatencyMs,
      cacheHit: Boolean(doneMeta?.cacheHit),
      situationalAssessment: routingMeta.situationalAssessment,
      conceptualAnalysis: routingMeta.conceptualAnalysis,
    };
  } catch (err: any) {
    const totalLatencyMs = Date.now() - startTime;

    if (signal?.aborted || err?.name === "AbortError") {
      performanceMonitor.record({
        endpoint: "/api/chat/stream",
        routingMode: routingMeta.routingMode || "contextual",
        model: routingMeta.modelUsed,
        ttftMs,
        totalLatencyMs,
        streamInterrupted: true,
        success: true,
        fallbackUsed: false,
      });

      return {
        reply:
          accumulated.trim() ||
          (language === "om" ? "Deebiin fedhii keessaniin dhaabameera." : "Response generation stopped."),
        aborted: true,
        ttftMs,
        totalLatencyMs,
        routingMode: routingMeta.routingMode,
        modelUsed: routingMeta.modelUsed,
        toolsInvoked: routingMeta.toolsInvoked,
        situationalAssessment: routingMeta.situationalAssessment,
        conceptualAnalysis: routingMeta.conceptualAnalysis,
      };
    }

    // If partial chunks already arrived before connection dropped, preserve partial answer cleanly
    if (accumulated.trim().length > 20) {
      performanceMonitor.record({
        endpoint: "/api/chat/stream",
        routingMode: routingMeta.routingMode || "contextual",
        ttftMs,
        totalLatencyMs,
        streamInterrupted: true,
        success: false,
        fallbackUsed: true,
      });

      const notice =
        language === "om"
          ? "\n\n_(Hubachiisa: Sararri tamsaasa ergaa addaan citeera; kutaan jalqabaa eegameera.)_"
          : "\n\n_(Note: Connection was interrupted mid-stream; partial output preserved.)_";
      return {
        reply: accumulated.trim() + notice,
        fallback: true,
        ttftMs,
        totalLatencyMs,
        routingMode: routingMeta.routingMode,
        modelUsed: routingMeta.modelUsed,
        situationalAssessment: routingMeta.situationalAssessment,
        conceptualAnalysis: routingMeta.conceptualAnalysis,
      };
    }

    // Stream failed before first chunk — gracefully fall back to standard /api/chat
    console.warn("[QAXALE Stream] Falling back to /api/chat:", err?.message || err);
    return sendChatMessage(
      messages,
      language,
      mode,
      brevity,
      autonomous,
      userMemory,
      conversationSummary,
      contextPackage,
      userId,
      signal
    );
  }
}

export async function fetchPlatformPerformance(): Promise<{
  success: boolean;
  summary: PerformanceSummary;
  recentSamples: PerformanceMetricSample[];
} | null> {
  try {
    const response = await fetchWithTimeout("/api/platform/performance", {}, 12000);
    if (!response.ok) return null;
    return await response.json();
  } catch (err) {
    console.warn("Platform performance fetch error:", err);
    return null;
  }
}

/**
 * Summarizes conversation turns into an executive Memory Brief
 */
export async function summarizeConversation(
  messages: Array<{ role: "user" | "assistant"; content: string }>,
  language: AppLanguage = "om"
): Promise<{ summary: string; keyTakeaways: string[]; fallback?: boolean }> {
  const startTime = Date.now();
  const payload = { messages, language };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/chat/summarize",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(payload),
      },
      25000
    );

    const durationMs = Date.now() - startTime;
    const data = await response.json();

    recordTelemetry({
      id: `summarize-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      endpoint: "/api/chat/summarize",
      method: "POST",
      status: response.status,
      durationMs,
      requestPayload: payload,
      responsePayload: data,
      step: 7,
      stageName: "Conversation Summarized",
      success: response.ok,
    });

    if (response.ok && data.success) {
      return {
        summary: data.summary,
        keyTakeaways: Array.isArray(data.keyTakeaways) ? data.keyTakeaways : [],
        fallback: data.fallback,
      };
    }
  } catch (err) {
    console.warn("Summarize conversation client call error:", err);
  }

  const isOm = language === "om";
  return {
    summary: isOm
      ? "Waliin-haasaa kana keessatti gaaffilee fi deebiiwwan bu'uuraa gabaabinatti cuunfamaniiru."
      : "Summary of discussion points and core takeaways from the conversation.",
    keyTakeaways: [
      isOm ? "Yaada ijoo qorannoo" : "Core topic explored",
      isOm ? "Shallaggii fi daangaa balaa" : "Analytical calculation & risk boundaries",
    ],
    fallback: true,
  };
}

export async function translateText(
  text: string,
  sourceLang: AppLanguage,
  targetLang: AppLanguage
): Promise<TranslateApiResponse> {
  const startTime = Date.now();
  const payload = {
    text,
    sourceLanguage: sourceLang,
    targetLanguage: targetLang,
    sourceLang,
    targetLang,
  };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/translate",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(payload),
      },
      30000
    );

    const durationMs = Date.now() - startTime;

    let data: any;
    try {
      data = await response.json();
    } catch {
      throw new Error(`Server returned invalid JSON (${response.status}).`);
    }

    if (!response.ok) {
      const errorMessage =
        data && typeof data === "object" && typeof data.error === "string"
          ? data.error
          : `Request failed with status ${response.status}`;

      recordTelemetry({
        id: `translate-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        endpoint: "/api/translate",
        method: "POST",
        status: response.status,
        durationMs,
        requestPayload: payload,
        responsePayload: data,
        step: 4,
        stageName: "Server Translation Error",
        success: false,
        error: errorMessage,
      });

      throw new Error(errorMessage);
    }

    recordTelemetry({
      id: `translate-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      endpoint: "/api/translate",
      method: "POST",
      status: response.status,
      durationMs,
      requestPayload: payload,
      responsePayload: data,
      step: 7,
      stageName: "Returned Translation to User",
      success: true,
    });

    return {
      translatedText: data?.translation || data?.translatedText || `[${targetLang}]: ${text}`,
      alternativeTranslations: data?.alternativeTranslations || [],
      culturalOrGrammarNotes: data?.culturalOrGrammarNotes || "",
      keyVocabulary: data?.keyVocabulary || [],
      success: data?.success ?? true,
    };
  } catch (err: any) {
    console.error("Translation API call failed:", err?.message || err);
    reportOperationalClientError({
      category: err instanceof OfflineError ? "network" : "backend",
      endpoint: "/api/translate",
      message: err?.message || err,
    });
    return {
      translatedText: targetLang === "om" ? `[Hiika]: ${text}` : `[Translation]: ${text}`,
      culturalOrGrammarNotes:
        err instanceof OfflineError
          ? "Offline: Please check your internet connection."
          : "Ibsa hiikaa yeroof argachuu hin dandeenye.",
      success: false,
    };
  }
}

export interface CodeRunResult {
  success: boolean;
  stdout: string;
  stderr?: string;
  exitCode: number;
  executionTimeMs?: number;
  language: string;
}

export async function executeCode(
  code: string,
  language: string
): Promise<CodeRunResult> {
  const startTime = Date.now();
  const payload = { code, language };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/code-run",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(payload),
      },
      20000
    );

    const durationMs = Date.now() - startTime;
    const data = await response.json();

    recordTelemetry({
      id: `coderun-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      endpoint: "/api/code-run",
      method: "POST",
      status: response.status,
      durationMs,
      requestPayload: payload,
      responsePayload: data,
      step: 5,
      stageName: "Code Execution Runtime",
      success: data.success ?? true,
    });

    return {
      success: data.success ?? true,
      stdout: data.stdout ?? "",
      stderr: data.stderr,
      exitCode: data.exitCode ?? 0,
      executionTimeMs: data.executionTimeMs || durationMs,
      language: data.language || language,
    };
  } catch (err: any) {
    console.error("Code run error:", err);
    reportOperationalClientError({
      category: err instanceof OfflineError ? "network" : "backend",
      endpoint: "/api/code-run",
      message: err?.message || err,
    });
    return {
      success: false,
      stdout: "",
      stderr: err.message || "Failed to execute code",
      exitCode: 1,
      language,
    };
  }
}

export async function explainCode(
  code: string,
  language: string,
  targetLanguage: AppLanguage = "om"
): Promise<CodeExplainApiResponse> {
  const startTime = Date.now();
  const payload = { code, language, targetLanguage };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/code-explain",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(payload),
      },
      30000
    );

    const durationMs = Date.now() - startTime;

    let data: any;
    try {
      data = await response.json();
    } catch {
      throw new Error(`Server returned invalid JSON (${response.status}).`);
    }

    if (!response.ok) {
      const errorMessage =
        data && typeof data === "object" && typeof data.error === "string"
          ? data.error
          : `Request failed with status ${response.status}`;

      recordTelemetry({
        id: `code-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        endpoint: "/api/code-explain",
        method: "POST",
        status: response.status,
        durationMs,
        requestPayload: payload,
        responsePayload: data,
        step: 4,
        stageName: "Code Explain Failure",
        success: false,
        error: errorMessage,
      });

      throw new Error(errorMessage);
    }

    recordTelemetry({
      id: `code-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      endpoint: "/api/code-explain",
      method: "POST",
      status: response.status,
      durationMs,
      requestPayload: payload,
      responsePayload: data,
      step: 7,
      stageName: "Code Deconstruction Returned",
      success: true,
    });

    return {
      title: data?.title || "Ibsa Koodii",
      summary: data?.explanation || data?.summary || "Koodiin kun hojii qulqulluu qaba.",
      lineByLine: data?.lineByLine || [
        {
          line: code.split("\n")[0] || "code",
          explanation: targetLanguage === "om" ? "Tarkaanfii jalqabaa" : "Starting line",
        },
      ],
      conceptLearned: data?.conceptLearned || "Programming Flow",
      outputSimulation: data?.outputSimulation || "",
      tips: data?.tips || [],
      explanation: data?.explanation,
      success: data?.success ?? true,
    };
  } catch (err: any) {
    console.error("Code explain API call failed:", err?.message || err);
    reportOperationalClientError({
      category: err instanceof OfflineError ? "network" : "backend",
      endpoint: "/api/code-explain",
      message: err?.message || err,
    });
    return {
      title: "Ibsa Koodii (Code Explanation)",
      summary:
        targetLanguage === "om"
          ? "Koodiin kun hojii saganteessuu raawwata. Qaxalee AI irra deebi'ii yaali."
          : "This code performs a programming sequence.",
      lineByLine: [
        {
          line: code.split("\n")[0] || "code",
          explanation: targetLanguage === "om" ? "Tarkaanfii jalqabaa koodichaa" : "Initial step of code",
        },
      ],
      conceptLearned: "Programming Logic",
      success: false,
    };
  }
}

export async function lookupDictionaryTerm(term: string): Promise<DictionaryApiResponse | null> {
  const startTime = Date.now();
  const payload = { word: term, term };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/dictionary",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(payload),
      },
      25000
    );

    const durationMs = Date.now() - startTime;

    let data: any;
    try {
      data = await response.json();
    } catch {
      throw new Error(`Server returned invalid JSON (${response.status}).`);
    }

    if (!response.ok) {
      const errorMessage =
        data && typeof data === "object" && typeof data.error === "string"
          ? data.error
          : `Dictionary lookup error ${response.status}`;

      recordTelemetry({
        id: `dict-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        endpoint: "/api/dictionary",
        method: "POST",
        status: response.status,
        durationMs,
        requestPayload: payload,
        responsePayload: data,
        step: 4,
        stageName: "Dictionary Error",
        success: false,
        error: errorMessage,
      });

      throw new Error(errorMessage);
    }

    recordTelemetry({
      id: `dict-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      endpoint: "/api/dictionary",
      method: "POST",
      status: response.status,
      durationMs,
      requestPayload: payload,
      responsePayload: data,
      step: 7,
      stageName: "Dictionary Entry Received",
      success: true,
    });

    return data;
  } catch (err: any) {
    console.error("Dictionary lookup error:", err?.message || err);
    reportOperationalClientError({
      category: err instanceof OfflineError ? "network" : "backend",
      endpoint: "/api/dictionary",
      message: err?.message || err,
    });
    return null;
  }
}

// -------------------------------------------------------------------------
// Generative AI Tool Suite Client Helpers
// -------------------------------------------------------------------------

export interface DeepResearchResult {
  success: boolean;
  title: string;
  executiveSummary: string;
  firstPrinciples: Array<{ concept: string; explanation: string }>;
  verifiedFacts: string[];
  criticalCounterarguments: string[];
  actionPlan: Array<{ phase: number; title: string; action: string; deliverable: string }>;
  keySources: string[];
}

export async function performDeepResearch(
  topic: string,
  language: AppLanguage,
  depth: "standard" | "comprehensive" = "comprehensive"
): Promise<DeepResearchResult> {
  const startTime = Date.now();
  const payload = { topic, language, depth };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/deep-research",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(payload),
      },
      40000
    );

    const data = await response.json();
    recordTelemetry({
      id: `research-${Date.now()}`,
      timestamp: Date.now(),
      endpoint: "/api/deep-research",
      method: "POST",
      status: response.status,
      durationMs: Date.now() - startTime,
      requestPayload: payload,
      responsePayload: data,
      step: 6,
      stageName: "Deep Research Execution",
      success: response.ok && (data.success ?? true),
    });

    if (!response.ok) {
      throw new Error(data?.error || `Deep research failed (${response.status})`);
    }
    return data;
  } catch (err: any) {
    console.error("Deep research client error:", err);
    reportOperationalClientError({
      category: err instanceof OfflineError ? "network" : "backend",
      endpoint: "/api/deep-research",
      message: err?.message || err,
    });
    return {
      success: false,
      title: `Research: ${topic}`,
      executiveSummary: err?.message || "Unable to complete deep research at this time.",
      firstPrinciples: [],
      verifiedFacts: [],
      criticalCounterarguments: [],
      actionPlan: [],
      keySources: [],
    };
  }
}

export interface DiagramResult {
  success: boolean;
  title: string;
  description: string;
  mermaidSyntax?: string;
  svgSnippet?: string;
  nodes?: Array<{ id: string; label: string; type: string; detail: string }>;
  connections?: Array<{ from: string; to: string; label: string }>;
}

export async function generateDiagram(
  prompt: string,
  type: string,
  language: AppLanguage
): Promise<DiagramResult> {
  const startTime = Date.now();
  const payload = { prompt, type, language };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/diagram-generate",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(payload),
      },
      35000
    );

    const data = await response.json();
    recordTelemetry({
      id: `diagram-${Date.now()}`,
      timestamp: Date.now(),
      endpoint: "/api/diagram-generate",
      method: "POST",
      status: response.status,
      durationMs: Date.now() - startTime,
      requestPayload: payload,
      responsePayload: data,
      step: 6,
      stageName: "Visual Diagram Generation",
      success: response.ok && (data.success ?? true),
    });

    if (!response.ok) {
      throw new Error(data?.error || `Diagram request failed (${response.status})`);
    }
    return data;
  } catch (err: any) {
    console.error("Diagram client error:", err);
    reportOperationalClientError({
      category: err instanceof OfflineError ? "network" : "backend",
      endpoint: "/api/diagram-generate",
      message: err?.message || err,
    });
    return {
      success: false,
      title: prompt,
      description: err?.message || "Failed to generate diagram.",
    };
  }
}

export interface DocumentAnalysisResult {
  success: boolean;
  title: string;
  summary: string;
  wordCount: number;
  readingTimeMin: number;
  keyTakeaways: string[];
  actionItems: string[];
  risksOrCaveats: string[];
  glossary?: Array<{ term: string; definition: string }>;
}

export async function analyzeDocument(
  text: string,
  fileName: string,
  language: AppLanguage
): Promise<DocumentAnalysisResult> {
  const startTime = Date.now();
  const payload = { text, fileName, language };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/document-analyze",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(payload),
      },
      35000
    );

    const data = await response.json();
    recordTelemetry({
      id: `doc-${Date.now()}`,
      timestamp: Date.now(),
      endpoint: "/api/document-analyze",
      method: "POST",
      status: response.status,
      durationMs: Date.now() - startTime,
      requestPayload: payload,
      responsePayload: data,
      step: 6,
      stageName: "Document Intelligence Extraction",
      success: response.ok && (data.success ?? true),
    });

    if (!response.ok) {
      throw new Error(data?.error || `Document analysis failed (${response.status})`);
    }
    return data;
  } catch (err: any) {
    console.error("Document analysis client error:", err);
    reportOperationalClientError({
      category: err instanceof OfflineError ? "network" : "backend",
      endpoint: "/api/document-analyze",
      message: err?.message || err,
    });
    return {
      success: false,
      title: fileName,
      summary: err?.message || "Failed to analyze document.",
      wordCount: 0,
      readingTimeMin: 0,
      keyTakeaways: [],
      actionItems: [],
      risksOrCaveats: [],
    };
  }
}

export interface MathProbabilityResult {
  success: boolean;
  problemTitle: string;
  finalAnswer: string;
  stepByStepProof: Array<{ step: number; explanation: string; formula: string }>;
  impliedProbabilityPercent?: number;
  expectedValue?: string;
  responsibleAdvice?: string;
}

export async function solveMathProbability(
  problem: string,
  language: AppLanguage
): Promise<MathProbabilityResult> {
  const startTime = Date.now();
  const payload = { problem, language };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/math-probability",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(payload),
      },
      35000
    );

    const data = await response.json();
    recordTelemetry({
      id: `math-${Date.now()}`,
      timestamp: Date.now(),
      endpoint: "/api/math-probability",
      method: "POST",
      status: response.status,
      durationMs: Date.now() - startTime,
      requestPayload: payload,
      responsePayload: data,
      step: 6,
      stageName: "Mathematical & Probability Solver",
      success: response.ok && (data.success ?? true),
    });

    if (!response.ok) {
      throw new Error(data?.error || `Math solver failed (${response.status})`);
    }
    return data;
  } catch (err: any) {
    console.error("Math solver client error:", err);
    reportOperationalClientError({
      category: err instanceof OfflineError ? "network" : "backend",
      endpoint: "/api/math-probability",
      message: err?.message || err,
    });
    return {
      success: false,
      problemTitle: problem,
      finalAnswer: err?.message || "Error solving mathematical equation.",
      stepByStepProof: [],
    };
  }
}

// Browser Web Speech & Audio Synthesizer
export function speakText(text: string, language: AppLanguage): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }

  window.speechSynthesis.cancel();

  // Strip Markdown characters for clean speech
  const cleanText = text.replace(/[*#`_~[\]()<>]/g, " ").trim();
  if (!cleanText) return false;

  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = language === "om" ? "om-ET" : "en-US";
  utterance.rate = 0.95;
  utterance.pitch = 1.0;

  window.speechSynthesis.speak(utterance);
  return true;
}

// -------------------------------------------------------------------------
// Google Grounding & Extended Connectors Suite
// -------------------------------------------------------------------------

export interface GoogleGroundingResult {
  success: boolean;
  query: string;
  text: string;
  searchQueries: string[];
  sources: Array<{ title: string; url: string }>;
  provider?: string;
  timestamp?: number;
  fallback?: boolean;
}

export async function performGoogleSearchGrounding(
  query: string,
  language: AppLanguage
): Promise<GoogleGroundingResult> {
  const startTime = Date.now();
  const payload = { query, language };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/google-search-grounding",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(payload),
      },
      38000
    );

    const data = await response.json();
    recordTelemetry({
      id: `grounding-${Date.now()}`,
      timestamp: Date.now(),
      endpoint: "/api/google-search-grounding",
      method: "POST",
      status: response.status,
      durationMs: Date.now() - startTime,
      requestPayload: payload,
      responsePayload: data,
      step: 6,
      stageName: "Google Real-Time Search Grounding",
      success: response.ok && (data.success ?? true),
    });

    if (!response.ok) {
      throw new Error(data?.error || `Search grounding failed (${response.status})`);
    }
    return data;
  } catch (err: any) {
    console.error("Google grounding client error:", err);
    reportOperationalClientError({
      category: err instanceof OfflineError ? "network" : "backend",
      endpoint: "/api/google-search-grounding",
      message: err?.message || err,
    });
    return {
      success: false,
      query,
      text: err?.message || "Unable to retrieve real-time Google grounded data at this moment.",
      searchQueries: [query],
      sources: [],
    };
  }
}

export interface WebhookConnectorResult {
  success: boolean;
  status?: number;
  statusText?: string;
  durationMs: number;
  headers?: Record<string, string>;
  data?: any;
  error?: string;
  url: string;
  method: string;
}

export async function dispatchWebhookConnector(
  url: string,
  method: string = "GET",
  headers: Record<string, string> = {},
  body?: any
): Promise<WebhookConnectorResult> {
  const startTime = Date.now();
  const payload = { url, method, headers, body };

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/connectors/webhook",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(payload),
      },
      25000
    );

    const data = await response.json();
    recordTelemetry({
      id: `webhook-${Date.now()}`,
      timestamp: Date.now(),
      endpoint: "/api/connectors/webhook",
      method: "POST",
      status: response.status,
      durationMs: Date.now() - startTime,
      requestPayload: payload,
      responsePayload: data,
      step: 6,
      stageName: "External Webhook / API Dispatch",
      success: response.ok && (data.success ?? true),
    });

    if (!response.ok) {
      return {
        success: false,
        status: response.status,
        durationMs: Date.now() - startTime,
        error:
          response.status === 401
            ? "Sign in (or continue as Guest) to dispatch external connector requests."
            : data?.error || `Connector error (${response.status})`,
        url,
        method,
      };
    }

    return data;
  } catch (err: any) {
    console.error("Webhook connector error:", err);
    reportOperationalClientError({
      category: err instanceof OfflineError ? "network" : "backend",
      endpoint: "/api/connectors/webhook",
      message: err?.message || err,
    });
    return {
      success: false,
      durationMs: Date.now() - startTime,
      error: err?.message || "Failed to dispatch request",
      url,
      method,
    };
  }
}

export interface ExportConnectorResult {
  success: boolean;
  fileName: string;
  mimeType: string;
  format: string;
  content: string;
  byteSize: number;
}

export async function exportDocumentData(
  title: string,
  content: string,
  format: "markdown" | "gdoc" | "json" | "html" = "markdown",
  metadata: Record<string, any> = {}
): Promise<ExportConnectorResult | null> {
  try {
    const response = await fetchWithTimeout(
      "/api/connectors/export",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content, format, metadata }),
      },
      20000
    );
    if (!response.ok) return null;
    return await response.json();
  } catch (err) {
    console.error("Export connector error:", err);
    return null;
  }
}

export interface SpecialistCapabilityEntry {
  id: string;
  name: string;
  version: string;
  pillar: string;
  readinessState: SpecialistReadinessStatus;
  capabilities: string[];
  requiredDependencies: string[];
  evaluationCriteria: string[];
  errorHandlingPolicy: string;
}

export interface OperationalReadinessPayload {
  success: boolean;
  readiness: ReadinessReport;
  specialists: SpecialistCapabilityEntry[];
  startupOrder?: string[];
  cleanedEntries?: number;
}

export interface SystemHealthData {
  success: boolean;
  status: string;
  overallState?: string;
  readiness?: ReadinessReport;
  specialists?: SpecialistCapabilityEntry[];
  uptimeSec: number;
  timestamp: number;
  version: string;
  environment: string;
  models: Array<{ model: string; available: boolean; cooldownUntil: number | null }>;
  cache: { totalEntries: number; maxEntries: number; ttlMs: number };
  memory: { rssMb: number; heapUsedMb: number; heapTotalMb: number };
  firestoreConfigured: boolean;
  firestoreDb: string;
  activeEndpoints: string[];
  performanceSummary?: PerformanceSummary;
}

export async function fetchSystemHealth(): Promise<SystemHealthData | null> {
  try {
    const response = await fetchWithTimeout("/api/connectors/system-health", {}, 12000);
    if (!response.ok) return null;
    return await response.json();
  } catch (err) {
    console.error("Health check error:", err);
    return null;
  }
}

export async function fetchOperationalReadiness(): Promise<OperationalReadinessPayload | null> {
  try {
    const response = await fetchWithTimeout("/api/readiness", {}, 12000);
    if (!response.ok) return null;
    return await response.json();
  } catch (err) {
    console.warn("Operational readiness fetch error:", err);
    return null;
  }
}

export async function runReadinessMaintenance(): Promise<OperationalReadinessPayload | null> {
  try {
    const response = await fetchWithTimeout(
      "/api/readiness/maintenance",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      },
      15000
    );
    if (!response.ok) return null;
    return await response.json();
  } catch (err) {
    console.warn("Readiness maintenance trigger error:", err);
    return null;
  }
}

// Client Cloud Sync / Snapshot Manager
export interface CloudSyncSnapshot {
  timestamp: number;
  device: string;
  conversationsCount: number;
  savedNotesCount: number;
  dbRef: string;
}

export function saveCloudSyncSnapshot(snapshot: CloudSyncSnapshot) {
  try {
    const history = getCloudSyncHistory();
    history.unshift(snapshot);
    safeLocalStorageSet("qaxale_cloud_sync_history", JSON.stringify(history.slice(0, 20)));
  } catch (e) {
    console.error("Error storing sync snapshot:", e);
  }
}

export function getCloudSyncHistory(): CloudSyncSnapshot[] {
  try {
    const data = safeLocalStorageGet("qaxale_cloud_sync_history");
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

export async function testRawEndpoint(
  endpoint: string,
  payload: Record<string, any>
): Promise<{ status: number; durationMs: number; data: any; ok: boolean }> {
  const startTime = Date.now();
  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify(payload),
      },
      25000
    );

    const durationMs = Date.now() - startTime;
    let data: any;
    try {
      data = await response.json();
    } catch {
      data = { rawText: await response.text() };
    }

    recordTelemetry({
      id: `raw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      endpoint,
      method: "POST",
      status: response.status,
      durationMs,
      requestPayload: payload,
      responsePayload: data,
      step: response.ok ? 7 : 4,
      stageName: response.ok ? "Custom Test Request Succeeded" : "Custom Test Request Failed",
      success: response.ok,
    });

    return {
      status: response.status,
      durationMs,
      data,
      ok: response.ok,
    };
  } catch (e: any) {
    const durationMs = Date.now() - startTime;
    const errorData = { error: e.message || "Network request failed" };

    recordTelemetry({
      id: `raw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      endpoint,
      method: "POST",
      status: 0,
      durationMs,
      requestPayload: payload,
      responsePayload: errorData,
      step: 3,
      stageName: "Network Transport Failure",
      success: false,
      error: e.message,
    });

    return {
      status: 0,
      durationMs,
      data: errorData,
      ok: false,
    };
  }
}

export interface UsageQuotaSnapshot {
  actorKey: string;
  actorType: "user" | "guest_ip";
  tier: "verified" | "anonymous_guest";
  minuteUsed: number;
  minuteLimit: number;
  dailyAiUsed: number;
  dailyAiLimit: number;
  remainingDailyAi: number;
  resetDateUtc: string;
}

export interface UsageMeResponse {
  success: boolean;
  authenticated: boolean;
  isAnonymous: boolean;
  isAdmin: boolean;
  emailVerified: boolean;
  strictAuthEnforced: boolean;
  usage: UsageQuotaSnapshot;
}

export interface AdminOverviewResponse {
  success: boolean;
  readiness: ReadinessReport;
  usage: {
    activeActors: number;
    totalDailyAiRequests: number;
    topActorsCount: number;
  };
  cacheCount: number;
  models: Array<{ model: string; available: boolean; cooldownUntil: number | null }>;
  securityPosture: {
    strictAuthEnforced: boolean;
    hasGeminiKey: boolean;
    hasAltAiProvider: boolean;
    sandboxIsolated: boolean;
    ssrfDnsGuard: boolean;
    sourceDownloadEnabled: boolean;
  };
  recentPerformance: PerformanceSummary;
  timestamp: number;
}

export async function fetchUsageSummary(): Promise<UsageMeResponse | null> {
  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/usage/me",
      {
        headers: { ...authHeaders },
      },
      12000
    );
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export async function fetchAdminOverview(): Promise<AdminOverviewResponse | null> {
  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/admin/overview",
      {
        headers: { ...authHeaders },
      },
      12000
    );
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export async function downloadAdminSourceZip(): Promise<{ ok: boolean; error?: string }> {
  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetchWithTimeout(
      "/api/download-zip",
      {
        headers: { ...authHeaders },
      },
      45000
    );
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      return { ok: false, error: data?.error || `Download rejected (${response.status}).` };
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "qaxale-v3-source.zip";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Failed to download source archive." };
  }
}
