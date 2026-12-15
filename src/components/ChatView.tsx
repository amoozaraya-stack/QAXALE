import React, { useState, useEffect, useRef } from "react";
import {
  Send,
  Sparkles,
  Bot,
  User,
  Plus,
  Trash2,
  Copy,
  Check,
  Compass,
  Lightbulb,
  Workflow,
  HelpCircle,
  Cpu,
  Layers,
  Terminal,
  Zap,
  Paperclip,
  X,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  ChevronDown,
  History,
  Volume2,
  Wrench,
  Brain,
  ShieldCheck,
  RefreshCw,
  BookOpen,
  Square,
  AlertTriangle,
  Info,
  Clock,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import {
  ChatMode,
  ChatAttachment,
  ResponseBrevity,
  ChatMessage,
  ResponseRoutingMode,
} from "../types";
import { sendChatMessage, sendChatMessageStream, speakText } from "../services/api";
import { buildLayeredContextPackage } from "../services/intelligenceEngine";
import { safeCopyToClipboard } from "../utils/safeBrowser";
import { MemoryInspectorModal } from "./MemoryInspectorModal";

export const ChatView: React.FC = () => {
  const {
    language,
    setActiveTab,
    conversations,
    activeConversationId,
    setActiveConversationId,
    createConversation,
    addMessageToActiveConversation,
    updateMessageInActiveConversation,
    deleteConversation,
    triggerConfetti,
    userMemory,
    summarizeActiveConversation,
    semanticMemories,
    episodicMemories,
    extractMemoriesFromCurrentConversation,
    generateCurrentEpisodeBrief,
    situationalAlerts,
    dismissAlert,
    refreshSituationalAlerts,
    recordUserInteraction,
    currentUser,
    setShowAuthModal,
  } = useApp();

  const [inputMessage, setInputMessage] = useState("");
  const [selectedMode, setSelectedMode] = useState<ChatMode>("agency-loop");
  const [brevity, setBrevity] = useState<ResponseBrevity>("concise");
  const [isLoading, setIsLoading] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [liveRoutingMode, setLiveRoutingMode] = useState<ResponseRoutingMode | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [showMemoryModal, setShowMemoryModal] = useState(false);
  const [showBriefExpanded, setShowBriefExpanded] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [expandingState, setExpandingState] = useState<{
    messageId: string;
    type: "describe" | "example" | "clarify";
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isSubmittingRef = useRef(false);
  const streamAbortRef = useRef<AbortController | null>(null);

  const activeConv =
    conversations.find((c) => c.id === activeConversationId) ||
    conversations[0] || {
      id: "conv-default",
      title: "Waliin-haasaa Qaxale",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      language,
      messages: [],
    };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [activeConv?.messages, isLoading]);

  const modeOptions: Array<{
    id: ChatMode;
    label: { om: string; en: string };
    icon: React.ComponentType<{ className?: string }>;
    desc: { om: string; en: string };
  }> = [
    {
      id: "clarify",
      label: { om: "Ifa Taasisi", en: "Clarify" },
      icon: HelpCircle,
      desc: {
        om: "Dogoggora beekamaa ifa baasuu fi daangaa adda baasuu",
        en: "Clear up confusion, misconceptions & distinguish what it is NOT",
      },
    },
    {
      id: "describe",
      label: { om: "Caasaa Ibsi", en: "Describe" },
      icon: BookOpen,
      desc: {
        om: "Caasaa gadi-fagoo, kutaalee fi adeemsa qabatamaa",
        en: "In-depth descriptive anatomy, components & walkthrough",
      },
    },
    {
      id: "agency-loop",
      label: { om: "Agency Loop", en: "Agency Loop" },
      icon: Workflow,
      desc: {
        om: "Hubannoo → Hojiirra Oolmaa → Kalaqa Pirojektii",
        en: "Access → Interpret → Apply → Create",
      },
    },
    {
      id: "interpret-layers",
      label: { om: "Hiika Sadarkaa", en: "Interpret Layers" },
      icon: Layers,
      desc: {
        om: "Afaan Salphaa + Fakkeenya Feynman + Seera Bu'uuraa",
        en: "Plain Language + Feynman Analogy + Core Mechanism",
      },
    },
    {
      id: "feynman",
      label: { om: "Feynman Tech", en: "Feynman" },
      icon: Lightbulb,
      desc: {
        om: "Akka waan nama haaraati barsiiftuutti salphisi",
        en: "Explain simply using analogies & teach-back",
      },
    },
    {
      id: "first-principles",
      label: { om: "First Principles", en: "First Principles" },
      icon: Compass,
      desc: {
        om: "Yaada bu'uuraa irraa eegali",
        en: "Reason upward from fundamental truths",
      },
    },
    {
      id: "code-explain",
      label: { om: "Ibsa Koodii", en: "Code Explain" },
      icon: Terminal,
      desc: {
        om: "Koodii fi loojikii saganteessuu ibsi",
        en: "Deconstruct coding syntax & execution flow",
      },
    },
    {
      id: "standard",
      label: { om: "Idilee", en: "Standard" },
      icon: Zap,
      desc: {
        om: "Haasaa fi gaaffii idilee",
        en: "Natural helpful assistant conversation",
      },
    },
  ];

  const handleFileUpload = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttachmentError(null);

    const MAX_ATTACHMENTS = 4;
    const MAX_FILE_BYTES = 5 * 1024 * 1024;
    const remainingSlots = Math.max(0, MAX_ATTACHMENTS - attachments.length);
    if (remainingSlots <= 0) {
      setAttachmentError(
        language === "om"
          ? `Ergaa tokko keessatti faayiloota ${MAX_ATTACHMENTS} ol qabsiisuun hin danda'amu.`
          : `Maximum ${MAX_ATTACHMENTS} attachments allowed per message.`
      );
      return;
    }

    const incoming = Array.from(files);
    if (incoming.length > remainingSlots) {
      setAttachmentError(
        language === "om"
          ? `Faayiloota ${remainingSlots} qofatu dabalame (daangaan ${MAX_ATTACHMENTS}).`
          : `Only ${remainingSlots} file(s) added (max ${MAX_ATTACHMENTS} attachments per message).`
      );
    }

    incoming.slice(0, remainingSlots).forEach((file) => {
      if (file.size > MAX_FILE_BYTES) {
        setAttachmentError(
          language === "om"
            ? `Faayilli "${file.name}" garmalee guddaadha (daangaan 5 MB).`
            : `"${file.name}" exceeds the 5 MB attachment limit.`
        );
        return;
      }

      const isImage = file.type.startsWith("image/");
      const isText =
        file.type.startsWith("text/") ||
        /\.(json|ts|tsx|js|jsx|py|txt|md|csv|log|yaml|yml|xml|html|css)$/i.test(file.name);

      const reader = new FileReader();
      reader.onerror = () => {
        setAttachmentError(
          language === "om"
            ? `Faayila "${file.name}" dubbisuun hin danda'amne.`
            : `Could not read "${file.name}". Please try another file.`
        );
      };

      if (isImage) {
        reader.onload = (e) => {
          const dataUrl = typeof e.target?.result === "string" ? e.target.result : "";
          if (!dataUrl) return;
          setAttachments((prev) =>
            prev.length >= MAX_ATTACHMENTS
              ? prev
              : [
                  ...prev,
                  {
                    name: file.name,
                    type: "image",
                    size: file.size,
                    dataUrl,
                  },
                ]
          );
        };
        reader.readAsDataURL(file);
      } else if (isText) {
        reader.onload = (e) => {
          const raw = typeof e.target?.result === "string" ? e.target.result : "";
          const snippet =
            raw.length > 4000
              ? `${raw.slice(0, 4000)}\n...[truncated ${raw.length - 4000} chars]`
              : raw;
          setAttachments((prev) =>
            prev.length >= MAX_ATTACHMENTS
              ? prev
              : [
                  ...prev,
                  {
                    name: file.name,
                    type: "text",
                    size: file.size,
                    textSnippet: snippet,
                  },
                ]
          );
        };
        reader.readAsText(file);
      } else {
        setAttachments((prev) =>
          prev.length >= MAX_ATTACHMENTS
            ? prev
            : [
                ...prev,
                {
                  name: file.name,
                  type: "file",
                  size: file.size,
                },
              ]
        );
        setAttachmentError(
          language === "om"
            ? `"${file.name}" odeeffannoo bu'uuraa qofa qabsiifame. Qabiyyee xiinxaluuf barruu (.txt/.md/.json) fayyadamaa.`
            : `"${file.name}" attached with metadata only. For deep text parsing, paste text or attach .txt/.md/.json.`
        );
      }
    });
  };

  const removeAttachment = (index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  const handleStartNewChat = () => {
    const id = createConversation();
    setActiveConversationId(id);
    setShowHistoryDrawer(false);
  };

  const handleStopStreaming = () => {
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if ((!inputMessage.trim() && attachments.length === 0) || isLoading || isSubmittingRef.current) return;

    isSubmittingRef.current = true;
    const userText = inputMessage.trim();
    const currentAttachments = [...attachments];
    const userId = currentUser?.uid || "local-guest";
    const targetConvId =
      activeConversationId ||
      conversations[0]?.id ||
      createConversation(userText.slice(0, 28) || (language === "om" ? "Haasaa Haaraa" : "New Chat"));

    const historyBeforeSend = (activeConv?.messages || []).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setInputMessage("");
    setAttachments([]);
    setAttachmentError(null);
    setIsLoading(true);

    addMessageToActiveConversation(
      {
        role: "user",
        content: userText || (language === "om" ? "[Faayilii Qabsiifame]" : "[Uploaded File]"),
        mode: selectedMode,
        attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
      },
      targetConvId
    );

    // Prepare prompt with file context if attached
    let combinedPrompt = userText;
    if (currentAttachments.length > 0) {
      const fileDescriptions = currentAttachments
        .map((f) => {
          if (f.textSnippet) {
            return `[File Attached: ${f.name}]\n\`\`\`\n${f.textSnippet}\n\`\`\``;
          }
          return `[Attached File: ${f.name} (${f.type}, ${Math.round(f.size / 1024)} KB)]`;
        })
        .join("\n\n");
      combinedPrompt = `${fileDescriptions}\n\n${
        userText ||
        (language === "om"
          ? "Maaloo faayila kana qoradhuutii naaf ibsi."
          : "Please analyze and explain this attached file.")
      }`;
    }

    const historyToSend = [...historyBeforeSend, { role: "user" as const, content: combinedPrompt }];

    // Build Layered Situational Context Package (Immediate + Conversational + Long-Term + External + Task)
    const contextPackage = buildLayeredContextPackage({
      userMessage: combinedPrompt,
      history: historyBeforeSend,
      language,
      chatMode: selectedMode,
      brevity,
      attachments: currentAttachments,
      userId,
      userMemory,
      semanticMemories,
      episodicMemories,
      conversationSummary: activeConv?.summary,
    });

    const initialRoute = contextPackage.situationalAssessment?.recommendedMode || "contextual";
    setLiveRoutingMode(initialRoute);

    // Create streaming placeholder message cleanly (no cloud write until complete)
    const assistantMsgId = addMessageToActiveConversation(
      {
        role: "assistant",
        content: "",
        mode: selectedMode,
        routingMode: initialRoute,
        situationalIntent: contextPackage.situationalAssessment?.intent,
        conceptualLinks: contextPackage.conceptualAnalysis?.relatedConcepts?.slice(0, 3),
      },
      targetConvId
    );
    setStreamingMsgId(assistantMsgId);

    const abortController = new AbortController();
    streamAbortRef.current = abortController;

    try {
      const response = await sendChatMessageStream(
        historyToSend,
        language,
        selectedMode,
        brevity,
        true,
        userMemory,
        activeConv?.summary,
        contextPackage,
        userId,
        {
          onRouting: (meta) => {
            setLiveRoutingMode(meta.routingMode);
            updateMessageInActiveConversation(
              assistantMsgId,
              {
                routingMode: meta.routingMode,
                modelUsed: meta.modelCandidate,
                situationalIntent: meta.situationalAssessment?.intent,
                conceptualLinks: meta.conceptualAnalysis?.relatedConcepts?.slice(0, 3),
              },
              false,
              targetConvId
            );
          },
          onChunk: (_delta, accumulated) => {
            updateMessageInActiveConversation(
              assistantMsgId,
              { content: accumulated },
              false,
              targetConvId
            );
          },
        },
        abortController.signal
      );

      // Persist final response once after streaming finishes or stops
      updateMessageInActiveConversation(
        assistantMsgId,
        {
          content: response.reply,
          isFallback: response.fallback,
          routingMode: response.routingMode || initialRoute,
          modelUsed: response.modelUsed,
          ttftMs: response.ttftMs,
          totalLatencyMs: response.totalLatencyMs,
          situationalIntent:
            response.situationalAssessment?.intent ||
            contextPackage.situationalAssessment?.intent,
          conceptualLinks:
            response.conceptualAnalysis?.relatedConcepts?.slice(0, 3) ||
            contextPackage.conceptualAnalysis?.relatedConcepts?.slice(0, 3),
        },
        true,
        targetConvId
      );

      // Record privacy-conscious interaction signal & refresh evidence-based alerts
      const isCorrection = /(actually|not what i meant|that's wrong|correction|sirrii miti|lakki akkas miti)/i.test(
        userText
      );
      recordUserInteraction({
        topic:
          response.conceptualAnalysis?.centralConcept ||
          contextPackage.conceptualAnalysis?.centralConcept,
        featureTab: "chat",
        brevity,
        isCorrection,
      });
      refreshSituationalAlerts({
        assessment: response.situationalAssessment || contextPackage.situationalAssessment,
        usedFallback: Boolean(response.fallback),
      });

      // Background Memory Intelligence Pipeline
      const totalMessagesNow = (activeConv?.messages.length || 0) + 2;
      if (totalMessagesNow >= 4 && totalMessagesNow % 2 === 0 && !response.aborted) {
        setTimeout(() => {
          extractMemoriesFromCurrentConversation().catch(() => {});
        }, 1200);
      }

      if (activeConv && activeConv.messages.length >= 8 && !activeConv.summary && !response.aborted) {
        generateCurrentEpisodeBrief().catch(() => {
          summarizeActiveConversation().catch(() => {});
        });
      }

      if (!response.aborted && response.reply.length > 100 && Math.random() > 0.65) {
        triggerConfetti();
      }
    } catch (err) {
      console.error("Chat error, applying resilient fallback:", err);
      const isOm = language === "om";
      const fallbackContent = isOm
        ? `### 🔍 QAXALE: Ibsa Bu'uuraa & Qorannoo
- **Yaada Bu'uuraa:** Dhimma kana irratti ragaa qabatamaa fi seera bu'uuraa qorachuun murteessaadha.
- **Adda Baasuu:** Odeeffannoo mirkanaa'e tilmaama irraa adda baasii ilaali.
- **Ibsa Bal'aa:** 'Ibsa Taasisi' ykn 'Caasaa Ibsi' tuquun dhimma kana caalaatti gadi fageenyaan qoradhu.`
        : `### 🔍 QAXALE: Core Clarification & Analysis
- **Foundational Concept:** Evaluate verified facts, isolate primary variables, and reason from first principles.
- **Distinction:** Clearly separate verified evidence from assumptions or unverified estimates.
- **Continuous Clarification:** Click 'Clarify & Demystify' or 'Detailed Description' below to continue breaking this down.`;

      updateMessageInActiveConversation(
        assistantMsgId,
        {
          content: fallbackContent,
          isFallback: true,
        },
        true,
        targetConvId
      );
      refreshSituationalAlerts({
        assessment: contextPackage.situationalAssessment,
        usedFallback: true,
      });
    } finally {
      streamAbortRef.current = null;
      setStreamingMsgId(null);
      setLiveRoutingMode(null);
      setIsLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const handleCopyText = (id: string, text: string) => {
    void safeCopyToClipboard(text).then((ok) => {
      if (ok) {
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2000);
      }
    });
  };

  const handleDirectFollowUp = async (promptText: string, modeOverride: ChatMode) => {
    if (isLoading || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setSelectedMode(modeOverride);
    const userId = currentUser?.uid || "local-guest";
    const targetConvId =
      activeConversationId ||
      conversations[0]?.id ||
      createConversation(promptText.slice(0, 28) || (language === "om" ? "Haasaa Haaraa" : "New Chat"));

    const historyBeforeSend = (activeConv?.messages || []).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    addMessageToActiveConversation(
      {
        role: "user",
        content: promptText,
        mode: modeOverride,
      },
      targetConvId
    );
    setIsLoading(true);

    const historyToSend = [...historyBeforeSend, { role: "user" as const, content: promptText }];

    const contextPackage = buildLayeredContextPackage({
      userMessage: promptText,
      history: historyBeforeSend,
      language,
      chatMode: modeOverride,
      brevity,
      userId,
      userMemory,
      semanticMemories,
      episodicMemories,
      conversationSummary: activeConv?.summary,
    });

    const initialRoute = contextPackage.situationalAssessment?.recommendedMode || "contextual";
    setLiveRoutingMode(initialRoute);

    const assistantMsgId = addMessageToActiveConversation(
      {
        role: "assistant",
        content: "",
        mode: modeOverride,
        routingMode: initialRoute,
        situationalIntent: contextPackage.situationalAssessment?.intent,
        conceptualLinks: contextPackage.conceptualAnalysis?.relatedConcepts?.slice(0, 3),
      },
      targetConvId
    );
    setStreamingMsgId(assistantMsgId);

    const abortController = new AbortController();
    streamAbortRef.current = abortController;

    try {
      const response = await sendChatMessageStream(
        historyToSend,
        language,
        modeOverride,
        brevity,
        true,
        userMemory,
        activeConv?.summary,
        contextPackage,
        userId,
        {
          onRouting: (meta) => {
            setLiveRoutingMode(meta.routingMode);
            updateMessageInActiveConversation(
              assistantMsgId,
              {
                routingMode: meta.routingMode,
                modelUsed: meta.modelCandidate,
                situationalIntent: meta.situationalAssessment?.intent,
                conceptualLinks: meta.conceptualAnalysis?.relatedConcepts?.slice(0, 3),
              },
              false,
              targetConvId
            );
          },
          onChunk: (_delta, accumulated) => {
            updateMessageInActiveConversation(
              assistantMsgId,
              { content: accumulated },
              false,
              targetConvId
            );
          },
        },
        abortController.signal
      );

      updateMessageInActiveConversation(
        assistantMsgId,
        {
          content: response.reply,
          isFallback: response.fallback,
          routingMode: response.routingMode || initialRoute,
          modelUsed: response.modelUsed,
          ttftMs: response.ttftMs,
          totalLatencyMs: response.totalLatencyMs,
          situationalIntent:
            response.situationalAssessment?.intent ||
            contextPackage.situationalAssessment?.intent,
          conceptualLinks:
            response.conceptualAnalysis?.relatedConcepts?.slice(0, 3) ||
            contextPackage.conceptualAnalysis?.relatedConcepts?.slice(0, 3),
        },
        true,
        targetConvId
      );

      recordUserInteraction({
        topic:
          response.conceptualAnalysis?.centralConcept ||
          contextPackage.conceptualAnalysis?.centralConcept,
        featureTab: "chat",
        brevity,
      });
      refreshSituationalAlerts({
        assessment: response.situationalAssessment || contextPackage.situationalAssessment,
        usedFallback: Boolean(response.fallback),
      });
    } catch (err) {
      console.error("Follow-up error, generating resilient continuation:", err);
      const isOm = language === "om";
      const fallbackContent = isOm
        ? `### 🔍 QAXALE: Ibsa Dabalataa & Caasaa
**1. Maal Inni:** Dhimmi kun yaada bu'uuraa fi ragaa qabatamaa irratti kan hundaa'eedha.
**2. Wanta Hin Taane:** Dogoggora ilaalchaa fi odeeffannoo mirkana hin qabne irraa of eeggadhu.
**3. Tarkaanfii Itti Aanu:** Caasaa fi fakkeenya dabalataaf 'Ibsa Taasisi' tuquun itti fufi.`
        : `### 🔍 QAXALE: Continuous Clarification
**1. Core Mechanism:** Grounded in first-principles analysis and empirical validation.
**2. Demystification:** Separate verified facts from untested assumptions or common misconceptions.
**3. Next Step:** Click 'Clarify Further' or 'Real Example' to explore practical applications.`;

      updateMessageInActiveConversation(
        assistantMsgId,
        {
          content: fallbackContent,
          isFallback: true,
        },
        true,
        targetConvId
      );
      refreshSituationalAlerts({
        assessment: contextPackage.situationalAssessment,
        usedFallback: true,
      });
    } finally {
      streamAbortRef.current = null;
      setStreamingMsgId(null);
      setLiveRoutingMode(null);
      setIsLoading(false);
      isSubmittingRef.current = false;
    }
  };

  /**
   * In-Place Connected Expansion:
   * Connects directly to the target assistant message and its previous description.
   * Expands in-place without generating a redundant duplicate response bubble in the chat!
   */
  const handleToggleMessageExpansion = async (
    targetMessage: ChatMessage,
    type: "describe" | "example" | "clarify"
  ) => {
    const targetConvId = activeConversationId || activeConv?.id;
    // 1. If currently active, clicking again collapses the panel
    if (targetMessage.activeExpansion === type) {
      updateMessageInActiveConversation(targetMessage.id, { activeExpansion: null }, true, targetConvId);
      return;
    }

    // 2. If this message already has the requested content cached, simply switch active tab
    if (
      (type === "describe" && targetMessage.description) ||
      (type === "example" && targetMessage.example) ||
      (type === "clarify" && targetMessage.clarification)
    ) {
      updateMessageInActiveConversation(targetMessage.id, { activeExpansion: type }, true, targetConvId);
      return;
    }

    // 3. Otherwise, generate connected expansion in-place without creating a new message
    setExpandingState({ messageId: targetMessage.id, type });
    const isOm = language === "om";

    let expansionInstruction = "";
    if (type === "describe") {
      expansionInstruction = isOm
        ? `Ibsa duraa "${targetMessage.content.slice(0, 120)}" jedhu wajjin kallattiin wal-qabsiisuun, caasaa fi qooda teeknikaa (internal anatomy & structural components) isaa bal'inaan qindeessi. Haasaa haaraa hin eegalin, caasaa qofa tarreessi.`
        : `Connected directly to the previous response above ("${targetMessage.content.slice(0, 120)}"), provide an in-depth structural anatomy and component-by-component description. Do not create a separate conversation turn; output the detailed breakdown directly.`;
    } else if (type === "example") {
      expansionInstruction = isOm
        ? `Ibsa duraa "${targetMessage.content.slice(0, 120)}" jedhu wajjin kallattiin wal-qabsiisuun, fakkeenya qabatamaa (concrete real-world applied scenario) tarkaanfii-tarkaanfiin qindeessi. Haasaa haaraa hin uumin.`
        : `Connected directly to the previous response above and its components, provide a concrete real-world applied walkthrough scenario with realistic actions and operational data. Do not start a separate conversation turn; provide the applied example directly.`;
    } else {
      expansionInstruction = isOm
        ? `Ibsa duraa "${targetMessage.content.slice(0, 120)}" jedhu ifa baasi: wanta inni ta'ee fi wanta inni hin taane (what it is vs what it is not), fi daangaa isaa adda baasi.`
        : `Connected directly to the previous response above, clarify and demystify: delineate what it is versus what it is NOT, addressing core misconceptions and setting firm boundaries.`;
    }

    try {
      const historyContext = (activeConv?.messages || [])
        .map((m) => ({ role: m.role, content: m.content }));
      historyContext.push({ role: "user", content: expansionInstruction });

      const res = await sendChatMessage(
        historyContext,
        language,
        type === "describe" ? "describe" : type === "example" ? "interpret-layers" : "clarify",
        "in-depth",
        true,
        userMemory,
        activeConv?.summary
      );

      const generatedText = res.reply.trim();
      updateMessageInActiveConversation(
        targetMessage.id,
        {
          [type === "describe" ? "description" : type === "example" ? "example" : "clarification"]: generatedText,
          activeExpansion: type,
        },
        true,
        targetConvId
      );
    } catch (err) {
      console.warn("Using resilient in-place connected expansion:", err);
      let resilientText = "";
      if (type === "describe") {
        resilientText = isOm
          ? `### 📖 Caasaa fi Qooda Teeknikaa (Connected Anatomy)
- **1. Bu'uura Hojii:** Sirni kun qajeelfama ifaa fi qindoomina qabuun hojjeta.
- **2. Caasaa Keessoo:** Qaamolee wal-deeggaran fi adeemsa tarkaanfii-tarkaanfiin qaba.
- **3. Sirna To'annoo:** Ragaa qabatamaa fi madaallii yeroo yeroodhaan gaggeeffamu irratti hundaa'a.`
          : `### 📖 Detailed Architecture & Structural Anatomy
- **1. Core Architectural Engine:** Structured upon verifiable mechanisms and deterministic invariants.
- **2. Internal Subsystems:** Segmented into execution telemetry, workflow pipelines, and policy guardrails.
- **3. Telemetry & Governance:** Enforces live validation, feedback loops, and strict error containment.`;
      } else if (type === "example") {
        resilientText = isOm
          ? `### 💡 Fakkeenya Qabatamaa (Applied Walkthrough)
- **Haala (Scenario):** Gareen dhimma kana hojiirra oolchuuf karoora qabatamaa baase.
- **Tarkaanfii 1:** Ragaa bu'uuraa walitti qabuun qorannoo jalqabaa taasisuu.
- **Tarkaanfii 2:** Bu'aa argame herreguun sadarkaa balaa (risk) to'achuu.
- **Bu'aa (Outcome):** Murtoo amansiisaa fi qajeelfama itti-gaafatamummaa qabuun xumurame.`
          : `### 💡 Real-World Applied Scenario & Walkthrough
- **Context:** An organization executes this strategy during high-stakes operations.
- **Phase 1 (Preparation):** Calibrate baseline variables and verify boundary invariants.
- **Phase 2 (Action):** Apply operational logic step-by-step with zero speculation.
- **Outcome:** Measured empirical results with verified risk containment.`;
      } else {
        resilientText = isOm
          ? `### 🔍 Ibsa Bu'uuraa & Ifa Baasuu (Clarification)
- **Wanta Inni Ta'e:** Qajeelfama saayintifikii fi ragaa qabatamaa irratti kan hundaa'e.
- **Wanta Hin Taane:** Tilmaama abaaramaa, mirkaneessa sobaa (false guarantee), ykn balaa hin qoratamne miti.
- **Daangaa:** Yeroo hunda madaallii qabeenyaa fi itti-gaafatamummaan raawwadhu.`
          : `### 🔍 Clarification & Demystification
- **What It Is:** An empirically grounded framework designed for deterministic decision-making.
- **What It Is NOT:** Not an infallible guarantee, speculation shortcut, or emotional impulse.
- **Key Boundary:** Always evaluate operational constraints and protect fundamental capital.`;
      }

      updateMessageInActiveConversation(
        targetMessage.id,
        {
          [type === "describe" ? "description" : type === "example" ? "example" : "clarification"]: resilientText,
          activeExpansion: type,
        },
        true,
        targetConvId
      );
    } finally {
      setExpandingState(null);
    }
  };

  /**
   * Action trigger from bottom toolbar:
   * Connects directly to latest assistant message, toggling its in-place expansion
   */
  const handleBottomToolbarAction = (type: "describe" | "example" | "clarify") => {
    const latestAssistantMessage = [...(activeConv?.messages || [])]
      .reverse()
      .find((m) => m.role === "assistant");

    if (latestAssistantMessage) {
      handleToggleMessageExpansion(latestAssistantMessage, type);
    } else {
      // If no assistant message yet, set input prompt
      if (type === "describe") {
        setInputMessage(language === "om" ? "Caasaa fi adeemsa isaa bal'inaan naaf ibsi" : "Describe the components and architecture in detail");
      } else if (type === "example") {
        setInputMessage(language === "om" ? "Fakkeenya qabatamaa naaf kenni" : "Give me a concrete real-world example");
      } else {
        setInputMessage(language === "om" ? "Ibsa taasisi: wanta inni ta'ee fi hin taane naaf ibsi" : "Please clarify: what it is and what it is not");
      }
    }
  };

  /**
   * Quick Input Helper for "Ibsa Taasisi":
   */
  const handleClarifyChipClick = () => {
    const current = inputMessage.trim();

    if (current) {
      setSelectedMode("clarify");
      setTimeout(() => {
        handleSendMessage();
      }, 0);
    } else {
      const latestAssistantMessage = [...(activeConv?.messages || [])]
        .reverse()
        .find((m) => m.role === "assistant");
      if (latestAssistantMessage) {
        handleToggleMessageExpansion(latestAssistantMessage, "clarify");
      } else {
        setInputMessage(language === "om" ? "Ibsa taasisi: wanta inni ta'ee fi hin taane naaf ibsi" : "Please clarify: what it is and what it is not");
      }
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-130px)] space-y-2.5">
      {/* Top Header Controls: + New Chat & History Navigator */}
      <div className="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 p-2 rounded-2xl shadow-sm">
        {/* Active Conversation Pill & History Toggle */}
        <div className="relative flex-1 min-w-0">
          <button
            onClick={() => setShowHistoryDrawer(!showHistoryDrawer)}
            className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800/80 text-left hover:border-amber-500/40 transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquare className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="text-xs font-semibold text-slate-200 truncate">
                {activeConv?.title || (language === "om" ? "Haasaa Qaxale" : "Active Chat")}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0 text-slate-400">
              <span className="text-[10px] font-mono bg-slate-800 px-1.5 py-0.5 rounded text-slate-300">
                {conversations.length}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showHistoryDrawer ? "rotate-180" : ""}`} />
            </div>
          </button>

          {/* History Dropdown / Drawer */}
          {showHistoryDrawer && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl p-2 space-y-1.5 max-h-60 overflow-y-auto animate-in fade-in slide-in-from-top-2 duration-150">
              <div className="flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800/80">
                <span>{language === "om" ? "Seenaa Haasaa (History)" : "Chat History"}</span>
                <span>{conversations.length} items</span>
              </div>

              {conversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                return (
                  <div
                    key={conv.id}
                    className={`flex items-center justify-between p-2 rounded-xl text-xs transition-colors group ${
                      isActive
                        ? "bg-amber-500/15 border border-amber-500/40 text-amber-300 font-semibold"
                        : "hover:bg-slate-900 text-slate-300 border border-transparent"
                    }`}
                  >
                    <button
                      onClick={() => {
                        setActiveConversationId(conv.id);
                        setShowHistoryDrawer(false);
                      }}
                      className="flex items-center gap-2 flex-1 min-w-0 text-left"
                    >
                      <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-amber-400" : "text-slate-500"}`} />
                      <span className="truncate">{conv.title}</span>
                    </button>

                    {conversations.length > 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteConversation(conv.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-rose-400 transition-opacity"
                        title="Delete chat"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* + New Chat Control */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            id="new-chat-btn"
            onClick={handleStartNewChat}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition-all active:scale-95"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>{language === "om" ? "+ Haasaa Haaraa" : "+ New Chat"}</span>
          </button>
        </div>
      </div>

      {/* Guest Mode Cloud Sync Callout */}
      {(!currentUser || currentUser.isAnonymous) && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-300 text-xs shrink-0 animate-in fade-in">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="text-[11px] truncate">
              {language === "om"
                ? "Akka keessummaatti seenteera. Haasaa kuusuuf galmaa'aa."
                : "Guest session. Sign in to sync your chats across devices."}
            </span>
          </div>
          <button
            onClick={() => setShowAuthModal(true)}
            className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px] shrink-0 transition-all active:scale-95"
          >
            {language === "om" ? "Seeni" : "Sign In"}
          </button>
        </div>
      )}

      {/* Cognitive Memory & Memory Brief Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
        <button
          onClick={() => setShowMemoryModal(true)}
          className="flex items-center gap-1.5 text-slate-300 hover:text-amber-400 transition-colors truncate"
          title={language === "om" ? "Kuusaa Yaadaa fi Qindaa'ina Profile Bani" : "Open Memory & Profile Inspector"}
        >
          <Brain className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="font-semibold text-[11px] truncate">
            {language === "om" ? "Kuusaa Yaadaa:" : "Memory:"}
          </span>
          <span className="text-[10px] bg-amber-500/10 text-amber-300 px-1.5 py-0.2 rounded border border-amber-500/20 font-mono capitalize">
            {userMemory.knowledgeLevel}
          </span>
          <span className="text-[10px] bg-indigo-500/10 text-indigo-300 px-1.5 py-0.2 rounded border border-indigo-500/20 font-mono hidden sm:inline capitalize">
            {userMemory.preferredTone.replace("-", " ")}
          </span>
          <span className="text-[10px] text-slate-400 font-mono hidden md:inline">
            ({userMemory.rememberedFacts.length} {language === "om" ? "ragaa" : "facts"})
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeConv?.summary && (
            <button
              onClick={() => setShowBriefExpanded(!showBriefExpanded)}
              className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/30 transition-colors"
            >
              {showBriefExpanded
                ? language === "om"
                  ? "Cuunfaa Dhoksi"
                  : "Hide Brief"
                : language === "om"
                ? "Cuunfaa Ilaali"
                : "View Brief"}
            </button>
          )}

          <button
            onClick={async () => {
              setIsCompressing(true);
              await summarizeActiveConversation();
              setIsCompressing(false);
            }}
            disabled={isCompressing || !activeConv || activeConv.messages.length < 2}
            className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors disabled:opacity-40 flex items-center gap-1"
            title={language === "om" ? "Haasaa cuunfuun kuusaa yaadaa haaromsi" : "Compress dialogue into Memory Brief"}
          >
            <RefreshCw className={`w-2.5 h-2.5 ${isCompressing ? "animate-spin" : ""}`} />
            <span>
              {isCompressing
                ? language === "om"
                  ? "Cuunfaa..."
                  : "Compressing..."
                : language === "om"
                ? "Cuunfi"
                : "Compress"}
            </span>
          </button>
        </div>
      </div>

      {/* Expandable Memory Brief Box */}
      {showBriefExpanded && activeConv?.summary && (
        <div className="p-3 rounded-2xl bg-gradient-to-r from-indigo-950/40 via-slate-900 to-slate-950 border border-indigo-500/30 text-xs text-slate-300 space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-150">
          <div className="flex items-center justify-between text-[11px] font-bold text-indigo-300">
            <span className="flex items-center gap-1">
              <FileText className="w-3 h-3 text-indigo-400" />
              {language === "om"
                ? "Cuunfaa Yaada Haasaa (Distilled Memory Brief)"
                : "Distilled Conversation Memory Brief"}
            </span>
            <span className="text-[10px] font-mono text-slate-500">Injected into system prompt</span>
          </div>
          <p className="leading-relaxed text-[11px] text-slate-300">{activeConv.summary}</p>
          {activeConv.keyTakeaways && activeConv.keyTakeaways.length > 0 && (
            <div className="pt-1 border-t border-indigo-900/40">
              <ul className="text-[10px] text-slate-400 space-y-0.5 list-disc list-inside">
                {activeConv.keyTakeaways.map((t, idx) => (
                  <li key={idx}>{t}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Mode Selector Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar shrink-0">
        {modeOptions.map((opt) => {
          const Icon = opt.icon;
          const isSelected = selectedMode === opt.id;
          return (
            <button
              key={opt.id}
              onClick={() => setSelectedMode(opt.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                isSelected
                  ? "bg-amber-500 text-slate-950 shadow-sm"
                  : "bg-slate-900 text-slate-400 hover:text-white border border-slate-800"
              }`}
              title={opt.desc[language]}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{opt.label[language]}</span>
            </button>
          );
        })}
      </div>

      {/* Brevity & Response Style Bar */}
      <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-slate-400 shrink-0">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
          {language === "om" ? "Bifa Deebii:" : "Response Style:"}
        </span>
        <div className="flex items-center gap-1 bg-slate-900/90 p-0.5 rounded-lg border border-slate-800">
          {[
            { id: "concise" as ResponseBrevity, label: { om: "Gabaabaa (Concise)", en: "Concise (Direct)" } },
            { id: "balanced" as ResponseBrevity, label: { om: "Giddu-galeessa", en: "Balanced" } },
            { id: "in-depth" as ResponseBrevity, label: { om: "Bal'aa", en: "In-Depth" } },
          ].map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBrevity(b.id)}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                brevity === b.id
                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {b.label[language]}
            </button>
          ))}
        </div>
      </div>

      {/* Evidence-Based Situational Alerts */}
      {situationalAlerts.length > 0 && (
        <div className="space-y-1.5 shrink-0">
          {situationalAlerts.slice(0, 2).map((alert) => {
            const isWarning = alert.severity === "warning" || alert.severity === "critical";
            return (
              <div
                key={alert.id}
                className={`p-2.5 rounded-xl border text-xs flex items-start justify-between gap-2 animate-in fade-in ${
                  alert.severity === "critical"
                    ? "bg-rose-500/10 border-rose-500/30 text-rose-200"
                    : isWarning
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                    : "bg-sky-500/10 border-sky-500/30 text-sky-200"
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {isWarning ? (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                  ) : (
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-400" />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-[11px]">{alert.title[language]}</span>
                      <span className="text-[9px] font-mono opacity-75">• {alert.source}</span>
                    </div>
                    <p className="text-[11px] opacity-90">{alert.message[language]}</p>
                    <p className="text-[10px] opacity-75">{alert.whyItMatters[language]}</p>
                    {alert.actionTab && alert.actionTab !== "chat" && (
                      <button
                        type="button"
                        onClick={() => setActiveTab(alert.actionTab!)}
                        className="mt-1 text-[10px] font-bold underline hover:opacity-80"
                      >
                        {language === "om" ? "Gara tajaajilaa deemi" : "Open related tool"}
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissAlert(alert.id)}
                  className="p-1 rounded hover:bg-white/10 shrink-0"
                  title={language === "om" ? "Cufi" : "Dismiss"}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto space-y-3 pr-1 no-scrollbar">
        {activeConv?.messages.length === 0 && (
          <div className="text-center py-12 px-4 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center mx-auto border border-amber-500/30">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-white">
              {language === "om" ? "Haasaa Haaraa QAXALE V3" : "New QAXALE V3 Conversation"}
            </h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              {language === "om"
                ? "Gaaffii kee barreessi, faayila qabsiisi, ykn koodii fi yaada teeknolojii qoradhu."
                : "Ask questions, upload files or code snippets, and explore first-principles reasoning."}
            </p>
          </div>
        )}

        {activeConv?.messages.map((msg) => {
          const isAssistant = msg.role === "assistant";
          return (
            <div
              key={msg.id}
              className={`flex gap-2.5 ${isAssistant ? "justify-start" : "justify-end"}`}
            >
              {isAssistant && (
                <div className="w-7 h-7 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-2xl p-3.5 text-xs leading-relaxed shadow-sm relative group space-y-2 ${
                  isAssistant
                    ? "bg-slate-900/90 border border-slate-800 text-slate-200"
                    : "bg-amber-500 text-slate-950 font-medium"
                }`}
              >
                {/* Attachments preview if present */}
                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="space-y-1.5 pb-1">
                    {msg.attachments.map((att, i) => (
                      <div
                        key={i}
                        className={`flex items-center gap-2 p-2 rounded-xl text-xs border ${
                          isAssistant
                            ? "bg-slate-950 border-slate-800 text-slate-200"
                            : "bg-amber-600/30 border-amber-600/40 text-slate-950"
                        }`}
                      >
                        {att.type === "image" && att.dataUrl ? (
                          <img
                            src={att.dataUrl}
                            alt={att.name}
                            className="w-10 h-10 object-cover rounded-lg border border-black/20"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <FileText className="w-4 h-4 shrink-0 text-amber-400" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold truncate text-[11px]">{att.name}</p>
                          <p className="text-[9px] opacity-75">{Math.round(att.size / 1024)} KB</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="whitespace-pre-wrap">
                  {msg.content || (isAssistant && streamingMsgId === msg.id ? (
                    <span className="inline-flex items-center gap-1.5 text-amber-300/90 text-[11px]">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                      {language === "om"
                        ? `Deebii qindeessaa jira (${liveRoutingMode || msg.routingMode || "contextual"})...`
                        : `Streaming ${liveRoutingMode || msg.routingMode || "contextual"} response...`}
                    </span>
                  ) : "")}
                </div>

                {/* Conceptual Links (subtle relational context) */}
                {isAssistant && msg.conceptualLinks && msg.conceptualLinks.length > 0 && msg.content.length > 40 && (
                  <div className="flex flex-wrap items-center gap-1 pt-1">
                    {msg.conceptualLinks.slice(0, 3).map((link, idx) => (
                      <span
                        key={idx}
                        className="text-[9px] px-1.5 py-0.5 rounded bg-slate-950/80 border border-slate-800 text-slate-400"
                      >
                        {link}
                      </span>
                    ))}
                  </div>
                )}

                {/* Clarification & Description Action Chips */}
                {isAssistant && msg.content.length > 25 && (
                  <div className="pt-2 border-t border-slate-800/60 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleMessageExpansion(msg, "clarify")}
                      disabled={expandingState?.messageId === msg.id}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-medium flex items-center gap-1 transition-all active:scale-95 border ${
                        msg.activeExpansion === "clarify"
                          ? "bg-indigo-500/25 text-indigo-200 border-indigo-400 font-semibold shadow-sm"
                          : "bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border-indigo-500/20"
                      }`}
                      title={language === "om" ? "Dogoggora beekamaa ifa baasuu" : "Demystify common misconceptions"}
                    >
                      <HelpCircle className="w-2.5 h-2.5 text-indigo-400" />
                      <span>{language === "om" ? "🔍 Ibsa Taasisi" : "🔍 Clarify & Demystify"}</span>
                      {msg.activeExpansion === "clarify" && <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleMessageExpansion(msg, "describe")}
                      disabled={expandingState?.messageId === msg.id}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-medium flex items-center gap-1 transition-all active:scale-95 border ${
                        msg.activeExpansion === "describe"
                          ? "bg-amber-500/25 text-amber-200 border-amber-400 font-semibold shadow-sm"
                          : "bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/20"
                      }`}
                      title={language === "om" ? "Caasaa fi adeemsa bal'inaan ibsuu" : "In-depth descriptive anatomy & scenario"}
                    >
                      <BookOpen className="w-2.5 h-2.5 text-amber-400" />
                      <span>{language === "om" ? "📖 Caasaa Ibsi" : "📖 Detailed Description"}</span>
                      {msg.activeExpansion === "describe" && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleMessageExpansion(msg, "example")}
                      disabled={expandingState?.messageId === msg.id}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-medium flex items-center gap-1 transition-all active:scale-95 border ${
                        msg.activeExpansion === "example"
                          ? "bg-emerald-500/25 text-emerald-200 border-emerald-400 font-semibold shadow-sm"
                          : "bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/20"
                      }`}
                      title={language === "om" ? "Fakkeenya qabatamaa kenni" : "Provide concrete real-world example"}
                    >
                      <Lightbulb className="w-2.5 h-2.5 text-emerald-400" />
                      <span>{language === "om" ? "💡 Fakkeenya Qabatamaa" : "💡 Real Example"}</span>
                      {msg.activeExpansion === "example" && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />}
                    </button>

                    {msg.isFallback && (
                      <button
                        type="button"
                        onClick={() => handleToggleMessageExpansion(msg, "describe")}
                        className="px-2 py-0.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[10px] font-semibold flex items-center gap-1 transition-colors active:scale-95 animate-pulse"
                        title={language === "om" ? "Irra deebi'ii bal'inaan ibsi" : "Continuously clarify without failing"}
                      >
                        <RefreshCw className="w-2.5 h-2.5 text-rose-400" />
                        <span>{language === "om" ? "🔄 Irra Deebi'ii Ibsi" : "🔄 Retry & Deepen"}</span>
                      </button>
                    )}
                  </div>
                )}

                {/* In-place Expanding Progress Loader */}
                {expandingState?.messageId === msg.id && (
                  <div className="p-2.5 rounded-xl bg-slate-950/90 border border-amber-500/30 flex items-center gap-2 text-[11px] text-amber-300 animate-in fade-in duration-150">
                    <div className="w-3 h-3 border-2 border-amber-400 border-t-transparent rounded-full animate-spin shrink-0" />
                    <span>
                      {language === "om"
                        ? `Qaxale V3: ${
                            expandingState.type === "describe"
                              ? "Caasaa fi qooda teeknikaa duraan jiru wajjin qindeessaa jira..."
                              : expandingState.type === "example"
                              ? "Fakkeenya qabatamaa duraan jiru wajjin qindeessaa jira..."
                              : "Ibsa bu'uuraa duraan jiru wajjin qorachaa jira..."
                          }`
                        : `QAXALE V3: Connecting ${
                            expandingState.type === "describe"
                              ? "detailed description"
                              : expandingState.type === "example"
                              ? "real example"
                              : "clarification"
                          } to previous chat...`}
                    </span>
                  </div>
                )}

                {/* In-place Connected Expansion Accordion Panel */}
                {isAssistant && msg.activeExpansion && (
                  <div
                    className={`p-3 rounded-xl border text-xs leading-relaxed space-y-2 transition-all animate-in fade-in slide-in-from-top-1 duration-200 ${
                      msg.activeExpansion === "describe"
                        ? "bg-amber-950/20 border-amber-500/40 text-amber-100"
                        : msg.activeExpansion === "example"
                        ? "bg-emerald-950/20 border-emerald-500/40 text-emerald-100"
                        : "bg-indigo-950/20 border-indigo-500/40 text-indigo-100"
                    }`}
                  >
                    <div className="flex items-center justify-between pb-1.5 border-b border-white/10 text-[11px] font-bold">
                      <div className="flex items-center gap-1.5">
                        {msg.activeExpansion === "describe" && (
                          <>
                            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                            <span className="text-amber-300">
                              {language === "om" ? "📖 Caasaa fi Xiinxala Bal'aa" : "📖 Detailed Structural Breakdown"}
                            </span>
                          </>
                        )}
                        {msg.activeExpansion === "example" && (
                          <>
                            <Lightbulb className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-300">
                              {language === "om" ? "💡 Fakkeenya Qabatamaa" : "💡 Real-World Applied Scenario"}
                            </span>
                          </>
                        )}
                        {msg.activeExpansion === "clarify" && (
                          <>
                            <HelpCircle className="w-3.5 h-3.5 text-indigo-400" />
                            <span className="text-indigo-300">
                              {language === "om" ? "🔍 Ibsa Bu'uuraa & Daangaa" : "🔍 Clarification & Demystification"}
                            </span>
                          </>
                        )}
                        <span className="text-[9px] font-normal opacity-60 ml-1">
                          ({language === "om" ? "Haasaa duraa wajjin wal-qabata" : "Connected to previous chat"})
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const text =
                              msg.activeExpansion === "describe"
                                ? msg.description
                                : msg.activeExpansion === "example"
                                ? msg.example
                                : msg.clarification;
                            if (text) speakText(text, language);
                          }}
                          className="opacity-70 hover:opacity-100 transition-opacity p-0.5 rounded"
                          title="Speak"
                        >
                          <Volume2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const text =
                              msg.activeExpansion === "describe"
                                ? msg.description
                                : msg.activeExpansion === "example"
                                ? msg.example
                                : msg.clarification;
                            if (text) handleCopyText(`${msg.id}-expansion`, text);
                          }}
                          className="opacity-70 hover:opacity-100 transition-opacity p-0.5 rounded"
                          title="Copy"
                        >
                          {copiedId === `${msg.id}-expansion` ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateMessageInActiveConversation(msg.id, { activeExpansion: null })
                          }
                          className="opacity-60 hover:opacity-100 p-0.5 rounded transition-opacity"
                          title="Collapse"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="whitespace-pre-wrap text-[11.5px] leading-relaxed">
                      {msg.activeExpansion === "describe" && (msg.description || "No description yet.")}
                      {msg.activeExpansion === "example" && (msg.example || "No example yet.")}
                      {msg.activeExpansion === "clarify" && (msg.clarification || "No clarification yet.")}
                    </div>
                  </div>
                )}

                {isAssistant && (
                  <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono uppercase tracking-wider">QAXALE V3</span>
                      {msg.routingMode && (
                        <span className="px-1.5 py-0.2 rounded bg-slate-950 border border-slate-800 text-amber-300/90 font-mono text-[9px] uppercase">
                          {msg.routingMode === "tool_assisted" ? "Tool" : msg.routingMode}
                        </span>
                      )}
                      {typeof msg.ttftMs === "number" && (
                        <span className="font-mono text-[9px] text-slate-400 flex items-center gap-0.5">
                          <Clock className="w-2.5 h-2.5" />
                          {msg.ttftMs}ms
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => speakText(msg.content, language)}
                        className="hover:text-amber-400 flex items-center gap-1 transition-colors"
                        title="Read aloud"
                      >
                        <Volume2 className="w-3 h-3" />
                        <span>Speak</span>
                      </button>
                      <button
                        onClick={() => handleCopyText(msg.id, msg.content)}
                        className="hover:text-slate-300 flex items-center gap-1 transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {!isAssistant && (
                <div className="w-7 h-7 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          );
        })}

        {isLoading && !streamingMsgId && (
          <div className="flex gap-2.5 justify-start">
            <div className="w-7 h-7 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
              <Bot className="w-4 h-4" />
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 text-xs text-slate-400 flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              <span>
                {language === "om"
                  ? "Qaxale V3 yaada bu'uuraa qorachaa jira..."
                  : "QAXALE V3 is reasoning and deconstructing..."}
              </span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Attachment Validation / Upload Notice */}
      {attachmentError && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px] shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">{attachmentError}</span>
          </div>
          <button
            type="button"
            onClick={() => setAttachmentError(null)}
            className="text-amber-300 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Attachment Staging Area */}
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 p-2 bg-slate-900 border border-slate-800 rounded-xl">
          {attachments.map((file, idx) => (
            <div
              key={idx}
              className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 text-slate-200 px-2.5 py-1 rounded-lg text-xs"
            >
              {file.type === "image" ? (
                <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-blue-400" />
              )}
              <span className="max-w-[120px] truncate">{file.name}</span>
              <button
                type="button"
                onClick={() => removeAttachment(idx)}
                className="text-slate-500 hover:text-rose-400 ml-1"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          handleFileUpload(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Non-intrusive Quick Clarification & Continuation Shortcuts */}
      {activeConv && activeConv.messages.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar text-[11px] shrink-0">
          <span className="text-[10px] font-semibold text-slate-500 shrink-0">
            {language === "om" ? "Ibsa & Itti Fufi:" : "Clarify & Continue:"}
          </span>
          <button
            type="button"
            onClick={() => handleBottomToolbarAction("clarify")}
            disabled={isLoading}
            className="px-2.5 py-1 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/20 text-[10px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors active:scale-95 disabled:opacity-50"
            title={language === "om" ? "Dogoggora beekamaa ifa baasuu" : "Demystify common misconceptions"}
          >
            <HelpCircle className="w-2.5 h-2.5 text-indigo-400" />
            <span>{language === "om" ? "🔍 Ibsa Taasisi" : "🔍 Clarify & Demystify"}</span>
          </button>
          <button
            type="button"
            onClick={() => handleBottomToolbarAction("describe")}
            disabled={isLoading}
            className="px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/20 text-[10px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors active:scale-95 disabled:opacity-50"
            title={language === "om" ? "Caasaa fi adeemsa bal'inaan ibsuu" : "In-depth descriptive anatomy & scenario"}
          >
            <BookOpen className="w-2.5 h-2.5 text-amber-400" />
            <span>{language === "om" ? "📖 Bal'inaan Ibsi" : "📖 Detailed Description"}</span>
          </button>
          <button
            type="button"
            onClick={() => handleBottomToolbarAction("example")}
            disabled={isLoading}
            className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/20 text-[10px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors active:scale-95 disabled:opacity-50"
            title={language === "om" ? "Fakkeenya qabatamaa kenni" : "Provide concrete real-world example"}
          >
            <Lightbulb className="w-2.5 h-2.5 text-emerald-400" />
            <span>{language === "om" ? "💡 Fakkeenya Qabatamaa" : "💡 Real Example"}</span>
          </button>
        </div>
      )}

      {/* Input Field & File Upload Controls */}
      <form onSubmit={handleSendMessage} className="shrink-0 flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="px-3 py-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/50 text-slate-300 hover:text-amber-400 rounded-xl flex items-center justify-center transition-all shadow-sm shrink-0"
          title={language === "om" ? "Faayila qabsiisi (Upload File/Code)" : "Upload file, image or code"}
        >
          <Paperclip className="w-4 h-4" />
        </button>

        <input
          id="chat-user-input"
          type="text"
          value={inputMessage}
          onChange={(e) => setInputMessage(e.target.value)}
          placeholder={
            language === "om"
              ? "Wanta tokko gaafadhaa, ykn 'Ibsa Taasisi' tuqaa..."
              : "Ask questions, paste code, or tap 'Clarify'..."
          }
          className="flex-1 bg-slate-900/90 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/70 transition-colors shadow-inner"
        />

        {/* Inline "Ibsa Taasisi" Clarify & Describe Button */}
        <button
          id="chat-clarify-btn"
          type="button"
          onClick={handleClarifyChipClick}
          disabled={isLoading}
          className="px-3 py-2.5 bg-indigo-950/80 hover:bg-indigo-900 border border-indigo-700/50 hover:border-indigo-500 text-indigo-300 font-semibold rounded-xl flex items-center gap-1.5 transition-all shadow-sm text-xs shrink-0 active:scale-95 disabled:opacity-50"
          title={
            language === "om"
              ? "Ibsa Taasisi: Gaaffii keessan bal'inaan deconstruct godhaa ykn yaada darbe qoradhaa"
              : "Clarify & Describe: Expand in-depth or deconstruct previous answer"
          }
        >
          <HelpCircle className="w-3.5 h-3.5 text-indigo-400" />
          <span className="hidden sm:inline">
            {language === "om" ? "Ibsa Taasisi" : "Clarify"}
          </span>
        </button>

        {isLoading ? (
          <button
            id="chat-stop-btn"
            type="button"
            onClick={handleStopStreaming}
            className="px-3.5 py-2.5 bg-rose-500 hover:bg-rose-400 text-white font-bold rounded-xl flex items-center gap-1.5 transition-all shadow-md active:scale-95 shrink-0 text-xs"
            title={language === "om" ? "Deebii dhaabi" : "Stop streaming response"}
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span className="hidden sm:inline">{language === "om" ? "Dhaabi" : "Stop"}</span>
          </button>
        ) : (
          <button
            id="chat-send-btn"
            type="submit"
            disabled={!inputMessage.trim() && attachments.length === 0}
            className="px-3.5 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold rounded-xl flex items-center justify-center transition-all shadow-md active:scale-95 shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        )}
      </form>

      {/* Memory & Profile Inspector Modal */}
      <MemoryInspectorModal
        isOpen={showMemoryModal}
        onClose={() => setShowMemoryModal(false)}
      />
    </div>
  );
};
