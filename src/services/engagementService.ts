import {
  AppLanguage,
  EngagementProfile,
  EngagementSignal,
  EngagementSignalTier,
  NavTab,
  ResponseBrevity,
  UserMemoryProfile,
} from "../types";

const STORAGE_PREFIX = "qaxale_engagement_";
const TEMP_INTEREST_TTL_MS = 1000 * 60 * 60 * 72; // 72 hours decay for temporary interests

function getStorageKey(userId?: string): string {
  const safeId = (userId || "local-guest").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${STORAGE_PREFIX}${safeId}`;
}

export function createDefaultEngagementProfile(language: AppLanguage = "om"): EngagementProfile {
  return {
    trackingEnabled: true,
    preferredLanguageObserved: language,
    preferredDepthObserved: "concise",
    frequentSubjects: [],
    frequentFeatures: {},
    correctionsCount: 0,
    unfinishedObjectives: [],
    signals: [],
    updatedAt: Date.now(),
  };
}

export function loadEngagementProfile(userId?: string, defaultLang: AppLanguage = "om"): EngagementProfile {
  if (typeof localStorage === "undefined") {
    return createDefaultEngagementProfile(defaultLang);
  }
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return createDefaultEngagementProfile(defaultLang);
    const parsed = JSON.parse(raw) as EngagementProfile;
    const now = Date.now();
    // Prune expired temporary interests automatically
    const prunedSignals = (parsed.signals || []).filter(
      (s) => !s.expiresAt || s.expiresAt > now
    );
    return {
      ...createDefaultEngagementProfile(defaultLang),
      ...parsed,
      signals: prunedSignals,
    };
  } catch {
    return createDefaultEngagementProfile(defaultLang);
  }
}

export function saveEngagementProfile(profile: EngagementProfile, userId?: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(profile));
  } catch (err) {
    console.warn("[QAXALE Engagement] Unable to persist local engagement profile:", err);
  }
}

export function clearEngagementProfile(userId?: string, language: AppLanguage = "om"): EngagementProfile {
  const clean = createDefaultEngagementProfile(language);
  saveEngagementProfile(clean, userId);
  return clean;
}

/**
 * Classifies an observed signal into explicit_preference / observed_pattern / temporary_interest / uncertain_inference
 */
function classifySignalTier(occurrences: number, confidence: number): EngagementSignalTier {
  if (confidence < 0.45) return "uncertain_inference";
  if (occurrences >= 3) return "observed_pattern";
  return "temporary_interest";
}

/**
 * Observe a safe, non-sensitive interaction event (subject, depth, language, feature, or correction).
 */
export function recordInteractionSignal(params: {
  userId?: string;
  language: AppLanguage;
  brevity?: ResponseBrevity;
  topic?: string;
  featureTab?: NavTab;
  isCorrection?: boolean;
  unfinishedObjective?: string;
  userMemory?: UserMemoryProfile;
}): EngagementProfile {
  const profile = loadEngagementProfile(params.userId, params.language);
  if (params.userMemory?.engagementTrackingEnabled === false || !profile.trackingEnabled) {
    return profile;
  }

  const now = Date.now();
  profile.preferredLanguageObserved = params.language;
  if (params.brevity) {
    profile.preferredDepthObserved = params.brevity;
  }

  if (params.featureTab) {
    profile.frequentFeatures[params.featureTab] =
      (profile.frequentFeatures[params.featureTab] || 0) + 1;
  }

  if (params.isCorrection) {
    profile.correctionsCount += 1;
  }

  if (params.unfinishedObjective && params.unfinishedObjective.trim()) {
    const cleanObj = params.unfinishedObjective.trim().slice(0, 120);
    if (!profile.unfinishedObjectives.includes(cleanObj)) {
      profile.unfinishedObjectives = [cleanObj, ...profile.unfinishedObjectives].slice(0, 5);
    }
  }

  // Track subject without assuming temporary topic is permanent preference
  if (params.topic && params.topic.trim() && params.topic !== "Core Inquiry") {
    const topicClean = params.topic.trim().slice(0, 80);
    const existingTopic = profile.frequentSubjects.find(
      (s) => s.topic.toLowerCase() === topicClean.toLowerCase()
    );
    let occurrences = 1;
    if (existingTopic) {
      existingTopic.count += 1;
      existingTopic.lastSeenAt = now;
      occurrences = existingTopic.count;
    } else {
      profile.frequentSubjects.unshift({
        topic: topicClean,
        count: 1,
        lastSeenAt: now,
      });
      profile.frequentSubjects = profile.frequentSubjects.slice(0, 12);
    }

    const confidence = occurrences >= 3 ? 0.78 : occurrences === 2 ? 0.55 : 0.35;
    const tier = classifySignalTier(occurrences, confidence);
    const sigId = `topic:${topicClean.toLowerCase()}`;
    const existingSig = profile.signals.find((s) => s.id === sigId);

    const updatedSignal: EngagementSignal = {
      id: sigId,
      tier,
      category: "topic",
      label: topicClean,
      confidence,
      occurrences,
      lastObservedAt: now,
      expiresAt: tier === "temporary_interest" || tier === "uncertain_inference" ? now + TEMP_INTEREST_TTL_MS : undefined,
    };

    if (existingSig) {
      Object.assign(existingSig, updatedSignal);
    } else {
      profile.signals.unshift(updatedSignal);
    }
  }

  // Merge explicit user preferences cleanly as Tier 1 ("explicit_preference")
  if (params.userMemory) {
    const explicitId = `explicit:level:${params.userMemory.knowledgeLevel}`;
    const otherExplicitRemoved = profile.signals.filter(
      (s) => !(s.tier === "explicit_preference" && s.category === "depth")
    );
    otherExplicitRemoved.unshift({
      id: explicitId,
      tier: "explicit_preference",
      category: "depth",
      label: `Knowledge level: ${params.userMemory.knowledgeLevel} (${params.userMemory.preferredTone})`,
      confidence: 1.0,
      occurrences: 1,
      lastObservedAt: now,
    });
    profile.signals = otherExplicitRemoved.slice(0, 20);
  }

  profile.updatedAt = now;
  saveEngagementProfile(profile, params.userId);
  return profile;
}
