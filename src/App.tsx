import React from "react";
import { AppProvider, useApp } from "./context/AppContext";
import { Header } from "./components/Header";
import { BottomNav } from "./components/BottomNav";
import { HomeView } from "./components/HomeView";
import { InterpretView } from "./components/InterpretView";
import { ChatView } from "./components/ChatView";
import { LearnView } from "./components/LearnView";
import { TranslateView } from "./components/TranslateView";
import { CodeView } from "./components/CodeView";
import { ToolsView } from "./components/ToolsView";
import { ProfileView } from "./components/ProfileView";
import { AutonomousView } from "./components/AutonomousView";
import { TechDictionaryModal } from "./components/TechDictionaryModal";
import { InstallModal } from "./components/InstallModal";
import { DataFlowInspectorModal } from "./components/DataFlowInspectorModal";
import { AuthModal } from "./components/AuthModal";
import { ErrorBoundary } from "./components/ErrorBoundary";

const AppContent: React.FC = () => {
  const { activeTab, showAuthModal, setShowAuthModal, persistenceNotice, clearPersistenceNotice } = useApp();

  const renderActiveTab = () => {
    switch (activeTab) {
      case "home":
        return <HomeView />;
      case "autonomous":
        return <AutonomousView />;
      case "interpret":
        return <InterpretView />;
      case "chat":
        return <ChatView />;
      case "learn":
        return <LearnView />;
      case "translate":
        return <TranslateView />;
      case "code":
        return <CodeView />;
      case "tools":
        return <ToolsView />;
      case "profile":
        return <ProfileView />;
      default:
        return <HomeView />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-amber-500 selection:text-slate-950 flex flex-col items-center">
      {/* Mobile Shell Wrapper */}
      <div className="w-full max-w-md min-h-screen flex flex-col bg-slate-950 border-x border-slate-800/40 shadow-2xl relative">
        <ErrorBoundary compact label="Header">
          <Header />
        </ErrorBoundary>

        <main className="flex-1 px-3.5 sm:px-4 pt-3 pb-20">
          {persistenceNotice && (
            <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-center justify-between gap-2">
              <span className="leading-snug">{persistenceNotice}</span>
              {clearPersistenceNotice && (
                <button
                  type="button"
                  onClick={clearPersistenceNotice}
                  className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[10px] font-bold shrink-0"
                >
                  OK
                </button>
              )}
            </div>
          )}

          <ErrorBoundary label={`Tab:${activeTab}`}>
            {renderActiveTab()}
          </ErrorBoundary>
        </main>

        <ErrorBoundary compact label="Navigation">
          <BottomNav />
        </ErrorBoundary>
        <ErrorBoundary compact label="Dictionary">
          <TechDictionaryModal />
        </ErrorBoundary>
        <ErrorBoundary compact label="Inspector">
          <DataFlowInspectorModal />
        </ErrorBoundary>
        <ErrorBoundary compact label="Install">
          <InstallModal />
        </ErrorBoundary>
        <ErrorBoundary compact label="Auth">
          <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} />
        </ErrorBoundary>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary label="Root">
      <AppProvider>
        <AppContent />
      </AppProvider>
    </ErrorBoundary>
  );
}

