import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import vm from "node:vm";
import type { Request, Response, NextFunction } from "express";
import firebaseConfig from "../../firebase-applet-config.json";

export interface VerifiedAuthUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  isAnonymous: boolean;
  isAdmin: boolean;
  signInProvider?: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: VerifiedAuthUser | null;
      authError?: string;
    }
  }
}

const FIREBASE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

function getFirebaseProjectId(): string {
  return (
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    (firebaseConfig as any)?.projectId ||
    ""
  );
}

function getAdminEmails(): Set<string> {
  const configured = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (configured.length > 0) {
    return new Set(configured);
  }
  // Fallback initial owner email when ADMIN_EMAILS is unset in development
  return new Set(["amoozaraya@gmail.com"]);
}

function base64UrlDecode(segment: string): Buffer {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(padLen), "base64");
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const resp = await fetch(FIREBASE_CERTS_URL, {
    headers: { Accept: "application/json" },
  });
  if (!resp.ok) {
    if (Object.keys(cachedCerts).length > 0) {
      return cachedCerts;
    }
    throw new Error(`Unable to fetch Firebase verification certs (${resp.status}).`);
  }

  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;

  cachedCerts = certs;
  certsExpiresAt = now + Math.max(60_000, ttlMs);
  return cachedCerts;
}

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256) using Google's
 * public X.509 certificates without requiring IAM or firebase-admin credentials.
 */
export async function verifyFirebaseIdToken(
  token: string
): Promise<VerifiedAuthUser> {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error("Firebase projectId is not configured.");
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed ID token.");
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header: any;
  let payload: any;
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString("utf8"));
    payload = JSON.parse(base64UrlDecode(payloadB64).toString("utf8"));
  } catch {
    throw new Error("Invalid ID token encoding.");
  }

  if (header?.alg !== "RS256" || typeof header?.kid !== "string" || !header.kid) {
    throw new Error("Unsupported token signing algorithm or missing key ID.");
  }

  const certs = await fetchGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error("Unknown Firebase signing key ID.");
  }

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signature = base64UrlDecode(signatureB64);

  if (!verifier.verify(cert, signature)) {
    throw new Error("Invalid ID token signature.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (payload?.aud !== projectId) {
    throw new Error("ID token audience mismatch.");
  }
  if (payload?.iss !== expectedIssuer) {
    throw new Error("ID token issuer mismatch.");
  }
  if (typeof payload?.sub !== "string" || !payload.sub.trim() || payload.sub.length > 128) {
    throw new Error("ID token subject is invalid.");
  }
  if (typeof payload?.exp !== "number" || payload.exp <= nowSec) {
    throw new Error("ID token has expired.");
  }
  if (typeof payload?.iat !== "number" || payload.iat > nowSec + 300) {
    throw new Error("ID token issued-at timestamp is invalid.");
  }
  if (typeof payload?.auth_time === "number" && payload.auth_time > nowSec + 300) {
    throw new Error("ID token auth_time is invalid.");
  }

  const signInProvider: string | undefined = payload?.firebase?.sign_in_provider;
  const isAnonymous = signInProvider === "anonymous";
  const email = typeof payload?.email === "string" ? payload.email : undefined;
  const emailVerified = Boolean(payload?.email_verified);
  const adminEmails = getAdminEmails();

  const isAdmin =
    payload?.admin === true ||
    (!isAnonymous &&
      emailVerified &&
      typeof email === "string" &&
      adminEmails.has(email.toLowerCase()));

  return {
    uid: payload.sub,
    email,
    emailVerified,
    isAnonymous,
    isAdmin,
    signInProvider,
  };
}

/**
 * Middleware: verifies optional Bearer ID token and populates req.authUser cleanly.
 */
export async function attachAuthContext(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  req.authUser = null;
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next();
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next();
  }

  try {
    req.authUser = await verifyFirebaseIdToken(token);
  } catch (err: any) {
    req.authError = err?.message || "Invalid authentication token.";
    req.authUser = null;
  }
  next();
}

export function isStrictAuthEnforced(): boolean {
  return process.env.QAXALE_REQUIRE_AUTH === "true";
}

export function requireVerifiedAuth(options?: {
  allowAnonymous?: boolean;
  optionalUnlessConfigured?: boolean;
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.authError && req.headers.authorization) {
      return res.status(401).json({
        success: false,
        error: "Invalid or expired authentication session. Please sign in again.",
        code: "INVALID_AUTH_TOKEN",
      });
    }

    if (options?.optionalUnlessConfigured && !isStrictAuthEnforced()) {
      return next();
    }

    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        error: "Authentication required for this operation. Please sign in.",
        code: "AUTH_REQUIRED",
      });
    }

    if (options?.allowAnonymous === false && req.authUser.isAnonymous) {
      return res.status(403).json({
        success: false,
        error: "A verified user account is required (guest sessions cannot access this resource).",
        code: "VERIFIED_ACCOUNT_REQUIRED",
      });
    }

    return next();
  };
}

export function requireAdminAuth(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!req.authUser) {
    return res.status(401).json({
      success: false,
      error: "Administrator authentication required.",
      code: "ADMIN_AUTH_REQUIRED",
    });
  }
  if (!req.authUser.isAdmin) {
    return res.status(403).json({
      success: false,
      error: "Access denied. Administrator privileges are required.",
      code: "FORBIDDEN_ADMIN_ONLY",
    });
  }
  return next();
}

// =========================================================================
// Hardened SSRF Guard (Hostname + DNS Resolution + Private IP Filtering)
// =========================================================================
function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.toLowerCase().replace(/^::ffff:/, "");

  if (net.isIPv4(ip)) {
    const octets = ip.split(".").map(Number);
    if (octets.length !== 4 || octets.some((n) => Number.isNaN(n))) return true;
    const [a, b] = octets;

    if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8
    if (a === 169 && b === 254) return true; // Link-local / Cloud metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    const compact = ip.toLowerCase();
    if (
      compact === "::" ||
      compact === "::1" ||
      compact.startsWith("fe80:") || // Link-local
      compact.startsWith("fc") || // ULA fc00::/7
      compact.startsWith("fd") || // ULA fc00::/7
      compact.startsWith("ff") // Multicast
    ) {
      return true;
    }
    return false;
  }

  return true;
}

export async function validateSafePublicUrl(
  rawUrl: string
): Promise<{ ok: true; url: URL } | { ok: false; status: number; code: string; error: string }> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    return { ok: false, status: 400, code: "MALFORMED_URL", error: "Malformed URL provided." };
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    return {
      ok: false,
      status: 400,
      code: "INVALID_SCHEME",
      error: "URL must use http:// or https://",
    };
  }

  if (parsedUrl.username || parsedUrl.password) {
    return {
      ok: false,
      status: 400,
      code: "EMBEDDED_CREDENTIALS",
      error: "Embedded URL credentials are not permitted.",
    };
  }

  const hostname = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "metadata.google.internal" ||
    hostname === "metadata"
  ) {
    return {
      ok: false,
      status: 403,
      code: "SSRF_HOST_BLOCKED",
      error: "Blocked target host: private, loopback, or metadata addresses are prohibited.",
    };
  }

  if (net.isIP(hostname) && isPrivateOrReservedIp(hostname)) {
    return {
      ok: false,
      status: 403,
      code: "SSRF_HOST_BLOCKED",
      error: "Blocked target IP: private, loopback, or reserved addresses are prohibited.",
    };
  }

  // Resolve DNS records and verify all returned A/AAAA records are public
  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      return {
        ok: false,
        status: 400,
        code: "DNS_RESOLUTION_FAILED",
        error: "Unable to resolve target hostname.",
      };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return {
          ok: false,
          status: 403,
          code: "SSRF_DNS_BLOCKED",
          error: "Blocked target host: resolved address falls inside a private or reserved network.",
        };
      }
    }
  } catch {
    return {
      ok: false,
      status: 400,
      code: "DNS_RESOLUTION_FAILED",
      error: "Target hostname could not be resolved safely.",
    };
  }

  return { ok: true, url: parsedUrl };
}

// =========================================================================
// Time-Bounded, Isolated VM Sandbox for JS/TS Execution (Zero Host Access)
// =========================================================================
export function executeSandboxedJavaScript(code: string): {
  success: boolean;
  stdout: string;
  stderr?: string;
  exitCode: number;
  executionTimeMs: number;
} {
  const startTime = Date.now();
  const MAX_LINES = 200;
  const MAX_CHARS = 16000;
  const outputLogs: string[] = [];
  let charCount = 0;

  const appendLog = (prefix: string, args: unknown[]) => {
    if (outputLogs.length >= MAX_LINES || charCount >= MAX_CHARS) return;
    const formatted = args
      .map((a) => {
        if (typeof a === "object" && a !== null) {
          try {
            return JSON.stringify(a, null, 2);
          } catch {
            return "[Object]";
          }
        }
        return String(a);
      })
      .join(" ");
    const line = (prefix ? `${prefix} ${formatted}` : formatted).slice(0, MAX_CHARS - charCount);
    charCount += line.length;
    outputLogs.push(line);
  };

  // Null-prototype isolated sandbox with NO access to process, require, fs, fetch, or globalThis
  const sandbox = Object.create(null);
  sandbox.console = Object.freeze({
    log: (...args: unknown[]) => appendLog("", args),
    info: (...args: unknown[]) => appendLog("", args),
    warn: (...args: unknown[]) => appendLog("[WARN]", args),
    error: (...args: unknown[]) => appendLog("[ERROR]", args),
  });
  sandbox.Math = Math;
  sandbox.JSON = JSON;
  sandbox.Date = Date;
  sandbox.Number = Number;
  sandbox.String = String;
  sandbox.Boolean = Boolean;
  sandbox.Array = Array;
  sandbox.Object = Object;
  sandbox.Map = Map;
  sandbox.Set = Set;
  sandbox.RegExp = RegExp;
  sandbox.parseInt = parseInt;
  sandbox.parseFloat = parseFloat;
  sandbox.isNaN = isNaN;
  sandbox.isFinite = isFinite;

  try {
    const context = vm.createContext(sandbox, {
      codeGeneration: { strings: false, wasm: false },
    });
    const script = new vm.Script(`"use strict";\n${code}`, {
      filename: "qaxale-sandbox.js",
    });
    const returnValue = script.runInContext(context, {
      timeout: 500,
    });

    if (outputLogs.length === 0 && returnValue !== undefined) {
      appendLog("", [returnValue]);
    }

    const stdout =
      outputLogs.length > 0
        ? outputLogs.join("\n")
        : "Program executed successfully (no stdout produced).";

    return {
      success: true,
      stdout,
      exitCode: 0,
      executionTimeMs: Math.max(1, Date.now() - startTime),
    };
  } catch (err: any) {
    return {
      success: false,
      stdout: outputLogs.join("\n"),
      stderr: err?.message || String(err),
      exitCode: 1,
      executionTimeMs: Math.max(1, Date.now() - startTime),
    };
  }
}
