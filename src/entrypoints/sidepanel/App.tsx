import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, KeyRound, RefreshCw } from 'lucide-react';
import { ChatBubble } from '../../components/ChatBubble';
import { ChatInput } from '../../components/ChatInput';
import { Header } from '../../components/Header';
import { QuickActions } from '../../components/QuickActions';
import { SettingsView } from '../../components/SettingsView';
import { AIError, getModelOption } from '../../modules/ai';
import { isContactQuestion } from '../../modules/chat/contacts';
import { streamPageAnswer } from '../../modules/chat/manager';
import type { ChatMessage } from '../../modules/chat/types';
import { chunkExtractedPage } from '../../modules/chunking/chunker';
import type { DocumentChunk } from '../../modules/chunking/types';
import type { CitationRef } from '../../modules/citations/types';
import type { ExtractionStatus, PageTheme } from '../../modules/extraction/types';
import {
  sendRuntimeMessage,
  type ActiveTabInfo,
  type BackgroundEvent,
  type ExtractActiveTabPayload,
  type HighlightResult,
} from '../../modules/messaging/protocol';
import { getQuickAction, type QuickActionId } from '../../modules/prompts/templates';
import {
  clearAllLocalDatabaseData,
  deleteChatSession,
  getChatSession,
  saveChatSession,
  savePageRecord,
} from '../../modules/storage/db';
import {
  clearSettings,
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
} from '../../modules/storage/settings';
import {
  clearAllUsage,
  getModelDailyUsage,
  markModelQuotaExhausted,
  markModelRateLimited,
  recordModelRequest,
  type ModelDailyUsage,
} from '../../modules/storage/usage';
import type { UserSettings } from '../../modules/storage/types';

function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const [tabInfo, setTabInfo] = useState<ActiveTabInfo | null>(null);
  const [activeTabId, setActiveTabId] = useState<number | null>(null);
  const [detectedPageTheme, setDetectedPageTheme] = useState<PageTheme | null>(null);
  const [extraction, setExtraction] = useState<ExtractionStatus>({ state: 'idle' });
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [tabChangedNotice, setTabChangedNotice] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [dailyUsage, setDailyUsage] = useState<ModelDailyUsage | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const extractSeqRef = useRef(0);
  const themeSeqRef = useRef(0);
  const settingsRef = useRef<UserSettings>(settings);
  settingsRef.current = settings;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  }, []);

  // Apply theme class to document root (Auto matches active webpage UI theme, falling back to OS)
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const dark =
        settings.theme === 'dark' ||
        (settings.theme === 'system' &&
          (detectedPageTheme ? detectedPageTheme === 'dark' : media.matches));
      root.classList.toggle('dark', dark);
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [settings.theme, detectedPageTheme]);

  // Load persisted settings on mount
  useEffect(() => {
    loadSettings().then((loaded) => {
      setSettings(loaded);
      setSettingsLoaded(true);
    });
  }, []);

  // Load daily usage stats whenever the selected model changes
  useEffect(() => {
    if (!settings.model) return;
    getModelDailyUsage(settings.model).then(setDailyUsage);
  }, [settings.model]);

  // Auto-scroll chat to bottom during streaming or new messages
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  const syncActiveTabTheme = useCallback(async () => {
    const seq = ++themeSeqRef.current;
    const res = await sendRuntimeMessage<PageTheme>({ type: 'GET_ACTIVE_TAB_THEME' });
    if (seq !== themeSeqRef.current) return;
    setDetectedPageTheme(res.ok ? res.data : null);
  }, []);

  const extractCurrentTab = useCallback(async (options?: { silent?: boolean }) => {
    const seq = ++extractSeqRef.current;
    const silent = options?.silent ?? false;
    setTabChangedNotice(false);
    if (!silent) {
      setExtraction({ state: 'extracting' });
      void syncActiveTabTheme();
    }

    const tabRes = await sendRuntimeMessage<ActiveTabInfo>({ type: 'GET_ACTIVE_TAB_INFO' });
    if (seq !== extractSeqRef.current) return;
    if (tabRes.ok) {
      setTabInfo(tabRes.data);
      setActiveTabId(tabRes.data.tabId);
      // Only bail out early if we actually see an unsupported URL (e.g. chrome://, brave://).
      // If url is empty (no host/activeTab visibility yet), still attempt extraction.
      if (tabRes.data.url && !tabRes.data.isSupported) {
        setChunks([]);
        if (!silent) setMessages([]);
        setExtraction({
          state: 'error',
          code: 'UNSUPPORTED_PAGE',
          message: tabRes.data.unsupportedReason ?? 'This page is not supported.',
        });
        return;
      }
    }

    const res = await sendRuntimeMessage<ExtractActiveTabPayload>({
      type: 'EXTRACT_ACTIVE_TAB',
    });
    if (seq !== extractSeqRef.current) return;

    if (!res.ok) {
      if (!silent) {
        setChunks([]);
        setExtraction({
          state: 'error',
          code: res.code,
          message: res.error,
        });
      }
      return;
    }

    const { tabId, page } = res.data;
    const pageChunks = chunkExtractedPage(page);

    setActiveTabId(tabId);
    setChunks(pageChunks);
    setExtraction({ state: 'ready', page });

    // Cache page & chunks locally; only replace chat messages on full load (not silent DOM updates)
    await savePageRecord({
      url: page.url,
      page,
      chunks: pageChunks,
      updatedAt: Date.now(),
    });

    if (!silent) {
      const savedChat = await getChatSession(page.url);
      setMessages(savedChat?.messages ?? []);
    }
  }, [syncActiveTabTheme]);

  // Listen for active tab changes and live DOM content expansions
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;

    const listener = (event: BackgroundEvent, sender: chrome.runtime.MessageSender) => {
      if (event?.type === 'PAGE_THEME_CHANGED') {
        if (sender.tab?.active && sender.frameId === 0) void syncActiveTabTheme();
        return;
      }
      if (event?.type === 'PAGE_CONTENT_UPDATED') {
        extractCurrentTab({ silent: true });
        return;
      }
      if (event?.type === 'TAB_CHANGED') {
        if (settingsRef.current.autoExtractOnTabChange) {
          extractCurrentTab();
        } else {
          setTabChangedNotice(true);
          void syncActiveTabTheme();
        }
      }
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [extractCurrentTab, syncActiveTabTheme]);

  // Initial extraction when side panel opens
  useEffect(() => {
    void extractCurrentTab();
  }, [extractCurrentTab]);

  const handleSaveSettings = async (patch: Partial<UserSettings>) => {
    const next = await saveSettings(patch);
    setSettings(next);
  };

  const handleClearAllData = async () => {
    abortRef.current?.abort();
    await clearAllLocalDatabaseData();
    await clearSettings();
    await clearAllUsage();
    setSettings(DEFAULT_SETTINGS);
    setDailyUsage(null);
    setMessages([]);
    showToast('All local data cleared.');
  };

  const handleNewChat = async () => {
    abortRef.current?.abort();
    setMessages([]);
    setInput('');
    if (extraction.state === 'ready') {
      await deleteChatSession(extraction.page.url);
    }
    showToast('Started a new chat.');
  };

  const handleCitationClick = async (citation: CitationRef) => {
    if (activeTabId === null) {
      showToast('No active tab available for highlighting.');
      return;
    }

    const res = await sendRuntimeMessage<HighlightResult>({
      type: 'HIGHLIGHT_CITATION',
      tabId: activeTabId,
      sectionId: citation.sectionId,
      quote: citation.excerpt,
    });

    if (!res.ok || !res.data.found) {
      showToast(res.ok ? res.data.reason ?? 'Passage not found on page.' : res.error);
    }
  };

  const runPrompt = async (
    queryText: string,
    options?: {
      displayText?: string;
      forceGlobalCoverage?: boolean;
      baseHistory?: ChatMessage[];
    },
  ) => {
    if (extraction.state !== 'ready') return;
    if (!settings.apiKey.trim()) {
      setIsSettingsOpen(true);
      showToast('Add your Gemini API key in Settings first.');
      return;
    }
    if (!settings.privacyAccepted) {
      setIsSettingsOpen(true);
      showToast('Please review and accept the Gemini privacy notice in Settings.');
      return;
    }

    const page = extraction.page;
    const historyBefore = options?.baseHistory ?? messages;

    const userMessage: ChatMessage = {
      id: createId(),
      role: 'user',
      content: options?.displayText ?? queryText,
      createdAt: Date.now(),
    };

    const assistantId = createId();
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      isStreaming: true,
    };

    const nextMessages = [...historyBefore, userMessage, assistantPlaceholder];
    setMessages(nextMessages);
    setInput('');
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      // A phone reveal or a replaced mailto link can be too small for the SPA observer.
      let currentPage = page;
      if (isContactQuestion(queryText)) {
        const fresh = await sendRuntimeMessage<ExtractActiveTabPayload>({ type: 'EXTRACT_ACTIVE_TAB' });
        if (!fresh.ok) throw new Error(fresh.error);
        if (fresh.data.tabId !== activeTabId || fresh.data.page.url !== page.url) {
          throw new Error('The active page changed. Refresh PageLens and try again.');
        }
        currentPage = fresh.data.page;
      }
      const finalResult = await streamPageAnswer({
        page: currentPage,
        chunks: currentPage === page ? chunks : chunkExtractedPage(currentPage),
        history: historyBefore,
        query: queryText,
        apiKey: settings.apiKey,
        model: settings.model,
        forceGlobalCoverage: options?.forceGlobalCoverage,
        signal: controller.signal,
        onUpdate: (partial) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: partial.content,
                    citations: partial.citations,
                    contextMode: partial.contextMode,
                    contextChunksUsed: partial.contextChunksUsed,
                  }
                : m,
            ),
          );
        },
      });

      const finalized: ChatMessage[] = [
        ...historyBefore,
        userMessage,
        {
          id: assistantId,
          role: 'assistant',
          content: finalResult.content,
          localExport: finalResult.localExport,
          citations: finalResult.citations,
          contextMode: finalResult.contextMode,
          contextChunksUsed: finalResult.contextChunksUsed,
          createdAt: Date.now(),
          isStreaming: false,
        },
      ];

      setMessages(finalized);
      if (!finalResult.localExport) recordModelRequest(settings.model, finalResult.totalTokens ?? 0).then(setDailyUsage);
      await saveChatSession({
        url: page.url,
        pageTitle: page.title,
        messages: finalized,
        updatedAt: Date.now(),
      });
    } catch (err) {
      if (err instanceof AIError && err.code === 'QUOTA_EXCEEDED') {
        markModelQuotaExhausted(settings.model, err.quotaLimit).then(setDailyUsage);
      } else if (err instanceof AIError && err.code === 'RATE_LIMITED') {
        markModelRateLimited(settings.model, err.retryAfterSeconds).then(setDailyUsage);
      }
      const errorMessage =
        err instanceof AIError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Unexpected error while contacting Gemini.';

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                isStreaming: false,
                error: errorMessage,
              }
            : m,
        ),
      );
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    runPrompt(trimmed);
  };

  const handleQuickAction = (actionId: QuickActionId) => {
    const action = getQuickAction(actionId);
    if (!action || isStreaming) return;
    runPrompt(action.prompt, {
      displayText: action.label,
      forceGlobalCoverage: action.isGlobalCoverage,
    });
  };

  const handleRegenerate = () => {
    if (isStreaming || messages.length < 2) return;
    const lastUserIndex = [...messages]
      .map((m, idx) => ({ m, idx }))
      .reverse()
      .find((item) => item.m.role === 'user')?.idx;

    if (lastUserIndex === undefined) return;
    const lastUserMessage = messages[lastUserIndex]!;
    const historyBefore = messages.slice(0, lastUserIndex);
    runPrompt(lastUserMessage.content, { baseHistory: historyBefore });
  };

  const handleGrantPageAccess = async () => {
    if (typeof chrome !== 'undefined' && chrome.permissions?.request) {
      try {
        const granted = await chrome.permissions.request({
          origins: ['https://*/*', 'http://*/*'],
        });
        if (granted) {
          await handleSaveSettings({ autoExtractOnTabChange: true });
          await extractCurrentTab();
          return;
        }
      } catch {
        // Fall through to retry
      }
    }
    await extractCurrentTab();
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const isConfigured = Boolean(settings.apiKey.trim()) && settings.privacyAccepted;
  const isPageReady = extraction.state === 'ready';
  const modelLabel = getModelOption(settings.model)?.label ?? settings.model;

  return (
    <div className="relative flex h-screen w-full flex-col overflow-x-hidden bg-white text-zinc-900 dark:bg-[#0D0D0F] dark:text-zinc-100">
      <Header
        tabInfo={tabInfo}
        extraction={extraction}
        chunkCount={chunks.length}
        hasMessages={messages.length > 0}
        tabChangedNotice={tabChangedNotice}
        isSettingsOpen={isSettingsOpen}
        theme={settings.theme}
        dailyUsage={isConfigured ? dailyUsage : null}
        onThemeChange={(theme) => handleSaveSettings({ theme })}
        onToggleSettings={() => setIsSettingsOpen((v) => !v)}
        onNewChat={handleNewChat}
        onRefresh={() => extractCurrentTab()}
      />

      {isSettingsOpen ? (
        <SettingsView
          settings={settings}
          onSave={handleSaveSettings}
          onClearAllData={handleClearAllData}
          onClose={() => setIsSettingsOpen(false)}
        />
      ) : (
        <>
          {/* Main Scrollable Chat Body */}
          <main className="flex-1 overflow-x-hidden overflow-y-auto px-3 py-3">
            {/* Clean Setup Card when API key not yet configured */}
            {settingsLoaded && !isConfigured && (
              <div className="mb-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#161618]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-100">
                    <KeyRound className="h-3.5 w-3.5 text-zinc-500" />
                    Add your Gemini API key
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(true)}
                    className="shrink-0 rounded-lg bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                  >
                    Settings
                  </button>
                </div>
              </div>
            )}

            {/* Extraction Error / Unsupported Page State */}
            {extraction.state === 'error' && (
              <div className="mb-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-[#161618]">
                <div className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
                  <div className="space-y-2">
                    <p className="leading-relaxed">{extraction.message}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {extraction.code === 'PERMISSION_DENIED' && (
                        <button
                          type="button"
                          onClick={handleGrantPageAccess}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                        >
                          Grant page access
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => extractCurrentTab()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Retry
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Clean Empty State */}
            {messages.length === 0 && isPageReady && (
              <div className="flex flex-col gap-2.5 py-1">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Ask anything about this page
                </p>
                <QuickActions
                  disabled={!isConfigured || isStreaming}
                  onSelect={handleQuickAction}
                />
              </div>
            )}

            {/* Conversation Thread */}
            {messages.length > 0 && (
              <div className="space-y-3">
                {messages.map((msg, index) => (
                  <ChatBubble
                    key={msg.id}
                    message={msg}
                    isLatestAssistant={
                      msg.role === 'assistant' && index === messages.length - 1
                    }
                    isGenerating={isStreaming}
                    onCitationClick={handleCitationClick}
                    onRegenerate={handleRegenerate}
                    onOpenSettings={() => setIsSettingsOpen(true)}
                  />
                ))}
                <div ref={chatBottomRef} />
              </div>
            )}
          </main>

          {/* Compact Quick Actions strip above input once chatting */}
          {messages.length > 0 && isPageReady && (
            <div className="shrink-0 border-t border-zinc-200/70 px-3 py-1.5 dark:border-zinc-800/70">
              <QuickActions
                disabled={!isConfigured || isStreaming}
                onSelect={handleQuickAction}
              />
            </div>
          )}

          <ChatInput
            value={input}
            onChange={setInput}
            onSend={handleSend}
            onStop={handleStop}
            disabled={!isPageReady || !isConfigured}
            isStreaming={isStreaming}
            modelLabel={modelLabel}
            placeholder={
              !isConfigured
                ? 'Add your Gemini API key in Settings…'
                : !isPageReady
                  ? 'Open a webpage to start…'
                  : 'Ask anything about this page…'
            }
          />
        </>
      )}

      {/* Subtle floating toast */}
      {toast && (
        <div className="pointer-events-none absolute right-3 bottom-16 left-3 z-50 flex justify-center">
          <div className="rounded-lg bg-zinc-900 px-3 py-1.5 text-[11px] font-medium text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-950">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}
