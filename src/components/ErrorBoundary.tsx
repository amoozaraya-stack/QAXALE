import React, { ErrorInfo, ReactNode } from "react";
import { RefreshCw, ShieldAlert } from "lucide-react";
import { reportOperationalClientError } from "../utils/safeBrowser";

interface Props {
  children: ReactNode;
  compact?: boolean;
  label?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("[QAXALE Global Error Boundary caught exception]:", error, errorInfo);
    reportOperationalClientError({
      category: "app",
      endpoint: `react:${this.props.label || "ErrorBoundary"}`,
      code: error?.name || "REACT_RENDER_ERROR",
      message: error?.message || String(error),
    });
    this.setState({ error, errorInfo });
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetCache = () => {
    try {
      localStorage.removeItem("qaxale_conversations");
      localStorage.removeItem("qaxale_active_conv_id");
    } catch {}
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.compact) {
        return (
          <div className="px-3 py-2 bg-rose-950/50 border-y border-rose-500/30 text-xs text-rose-200 flex items-center justify-between gap-2">
            <span className="truncate">
              {this.props.label ? `${this.props.label}: ` : ""}Display error recovered safely.
            </span>
            <button
              type="button"
              onClick={this.handleRetry}
              className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold shrink-0"
            >
              Retry
            </button>
          </div>
        );
      }

      return (
        <div className="py-6 px-3 flex items-center justify-center">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7" />
            </div>

            <div>
              <h2 className="text-base font-bold text-white">
                Dogoggorri Hin Eegamne Uumameera
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                An unexpected error occurred in this view. Your data is safely preserved.
              </p>
            </div>

            {this.state.error && (
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-left font-mono text-[11px] text-rose-300 max-h-32 overflow-y-auto">
                {this.state.error.message || String(this.state.error)}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={this.handleRetry}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-all shadow-md active:scale-95"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Deebi'ii Yaali (Retry View)</span>
              </button>

              <button
                type="button"
                onClick={this.handleReload}
                className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-all active:scale-95"
              >
                <span>Haaromsi (Reload)</span>
              </button>
            </div>

            <button
              type="button"
              onClick={this.handleResetCache}
              className="text-[11px] text-slate-400 hover:text-amber-400 underline underline-offset-2 transition-colors"
            >
              Reset Local Chat Cache Safely
            </button>

            <div className="pt-3 border-t border-slate-800/80 text-[10px] text-slate-500">
              QAXALE • Developed by HAMZA YASIN by ORONID TECH
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
