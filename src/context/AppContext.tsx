import React, { createContext, useContext, useEffect, useState, useRef } from "react";
import confetti from "canvas-confetti";
import {
  AppLanguage,
  NavTab,
  Conversation,
  ChatMessage,
  TranslationHistoryItem,
  UserProgress,
  ArchitecturePlan,
  AutonomousMission,
  AutonomousDomain,
  AutonomousStepLog,
  UserMemoryProfile,
  AuthUserProfile,
  SemanticMemoryItem,
  EpisodicMemory,
  MemoryCategory,
  EngagementProfile,
  SituationalAlert,
  SituationalAssessment,
  ResponseBrevity,
  ReadinessReport,
} from "../types";
import {
  syncUserProgressToFirestore,
  loadUserProgressFromFirestore,
  saveConversationToFirestore,
  loadConversationsFromFirestore,
  deleteConversationFromFirestore,
  saveAutonomousMissionToFirestore,
  loadAutonomousMissionsFromFirestore,
  deleteAutonomousMissionFromFirestore,
} from "../services/firestoreSync";
import {
  saveSemanticMemoryToFirestore,
  loadSemanticMemoriesFromFirestore,
  deleteSemanticMemoryFromFirestore,
  clearAllMemoriesFromFirestore,
  saveEpisodicMemoryToFirestore,
  loadEpisodicMemoriesFromFirestore,
  extractMemoriesFromServer,
  generateEpisodeBriefFromServer,
} from "../services/memoryService";
import {
  loadEngagementProfile,
  recordInteractionSignal,
  clearEngagementProfile,
  saveEngagementProfile,
} from "../services/engagementService";
import { evaluateSituationalAlerts } from "../services/alertsService";
import { contextCache } from "../services/contextCache";
import {
  subscribeToAuthState,
  loginAsGuest,
  logoutUser,
  FirebaseUser,
} from "../services/firebase";
import {
  summarizeConversation,
  getTelemetryHistory,
  fetchOperationalReadiness,
  getAuthHeaders,
} from "../services/api";
import {
  prepareMission,
  buildTaskCompletionReport,
  taskContinuityManager,
} from "../services/missionControl";
import {
  safeLocalStorageGet,
  safeLocalStorageSet,
  compactConversationsForLocalStorage,
  makeWelcomeConversationId,
  reportOperationalClientError,
} from "../utils/safeBrowser";

interface AppContextType {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  // Multi-User Authentication
  currentUser: AuthUserProfile | null;
  isAuthLoading: boolean;
  showAuthModal: boolean;
  setShowAuthModal: (show: boolean) => void;
  logout: () => Promise<void>;
  conversations: Conversation[];
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  createConversation: (title?: string) => string;
  addMessageToActiveConversation: (
    message: Omit<ChatMessage, "id" | "timestamp">,
    targetConversationId?: string
  ) => string;
  updateMessageInActiveConversation: (
    messageId: string,
    updates: Partial<ChatMessage>,
    persistToCloud?: boolean,
    targetConversationId?: string
  ) => void;
  deleteConversation: (id: string) => void;
  persistenceNotice?: string | null;
  clearPersistenceNotice?: () => void;
  translationHistory: TranslationHistoryItem[];
  addTranslationToHistory: (item: Omit<TranslationHistoryItem, "id" | "timestamp">) => void;
  clearTranslationHistory: () => void;
  progress: UserProgress;
  completeLesson: (lessonId: string, xp?: number) => void;
  completeChallenge: (challengeId: string, xp?: number) => void;
  toggleBookmark: (termId: string) => void;
  triggerConfetti: () => void;
  showDictionaryModal: boolean;
  setShowDictionaryModal: (show: boolean) => void;
  showInstallModal: boolean;
  setShowInstallModal: (show: boolean) => void;
  showDataFlowModal: boolean;
  setShowDataFlowModal: (show: boolean) => void;
  architecturePlans: ArchitecturePlan[];
  addArchitecturePlan: (plan: Omit<ArchitecturePlan, "id" | "createdAt">) => void;
  deleteArchitecturePlan: (id: string) => void;
  deferredPrompt: any;
  handleInstallApp: () => Promise<void>;
  isAppInstalled: boolean;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  isFirestoreSynced: boolean;
  // User Profile & Cognitive Memory
  userMemory: UserMemoryProfile;
  updateUserMemory: (updates: Partial<UserMemoryProfile>) => void;
  addRememberedFact: (fact: string) => void;
  removeRememberedFact: (index: number) => void;
  clearRememberedFacts: () => void;
  summarizeActiveConversation: () => Promise<string | null>;
  updateConversationSummary: (convId: string, summary: string, keyTakeaways?: string[]) => void;
  // Advanced Memory & Context Intelligence System
  semanticMemories: SemanticMemoryItem[];
  episodicMemories: EpisodicMemory[];
  isMemoryExtracting: boolean;
  addSemanticMemory: (item: Omit<SemanticMemoryItem, "id" | "userId" | "createdAt" | "updatedAt">) => Promise<void>;
  updateSemanticMemory: (id: string, updates: Partial<SemanticMemoryItem>) => Promise<void>;
  deleteSemanticMemory: (id: string) => Promise<void>;
  clearAllMemories: () => Promise<void>;
  extractMemoriesFromCurrentConversation: () => Promise<number>;
  generateCurrentEpisodeBrief: () => Promise<EpisodicMemory | null>;
  // Situational Intelligence, Engagement Signals & Alerts
  engagementProfile: EngagementProfile;
  situationalAlerts: SituationalAlert[];
  dismissAlert: (alertId: string) => void;
  refreshSituationalAlerts: (params?: {
    assessment?: SituationalAssessment | null;
    usedFallback?: boolean;
  }) => void;
  recordUserInteraction: (params: {
    topic?: string;
    featureTab?: NavTab;
    isCorrection?: boolean;
    brevity?: ResponseBrevity;
    unfinishedObjective?: string;
  }) => void;
  clearEngagementData: () => void;
  toggleEngagementTracking: (enabled: boolean) => void;
  toggleAlerts: (enabled: boolean) => void;
  // Autonomous Agent Platform & Operational Readiness
  readinessReport: ReadinessReport | null;
  refreshOperationalReadiness: () => Promise<void>;
  autonomousMissions: AutonomousMission[];
  activeMission: AutonomousMission | null;
  setActiveMission: (mission: AutonomousMission | null) => void;
  isAgentRunning: boolean;
  agentStatusText: string;
  executeAutonomousMission: (params: {
    objective: string;
    domain?: AutonomousDomain;
    autonomyMode?: "full" | "human-in-the-loop";
    userApprovedConsequential?: boolean;
    forceNew?: boolean;
    resumeMissionId?: string;
  }) => Promise<AutonomousMission | null>;
  resumeAutonomousMission: (missionId: string) => Promise<AutonomousMission | null>;
  approvePendingMission: (missionId: string) => Promise<AutonomousMission | null>;
  abortAutonomousMission: () => void;
  deleteAutonomousMission: (id: string) => Promise<void>;
}

const DEFAULT_USER_MEMORY: UserMemoryProfile = {
  knowledgeLevel: "intermediate",
  focusInterests: [
    "Artificial Intelligence & Reasoning",
    "Afaan Oromoo Language & Translation",
    "Coding & Software Engineering",
    "Research, Learning & Documents",
  ],
  riskTolerance: "educational-only",
  bankrollLimitPct: 2.0,
  preferredTone: "concise-scientific",
  rememberedFacts: [
    "Prefers natural, modern Afaan Oromoo explanations with English technical terms in parentheses",
    "Focuses on first-principles reasoning, practical problem-solving, and clear step-by-step teaching",
    "Separates verified facts from estimates and communicates uncertainty honestly",
  ],
  alertsEnabled: true,
  engagementTrackingEnabled: true,
  updatedAt: Date.now(),
};

const DEFAULT_SEMANTIC_MEMORIES: SemanticMemoryItem[] = [
  {
    id: "mem-seed-1",
    userId: "local-user",
    category: "personalization",
    content: "Prefers clear, first-principles reasoning that distinguishes verified facts from estimates and breaks complex ideas into actionable steps.",
    confidence: 1.0,
    source: "system",
    tags: ["reasoning", "first-principles", "clarity"],
    isActive: true,
    createdAt: Date.now() - 86400000,
    updatedAt: Date.now() - 86400000,
  },
  {
    id: "mem-seed-2",
    userId: "local-user",
    category: "communication",
    content: "Prefers natural Afaan Oromoo explanations with technical terms in parentheses, and crisp structured deconstructions.",
    confidence: 0.95,
    source: "system",
    tags: ["language", "afaan-oromoo", "clarity"],
    isActive: true,
    createdAt: Date.now() - 86400000,
    updatedAt: Date.now() - 86400000,
  },
  {
    id: "mem-seed-3",
    userId: "local-user",
    category: "interests",
    content: "Focused on Afaan Oromoo & English AI intelligence, software development, scientific research, and strategic decision-making.",
    confidence: 0.9,
    source: "system",
    tags: ["ai", "afaan-oromoo", "coding", "research"],
    isActive: true,
    createdAt: Date.now() - 86400000,
    updatedAt: Date.now() - 86400000,
  },
];

const DEFAULT_PROGRESS: UserProgress = {
  completedLessonIds: ["les-prog-1"],
  completedChallengeIds: [],
  totalXP: 140,
  streakDays: 4,
  lastActiveDate: new Date().toISOString().split("T")[0],
  bookmarkedTerms: ["dict-1", "dict-2", "dict-4"],
  solvedQuizzesCount: 3,
};

const AppContext = createContext<AppContextType | undefined>(undefined);

function createWelcomeConversation(
  userId?: string | null,
  lang: AppLanguage = "om"
): Conversation {
  const now = Date.now() - 3600000;
  return {
    id: makeWelcomeConversationId(userId),
    title: lang === "en" ? "Welcome to QAXALE AI" : "Simannaa Qaxale AI",
    createdAt: now,
    updatedAt: now,
    language: lang,
    messages: [
      {
        id: "msg-welcome-1",
        role: "assistant",
        content: `Akkam jirtu! Ani **QAXALE** (Qaxalee) dha — Gargaaraa fi Barsiisaa keessan kan Hubannoo Nam-tolchee (AI), Saganteessuu fi Teeknolojii Dijitaalaa Afaan Oromootiin.

Afaan Oromoo ykn Ingiliffaan waan barbaaddan na gaafachuu dandeessu:
- 💡 **Barnoota**: "Koodingii akkamittiin jalqaba?"
- 🤖 **AI**: "Hubannoon Nam-tolchee akkamitti hojjeta?"
- 💻 **Saganteessuu**: "Python keessatti 'for loop' maali?"
- 🌐 **Hiika**: Jechoota teeknolojii fi barruu hiikuu

Maal irraa jalqabnu har'a?`,
        timestamp: now,
      },
    ],
  };
}

const INITIAL_CONVERSATION: Conversation = createWelcomeConversation(null, "om");

const INITIAL_AUTONOMOUS_MISSION: AutonomousMission = {
  id: "mission-init-knowledge-simplification",
  userId: "local-user",
  title: "Transformer Neural Networks: World Knowledge Deconstructed for Local Learners",
  goal: "Deconstruct the foundational mathematical mechanics of Transformer self-attention into intuitive first-principles Afaan Oromoo cognitive models with verified empirical citations and practical code for local learners.",
  domain: "knowledge",
  autonomyMode: "full",
  status: "completed",
  confidenceScore: 96,
  createdAt: Date.now() - 3600000,
  completedAt: Date.now() - 3550000,
  steps: [
    {
      id: "step-init-1",
      stepIndex: 1,
      title: { om: "Hubannoo & Qoodiinsa Kaayyoo Beekumsaa", en: "Knowledge Perception & First-Principles Decomposition" },
      tool: "system_architect",
      status: "success",
      durationMs: 420,
      thoughtReasoning: "Deconstructed seminal research (Vaswani et al., 2017) into 4 core cognitive foundations: Query-Key-Value vector dot products, Softmax probability distribution, scaled matrix scaling (1/√d_k), and multi-head parallel representations.",
      inputParameters: { domain: "knowledge", targetAudience: "Major Local Learners & Students", paper: "Attention Is All You Need" },
      outputSummary: "Deconstructed abstract tensor equations into tangible everyday mental models and discrete logical components.",
      timestamp: Date.now() - 3600000,
    },
    {
      id: "step-init-2",
      stepIndex: 2,
      title: { om: "Qorannoo Ragaa Qabatamaa & Saayinsii", en: "Empirical World Knowledge & Research Grounding" },
      tool: "web_grounding",
      status: "success",
      durationMs: 890,
      thoughtReasoning: "Retrieved verified foundational benchmarks from NeurIPS, Google Research, and Stanford CS224N regarding quadratic time complexity O(N^2) and scaling laws.",
      inputParameters: { query: "Transformer scaled dot-product attention mechanics Vaswani et al arxiv 1706.03762" },
      outputSummary: "Verified seminal citations, dimensional parameters (d_model=512, h=8 heads), and proven computational mechanics.",
      timestamp: Date.now() - 3590000,
    },
    {
      id: "step-init-3",
      stepIndex: 3,
      title: { om: "Siimuleeshinii Lakkoofsaa fi Vektaraa (Matrix Sim)", en: "Mathematical Tensor & Dot-Product Simulation" },
      tool: "monte_carlo",
      status: "success",
      durationMs: 610,
      thoughtReasoning: "Executed 10,000 synthetic vector alignment passes to demonstrate how Query-Key inner product computes semantic similarity scores before softmax normalization.",
      inputParameters: { trials: 10000, dimensionDk: 64, temperatureScale: 8 },
      outputSummary: "Proved scaling factor 1/√64 prevents softmax vanishing gradient. Numerically stable attention weights generated.",
      dataPayload: {
        trials: 10000,
        scalingFactor: 0.125,
        vectorDimension: 64,
        softmaxEntropy: 2.14,
        computationalEfficiencyGain: "8x parallel heads",
      },
      timestamp: Date.now() - 3580000,
    },
    {
      id: "step-init-4",
      stepIndex: 4,
      title: { om: "Ijaarsa Jechoota Teeknikaa Afaan Oromoo", en: "Afaan Oromoo Terminology & Cognitive Bridge" },
      tool: "afaan_oromoo_bridge",
      status: "success",
      durationMs: 510,
      thoughtReasoning: "Constructed precise, natural Afaan Oromoo terminology so local learners understand self-attention instinctively without rote English memorization.",
      inputParameters: { concepts: ["Self-Attention", "Dot-Product Similarity", "Positional Encoding"] },
      outputSummary: "Synthesized 'Xiyyeeffannoo Qaxale (Self-Attention)', 'Madallii Vektaraa (Dot-Product Alignment)', and 'Qoodiinsa Qubeeffannoo (Positional Encoding)'.",
      timestamp: Date.now() - 3570000,
    },
    {
      id: "step-init-5",
      stepIndex: 5,
      title: { om: "Qorannoo Of-Duubaa & Qulqullina Hubannoo", en: "Adversarial Epistemic Audit & Local Pedagogy" },
      tool: "risk_evaluator",
      status: "success",
      durationMs: 740,
      thoughtReasoning: "Audited explanations against jargon overload: Ensured students can implement the core Attention equation in 10 lines of pure Python without external dependencies.",
      inputParameters: { criteria: "Zero AI Slop, First-Principles Pedagogical Clarity, Verified Code" },
      outputSummary: "Passed pedagogical audit: Zero hand-waving. Provided pure mathematical derivation with clear local analogies.",
      timestamp: Date.now() - 3560000,
    },
  ],
  synthesis: {
    executiveSummary: {
      om: "QAXALE V3 beekumsa addunyaa olaanaa kan caasaa 'Transformer Neural Networks' qoratee, barattoota fi ogeeyyii naannoof karaa salphaa fi ifa ta'een dhiyeesseera. Bu'uurri 'Self-Attention' akkuma nama dubbisaa jiru tokkoo jecha tokko hubachuuf jechoota birootti xiyyeeffannoo kennuuti. Herregni isaa Vektara Gaaffii (Query), Furtuu (Key), fi Gatii (Value) walitti baay'isuun Softmax fayyadama.",
      en: "QAXALE V3 deconstructed seminal world knowledge on Transformer Neural Networks into intuitive, accessible first-principles models for major local learners. Self-Attention operates like a focused reader weighing surrounding context words to interpret meaning. The mathematical mechanism computes scaled dot products between Query, Key, and Value tensors normalized through Softmax.",
    },
    confidenceRating: 96,
    knownFacts: [
      "Waraqaan qorannoo bu'uuraa 'Attention Is All You Need' bara 2017 Google Research fi Toronto University'n maxxanfame.",
      "Transformer caasaa duraanii kan akka RNN fi LSTM caalaa koodii hedduu walduraa duubaan osoo hin taane wal-bira qabee (parallel) saffisaan leenjisa.",
    ],
    verifiedData: [
      "Vektara diimeshinii d_k=64 ta'e keessatti 1/√64 = 0.125 fayyadamuun gradient hir'achuu (vanishing gradient) dhowwa.",
      "Multi-Head Attention (mataa 8) walqixxummaa fi xiyyeeffannoo bakka adda addaa akka wal-bira qabee ilaalu taasisa.",
    ],
    probabilisticEstimates: [
      "Barattoonni bu'uura herregaa kana hubatan koodingii fi leenjii AI keessatti dandeettii isaanii dhibbeentaa 70% oliin dabalu.",
      "Caasaan kun teeknolojii LLM ammayyaa hundaaf bu'uura hundee ta'ee itti fufa.",
    ],
    identifiedUncertainties: [
      "Baasii fi dandeettii kompiitaraa guddaa (Hardware GPU constraints for full training in local environments).",
      "Walxaxiinsa baay'ina jechootaa dheeraa irratti herregni O(N^2) saffisa hir'isuu danda'a.",
    ],
    actionableDirectives: [
      {
        title: "Master the Q-K-V Mental Model",
        desc: "Query = What I am searching for; Key = The index label of each token; Value = The actual informational content.",
        priority: "high",
      },
      {
        title: "Write Pure Python Attention",
        desc: "Implement softmax(Q @ K.T / sqrt(d_k)) @ V using basic NumPy to solidify physical and mathematical understanding.",
        priority: "high",
      },
      {
        title: "Build Local Language Applications",
        desc: "Apply this understanding to fine-tune lightweight multilingual models on Afaan Oromoo literature.",
        priority: "medium",
      },
    ],
    terminologyBridge: [
      {
        termOm: "Xiyyeeffannoo Qaxale (Self-Attention)",
        termEn: "Self-Attention Mechanism",
        phonetic: "self ah-TEN-shun",
        explanation: "Malli tokko ergaa jecha tokkoo hubachuuf jechoota biroo hima sana keessa jiraniif gatii xiyyeeffannoo kennuu.",
      },
      {
        termOm: "Madallii Vektaraa (Dot Product)",
        termEn: "Dot-Product Alignment",
        phonetic: "DOT PROD-ukt",
        explanation: "Herrega vektaroota lama walitti baay'isuun hagam akka wal-fakkaatan fi walitti hidhata qaban safaru.",
      },
      {
        termOm: "Qoodiinsa Qubeeffannoo (Positional Encoding)",
        termEn: "Positional Encoding",
        phonetic: "poh-ZISH-un-al en-KOH-ding",
        explanation: "Jechi kam jalqaba, kam gidduu fi kam dhuma akka dhufe kompiitaraaf herregaan ibsuu.",
      },
    ],
    riskGuardrails: [
      "Yaada bu'uuraa (First-Principles) osoo hin hubatin koodii AI callisanii garagalchuun (copy-pasting) hubannoo hin fidu.",
      "Teeknolojii addunyaa kanatti fayyadamuun rakkoolee qabatamaa naannoo keenyaa furuuf ooluu qaba.",
      "Hubannoon dhugaa qorannoo fi shaakala irraa madda malee tilmaama lafaa ka'ee miti.",
    ],
    exportableMarkdown: "# QAXALE Autonomous Mission Report: Deconstructing Transformer Neural Networks for Local Learners",
    triadConsensus: {
      consensusScore: 96,
      councilRecommendation: "Deploy foundational self-attention mental model directly into the curriculum for local STEM learners.",
      agents: [
        {
          name: "Epistemic Educator",
          role: "Pedagogy & Knowledge Simplification",
          verdict: "Deconstruction breaks down complex academic tensor equations into intuitive first-principles models.",
          alignment: 98,
        },
        {
          name: "Mathematical Actuary",
          role: "Matrix Rigor & Computational Verification",
          verdict: "Vector scaling 1/√d_k verified against vanishing gradient instability; simulation confirmed.",
          alignment: 95,
        },
        {
          name: "Local Capability Catalyst",
          role: "Application to Local Reality & Youth Empowerment",
          verdict: "Afaan Oromoo technical bridge unlocks deep comprehension for Ethiopian and African students.",
          alignment: 96,
        },
      ],
    },
    suggestedNextMissions: [
      {
        title: "Quantum Entanglement & Superposition Simplified",
        domain: "knowledge",
        objective: "Deconstruct quantum physics principles into first-principles models for high school and university students.",
        rationale: "Broadens local scientific literacy in next-generation physics and quantum computing.",
      },
      {
        title: "Modern Macroeconomics: Monetary Systems & Inflation",
        domain: "knowledge",
        objective: "Explain central banking, fiat currency mechanics, and currency inflation for everyday economic agency.",
        rationale: "Empowers local entrepreneurs and thinkers with financial and economic sovereignty.",
      },
    ],
  },
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<AppLanguage>(() => {
    const saved = safeLocalStorageGet("qaxale_lang");
    return (saved === "en" ? "en" : "om") as AppLanguage;
  });

  const [activeTab, setActiveTab] = useState<NavTab>("home");
  const [showDictionaryModal, setShowDictionaryModal] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showDataFlowModal, setShowDataFlowModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isAppInstalled, setIsAppInstalled] = useState(false);
  const [isFirestoreSynced, setIsFirestoreSynced] = useState(false);
  const [persistenceNotice, setPersistenceNotice] = useState<string | null>(null);
  const clearPersistenceNotice = () => setPersistenceNotice(null);
  const initialLoadRef = useRef(false);

  const [architecturePlans, setArchitecturePlans] = useState<ArchitecturePlan[]>(() => {
    const saved = safeLocalStorageGet("qaxale_arch_plans");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error(e);
      }
    }
    return [
      {
        id: "plan-sample-1",
        featureName: "Afaan Oromoo Agricultural Market Price Advisor",
        userProvides: "Crop name (e.g. 'Bishingaa/Boqqolloo'), location ('Ambo/Jimma')",
        whereItEnters: "Mobile React Input form in QAXALE App",
        whereItTravels: "Frontend -> HTTP POST /api/chat -> Cloudflare Worker Control Center -> Gemini 3.7",
        whatTransformsIt: "Worker attaches secret API key, sanitizes input, Gemini reasons over local yield data",
        whereItIsStored: "Local state for instant cache, cloud database for history",
        whatComesBack: "JSON with market price estimate, buyer contacts, storage tips",
        whatUserSees: "High-contrast breakdown card with actionable selling steps",
        createdAt: Date.now() - 172800000,
      },
    ];
  });

  useEffect(() => {
    safeLocalStorageSet("qaxale_arch_plans", JSON.stringify(architecturePlans));
  }, [architecturePlans]);

  const addArchitecturePlan = (planData: Omit<ArchitecturePlan, "id" | "createdAt">) => {
    const newPlan: ArchitecturePlan = {
      ...planData,
      id: `arch-${Date.now()}`,
      createdAt: Date.now(),
    };
    setArchitecturePlans((prev) => [newPlan, ...prev]);
    triggerConfetti();
  };

  const deleteArchitecturePlan = (id: string) => {
    setArchitecturePlans((prev) => prev.filter((p) => p.id !== id));
  };

  useEffect(() => {
    // Check if running in standalone PWA mode
    if (
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true
    ) {
      setIsAppInstalled(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      setIsAppInstalled(true);
      setDeferredPrompt(null);
      setShowInstallModal(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === "accepted") {
          setIsAppInstalled(true);
          setShowInstallModal(false);
        }
        setDeferredPrompt(null);
      } catch (err) {
        console.error("Install prompt error:", err);
      }
    } else {
      setShowInstallModal(true);
    }
  };

  // Multi-User Authentication state
  const [currentUser, setCurrentUser] = useState<AuthUserProfile | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>(() => {
    const saved = safeLocalStorageGet("qaxale_conversations");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Migrate legacy shared "conv-welcome" ID cleanly so logged-in users don't collide on Firestore rules
          return parsed.map((c: Conversation) =>
            c?.id === "conv-welcome" ? { ...c, id: makeWelcomeConversationId(null) } : c
          );
        }
      } catch (e) {
        console.error(e);
      }
    }
    return [INITIAL_CONVERSATION];
  });

  const [activeConversationId, setActiveConversationIdState] = useState<string | null>(
    () => conversations[0]?.id || INITIAL_CONVERSATION.id
  );
  const activeConversationIdRef = useRef<string | null>(activeConversationId);
  const setActiveConversationId = (id: string | null) => {
    activeConversationIdRef.current = id;
    setActiveConversationIdState(id);
  };

  const [translationHistory, setTranslationHistory] = useState<TranslationHistoryItem[]>(() => {
    const saved = safeLocalStorageGet("qaxale_translations");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error(e);
      }
    }
    return [
      {
        id: "tr-sample-1",
        sourceText: "Artificial intelligence is changing the future of African youth.",
        translatedText: "Hubannoon nam-tolchee (AI) fuuldura dargaggoota Afrikaa jijjiiraa jira.",
        sourceLang: "en",
        targetLang: "om",
        timestamp: Date.now() - 86400000,
        culturalOrGrammarNotes: "Jechi 'Hubannoo nam-tolchee' jecha AI bakka bu'u kan Afaan Oromoo uumamaati.",
      },
    ];
  });

  const [progress, setProgress] = useState<UserProgress>(() => {
    const saved = safeLocalStorageGet("qaxale_progress");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error(e);
      }
    }
    return DEFAULT_PROGRESS;
  });

  const [userMemory, setUserMemory] = useState<UserMemoryProfile>(() => {
    const saved = safeLocalStorageGet("qaxale_user_memory");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          return {
            ...DEFAULT_USER_MEMORY,
            ...parsed,
          };
        }
      } catch (e) {
        console.error(e);
      }
    }
    return DEFAULT_USER_MEMORY;
  });

  useEffect(() => {
    safeLocalStorageSet("qaxale_user_memory", JSON.stringify(userMemory));
  }, [userMemory]);

  // Advanced 3-Layer Memory States
  const [semanticMemories, setSemanticMemories] = useState<SemanticMemoryItem[]>(() => {
    const saved = safeLocalStorageGet("qaxale_semantic_memories");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {
        console.error(e);
      }
    }
    return DEFAULT_SEMANTIC_MEMORIES;
  });

  const [episodicMemories, setEpisodicMemories] = useState<EpisodicMemory[]>(() => {
    const saved = safeLocalStorageGet("qaxale_episodic_memories");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.error(e);
      }
    }
    return [];
  });

  const [isMemoryExtracting, setIsMemoryExtracting] = useState(false);

  useEffect(() => {
    safeLocalStorageSet("qaxale_semantic_memories", JSON.stringify(semanticMemories));
  }, [semanticMemories]);

  useEffect(() => {
    safeLocalStorageSet("qaxale_episodic_memories", JSON.stringify(episodicMemories));
  }, [episodicMemories]);

  const [autonomousMissions, setAutonomousMissions] = useState<AutonomousMission[]>(() => {
    const saved = safeLocalStorageGet("qaxale_autonomous_missions");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {
        console.error(e);
      }
    }
    return [INITIAL_AUTONOMOUS_MISSION];
  });

  const [activeMission, setActiveMission] = useState<AutonomousMission | null>(
    () => autonomousMissions[0] || INITIAL_AUTONOMOUS_MISSION
  );
  const [isAgentRunning, setIsAgentRunning] = useState(false);
  const [agentStatusText, setAgentStatusText] = useState("");
  const [readinessReport, setReadinessReport] = useState<ReadinessReport | null>(null);

  const refreshOperationalReadiness = async () => {
    try {
      const payload = await fetchOperationalReadiness();
      if (payload?.readiness) {
        setReadinessReport(payload.readiness);
      }
    } catch (err) {
      console.warn("[QAXALE] Readiness refresh failed safely:", err);
    }
  };

  useEffect(() => {
    void refreshOperationalReadiness();
  }, []);

  // Privacy-conscious engagement profile & evidence-based situational alerts
  const [engagementProfile, setEngagementProfile] = useState<EngagementProfile>(() =>
    loadEngagementProfile("local-guest", language)
  );
  const [situationalAlerts, setSituationalAlerts] = useState<SituationalAlert[]>([]);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);

  useEffect(() => {
    safeLocalStorageSet("qaxale_autonomous_missions", JSON.stringify(autonomousMissions));
  }, [autonomousMissions]);

  // Load data for a specific user ID to guarantee strict multi-user isolation
  const hydrateForUser = async (userId: string) => {
    try {
      const results = await Promise.allSettled([
        loadUserProgressFromFirestore(userId),
        loadConversationsFromFirestore(userId),
        loadAutonomousMissionsFromFirestore(userId),
        loadSemanticMemoriesFromFirestore(userId),
        loadEpisodicMemoriesFromFirestore(userId),
      ]);

      const cloudProgress = results[0].status === "fulfilled" ? results[0].value : null;
      const cloudConvs = results[1].status === "fulfilled" ? results[1].value : null;
      const cloudMissions = results[2].status === "fulfilled" ? results[2].value : null;
      const cloudMemories = results[3].status === "fulfilled" ? results[3].value : null;
      const cloudEpisodes = results[4].status === "fulfilled" ? results[4].value : null;

      if (cloudProgress) {
        if (cloudProgress.progress) {
          setProgress(cloudProgress.progress);
        } else {
          setProgress(DEFAULT_PROGRESS);
        }

        if (cloudProgress.userMemory) {
          setUserMemory(cloudProgress.userMemory);
        } else {
          setUserMemory(DEFAULT_USER_MEMORY);
        }
      } else {
        setProgress(DEFAULT_PROGRESS);
        setUserMemory(DEFAULT_USER_MEMORY);
      }

      if (cloudConvs && cloudConvs.length > 0) {
        setConversations(cloudConvs);
        setActiveConversationId(cloudConvs[0]?.id || null);
      } else {
        const userWelcome = createWelcomeConversation(userId, language);
        setConversations([userWelcome]);
        setActiveConversationId(userWelcome.id);
      }

      if (cloudMissions && cloudMissions.length > 0) {
        setAutonomousMissions(cloudMissions);
        setActiveMission(cloudMissions[0]);
      } else {
        setAutonomousMissions([INITIAL_AUTONOMOUS_MISSION]);
        setActiveMission(INITIAL_AUTONOMOUS_MISSION);
      }

      if (cloudMemories && cloudMemories.length > 0) {
        setSemanticMemories(cloudMemories);
      } else {
        setSemanticMemories(DEFAULT_SEMANTIC_MEMORIES);
      }

      if (cloudEpisodes && cloudEpisodes.length > 0) {
        setEpisodicMemories(cloudEpisodes);
      } else {
        setEpisodicMemories([]);
      }

      setEngagementProfile(loadEngagementProfile(userId, language));
      setSituationalAlerts([]);
      setDismissedAlertIds([]);
      setIsFirestoreSynced(true);
    } catch (err) {
      console.warn("[QAXALE] Hydration from Firestore deferred:", err);
    }
  };

  // Auth State Listener & Multi-User Session Manager with stuck-loading protection
  useEffect(() => {
    let isMounted = true;

    // Safety timeout: Ensure isAuthLoading always resets within 4 seconds even if network/SDK stalls
    const authTimeout = setTimeout(() => {
      if (isMounted) {
        setIsAuthLoading(false);
      }
    }, 4000);

    const unsubscribe = subscribeToAuthState(
      async (fbUser: FirebaseUser | null) => {
        if (!isMounted) return;
        setIsAuthLoading(true);

        try {
          if (fbUser) {
            const profile: AuthUserProfile = {
              uid: fbUser.uid,
              email: fbUser.email,
              displayName: fbUser.displayName,
              photoURL: fbUser.photoURL,
              isAnonymous: fbUser.isAnonymous,
              providerId: fbUser.providerData?.[0]?.providerId || (fbUser.isAnonymous ? "anonymous" : "password"),
            };
            setCurrentUser(profile);
            await hydrateForUser(fbUser.uid);
          } else {
            if (isMounted) {
              setCurrentUser(null);
              setIsFirestoreSynced(false);
            }
          }
        } catch (authErr) {
          console.warn("[QAXALE Auth] Session hydration error:", authErr);
        } finally {
          clearTimeout(authTimeout);
          if (isMounted) {
            setIsAuthLoading(false);
          }
        }
      },
      (error) => {
        console.warn("[QAXALE Auth] Auth subscription failed:", error);
        clearTimeout(authTimeout);
        if (isMounted) {
          setCurrentUser(null);
          setIsFirestoreSynced(false);
          setIsAuthLoading(false);
        }
      }
    );

    return () => {
      isMounted = false;
      clearTimeout(authTimeout);
      unsubscribe();
    };
  }, []);

  const logout = async () => {
    try {
      const prevUid = currentUser?.uid;
      await logoutUser();
      if (prevUid) {
        contextCache.invalidateUser(prevUid);
      }
      const guestWelcome = createWelcomeConversation(null, language);
      setConversations([guestWelcome]);
      setActiveConversationId(guestWelcome.id);
      setProgress(DEFAULT_PROGRESS);
      setUserMemory(DEFAULT_USER_MEMORY);
      setSemanticMemories(DEFAULT_SEMANTIC_MEMORIES);
      setEpisodicMemories([]);
      setAutonomousMissions([INITIAL_AUTONOMOUS_MISSION]);
      setActiveMission(INITIAL_AUTONOMOUS_MISSION);
      setEngagementProfile(loadEngagementProfile("local-guest", language));
      setSituationalAlerts([]);
      setDismissedAlertIds([]);
      setPersistenceNotice(null);
    } catch (err) {
      console.error("Logout error:", err);
      reportOperationalClientError({
        category: "app",
        endpoint: "auth:logout",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  // Save to localStorage safely (never crash app if quota is exceeded)
  useEffect(() => {
    safeLocalStorageSet("qaxale_lang", language);
  }, [language]);

  useEffect(() => {
    const res = safeLocalStorageSet("qaxale_conversations", JSON.stringify(conversations));
    if (!res.ok && res.quotaExceeded) {
      const compacted = compactConversationsForLocalStorage(conversations);
      const retryRes = safeLocalStorageSet("qaxale_conversations", JSON.stringify(compacted));
      if (!retryRes.ok) {
        setPersistenceNotice(
          language === "om"
            ? "Kuusaan bilbilaa guuteera; seenaa haaraa qusachuuf suuraalee gurguddoo hin kuufamne."
            : "Local browser storage quota reached; heavy attachments were compacted to preserve chat history."
        );
      }
    }
  }, [conversations, language]);

  useEffect(() => {
    safeLocalStorageSet("qaxale_translations", JSON.stringify(translationHistory));
  }, [translationHistory]);

  useEffect(() => {
    safeLocalStorageSet("qaxale_progress", JSON.stringify(progress));
    // Background sync to Firestore with user memory profile if authenticated
    if (currentUser?.uid) {
      syncUserProgressToFirestore(progress, language, userMemory, currentUser.uid).catch(() => {});
    }
  }, [progress, language, userMemory, currentUser?.uid]);

  const setLanguage = (lang: AppLanguage) => {
    setLanguageState(lang);
  };

  const triggerConfetti = () => {
    try {
      confetti({
        particleCount: 75,
        spread: 60,
        origin: { y: 0.7 },
        colors: ["#E5A93B", "#10B981", "#6366F1", "#EC4899"],
      });
    } catch (e) {
      console.log("Confetti trigger:", e);
    }
  };

  const createConversation = (title?: string): string => {
    const newId = `conv-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const newTitle =
      title ||
      (language === "om" ? `Waliin-haasaa Haaraa` : `New Conversation`);
    const newConv: Conversation = {
      id: newId,
      title: newTitle,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      language,
      messages: [],
    };
    activeConversationIdRef.current = newId;
    setActiveConversationIdState(newId);
    setConversations((prev) => [newConv, ...prev]);
    saveConversationToFirestore(newConv).catch(() => {});
    return newId;
  };

  const addMessageToActiveConversation = (
    messageData: Omit<ChatMessage, "id" | "timestamp">,
    targetConversationId?: string
  ): string => {
    const msgId = `msg-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const msg: ChatMessage = {
      ...messageData,
      id: msgId,
      timestamp: Date.now(),
    };

    const resolvedTargetId = targetConversationId || activeConversationIdRef.current;

    setConversations((prev) => {
      const existingTarget = resolvedTargetId ? prev.find((c) => c.id === resolvedTargetId) : undefined;
      if (!existingTarget) {
        const newId = resolvedTargetId || `conv-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        const newConv: Conversation = {
          id: newId,
          title: messageData.content.slice(0, 30) || "Waliin-haasaa",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          language,
          messages: [msg],
        };
        activeConversationIdRef.current = newId;
        setActiveConversationIdState(newId);
        if (msg.content.trim()) {
          saveConversationToFirestore(newConv).catch(() => {});
        }
        return [newConv, ...prev];
      }

      const updated = prev.map((conv) => {
        if (conv.id === existingTarget.id) {
          const updatedMessages = [...conv.messages, msg];
          let updatedTitle = conv.title;
          if (conv.messages.length === 0 && messageData.role === "user") {
            updatedTitle = messageData.content.slice(0, 35) || conv.title;
          }
          const updatedConv: Conversation = {
            ...conv,
            title: updatedTitle,
            messages: updatedMessages,
            updatedAt: Date.now(),
          };
          // Avoid premature Firestore write for empty streaming placeholder messages
          if (msg.content.trim()) {
            saveConversationToFirestore(updatedConv).catch(() => {});
          }
          return updatedConv;
        }
        return conv;
      });

      return updated;
    });

    return msgId;
  };

  const updateMessageInActiveConversation = (
    messageId: string,
    updates: Partial<ChatMessage>,
    persistToCloud: boolean = true,
    targetConversationId?: string
  ) => {
    setConversations((prev) => {
      // Match explicit targetConversationId first, or find the exact conversation owning messageId
      // so switching tabs mid-stream never overwrites the wrong conversation.
      const resolvedConv =
        (targetConversationId && prev.find((c) => c.id === targetConversationId)) ||
        prev.find((c) => c.messages.some((m) => m.id === messageId)) ||
        prev.find((c) => c.id === activeConversationIdRef.current);

      if (!resolvedConv) return prev;

      const updated = prev.map((conv) => {
        if (conv.id === resolvedConv.id) {
          const updatedMessages = conv.messages.map((m) => {
            if (m.id === messageId) {
              return { ...m, ...updates };
            }
            return m;
          });
          const updatedConv: Conversation = {
            ...conv,
            messages: updatedMessages,
            updatedAt: Date.now(),
          };
          if (persistToCloud) {
            saveConversationToFirestore(updatedConv).catch(() => {});
          }
          return updatedConv;
        }
        return conv;
      });

      return updated;
    });
  };

  const deleteConversation = (id: string) => {
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== id);
      if (activeConversationIdRef.current === id) {
        const nextId = filtered[0]?.id || null;
        activeConversationIdRef.current = nextId;
        setActiveConversationIdState(nextId);
      }
      return filtered;
    });
    deleteConversationFromFirestore(id).catch(() => {});
  };

  const updateUserMemory = (updates: Partial<UserMemoryProfile>) => {
    contextCache.invalidateUser(currentUser?.uid || "local-guest");
    setUserMemory((prev) => {
      const updated = {
        ...prev,
        ...updates,
        updatedAt: Date.now(),
      };
      if (currentUser?.uid) {
        syncUserProgressToFirestore(progress, language, updated, currentUser.uid).catch(() => {});
      }
      return updated;
    });
  };

  const addRememberedFact = (fact: string) => {
    if (!fact.trim()) return;
    contextCache.invalidateUser(currentUser?.uid || "local-guest");
    setUserMemory((prev) => {
      const trimmed = fact.trim();
      if (prev.rememberedFacts.includes(trimmed)) return prev;
      const updated = {
        ...prev,
        rememberedFacts: [trimmed, ...prev.rememberedFacts],
        updatedAt: Date.now(),
      };
      if (currentUser?.uid) {
        syncUserProgressToFirestore(progress, language, updated, currentUser.uid).catch(() => {});
      }
      return updated;
    });
  };

  const removeRememberedFact = (index: number) => {
    contextCache.invalidateUser(currentUser?.uid || "local-guest");
    setUserMemory((prev) => {
      const updated = {
        ...prev,
        rememberedFacts: prev.rememberedFacts.filter((_, i) => i !== index),
        updatedAt: Date.now(),
      };
      if (currentUser?.uid) {
        syncUserProgressToFirestore(progress, language, updated, currentUser.uid).catch(() => {});
      }
      return updated;
    });
  };

  const clearRememberedFacts = () => {
    contextCache.invalidateUser(currentUser?.uid || "local-guest");
    setUserMemory((prev) => {
      const updated = {
        ...prev,
        rememberedFacts: [],
        updatedAt: Date.now(),
      };
      if (currentUser?.uid) {
        syncUserProgressToFirestore(progress, language, updated, currentUser.uid).catch(() => {});
      }
      return updated;
    });
  };

  const updateConversationSummary = (convId: string, summary: string, keyTakeaways?: string[]) => {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id === convId) {
          const updated = { ...c, summary, keyTakeaways, updatedAt: Date.now() };
          saveConversationToFirestore(updated).catch(() => {});
          return updated;
        }
        return c;
      })
    );
  };

  const summarizeActiveConversation = async (): Promise<string | null> => {
    const conv = conversations.find((c) => c.id === activeConversationId);
    if (!conv || conv.messages.length < 2) return null;

    const formattedMessages = conv.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    try {
      const result = await summarizeConversation(formattedMessages, language);
      if (result.summary) {
        updateConversationSummary(conv.id, result.summary, result.keyTakeaways);
        return result.summary;
      }
    } catch (err) {
      console.warn("Failed to summarize active conversation:", err);
    }
    return null;
  };

  const addSemanticMemory = async (
    item: Omit<SemanticMemoryItem, "id" | "userId" | "createdAt" | "updatedAt">
  ) => {
    const uid = currentUser?.uid || "local-user";
    contextCache.invalidateUser(uid);
    const now = Date.now();
    const newMemory: SemanticMemoryItem = {
      ...item,
      id: `mem-${now}-${Math.random().toString(36).substring(2, 7)}`,
      userId: uid,
      createdAt: now,
      updatedAt: now,
    };

    setSemanticMemories((prev) => [newMemory, ...prev]);
    if (currentUser?.uid) {
      try {
        await saveSemanticMemoryToFirestore(newMemory, currentUser.uid);
      } catch (err) {
        reportOperationalClientError({
          category: "db",
          endpoint: "memory:add",
          message: err instanceof Error ? err.message : String(err),
        });
        setPersistenceNotice(
          language === "om"
            ? "Yaadannoon kun bilbila irratti kuufameera; garuu duumessa (cloud) waliin wal-simuu hin dandeenye."
            : "Memory saved locally, but cloud sync encountered an error."
        );
      }
    }
  };

  const updateSemanticMemory = async (id: string, updates: Partial<SemanticMemoryItem>) => {
    contextCache.invalidateUser(currentUser?.uid || "local-guest");
    let updatedItem: SemanticMemoryItem | null = null;
    setSemanticMemories((prev) =>
      prev.map((m) => {
        if (m.id === id) {
          updatedItem = { ...m, ...updates, updatedAt: Date.now() };
          return updatedItem;
        }
        return m;
      })
    );
    if (currentUser?.uid && updatedItem) {
      try {
        await saveSemanticMemoryToFirestore(updatedItem, currentUser.uid);
      } catch (err) {
        reportOperationalClientError({
          category: "db",
          endpoint: "memory:update",
          message: err instanceof Error ? err.message : String(err),
        });
        setPersistenceNotice(
          language === "om"
            ? "Jijjiirama yaadannoo gara duumessaatti erguun hin milkoofne."
            : "Updated locally, but syncing the memory change to the cloud failed."
        );
      }
    }
  };

  const deleteSemanticMemory = async (id: string) => {
    contextCache.invalidateUser(currentUser?.uid || "local-guest");
    const prevSnapshot = semanticMemories;
    setSemanticMemories((prev) => prev.filter((m) => m.id !== id));
    if (currentUser?.uid) {
      try {
        await deleteSemanticMemoryFromFirestore(id, currentUser.uid);
      } catch (err) {
        setSemanticMemories(prevSnapshot);
        reportOperationalClientError({
          category: "db",
          endpoint: "memory:delete",
          message: err instanceof Error ? err.message : String(err),
        });
        setPersistenceNotice(
          language === "om"
            ? "Yaadannoo kana haquun hin danda'amne; irra deebi'ii yaali."
            : "Could not delete memory from cloud; local item was restored."
        );
      }
    }
  };

  const clearAllMemories = async () => {
    contextCache.invalidateUser(currentUser?.uid || "local-guest");
    const prevSemantic = semanticMemories;
    const prevEpisodic = episodicMemories;
    if (currentUser?.uid) {
      try {
        await clearAllMemoriesFromFirestore(currentUser.uid);
      } catch (err) {
        setSemanticMemories(prevSemantic);
        setEpisodicMemories(prevEpisodic);
        reportOperationalClientError({
          category: "db",
          endpoint: "memory:clear",
          message: err instanceof Error ? err.message : String(err),
        });
        setPersistenceNotice(
          language === "om"
            ? "Yaadannoowwan duumessa irraa haquun hin danda'amne."
            : "Failed to clear cloud memories; your existing memories were preserved."
        );
        return;
      }
    }
    setSemanticMemories([]);
    setEpisodicMemories([]);
    clearRememberedFacts();
  };

  const extractMemoriesFromCurrentConversation = async (): Promise<number> => {
    const conv = conversations.find((c) => c.id === activeConversationId);
    if (!conv || conv.messages.length < 2) return 0;

    setIsMemoryExtracting(true);
    try {
      const result = await extractMemoriesFromServer(
        conv.messages,
        semanticMemories,
        language
      );

      if (result.extractedItems.length > 0) {
        if (result.supersededIds.length > 0) {
          setSemanticMemories((prev) =>
            prev.map((m) =>
              result.supersededIds.includes(m.id) ? { ...m, isActive: false, updatedAt: Date.now() } : m
            )
          );
        }

        setSemanticMemories((prev) => [...result.extractedItems, ...prev]);

        if (currentUser?.uid) {
          for (const item of result.extractedItems) {
            saveSemanticMemoryToFirestore(item, currentUser.uid).catch(() => {});
          }
        }
        return result.extractedItems.length;
      }
      return 0;
    } catch (err) {
      console.warn("Extraction failed:", err);
      return 0;
    } finally {
      setIsMemoryExtracting(false);
    }
  };

  const dismissAlert = (alertId: string) => {
    setDismissedAlertIds((prev) => [...prev, alertId]);
    setSituationalAlerts((prev) => prev.filter((a) => a.id !== alertId));
  };

  const refreshSituationalAlerts = (params?: {
    assessment?: SituationalAssessment | null;
    usedFallback?: boolean;
  }) => {
    const activeConv = conversations.find((c) => c.id === activeConversationId);
    const nextAlerts = evaluateSituationalAlerts({
      alertsEnabled: userMemory.alertsEnabled !== false,
      assessment: params?.assessment,
      messages: activeConv?.messages || [],
      activeMission,
      recentTelemetry: getTelemetryHistory(),
      lastResponseUsedFallback: params?.usedFallback,
    }).filter((a) => !dismissedAlertIds.includes(a.id));

    setSituationalAlerts(nextAlerts);
  };

  const recordUserInteraction = (params: {
    topic?: string;
    featureTab?: NavTab;
    isCorrection?: boolean;
    brevity?: ResponseBrevity;
    unfinishedObjective?: string;
  }) => {
    const uid = currentUser?.uid || "local-guest";
    const updated = recordInteractionSignal({
      userId: uid,
      language,
      brevity: params.brevity,
      topic: params.topic,
      featureTab: params.featureTab,
      isCorrection: params.isCorrection,
      unfinishedObjective: params.unfinishedObjective,
      userMemory,
    });
    setEngagementProfile(updated);
  };

  const clearEngagementData = () => {
    const uid = currentUser?.uid || "local-guest";
    const clean = clearEngagementProfile(uid, language);
    setEngagementProfile(clean);
  };

  const toggleEngagementTracking = (enabled: boolean) => {
    const uid = currentUser?.uid || "local-guest";
    updateUserMemory({ engagementTrackingEnabled: enabled });
    setEngagementProfile((prev) => {
      const next: EngagementProfile = {
        ...prev,
        trackingEnabled: enabled,
        updatedAt: Date.now(),
      };
      saveEngagementProfile(next, uid);
      return next;
    });
  };

  const toggleAlerts = (enabled: boolean) => {
    updateUserMemory({ alertsEnabled: enabled });
    if (!enabled) {
      setSituationalAlerts([]);
    }
  };

  const generateCurrentEpisodeBrief = async (): Promise<EpisodicMemory | null> => {
    const conv = conversations.find((c) => c.id === activeConversationId);
    if (!conv || conv.messages.length < 2) return null;

    try {
      const ep = await generateEpisodeBriefFromServer(
        conv.id,
        conv.title,
        conv.messages,
        language
      );
      if (ep) {
        setEpisodicMemories((prev) => [ep, ...prev.filter((e) => e.conversationId !== conv.id)]);
        updateConversationSummary(conv.id, ep.summary, ep.keyTakeaways);
        if (currentUser?.uid) {
          saveEpisodicMemoryToFirestore(ep, currentUser.uid).catch(() => {});
        }
        return ep;
      }
    } catch (err) {
      console.warn("Episode generation failed:", err);
    }
    return null;
  };

  const addTranslationToHistory = (item: Omit<TranslationHistoryItem, "id" | "timestamp">) => {
    const newItem: TranslationHistoryItem = {
      ...item,
      id: `tr-${Date.now()}`,
      timestamp: Date.now(),
    };
    setTranslationHistory((prev) => [newItem, ...prev.slice(0, 29)]);
  };

  const clearTranslationHistory = () => {
    setTranslationHistory([]);
  };

  const completeLesson = (lessonId: string, xp = 50) => {
    if (!progress.completedLessonIds.includes(lessonId)) {
      setProgress((prev) => ({
        ...prev,
        completedLessonIds: [...prev.completedLessonIds, lessonId],
        totalXP: prev.totalXP + xp,
        solvedQuizzesCount: prev.solvedQuizzesCount + 1,
      }));
      triggerConfetti();
    }
  };

  const completeChallenge = (challengeId: string, xp = 80) => {
    if (!progress.completedChallengeIds.includes(challengeId)) {
      setProgress((prev) => ({
        ...prev,
        completedChallengeIds: [...prev.completedChallengeIds, challengeId],
        totalXP: prev.totalXP + xp,
      }));
      triggerConfetti();
    }
  };

  const toggleBookmark = (termId: string) => {
    setProgress((prev) => {
      const exists = prev.bookmarkedTerms.includes(termId);
      return {
        ...prev,
        bookmarkedTerms: exists
          ? prev.bookmarkedTerms.filter((id) => id !== termId)
          : [...prev.bookmarkedTerms, termId],
      };
    });
  };

  const abortControllerRef = useRef<AbortController | null>(null);

  const abortAutonomousMission = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsAgentRunning(false);
    setAgentStatusText(
      language === "om"
        ? "Ajentiin otoonoomasii dhaabameera (Disarmed)."
        : "Autonomous mission disarmed & halted."
    );
    const uid = currentUser?.uid || "local-guest";
    setActiveMission((prev) => {
      if (!prev) return prev;
      const interruptedCompletion = buildTaskCompletionReport({
        taskId: prev.id,
        durableState: "interrupted",
        steps: prev.steps,
      });
      const checkpoint = {
        taskId: prev.id,
        idempotencyKey:
          prev.idempotencyKey || taskContinuityManager.computeIdempotencyKey(uid, prev.goal, prev.domain),
        durableState: "interrupted" as const,
        lastCompletedStepIndex: prev.steps.length > 0 ? prev.steps[prev.steps.length - 1].stepIndex : 0,
        completedStepIds: prev.steps.filter((s) => s.status === "success").map((s) => s.id),
        accumulatedSteps: prev.steps,
        contextSnapshot: prev.goal,
        errorHistory: prev.checkpoint?.errorHistory || [],
        updatedAt: Date.now(),
      };
      taskContinuityManager.saveCheckpoint(uid, checkpoint);
      const updated: AutonomousMission = {
        ...prev,
        status: "paused",
        durableState: "interrupted",
        checkpoint,
        completionReport: interruptedCompletion,
      };
      setAutonomousMissions((list) => [updated, ...list.filter((m) => m.id !== updated.id)]);
      return updated;
    });
  };

  const executeAutonomousMission = async (params: {
    objective: string;
    domain?: AutonomousDomain;
    autonomyMode?: "full" | "human-in-the-loop";
    userApprovedConsequential?: boolean;
    forceNew?: boolean;
    resumeMissionId?: string;
  }): Promise<AutonomousMission | null> => {
    const {
      objective,
      domain = "knowledge",
      autonomyMode = "full",
      userApprovedConsequential = false,
      forceNew = false,
      resumeMissionId,
    } = params;

    const uid = currentUser?.uid || "local-guest";
    const idempotencyKey = taskContinuityManager.computeIdempotencyKey(uid, objective, domain);

    if (!forceNew && !userApprovedConsequential && !resumeMissionId) {
      const dup = taskContinuityManager.findDuplicateByIdempotency(uid, idempotencyKey, 15000);
      if (dup && dup.status === "running") {
        setAgentStatusText(
          language === "om"
            ? "Hojiin walfakkaataan amma hojiirra jira."
            : "An identical mission is already executing."
        );
        return activeMission;
      }
    }

    setIsAgentRunning(true);
    setAgentStatusText(language === "om" ? "Qophii & kaayyoo xiinxalaa jira..." : "Running preparation gate & decomposing objective...");

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const missionId =
      resumeMissionId ||
      `mission_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const availableCapabilities = readinessReport
      ? readinessReport.components.filter((c) => c.healthy || c.state === "LIMITED").map((c) => c.id)
      : ["backend", "ai_provider", "tool_registry"];

    const prepReport = prepareMission({
      taskId: missionId,
      objective,
      domain,
      autonomyMode,
      systemState: readinessReport?.overallState || "READY",
      availableCapabilities,
      hasContext: Boolean(userMemory?.rememberedFacts?.length),
      userApprovedConsequential,
    });

    if (!prepReport.canProceed) {
      const durableState: "waiting_for_approval" | "waiting_for_input" =
        prepReport.requiresApproval && !userApprovedConsequential
          ? "waiting_for_approval"
          : "waiting_for_input";
      const prepStep: AutonomousStepLog = {
        id: `step-prep-${Date.now()}`,
        stepIndex: 1,
        title: {
          om: "Qophii & Mirkaneessa Dursa-Raawwii",
          en: "Pre-Execution Preparation & Readiness Gate",
        },
        tool: "system_architect",
        status: durableState === "waiting_for_approval" ? "awaiting_approval" : "warning",
        durationMs: 1,
        thoughtReasoning: prepReport.missingDependencies.join(" "),
        inputParameters: { category: prepReport.category, domain },
        outputSummary: prepReport.safestAlternative || prepReport.missingDependencies[0] || "Preparation paused.",
        timestamp: Date.now(),
      };
      const gatedReport = buildTaskCompletionReport({
        taskId: missionId,
        durableState,
        steps: [prepStep],
        failureReason: prepReport.missingDependencies.join("; "),
      });
      const checkpoint = {
        taskId: missionId,
        idempotencyKey,
        durableState,
        lastCompletedStepIndex: 0,
        completedStepIds: [],
        accumulatedSteps: [prepStep],
        contextSnapshot: objective,
        errorHistory: [],
        updatedAt: Date.now(),
      };
      taskContinuityManager.saveCheckpoint(uid, checkpoint);
      const gatedMission: AutonomousMission = {
        id: missionId,
        userId: uid,
        title: objective.slice(0, 45),
        goal: objective,
        domain,
        taskCategory: prepReport.category,
        autonomyMode,
        status: durableState === "waiting_for_approval" ? "awaiting_approval" : "paused",
        durableState,
        idempotencyKey,
        executionPhase: durableState === "waiting_for_approval" ? "AWAITING_APPROVAL" : "WAITING_FOR_USER",
        confidenceScore: 30,
        steps: [prepStep],
        preparationReport: prepReport,
        checkpoint,
        completionReport: gatedReport,
        pendingApprovalStep: durableState === "waiting_for_approval" ? prepStep : undefined,
        createdAt: Date.now(),
      };
      setActiveMission(gatedMission);
      setAutonomousMissions((prev) => [gatedMission, ...prev.filter((m) => m.id !== gatedMission.id)]);
      if (currentUser?.uid) {
        saveAutonomousMissionToFirestore(gatedMission, currentUser.uid).catch(() => {});
      }
      setIsAgentRunning(false);
      setAgentStatusText("");
      abortControllerRef.current = null;
      return gatedMission;
    }

    const newMission: AutonomousMission = {
      id: missionId,
      userId: uid,
      title: objective.slice(0, 45),
      goal: objective,
      domain,
      taskCategory: prepReport.category,
      autonomyMode,
      status: "perceiving",
      durableState: "running",
      idempotencyKey,
      preparationReport: prepReport,
      confidenceScore: 10,
      steps: [
        {
          id: `step-${Date.now()}-1`,
          stepIndex: 1,
          title: {
            om: "Hubannoo & Qoodiinsa Kaayyoo",
            en: "Goal Perception & Task Decomposition",
          },
          tool: "system_architect",
          status: "running",
          durationMs: 0,
          thoughtReasoning: "Initializing cognitive perception loop...",
          inputParameters: { objective, domain, category: prepReport.category },
          outputSummary: "Decomposing goal into operational pipeline...",
          timestamp: Date.now(),
        },
      ],
      createdAt: Date.now(),
    };

    taskContinuityManager.registerIdempotency(uid, idempotencyKey, missionId, "running");
    setActiveMission(newMission);
    setAutonomousMissions((prev) => [newMission, ...prev.filter((m) => m.id !== missionId)]);

    try {
      setAgentStatusText(
        language === "om"
          ? "Ragaa qabatamaa & xiinxala otoonoomasii hojjetaa jira..."
          : "Executing real-time streaming agent pipeline..."
      );

      let completedMission: AutonomousMission | null = null;

      try {
        const memorySnippet = userMemory?.rememberedFacts?.length
          ? `User context directives: ${userMemory.rememberedFacts.slice(0, 3).join("; ")}`
          : undefined;

        const authHeaders = await getAuthHeaders();
        const streamResponse = await fetch("/api/autonomous/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          signal: controller.signal,
          body: JSON.stringify({
            missionId,
            objective,
            domain,
            autonomyMode,
            targetLanguage: language,
            userId: uid,
            contextDirective: memorySnippet,
            userApprovedConsequential,
            forceNew: forceNew || Boolean(resumeMissionId),
          }),
        });

        if (streamResponse.ok && streamResponse.body) {
          const reader = streamResponse.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const eventChunks = buffer.split("\n\n");
            buffer = eventChunks.pop() || "";

            for (const chunk of eventChunks) {
              const lines = chunk.split("\n");
              let eventType = "message";
              let dataStr = "";

              for (const line of lines) {
                if (line.startsWith("event: ")) {
                  eventType = line.slice(7).trim();
                } else if (line.startsWith("data: ")) {
                  dataStr = line.slice(6).trim();
                }
              }

              if (dataStr) {
                try {
                  const payload = JSON.parse(dataStr);

                  if (eventType === "step" && payload.step) {
                    const stepItem = payload.step;
                    setActiveMission((prev) => {
                      if (!prev) return prev;
                      const existingIndex = prev.steps.findIndex(
                        (s) => s.stepIndex === stepItem.stepIndex
                      );
                      const updatedSteps = [...prev.steps];
                      if (existingIndex >= 0) {
                        updatedSteps[existingIndex] = stepItem;
                      } else {
                        updatedSteps.push(stepItem);
                      }
                      updatedSteps.sort((a, b) => a.stepIndex - b.stepIndex);
                      taskContinuityManager.saveCheckpoint(uid, {
                        taskId: prev.id,
                        idempotencyKey,
                        durableState: "running",
                        lastCompletedStepIndex: stepItem.stepIndex,
                        completedStepIds: updatedSteps.map((s) => s.id),
                        accumulatedSteps: updatedSteps,
                        contextSnapshot: prev.goal,
                        errorHistory: [],
                        updatedAt: Date.now(),
                      });
                      return {
                        ...prev,
                        steps: updatedSteps,
                        executionPhase: "EXECUTING_TOOL",
                        budget: {
                          maxToolCalls: 6,
                          maxDurationMs: 45000,
                          maxReplans: 2,
                          maxRetriesPerTool: 2,
                          toolCallsExecuted: updatedSteps.length,
                          replansExecuted: 0,
                          startedAt: prev.createdAt || Date.now(),
                        },
                        confidenceScore: Math.min(
                          95,
                          prev.confidenceScore + (stepItem.confidenceDelta || 10)
                        ),
                      };
                    });
                  } else if (eventType === "phase" && payload.phase) {
                    setActiveMission((prev) => prev ? { ...prev, executionPhase: payload.phase } : prev);
                  } else if (eventType === "complete" && payload.mission) {
                    completedMission = payload.mission;
                  }
                } catch {
                  // Ignore JSON parse errors in partial stream lines
                }
              }
            }
          }
        }
      } catch (streamErr: any) {
        if (controller.signal.aborted || streamErr?.name === "AbortError") {
          throw streamErr;
        }
        console.warn("[AUTONOMOUS STREAM FALLBACK] Switching to execute endpoint:", streamErr);
      }

      if (!completedMission && !controller.signal.aborted) {
        const memorySnippet = userMemory?.rememberedFacts?.length
          ? `User context directives: ${userMemory.rememberedFacts.slice(0, 3).join("; ")}`
          : undefined;

        const authHeaders = await getAuthHeaders();
        const response = await fetch("/api/autonomous/execute", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          signal: controller.signal,
          body: JSON.stringify({
            missionId,
            objective,
            domain,
            autonomyMode,
            targetLanguage: language,
            userId: uid,
            contextDirective: memorySnippet,
            userApprovedConsequential,
            forceNew: forceNew || Boolean(resumeMissionId),
          }),
        });

        if (!response.ok) {
          throw new Error(`Server returned status ${response.status}`);
        }

        const data = await response.json();
        if (data.success && data.mission) {
          completedMission = data.mission;
        } else {
          throw new Error(data.error || "Autonomous execution failed.");
        }
      }

      if (completedMission) {
        if (completedMission.checkpoint) {
          taskContinuityManager.saveCheckpoint(uid, completedMission.checkpoint);
        }
        setActiveMission(completedMission);
        setAutonomousMissions((prev) => [
          completedMission!,
          ...prev.filter((m) => m.id !== completedMission!.id),
        ]);
        if (currentUser?.uid) {
          saveAutonomousMissionToFirestore(completedMission, currentUser.uid).catch(() => {});
        }
        if (completedMission.status === "completed") {
          triggerConfetti();
        }
        setIsAgentRunning(false);
        setAgentStatusText("");
        void refreshOperationalReadiness();
        return completedMission;
      }

      throw new Error("Autonomous mission terminated without completed dossier.");
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === "AbortError") {
        console.info("[Autonomous Mission Disarmed by User]");
        setIsAgentRunning(false);
        setAgentStatusText(
          language === "om"
            ? "Ajentiin otoonoomasii dhaabameera (Disarmed)."
            : "Autonomous mission disarmed & halted."
        );
        return null;
      }

      console.error("[Autonomous execution error]:", err);
      const errSteps: AutonomousStepLog[] = [
        ...newMission.steps,
        {
          id: `step-err-${Date.now()}`,
          stepIndex: 2,
          title: { om: "Dogoggora Raawwii", en: "Execution Error" },
          tool: "system_architect",
          status: "error",
          durationMs: 0,
          thoughtReasoning: err?.message || "Failed to reach agent execution service.",
          inputParameters: {},
          outputSummary: "Autonomous loop encountered an error.",
          timestamp: Date.now(),
        },
      ];
      const failureReport = buildTaskCompletionReport({
        taskId: missionId,
        durableState: "failed",
        steps: errSteps,
        failureReason: err?.message || "Execution interrupted",
      });
      const failedCheckpoint = {
        taskId: missionId,
        idempotencyKey,
        durableState: "failed" as const,
        lastCompletedStepIndex: 1,
        completedStepIds: [],
        accumulatedSteps: errSteps,
        contextSnapshot: objective,
        errorHistory: [
          {
            message: err?.message || "Execution error",
            recoverable: true,
            timestamp: Date.now(),
          },
        ],
        updatedAt: Date.now(),
      };
      taskContinuityManager.saveCheckpoint(uid, failedCheckpoint);
      const failedMission: AutonomousMission = {
        ...newMission,
        status: "failed",
        durableState: "failed",
        steps: errSteps,
        checkpoint: failedCheckpoint,
        completionReport: failureReport,
      };
      setActiveMission(failedMission);
      setAutonomousMissions((prev) => [
        failedMission,
        ...prev.filter((m) => m.id !== failedMission.id),
      ]);
      if (currentUser?.uid) {
        saveAutonomousMissionToFirestore(failedMission, currentUser.uid).catch(() => {});
      }
      setIsAgentRunning(false);
      setAgentStatusText("");
      void refreshOperationalReadiness();
      return null;
    } finally {
      abortControllerRef.current = null;
    }
  };

  const resumeAutonomousMission = async (missionId: string): Promise<AutonomousMission | null> => {
    const existing = autonomousMissions.find((m) => m.id === missionId) || activeMission;
    if (!existing) return null;
    return executeAutonomousMission({
      objective: existing.goal,
      domain: existing.domain,
      autonomyMode: existing.autonomyMode,
      forceNew: true,
      resumeMissionId: existing.id,
    });
  };

  const approvePendingMission = async (missionId: string): Promise<AutonomousMission | null> => {
    const existing = autonomousMissions.find((m) => m.id === missionId) || activeMission;
    if (!existing) return null;
    return executeAutonomousMission({
      objective: existing.goal,
      domain: existing.domain,
      autonomyMode: existing.autonomyMode,
      userApprovedConsequential: true,
      forceNew: true,
      resumeMissionId: existing.id,
    });
  };

  const deleteAutonomousMission = async (id: string) => {
    setAutonomousMissions((prev) => prev.filter((m) => m.id !== id));
    if (activeMission?.id === id) {
      const remaining = autonomousMissions.filter((m) => m.id !== id);
      setActiveMission(remaining[0] || null);
    }
    deleteAutonomousMissionFromFirestore(id).catch(() => {});
  };

  return (
    <AppContext.Provider
      value={{
        language,
        setLanguage,
        activeTab,
        setActiveTab,
        currentUser,
        isAuthLoading,
        showAuthModal,
        setShowAuthModal,
        logout,
        conversations,
        activeConversationId,
        setActiveConversationId,
        createConversation,
        addMessageToActiveConversation,
        updateMessageInActiveConversation,
        deleteConversation,
        persistenceNotice,
        clearPersistenceNotice,
        translationHistory,
        addTranslationToHistory,
        clearTranslationHistory,
        progress,
        completeLesson,
        completeChallenge,
        toggleBookmark,
        triggerConfetti,
        showDictionaryModal,
        setShowDictionaryModal,
        showInstallModal,
        setShowInstallModal,
        showDataFlowModal,
        setShowDataFlowModal,
        architecturePlans,
        addArchitecturePlan,
        deleteArchitecturePlan,
        deferredPrompt,
        handleInstallApp,
        isAppInstalled,
        searchQuery,
        setSearchQuery,
        isFirestoreSynced,
        userMemory,
        updateUserMemory,
        addRememberedFact,
        removeRememberedFact,
        clearRememberedFacts,
        summarizeActiveConversation,
        updateConversationSummary,
        semanticMemories,
        episodicMemories,
        isMemoryExtracting,
        addSemanticMemory,
        updateSemanticMemory,
        deleteSemanticMemory,
        clearAllMemories,
        extractMemoriesFromCurrentConversation,
        generateCurrentEpisodeBrief,
        engagementProfile,
        situationalAlerts,
        dismissAlert,
        refreshSituationalAlerts,
        recordUserInteraction,
        clearEngagementData,
        toggleEngagementTracking,
        toggleAlerts,
        readinessReport,
        refreshOperationalReadiness,
        autonomousMissions,
        activeMission,
        setActiveMission,
        isAgentRunning,
        agentStatusText,
        executeAutonomousMission,
        resumeAutonomousMission,
        approvePendingMission,
        abortAutonomousMission,
        deleteAutonomousMission,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
};
