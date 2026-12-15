import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  getDocFromServer,
} from "firebase/firestore";
import { db, auth } from "./firebase";
import { Conversation, UserProgress, AutonomousMission, UserMemoryProfile } from "../types";

import {
  performanceMonitor,
  sanitizeTelemetryText,
} from "./performanceMonitor";
import {
  sanitizeConversationForFirestore,
  stripUndefinedValues,
} from "../utils/safeBrowser";

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const sanitizedError = sanitizeTelemetryText(
    error instanceof Error ? error.message : String(error),
    200
  );
  const errInfo: FirestoreErrorInfo = {
    error: sanitizedError,
    authInfo: {
      userId: auth.currentUser?.uid,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map((provider) => ({
        providerId: provider.providerId,
      })) || [],
    },
    operationType,
    path,
  };
  performanceMonitor.recordError({
    category: "db",
    endpoint: path || `firestore:${operationType}`,
    code: operationType.toUpperCase(),
    message: sanitizedError,
  });
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Initial connection test as mandated by Firebase skill
async function testConnection() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    if (typeof window !== "undefined") {
      window.addEventListener("online", () => {
        void testConnection();
      }, { once: true });
    }
    return;
  }

  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    const message = error instanceof Error ? error.message : String(error);
    if (
      code === "unavailable" ||
      message.includes("the client is offline") ||
      message.includes("unavailable")
    ) {
      console.warn("[QAXALE Firestore] Backend temporarily unreachable; operating with local cache until online.");
    }
  }
}
void testConnection();

/**
 * Persist or update user progress & memory profile in Firestore
 */
export async function syncUserProgressToFirestore(
  progress: UserProgress,
  language: string,
  userMemory?: UserMemoryProfile,
  userIdOverride?: string
): Promise<void> {
  const userId = userIdOverride || auth.currentUser?.uid;
  if (!userId) {
    // Unauthenticated/guest session: keep progress in local state
    return;
  }

  try {
    const userDocRef = doc(db, "users", userId);
    const payload: Record<string, any> = stripUndefinedValues({
      userId,
      language: language === "en" ? "en" : "om",
      completedLessonIds: (progress.completedLessonIds || []).slice(0, 500),
      completedChallengeIds: (progress.completedChallengeIds || []).slice(0, 500),
      totalXP: Math.max(0, Math.min(10000000, Number(progress.totalXP) || 0)),
      streakDays: Math.max(0, Math.min(36500, Number(progress.streakDays) || 1)),
      lastActiveDate: String(progress.lastActiveDate || new Date().toISOString().split("T")[0]).slice(0, 32),
      bookmarkedTerms: (progress.bookmarkedTerms || []).slice(0, 500),
      solvedQuizzesCount: Math.max(0, Number(progress.solvedQuizzesCount) || 0),
      interpretedConceptsCount: Math.max(0, Number(progress.interpretedConceptsCount) || 0),
      projectsCreatedCount: Math.max(0, Number(progress.projectsCreatedCount) || 0),
      updatedAt: serverTimestamp(),
    });

    if (userMemory) {
      payload.userMemory = stripUndefinedValues(userMemory);
    }

    await setDoc(userDocRef, payload, { merge: true });
  } catch (err) {
    if (String(err).includes("permission-denied") || String(err).includes("insufficient permissions")) {
      handleFirestoreError(err, OperationType.WRITE, `users/${userId}`);
    }
    performanceMonitor.recordError({
      category: "db",
      endpoint: `users/${userId}`,
      code: "PROGRESS_SYNC_WARN",
      message: err instanceof Error ? err.message : String(err),
    });
    console.warn("Firestore user progress sync skipped or delayed:", sanitizeTelemetryText(err, 160));
  }
}

/**
 * Load user progress & memory profile from Firestore
 */
export async function loadUserProgressFromFirestore(
  userIdOverride?: string
): Promise<{
  progress: UserProgress;
  userMemory?: UserMemoryProfile;
} | null> {
  const userId = userIdOverride || auth.currentUser?.uid;
  if (!userId) {
    return null;
  }

  try {
    const userDocRef = doc(db, "users", userId);
    const docSnap = await getDoc(userDocRef);

    if (docSnap.exists()) {
      const data = docSnap.data();
      const progress: UserProgress = {
        completedLessonIds: Array.isArray(data.completedLessonIds) ? data.completedLessonIds : [],
        completedChallengeIds: Array.isArray(data.completedChallengeIds) ? data.completedChallengeIds : [],
        totalXP: typeof data.totalXP === "number" ? data.totalXP : 100,
        streakDays: typeof data.streakDays === "number" ? data.streakDays : 1,
        lastActiveDate: data.lastActiveDate || new Date().toISOString().split("T")[0],
        bookmarkedTerms: Array.isArray(data.bookmarkedTerms) ? data.bookmarkedTerms : [],
        solvedQuizzesCount: typeof data.solvedQuizzesCount === "number" ? data.solvedQuizzesCount : 0,
        interpretedConceptsCount: typeof data.interpretedConceptsCount === "number" ? data.interpretedConceptsCount : 0,
        projectsCreatedCount: typeof data.projectsCreatedCount === "number" ? data.projectsCreatedCount : 0,
      };

      const userMemory: UserMemoryProfile | undefined = data.userMemory
        ? {
            knowledgeLevel: data.userMemory.knowledgeLevel || "intermediate",
            focusInterests: Array.isArray(data.userMemory.focusInterests) ? data.userMemory.focusInterests : [],
            riskTolerance: data.userMemory.riskTolerance || "conservative",
            bankrollLimitPct: typeof data.userMemory.bankrollLimitPct === "number" ? data.userMemory.bankrollLimitPct : 2,
            preferredTone: data.userMemory.preferredTone || "concise-scientific",
            rememberedFacts: Array.isArray(data.userMemory.rememberedFacts) ? data.userMemory.rememberedFacts : [],
            updatedAt: data.userMemory.updatedAt || Date.now(),
          }
        : undefined;

      return { progress, userMemory };
    }
  } catch (err) {
    if (String(err).includes("permission-denied") || String(err).includes("insufficient permissions")) {
      handleFirestoreError(err, OperationType.GET, `users/${userId}`);
    }
    console.warn("Firestore load user progress error:", err);
  }
  return null;
}

/**
 * Save or update a conversation session in Firestore
 */
export async function saveConversationToFirestore(
  conv: Conversation,
  userIdOverride?: string
): Promise<void> {
  const userId = userIdOverride || auth.currentUser?.uid;
  if (!userId) {
    return;
  }

  try {
    const cleanPayload = sanitizeConversationForFirestore(conv, userId);
    const convDocRef = doc(db, "conversations", cleanPayload.id);
    await setDoc(
      convDocRef,
      {
        ...cleanPayload,
        syncedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    if (String(err).includes("permission-denied") || String(err).includes("insufficient permissions")) {
      handleFirestoreError(err, OperationType.WRITE, `conversations/${conv.id}`);
    }
    performanceMonitor.recordError({
      category: "db",
      endpoint: `conversations/${conv.id}`,
      code: "CONVERSATION_SAVE_WARN",
      message: err instanceof Error ? err.message : String(err),
    });
    console.warn("Firestore conversation save warning:", sanitizeTelemetryText(err, 160));
  }
}

/**
 * Load all conversations belonging to the current user
 */
export async function loadConversationsFromFirestore(
  userIdOverride?: string
): Promise<Conversation[] | null> {
  const userId = userIdOverride || auth.currentUser?.uid;
  if (!userId) {
    return null;
  }

  try {
    const convsRef = collection(db, "conversations");
    const q = query(
      convsRef,
      where("userId", "==", userId),
      limit(50)
    );

    const querySnapshot = await getDocs(q);
    if (!querySnapshot.empty) {
      const results: Conversation[] = [];
      querySnapshot.forEach((docSnap) => {
        const d = docSnap.data();
        results.push({
          id: d.id || docSnap.id,
          title: d.title || "Qaxale Session",
          messages: Array.isArray(d.messages) ? d.messages : [],
          createdAt: typeof d.createdAt === "number" ? d.createdAt : Date.now(),
          updatedAt: typeof d.updatedAt === "number" ? d.updatedAt : Date.now(),
          language: d.language === "en" ? "en" : "om",
          summary: typeof d.summary === "string" ? d.summary : undefined,
          keyTakeaways: Array.isArray(d.keyTakeaways) ? d.keyTakeaways : undefined,
        });
      });
      results.sort((a, b) => b.updatedAt - a.updatedAt);
      return results;
    }
  } catch (err) {
    if (String(err).includes("permission-denied") || String(err).includes("insufficient permissions")) {
      handleFirestoreError(err, OperationType.LIST, "conversations");
    }
    console.warn("Firestore load conversations warning:", err);
  }
  return null;
}

/**
 * Delete a conversation document from Firestore
 */
export async function deleteConversationFromFirestore(convId: string): Promise<void> {
  if (!auth.currentUser?.uid) return;
  try {
    const convDocRef = doc(db, "conversations", convId);
    await deleteDoc(convDocRef);
  } catch (err) {
    if (String(err).includes("permission-denied") || String(err).includes("insufficient permissions")) {
      handleFirestoreError(err, OperationType.DELETE, `conversations/${convId}`);
    }
    console.warn("Firestore delete conversation warning:", sanitizeTelemetryText(err, 160));
  }
}

function stripUndefined<T>(value: T): T {
  return stripUndefinedValues(value);
}

/**
 * Persist an Autonomous Mission to Firestore
 */
export async function saveAutonomousMissionToFirestore(
  mission: AutonomousMission,
  userIdOverride?: string
): Promise<void> {
  const userId = userIdOverride || auth.currentUser?.uid;
  if (!userId) {
    return;
  }

  try {
    const taskDocRef = doc(db, "autonomous_tasks", mission.id);
    const payload: Record<string, any> = {
      id: mission.id,
      userId: userId,
      title: (mission.title || mission.goal || "Autonomous Mission").slice(0, 200),
      goal: (mission.goal || "Mission objective").slice(0, 4000),
      domain: (mission.domain || "custom").slice(0, 64),
      autonomyMode: mission.autonomyMode || "full",
      status: (mission.status || "completed").slice(0, 64),
      confidenceScore: mission.confidenceScore || 0,
      steps: stripUndefined((mission.steps || []).slice(0, 100)),
      synthesis: mission.synthesis ? stripUndefined(mission.synthesis) : null,
      createdAt: mission.createdAt || Date.now(),
      completedAt: mission.completedAt || null,
      updatedAt: serverTimestamp(),
    };

    if (mission.taskCategory) payload.taskCategory = mission.taskCategory;
    if (mission.durableState) payload.durableState = mission.durableState.slice(0, 64);
    if (mission.idempotencyKey) payload.idempotencyKey = mission.idempotencyKey.slice(0, 128);
    if (mission.checkpoint) payload.checkpoint = stripUndefined(mission.checkpoint);
    if (mission.preparationReport) payload.preparationReport = stripUndefined(mission.preparationReport);
    if (mission.completionReport) payload.completionReport = stripUndefined(mission.completionReport);

    await setDoc(taskDocRef, payload, { merge: true });
  } catch (err) {
    if (String(err).includes("permission-denied") || String(err).includes("insufficient permissions")) {
      handleFirestoreError(err, OperationType.WRITE, `autonomous_tasks/${mission.id}`);
    }
    console.warn("Firestore save autonomous mission warning:", err);
  }
}

/**
 * Load Autonomous Missions for current user from Firestore
 */
export async function loadAutonomousMissionsFromFirestore(
  userIdOverride?: string
): Promise<AutonomousMission[] | null> {
  const userId = userIdOverride || auth.currentUser?.uid;
  if (!userId) {
    return null;
  }

  try {
    const tasksColl = collection(db, "autonomous_tasks");
    const q = query(
      tasksColl,
      where("userId", "==", userId),
      limit(25)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const results: AutonomousMission[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        results.push({
          id: d.id || docSnap.id,
          userId: d.userId || userId,
          title: d.title || "Autonomous Mission",
          goal: d.goal || "",
          domain: d.domain || "custom",
          taskCategory: d.taskCategory || undefined,
          autonomyMode: d.autonomyMode || "full",
          status: d.status || "completed",
          durableState: d.durableState || undefined,
          idempotencyKey: d.idempotencyKey || undefined,
          confidenceScore: typeof d.confidenceScore === "number" ? d.confidenceScore : 85,
          steps: Array.isArray(d.steps) ? d.steps : [],
          checkpoint: d.checkpoint || undefined,
          preparationReport: d.preparationReport || undefined,
          completionReport: d.completionReport || undefined,
          synthesis: d.synthesis || undefined,
          createdAt: typeof d.createdAt === "number" ? d.createdAt : Date.now(),
          completedAt: typeof d.completedAt === "number" ? d.completedAt : undefined,
        });
      });
      // Sort client-side by createdAt descending
      results.sort((a, b) => b.createdAt - a.createdAt);
      return results;
    }
  } catch (err) {
    if (String(err).includes("permission-denied") || String(err).includes("insufficient permissions")) {
      handleFirestoreError(err, OperationType.LIST, "autonomous_tasks");
    }
    console.warn("Firestore load autonomous missions warning:", err);
  }
  return null;
}

/**
 * Delete an Autonomous Mission document from Firestore
 */
export async function deleteAutonomousMissionFromFirestore(missionId: string): Promise<void> {
  if (!auth.currentUser?.uid) return;
  try {
    const docRef = doc(db, "autonomous_tasks", missionId);
    await deleteDoc(docRef);
  } catch (err) {
    if (String(err).includes("permission-denied") || String(err).includes("insufficient permissions")) {
      handleFirestoreError(err, OperationType.DELETE, `autonomous_tasks/${missionId}`);
    }
    console.warn("Firestore delete autonomous mission warning:", err);
  }
}

