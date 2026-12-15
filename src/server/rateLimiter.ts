import type { Request, Response, NextFunction } from "express";

export interface UsageBucket {
  minuteCount: number;
  minuteResetAt: number;
  dailyAiCount: number;
  dailyResetKey: string;
}

export interface UsageSnapshot {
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

const MINUTE_WINDOW_MS = 60 * 1000;
const GENERAL_RPM_LIMIT = 120;
const AI_RPM_AUTHENTICATED = 30;
const AI_RPM_GUEST = 15;

function getUtcDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDailyAiLimit(isAuthenticatedVerified: boolean): number {
  const envVal = Number(
    isAuthenticatedVerified
      ? process.env.VERIFIED_DAILY_AI_LIMIT
      : process.env.FREE_DAILY_AI_LIMIT
  );
  if (Number.isFinite(envVal) && envVal > 0) {
    return Math.floor(envVal);
  }
  return isAuthenticatedVerified ? 250 : 60;
}

function resolveActor(req: Request): {
  actorKey: string;
  actorType: "user" | "guest_ip";
  tier: "verified" | "anonymous_guest";
} {
  if (req.authUser && !req.authUser.isAnonymous) {
    return {
      actorKey: `uid:${req.authUser.uid}`,
      actorType: "user",
      tier: "verified",
    };
  }
  if (req.authUser) {
    return {
      actorKey: `anon:${req.authUser.uid}`,
      actorType: "user",
      tier: "anonymous_guest",
    };
  }
  const ip = req.ip || req.socket.remoteAddress || "client";
  return {
    actorKey: `ip:${ip}`,
    actorType: "guest_ip",
    tier: "anonymous_guest",
  };
}

export class QaxaleRateLimiter {
  private buckets = new Map<string, UsageBucket>();

  private getOrCreateBucket(actorKey: string): UsageBucket {
    const now = Date.now();
    const today = getUtcDateKey();
    let bucket = this.buckets.get(actorKey);

    if (!bucket) {
      bucket = {
        minuteCount: 0,
        minuteResetAt: now + MINUTE_WINDOW_MS,
        dailyAiCount: 0,
        dailyResetKey: today,
      };
      this.buckets.set(actorKey, bucket);
      return bucket;
    }

    if (now > bucket.minuteResetAt) {
      bucket.minuteCount = 0;
      bucket.minuteResetAt = now + MINUTE_WINDOW_MS;
    }

    if (bucket.dailyResetKey !== today) {
      bucket.dailyAiCount = 0;
      bucket.dailyResetKey = today;
    }

    return bucket;
  }

  public generalMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const { actorKey } = resolveActor(req);
    const bucket = this.getOrCreateBucket(actorKey);

    if (bucket.minuteCount >= GENERAL_RPM_LIMIT) {
      const retrySec = Math.max(1, Math.ceil((bucket.minuteResetAt - Date.now()) / 1000));
      res.setHeader("Retry-After", retrySec);
      return res.status(429).json({
        success: false,
        error: "Too many requests. Please slow down and try again.",
        code: "RATE_LIMIT_EXCEEDED",
        retryAfterSec: retrySec,
      });
    }

    bucket.minuteCount += 1;
    res.setHeader("X-RateLimit-Limit", GENERAL_RPM_LIMIT);
    res.setHeader("X-RateLimit-Remaining", Math.max(0, GENERAL_RPM_LIMIT - bucket.minuteCount));
    next();
  };

  public aiQuotaMiddleware = (req: Request, res: Response, next: NextFunction) => {
    const { actorKey, tier } = resolveActor(req);
    const bucket = this.getOrCreateBucket(actorKey);
    const rpmLimit = tier === "verified" ? AI_RPM_AUTHENTICATED : AI_RPM_GUEST;
    const dailyLimit = getDailyAiLimit(tier === "verified");

    if (bucket.minuteCount > rpmLimit) {
      const retrySec = Math.max(1, Math.ceil((bucket.minuteResetAt - Date.now()) / 1000));
      res.setHeader("Retry-After", retrySec);
      return res.status(429).json({
        success: false,
        error: "AI request rate limit reached for this minute. Please pause briefly.",
        code: "AI_RPM_LIMIT_EXCEEDED",
        retryAfterSec: retrySec,
      });
    }

    if (bucket.dailyAiCount >= dailyLimit) {
      return res.status(429).json({
        success: false,
        error:
          tier === "verified"
            ? `Daily AI request quota (${dailyLimit}) reached for this account.`
            : `Guest daily AI limit (${dailyLimit}) reached. Sign in to unlock higher daily allowance.`,
        code: "DAILY_USER_QUOTA_EXCEEDED",
        dailyLimit,
        dailyUsed: bucket.dailyAiCount,
      });
    }

    bucket.dailyAiCount += 1;
    res.setHeader("X-QAXALE-Daily-Limit", dailyLimit);
    res.setHeader("X-QAXALE-Daily-Remaining", Math.max(0, dailyLimit - bucket.dailyAiCount));
    next();
  };

  public getUsageSnapshot(req: Request): UsageSnapshot {
    const { actorKey, actorType, tier } = resolveActor(req);
    const bucket = this.getOrCreateBucket(actorKey);
    const rpmLimit = tier === "verified" ? AI_RPM_AUTHENTICATED : AI_RPM_GUEST;
    const dailyLimit = getDailyAiLimit(tier === "verified");

    return {
      actorKey: actorType === "user" ? actorKey : "guest-session",
      actorType,
      tier,
      minuteUsed: bucket.minuteCount,
      minuteLimit: rpmLimit,
      dailyAiUsed: bucket.dailyAiCount,
      dailyAiLimit: dailyLimit,
      remainingDailyAi: Math.max(0, dailyLimit - bucket.dailyAiCount),
      resetDateUtc: bucket.dailyResetKey,
    };
  }

  public getAdminMetrics(): {
    activeActors: number;
    totalDailyAiRequests: number;
    topActorsCount: number;
  } {
    let totalDailyAiRequests = 0;
    const today = getUtcDateKey();
    for (const bucket of this.buckets.values()) {
      if (bucket.dailyResetKey === today) {
        totalDailyAiRequests += bucket.dailyAiCount;
      }
    }
    return {
      activeActors: this.buckets.size,
      totalDailyAiRequests,
      topActorsCount: Math.min(this.buckets.size, 10),
    };
  }

  public sweepExpired(): number {
    const now = Date.now();
    const today = getUtcDateKey();
    let cleaned = 0;
    for (const [key, bucket] of this.buckets.entries()) {
      if (bucket.dailyResetKey !== today && now > bucket.minuteResetAt + 5 * 60_000) {
        this.buckets.delete(key);
        cleaned++;
      }
    }
    return cleaned;
  }
}

export const qaxaleRateLimiter = new QaxaleRateLimiter();
