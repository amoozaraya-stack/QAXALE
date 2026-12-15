import React, { useState, useEffect } from "react";
import {
  Activity,
  Cpu,
  RefreshCw,
  Server,
  Clock,
  Zap,
  ShieldCheck,
  AlertTriangle,
  Layers,
  Wrench,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import {
  fetchSystemHealth,
  fetchPlatformPerformance,
  fetchOperationalReadiness,
  runReadinessMaintenance,
  SystemHealthData,
  SpecialistCapabilityEntry,
} from "../../services/api";
import { performanceMonitor } from "../../services/performanceMonitor";
import {
  OperationalState,
  PerformanceSummary,
  ReadinessReport,
  SpecialistReadinessStatus,
} from "../../types";

function getStateBadgeClasses(state: OperationalState | string): string {
  switch (state) {
    case "READY":
    case "ready":
      return "bg-emerald-500/15 text-emerald-300 border-emerald-500/35";
    case "DEGRADED":
    case "degraded":
      return "bg-amber-500/15 text-amber-300 border-amber-500/35";
    case "LIMITED":
    case "limited":
      return "bg-sky-500/15 text-sky-300 border-sky-500/35";
    case "RECOVERING":
    case "recovering":
      return "bg-indigo-500/15 text-indigo-300 border-indigo-500/35";
    default:
      return "bg-rose-500/15 text-rose-300 border-rose-500/35";
  }
}

function getSpecialistBadgeClasses(state: SpecialistReadinessStatus): string {
  switch (state) {
    case "available":
    case "tested":
      return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
    case "limited":
      return "bg-amber-500/15 text-amber-300 border-amber-500/30";
    case "under_development":
      return "bg-slate-800 text-slate-300 border-slate-700";
    default:
      return "bg-rose-500/15 text-rose-300 border-rose-500/30";
  }
}

export const SystemDiagnosticsTool: React.FC = () => {
  const { language, readinessReport: ctxReadiness, refreshOperationalReadiness, autonomousMissions } = useApp();
  const [health, setHealth] = useState<SystemHealthData | null>(null);
  const [readiness, setReadiness] = useState<ReadinessReport | null>(ctxReadiness);
  const [specialists, setSpecialists] = useState<SpecialistCapabilityEntry[]>([]);
  const [serverPerf, setServerPerf] = useState<PerformanceSummary | null>(null);
  const [clientPerf, setClientPerf] = useState<PerformanceSummary>(() =>
    performanceMonitor.getSummary()
  );
  const [loading, setLoading] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [maintenanceNote, setMaintenanceNote] = useState<string | null>(null);

  const loadHealth = async () => {
    setLoading(true);
    setDiagError(null);
    try {
      const [healthData, perfData, readinessData] = await Promise.all([
        fetchSystemHealth(),
        fetchPlatformPerformance(),
        fetchOperationalReadiness(),
      ]);
      if (!healthData && !perfData && !readinessData) {
        setDiagError(
          language === "om"
            ? "Ragaa fayyaa sirnaa backend irraa fiduun hin danda'amne."
            : "Could not reach backend diagnostics endpoints. Showing local client telemetry."
        );
      }
      setHealth(healthData);
      if (readinessData?.readiness) {
        setReadiness(readinessData.readiness);
        setSpecialists(readinessData.specialists || []);
      } else if (healthData?.readiness) {
        setReadiness(healthData.readiness);
        setSpecialists(healthData.specialists || []);
      }
      if (perfData?.summary) {
        setServerPerf(perfData.summary);
      } else if (healthData?.performanceSummary) {
        setServerPerf(healthData.performanceSummary);
      }
      setClientPerf(performanceMonitor.getSummary());
      void refreshOperationalReadiness();
    } catch (err: any) {
      console.error("[QAXALE] Diagnostics load error:", err);
      setDiagError(err?.message || "Failed to refresh system diagnostics.");
    } finally {
      setLoading(false);
    }
  };

  const handleMaintenanceSweep = async () => {
    setLoading(true);
    setDiagError(null);
    try {
      const res = await runReadinessMaintenance();
      if (res?.readiness) {
        setReadiness(res.readiness);
        setSpecialists(res.specialists || []);
        setMaintenanceNote(
          language === "om"
            ? `Qulqulleessi xumurameera (${res.cleanedEntries || 0} kuusaa yeroo darbe haqame).`
            : `Maintenance sweep completed (${res.cleanedEntries || 0} expired entries swept).`
        );
      } else {
        setDiagError(
          language === "om"
            ? "Tajaajilli maintenance yeroof hin argamne."
            : "Maintenance endpoint returned no payload."
        );
      }
      await loadHealth();
    } catch (err: any) {
      setDiagError(err?.message || "Maintenance sweep failed.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHealth();
  }, []);

  const formatUptime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) return `${hrs}h ${mins % 60}m`;
    return `${mins}m ${seconds % 60}s`;
  };

  const activePerf = serverPerf && serverPerf.totalRequests > 0 ? serverPerf : clientPerf;
  const localRecoverableCount = autonomousMissions.filter(
    (m) =>
      m.status === "paused" ||
      m.status === "failed" ||
      m.status === "awaiting_approval" ||
      m.durableState === "interrupted" ||
      m.durableState === "failed"
  ).length;

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-bold text-white">
            {language === "om"
              ? "Qophii Hojii & Qorannoo Sirnaa (Operational Intelligence)"
              : "Operational Intelligence & Readiness Monitor"}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleMaintenanceSweep}
            disabled={loading}
            className="px-2.5 py-1 bg-slate-950 hover:bg-slate-900 border border-slate-800 rounded-lg text-[11px] text-slate-300 flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Wrench className="w-3 h-3 text-amber-400" />
            <span>{language === "om" ? "Qophii Mirkanessi" : "Run Maintenance"}</span>
          </button>
          <button
            type="button"
            onClick={loadHealth}
            disabled={loading}
            className="px-2.5 py-1 bg-slate-950 hover:bg-slate-900 border border-slate-800 rounded-lg text-[11px] text-slate-300 flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
            <span>{language === "om" ? "Haaromsi" : "Refresh"}</span>
          </button>
        </div>
      </div>

      {diagError && (
        <div className="px-3 py-2 rounded-lg bg-rose-950/40 border border-rose-500/30 text-[11px] text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="truncate">{diagError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadHealth()}
            className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold shrink-0"
          >
            {language === "om" ? "Irra deebi'i" : "Retry"}
          </button>
        </div>
      )}

      {maintenanceNote && (
        <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center justify-between">
          <span>{maintenanceNote}</span>
          <button
            type="button"
            onClick={() => setMaintenanceNote(null)}
            className="text-emerald-400 hover:text-emerald-200 font-mono text-[10px]"
          >
            OK
          </button>
        </div>
      )}

      {/* 5-State Operational Readiness Banner */}
      {readiness && (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold text-white uppercase tracking-wide">
                  {language === "om" ? "Sadarkaa Qophii Sirnaa" : "Overall Operational State"}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono border ${getStateBadgeClasses(
                    readiness.overallState
                  )}`}
                >
                  {readiness.overallState}
                </span>
              </div>
              <p className="text-xs text-slate-300">{readiness.summary}</p>
            </div>
            <div className="text-right text-[10px] font-mono text-slate-400 tabular-nums space-y-0.5">
              <div>
                {language === "om" ? "Yeroo Mirkaneeffame:" : "Verified:"}{" "}
                {new Date(readiness.checkedAt).toLocaleTimeString()}
              </div>
              <div>
                {language === "om" ? "Sakatta'iinsa Yeroo Hunda:" : "Scheduled Probe:"}{" "}
                {readiness.scheduledMaintenanceActive ? "Active (60s)" : "Idle"}
              </div>
            </div>
          </div>

          {/* Task & Execution Continuity KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            <div className="p-2.5 bg-slate-900/70 border border-slate-800 rounded-lg tabular-nums">
              <span className="text-[10px] text-slate-400 block">
                {language === "om" ? "Hojiilee Raawwii Irra Jiran" : "Active Tasks"}
              </span>
              <span className="text-sm font-bold font-mono text-sky-400">
                {readiness.activeTasksCount}
              </span>
            </div>
            <div className="p-2.5 bg-slate-900/70 border border-slate-800 rounded-lg tabular-nums">
              <span className="text-[10px] text-slate-400 block">
                {language === "om" ? "Kan Deebifamu Danda'u" : "Recoverable Tasks"}
              </span>
              <span className="text-sm font-bold font-mono text-amber-400">
                {Math.max(readiness.recoverableTasksCount, localRecoverableCount)}
              </span>
            </div>
            <div className="p-2.5 bg-slate-900/70 border border-slate-800 rounded-lg tabular-nums">
              <span className="text-[10px] text-slate-400 block">
                {language === "om" ? "Hojiilee Kufan" : "Failed Runs"}
              </span>
              <span className="text-sm font-bold font-mono text-rose-400">
                {readiness.failedTasksCount}
              </span>
            </div>
            <div className="p-2.5 bg-slate-900/70 border border-slate-800 rounded-lg tabular-nums">
              <span className="text-[10px] text-slate-400 block">
                {language === "om" ? "Kuusaa Yeroo Gabaabaa" : "Context Cache"}
              </span>
              <span className="text-sm font-bold font-mono text-emerald-400">
                {health ? `${health.cache.totalEntries}/${health.cache.maxEntries}` : "Active"}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Real Performance Monitor Card */}
      <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>
              {language === "om"
                ? "Safartuu Saffisaa & Adaptive Routing (Real Metrics)"
                : "Adaptive Response & Performance Monitor"}
            </span>
          </h4>
          <span className="text-[10px] font-mono text-slate-400 tabular-nums">
            {activePerf.totalRequests} {language === "om" ? "gaaffii" : "reqs"}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
          <div className="p-2.5 bg-slate-900/70 border border-slate-800/80 rounded-lg">
            <span className="text-[10px] text-slate-400 block">Avg TTFT</span>
            <span className="text-xs font-bold font-mono text-emerald-400">
              {activePerf.avgTtftMs} ms
            </span>
          </div>
          <div className="p-2.5 bg-slate-900/70 border border-slate-800/80 rounded-lg">
            <span className="text-[10px] text-slate-400 block">Avg Total Latency</span>
            <span className="text-xs font-bold font-mono text-sky-400">
              {activePerf.avgLatencyMs} ms
            </span>
          </div>
          <div className="p-2.5 bg-slate-900/70 border border-slate-800/80 rounded-lg">
            <span className="text-[10px] text-slate-400 block">Cache Hit Rate</span>
            <span className="text-xs font-bold font-mono text-amber-400">
              {Math.round(activePerf.cacheHitRate * 100)}%
            </span>
          </div>
          <div className="p-2.5 bg-slate-900/70 border border-slate-800/80 rounded-lg">
            <span className="text-[10px] text-slate-400 block">Failure / Abort</span>
            <span className="text-xs font-bold font-mono text-slate-200">
              {Math.round(activePerf.failureRate * 100)}% / {Math.round(activePerf.streamInterruptionRate * 100)}%
            </span>
          </div>
        </div>

        {Object.keys(activePerf.byMode).length > 0 && (
          <div className="pt-2 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
            {Object.entries(activePerf.byMode).map(([modeKey, stat]) => (
              <div key={modeKey} className="p-2 bg-slate-900 border border-slate-800 rounded-lg text-[10px] font-mono">
                <span className="text-amber-300 uppercase block">{modeKey}</span>
                <span className="text-slate-300">
                  {stat.count}x · {stat.avgLatencyMs}ms
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Categorized Error Telemetry & Estimated Usage Strip */}
        <div className="pt-2 border-t border-slate-800/80 space-y-2 tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 font-mono">
            <span>
              {language === "om" ? "Tilmaama Tokenii (Est.):" : "Est. Token Volume:"}{" "}
              <strong className="text-slate-200">
                {(activePerf.totalEstimatedTokens || 0).toLocaleString()}
              </strong>
            </span>
            <span>
              {language === "om" ? "Tilmaama Baasii (Est.):" : "Est. API Cost:"}{" "}
              <strong className="text-emerald-300">
                ${(activePerf.totalEstimatedCostUsd || 0).toFixed(4)}
              </strong>
            </span>
          </div>

          {activePerf.errorCounts && (
            <div className="grid grid-cols-5 gap-1.5 text-[10px] font-mono">
              {(["app", "backend", "ai", "db", "network"] as const).map((cat) => {
                const count = activePerf.errorCounts?.[cat] || 0;
                return (
                  <div
                    key={cat}
                    className={`p-1.5 rounded-lg border text-center ${
                      count > 0
                        ? "bg-rose-950/30 border-rose-500/30 text-rose-300"
                        : "bg-slate-900/70 border-slate-800 text-slate-400"
                    }`}
                  >
                    <span className="uppercase block text-[9px]">{cat}</span>
                    <span className="font-bold">{count}</span>
                  </div>
                );
              })}
            </div>
          )}

          {activePerf.recentErrors && activePerf.recentErrors.length > 0 && (
            <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
              {activePerf.recentErrors.slice(0, 6).map((errEvt) => (
                <div
                  key={errEvt.id}
                  className="p-2 bg-rose-950/20 border border-rose-500/20 rounded-lg text-[10px] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-mono uppercase text-rose-300 mr-1.5">[{errEvt.category}]</span>
                    <span className="font-mono text-slate-400 mr-1.5">{errEvt.endpoint}</span>
                    <span className="text-slate-200 break-words">{errEvt.message}</span>
                  </div>
                  <span className="text-slate-500 font-mono shrink-0">
                    {new Date(errEvt.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* AI Provider Abstraction Layer Status */}
      {readiness && readiness.providers.length > 0 && (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-amber-400" />
            <span>
              {language === "om" ? "Caasaa Kennitoota AI (Provider Hierarchy)" : "AI Provider Abstraction Hierarchy"}
            </span>
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {readiness.providers.map((prov) => (
              <div
                key={prov.id}
                className="p-2.5 bg-slate-900/80 border border-slate-800 rounded-lg space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-100 truncate">{prov.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ${getStateBadgeClasses(
                      prov.state
                    )}`}
                  >
                    {prov.state}
                  </span>
                </div>
                <div className="text-[10px] font-mono text-slate-400">
                  {prov.configured ? "Configured" : "Not Configured"} · {prov.available ? "Available" : "Standby/Off"}
                </div>
                {prov.reason && <p className="text-[10px] text-slate-400 leading-snug">{prov.reason}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 11-Component Operational Readiness Matrix */}
      {readiness && (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5 text-sky-400" />
            <span>
              {language === "om" ? "Fayyaa Qaamolee Sirnaa (11 Subsystems)" : "Subsystem Operational Readiness Matrix"}
            </span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {readiness.components.map((comp) => (
              <div
                key={comp.id}
                className="p-2.5 bg-slate-900/70 border border-slate-800/90 rounded-lg space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-100 truncate">{comp.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ${getStateBadgeClasses(
                      comp.state
                    )}`}
                  >
                    {comp.state}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 leading-snug">{comp.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Specialist Intelligence Capability Registry */}
      {specialists.length > 0 && (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {language === "om"
                  ? "Galmee Dandeettii Addaa (Specialist Intelligence Registry)"
                  : "Specialist Intelligence & Capability Registry"}
              </span>
            </h4>
            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
              {specialists.length} modules
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {specialists.map((spec) => (
              <div
                key={spec.id}
                className="p-2.5 bg-slate-900/80 border border-slate-800 rounded-lg space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-200 truncate">{spec.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase border ${getSpecialistBadgeClasses(
                      spec.readinessState
                    )}`}
                  >
                    {spec.readinessState}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 truncate font-mono">
                  {spec.capabilities.join(" · ")}
                </div>
                <div className="text-[10px] text-slate-500">{spec.errorHandlingPolicy}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Operational Incidents Feed */}
      {readiness && (
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            <span>
              {language === "om" ? "Muudannoowwan Sirnaa Dhiyoo" : "Recent Operational Incidents"}
            </span>
          </h4>
          {readiness.incidents.length === 0 ? (
            <div className="p-3 bg-slate-900/60 border border-slate-800 rounded-lg text-[11px] text-slate-400 flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                {language === "om"
                  ? "Muudannoon dogoggoraa yeroo dhiyoo hin galmaa'ne."
                  : "No recent operational incidents recorded."}
              </span>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {readiness.incidents.map((inc) => (
                <div
                  key={inc.id}
                  className="p-2 bg-slate-900 border border-slate-800 rounded-lg flex items-start justify-between gap-2 text-[11px]"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1.5">
                      {inc.resolved ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      ) : (
                        <XCircle className="w-3 h-3 text-amber-400 shrink-0" />
                      )}
                      <span className="font-mono text-[10px] uppercase text-slate-300">
                        {inc.component}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                        {new Date(inc.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-slate-300 truncate">{inc.message}</p>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono uppercase border shrink-0 ${
                      inc.resolved
                        ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/25"
                        : inc.severity === "critical"
                        ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                        : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                    }`}
                  >
                    {inc.resolved ? "resolved" : inc.severity}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {health ? (
        <div className="space-y-4">
          {/* Runtime Metrics Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
              <span className="text-[10px] text-slate-400 font-semibold block">
                {language === "om" ? "Haala Sirnaa" : "Runtime Status"}
              </span>
              <span
                className={`mt-1 inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase font-mono border ${getStateBadgeClasses(
                  health.overallState || health.status
                )}`}
              >
                {health.overallState || health.status}
              </span>
            </div>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
              <span className="text-[10px] text-slate-400 font-semibold block">
                {language === "om" ? "Yeroo Hojii (Uptime)" : "Server Uptime"}
              </span>
              <span className="text-xs font-bold text-white font-mono mt-1 block">
                {formatUptime(health.uptimeSec)}
              </span>
            </div>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
              <span className="text-[10px] text-slate-400 font-semibold block">
                {language === "om" ? "Memory (Heap)" : "Memory Usage"}
              </span>
              <span className="text-xs font-bold text-sky-400 font-mono mt-1 block">
                {health.memory.heapUsedMb} MB
              </span>
            </div>

            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
              <span className="text-[10px] text-slate-400 font-semibold block">
                {language === "om" ? "Kuusaa Cache" : "AI Cache"}
              </span>
              <span className="text-xs font-bold text-amber-400 font-mono mt-1 block">
                {health.cache.totalEntries}/{health.cache.maxEntries} entries
              </span>
            </div>
          </div>

          {/* Model Availability Grid */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-purple-400" />
              {language === "om" ? "Modeloota Gemini & Haala Quota" : "Configured Models & Quota State"}
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {health.models.map((m, idx) => (
                <div
                  key={idx}
                  className="p-2.5 bg-slate-900/80 border border-slate-800/80 rounded-lg flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        m.available ? "bg-emerald-400" : "bg-amber-400"
                      }`}
                    />
                    <span className="text-[11px] font-mono text-slate-200">{m.model}</span>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                      m.available
                        ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                        : "bg-amber-500/10 text-amber-300 border-amber-500/20"
                    }`}
                  >
                    {m.available ? "Ready" : "Cooldown"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Active Endpoints List */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-sky-400" />
              {language === "om" ? "Endpointoota Hojjechaa Jiran" : "Active Core API Endpoints"}
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5">
              {health.activeEndpoints.map((ep, idx) => (
                <div
                  key={idx}
                  className="px-2 py-1.5 bg-slate-900 border border-slate-800/80 rounded font-mono text-[10px] text-slate-300 flex items-center gap-1.5"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                  <span className="truncate">{ep}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="p-6 text-center bg-slate-950 border border-slate-800 rounded-xl">
          <Clock className="w-5 h-5 text-slate-500 mx-auto mb-2" />
          <p className="text-xs text-slate-400">
            {language === "om" ? "Ragaa sirnaa fe'aa jira..." : "Loading operational telemetry..."}
          </p>
        </div>
      )}
    </div>
  );
};
