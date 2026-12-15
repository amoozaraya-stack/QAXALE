import { Conversation, OperationalErrorCategory } from "../types";
import { performanceMonitor, sanitizeTelemetryText } from "../services/performanceMonitor";

export function safeLocalStorageGet(key: string): string | null {
  try {
    if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
      return null;
    }
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeLocalStorageSet(
  key: string,
  value: string
): { ok: boolean; quotaExceeded?: boolean; error?: string } {
  try {
    if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
      return { ok: false, error: "localStorage unavailable" };
    }
    window.localStorage.setItem(key, value);
    return { ok: true };
  } catch (err: any) {
    const name = err?.name || "";
    const message = err instanceof Error ? err.message : String(err);
    const quotaExceeded =
      name === "QuotaExceededError" ||
      name === "NS_ERROR_DOM_QUOTA_REACHED" ||
      message.toLowerCase().includes("quota");
    return { ok: false, quotaExceeded, error: message };
  }
}

/**
 * Strips heavy base64 dataUrl image blobs when persisting conversations into quota-limited localStorage.
 */
export function compactConversationsForLocalStorage(conversations: Conversation[]): Conversation[] {
  return conversations.slice(0, 40).map((conv) => ({
    ...conv,
    messages: (conv.messages || []).slice(-120).map((msg) => {
      if (!msg.attachments || msg.attachments.length === 0) {
        return msg;
      }
      return {
        ...msg,
        attachments: msg.attachments.map((att) => ({
          name: att.name,
          type: att.type,
          size: att.size,
          textSnippet: att.textSnippet ? att.textSnippet.slice(0, 1200) : undefined,
        })),
      };
    }),
  }));
}

/**
 * Safely copies text to the system clipboard with textarea fallback for older WebViews/HTTP contexts.
 */
export async function safeCopyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy execCommand fallback
  }

  try {
    if (typeof document === "undefined" || !document.body) return false;
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return Boolean(ok);
  } catch {
    return false;
  }
}

/**
 * Sanitizes model-generated SVG markup against script execution, foreignObject, and inline event handlers.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  if (typeof rawSvg !== "string" || !rawSvg.trim()) {
    return "";
  }

  let clean = rawSvg
    // Remove script, foreignObject, iframe, object, embed tags and their inner content
    .replace(/<\s*(script|foreignObject|iframe|object|embed|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|foreignObject|iframe|object|embed)\b[^>]*\/?\s*>/gi, "")
    // Remove inline event handler attributes (onload=, onclick=, onerror=, etc.)
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    // Remove javascript: / data:text/html URIs in href/xlink:href/src
    .replace(/(href|xlink:href|src)\s*=\s*(?:"\s*(?:javascript:|data:text\/html)[^"]*"|'\s*(?:javascript:|data:text\/html)[^']*')/gi, "");

  // Ensure root looks like an SVG element; otherwise escape everything
  if (!/<\s*svg\b/i.test(clean)) {
    return "";
  }

  return clean;
}

/**
 * Records client-side operational failures (app, network, db) locally and notifies server telemetry without PII.
 */
export function reportOperationalClientError(params: {
  category: OperationalErrorCategory;
  endpoint: string;
  code?: string;
  message: unknown;
}): void {
  const safeMessage = sanitizeTelemetryText(params.message, 180) || "Unexpected client error";
  const safeEndpoint = sanitizeTelemetryText(params.endpoint, 80) || "client";

  performanceMonitor.recordError({
    category: params.category,
    endpoint: safeEndpoint,
    code: params.code,
    message: safeMessage,
  });

  if (typeof fetch !== "undefined" && typeof window !== "undefined") {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return;
    }
    void fetch("/api/platform/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: params.category,
        endpoint: safeEndpoint,
        code: params.code,
        message: safeMessage,
      }),
    }).catch(() => {});
  }
}

export function stripUndefinedValues<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedValues(item)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedValues(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Produces an owner-scoped, rule-compliant welcome conversation ID (prevents cross-user collisions on "conv-welcome").
 */
export function makeWelcomeConversationId(userId?: string | null): string {
  if (!userId || !userId.trim()) {
    return "conv-welcome-guest";
  }
  const safeUid = userId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
  return `conv-welcome-${safeUid}`.slice(0, 128);
}

/**
 * Bounds and sanitizes conversation payloads to respect Firestore 1 MiB limits and firestore.rules schema constraints.
 */
export function sanitizeConversationForFirestore(conv: Conversation, userId: string): Record<string, any> {
  const safeId = (conv.id || `conv-${Date.now()}`)
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 128);

  const boundedMessages = (Array.isArray(conv.messages) ? conv.messages : [])
    .slice(-500)
    .map((msg) => {
      const cleanedMsg: Record<string, any> = {
        ...msg,
        content: typeof msg.content === "string" ? msg.content.slice(0, 24000) : "",
      };
      if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
        cleanedMsg.attachments = msg.attachments.slice(0, 6).map((att) => ({
          name: String(att.name || "attachment").slice(0, 180),
          type: String(att.type || "file").slice(0, 32),
          size: typeof att.size === "number" && Number.isFinite(att.size) ? att.size : 0,
          textSnippet: att.textSnippet ? String(att.textSnippet).slice(0, 1500) : undefined,
          // Omit large base64 dataUrl blobs from Firestore documents to prevent >1 MiB write failures
        }));
      }
      return stripUndefinedValues(cleanedMsg);
    });

  return stripUndefinedValues({
    id: safeId,
    userId,
    title: String(conv.title || "Qaxale Session").slice(0, 200),
    language: conv.language === "en" ? "en" : "om",
    messages: boundedMessages,
    summary: typeof conv.summary === "string" ? conv.summary.slice(0, 4000) : null,
    keyTakeaways: Array.isArray(conv.keyTakeaways)
      ? conv.keyTakeaways.slice(0, 30).map((k) => String(k).slice(0, 500))
      : [],
    createdAt: typeof conv.createdAt === "number" ? conv.createdAt : Date.now(),
    updatedAt: typeof conv.updatedAt === "number" ? conv.updatedAt : Date.now(),
  });
}

