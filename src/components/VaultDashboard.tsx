import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import {
  VaultSnapshot,
  VaultItemType,
  VaultSecretPayload,
  DecryptedRecord,
} from '../models/vault.js';
import { encryptVaultRecord } from '../crypto/vault.js';
import { saveVaultSnapshot } from '../storage/indexeddb.js';
import { generateTOTP } from '../crypto/totp.js';
import { createAuthCheckPayload } from '../backup/index.js';
import { MountainIcon } from './MountainIcon.js';
import {
  Lock,
  Plus,
  Search,
  Key,
  CreditCard,
  Terminal,
  FileText,
  Copy,
  Check,
  X,
  Layers,
  CheckCircle2,
  Settings,
  Star,
  FileUp,
  ArrowLeft,
} from 'lucide-react';
import { CompanionBridgeHook } from '../companion/useCompanionBridge.js';
import { McpBridgeHook } from '../companion/useMcpBridge.js';
import { useAutoLock } from '../hooks/useAutoLock.js';

import { extractDomain } from './vault/FaviconBadge.js';
import { RecordItemIconBadge } from './vault/CategoryBadges.js';
import { RecordDetailPane } from './vault/RecordDetailPane.js';
import { RecordFormDrawer } from './vault/RecordFormDrawer.js';
import type { SettingsTab } from './vault/VaultSettingsView.js';

const VaultSettingsView = lazy(() =>
  import('./vault/VaultSettingsView.js').then((m) => ({ default: m.VaultSettingsView }))
);
const VaultImportView = lazy(() =>
  import('./vault/VaultImportView.js').then((m) => ({ default: m.VaultImportView }))
);

export { extractDomain };
export type { DecryptedRecord } from '../models/vault.js';

export function renderFormattedTitle(title: string) {
  if (!title) return 'Untitled';
  const trimmed = title.trim();
  const domain = extractDomain(trimmed) || (trimmed.includes('.') && !trimmed.includes(' ') ? trimmed : null);

  if (domain && domain.includes('.')) {
    const parts = domain.split('.');
    if (parts.length >= 3) {
      const sub = parts.slice(0, -2).join('.');
      const root = parts.slice(-2).join('.');
      return (
        <span className="truncate inline-flex items-baseline gap-0.5">
          <span className="font-semibold text-zinc-100">{sub}</span>
          <span className="text-zinc-500 font-normal text-[11px]">.{root}</span>
        </span>
      );
    }
  }

  return <span className="font-semibold text-zinc-100 truncate">{title}</span>;
}

export type CategoryFilter = 'ALL' | 'FAVORITES' | VaultItemType;
export type ActiveDashboardView = 'vault' | 'import' | 'settings';

interface Props {
  snapshot: VaultSnapshot;
  activeKey: CryptoKey;
  items: DecryptedRecord[];
  onLock: () => void;
  onRefreshItems: () => Promise<void>;
  companion?: CompanionBridgeHook;
  mcp?: McpBridgeHook;
  onRegisterMcpNotifier?: (fn: (msg: string) => void) => void;
  onReturnToOverview?: () => void;
}

export const VaultDashboard: React.FC<Props> = ({
  snapshot,
  activeKey,
  items,
  onLock,
  onRefreshItems,
  companion,
  mcp,
  onRegisterMcpNotifier,
  onReturnToOverview,
}) => {
  // Search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('ALL');

  // Master-Detail selection & mobile drawer
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Top-level workspace views & overlays
  const [activeView, setActiveView] = useState<ActiveDashboardView>('vault');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('security');
  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [editingRecord, setEditingRecord] = useState<DecryptedRecord | null>(null);
  const [drawerDefaultType, setDrawerDefaultType] = useState<VaultItemType>('LOGIN');
  const [isSaving, setIsSaving] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  const openSettings = (tab: SettingsTab = 'security') => {
    setSettingsTab(tab);
    setActiveView('settings');
  };

  // Field states & feedback
  const [revealedFields, setRevealedFields] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Privacy: Allow external favicon fetch (Default: FALSE to eliminate domain leaks)
  const [allowFavicons, setAllowFavicons] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mountain_privacy_favicons') === 'true';
    } catch {
      return false;
    }
  });

  const searchInputRef = useRef<HTMLInputElement>(null);
  const clipboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCopiedSecretRef = useRef<string | null>(null);

  const isMac = useMemo(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
  }, []);

  // Auto-lock hook
  const { timeoutMinutes, setTimeoutMinutes } = useAutoLock(onLock);

  // Live rotating 2FA TOTP code for the active selected item only
  const [totpCodes, setTotpCodes] = useState<Record<string, { code: string; secondsRemaining: number }>>({});

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage((current) => (current === message ? null : current));
    }, 2200);
  }, []);

  useEffect(() => {
    onRegisterMcpNotifier?.(showToast);
  }, [onRegisterMcpNotifier, showToast]);

  // Clear pending clipboard auto-clear timer and scrub copied secret on unmount/lock
  useEffect(() => {
    return () => {
      if (clipboardTimerRef.current) {
        clearTimeout(clipboardTimerRef.current);
        clipboardTimerRef.current = null;
      }
      if (lastCopiedSecretRef.current) {
        lastCopiedSecretRef.current = null;
        navigator.clipboard?.writeText('').catch(() => {});
      }
    };
  }, []);

  // Clipboard copy with 30s auto-clear safety
  const copyToClipboard = async (text: string, id: string, label = 'Copied') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      showToast('Clipboard write failed');
      return;
    }

    lastCopiedSecretRef.current = text;
    setCopiedId(id);
    showToast(label);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);

    if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current);
    clipboardTimerRef.current = setTimeout(async () => {
      clipboardTimerRef.current = null;
      try {
        let shouldClear = true;
        try {
          const currentClip = await navigator.clipboard.readText();
          if (currentClip && currentClip !== text) {
            shouldClear = false;
          }
        } catch {
          shouldClear = true;
        }

        if (shouldClear) {
          await navigator.clipboard.writeText('');
          if (lastCopiedSecretRef.current === text) {
            lastCopiedSecretRef.current = null;
          }
          showToast('Clipboard cleared for security');
        }
      } catch {}
    }, 30000);
  };

  // Derived selected record object
  const selectedRecord = useMemo(() => {
    return items.find((r) => r.item.id === selectedRecordId) || null;
  }, [items, selectedRecordId]);

  // Periodic TOTP calculation only for the currently selected LOGIN record
  const selectedTotpSecret =
    selectedRecord?.item.type === 'LOGIN' ? selectedRecord.secret?.totpSecret : undefined;
  const selectedTotpId = selectedRecord?.item.id;

  useEffect(() => {
    if (!selectedTotpId || !selectedTotpSecret) {
      setTotpCodes({});
      return;
    }

    let cancelled = false;
    let lastWindow = -1;
    let cachedCode = '';

    const updateTick = async () => {
      const epochSec = Math.floor(Date.now() / 1000);
      const currentWindow = Math.floor(epochSec / 30);
      const secondsRemaining = 30 - (epochSec % 30);

      if (currentWindow !== lastWindow || !cachedCode) {
        try {
          const totp = await generateTOTP(selectedTotpSecret, epochSec);
          if (cancelled) return;
          lastWindow = currentWindow;
          cachedCode = totp.code;
        } catch {
          return;
        }
      }

      if (!cancelled && cachedCode) {
        setTotpCodes({ [selectedTotpId]: { code: cachedCode, secondsRemaining } });
      }
    };

    updateTick();
    const interval = setInterval(updateTick, 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [selectedTotpId, selectedTotpSecret]);

  const toggleFieldVisibility = (fieldKey: string) => {
    setRevealedFields((prev) => ({ ...prev, [fieldKey]: !prev[fieldKey] }));
  };

  const openAddDrawer = (type: VaultItemType = 'LOGIN') => {
    setEditingRecord(null);
    setDrawerDefaultType(type);
    setDrawerError(null);
    setShowAddDrawer(true);
  };

  const openEditDrawer = (record: DecryptedRecord) => {
    setEditingRecord(record);
    setDrawerDefaultType(record.item.type);
    setDrawerError(null);
    setShowAddDrawer(true);
  };

  const handleSaveItem = async ({
    editingItemId,
    type,
    title,
    secretPayload,
  }: {
    editingItemId: string | null;
    type: VaultItemType;
    title: string;
    secretPayload: VaultSecretPayload;
  }) => {
    try {
      setIsSaving(true);
      setDrawerError(null);

      const encryptedData = await encryptVaultRecord(secretPayload, activeKey);

      let updatedItems = [...snapshot.items];
      let targetId = editingItemId;
      if (editingItemId) {
        const idx = updatedItems.findIndex((i) => i.id === editingItemId);
        if (idx !== -1) {
          updatedItems[idx] = {
            ...updatedItems[idx],
            title,
            updatedAt: Date.now(),
            encryptedData,
          };
        }
      } else {
        const newId = crypto.randomUUID();
        targetId = newId;
        const newItem = {
          id: newId,
          type,
          title,
          favorite: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          encryptedData,
        };
        updatedItems = [newItem, ...updatedItems];
      }

      let authCheck = snapshot.authCheck;
      if (!authCheck) {
        try {
          authCheck = await createAuthCheckPayload(activeKey, snapshot.vaultId);
        } catch {}
      }

      const updatedSnapshot: VaultSnapshot = {
        ...snapshot,
        authCheck,
        updatedAt: Date.now(),
        items: updatedItems,
      };

      await saveVaultSnapshot(updatedSnapshot);
      await onRefreshItems();

      if (targetId) {
        setSelectedRecordId(targetId);
      }
      setEditingRecord(null);
      setShowAddDrawer(false);
      showToast(editingItemId ? 'Record updated' : 'Record created');
    } catch (err: any) {
      setDrawerError(`Save failed: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    try {
      const updatedSnapshot: VaultSnapshot = {
        ...snapshot,
        updatedAt: Date.now(),
        items: snapshot.items.filter((i) => i.id !== itemId),
      };

      await saveVaultSnapshot(updatedSnapshot);
      await onRefreshItems();
      if (selectedRecordId === itemId) {
        setSelectedRecordId(null);
      }
      setMobileDrawerOpen(false);
      setConfirmDeleteId(null);
      showToast('Record deleted');
    } catch (err: any) {
      showToast(`Delete failed: ${err.message}`);
    }
  };

  const handleToggleFavorite = async (itemId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      const updatedItems = snapshot.items.map((it) => {
        if (it.id === itemId) {
          return { ...it, favorite: !it.favorite, updatedAt: Date.now() };
        }
        return it;
      });
      const updatedSnapshot: VaultSnapshot = {
        ...snapshot,
        updatedAt: Date.now(),
        items: updatedItems,
      };
      await saveVaultSnapshot(updatedSnapshot);
      await onRefreshItems();
    } catch (err: any) {
      showToast(`Favorite failed: ${err.message}`);
    }
  };

  const counts = useMemo(() => {
    const res: Record<CategoryFilter, number> = {
      ALL: items.length,
      FAVORITES: 0,
      LOGIN: 0,
      CARD: 0,
      API_KEY: 0,
      SECURE_NOTE: 0,
    };
    for (const { item } of items) {
      if (item.favorite) res.FAVORITES++;
      if (item.type in res) res[item.type]++;
    }
    return res;
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((record) => {
      if (selectedCategory === 'FAVORITES') {
        if (!record.item.favorite) return false;
      } else if (selectedCategory !== 'ALL' && record.item.type !== selectedCategory) {
        return false;
      }

      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;

      const titleMatch = record.item.title.toLowerCase().includes(q);
      const sec = record.secret || {};

      if (record.item.type === 'LOGIN') {
        return (
          titleMatch ||
          (sec.username && sec.username.toLowerCase().includes(q)) ||
          (sec.url && sec.url.toLowerCase().includes(q))
        );
      }
      if (record.item.type === 'CARD') {
        return (
          titleMatch ||
          (sec.cardholderName && sec.cardholderName.toLowerCase().includes(q)) ||
          (sec.cardNumber && sec.cardNumber.includes(q))
        );
      }
      if (record.item.type === 'API_KEY') {
        return (
          titleMatch ||
          (sec.serviceName && sec.serviceName.toLowerCase().includes(q)) ||
          (sec.apiKey && sec.apiKey.toLowerCase().includes(q))
        );
      }
      if (record.item.type === 'SECURE_NOTE') {
        return titleMatch || (sec.content && sec.content.toLowerCase().includes(q));
      }
      return titleMatch;
    });
  }, [items, selectedCategory, searchQuery]);

  // Auto-select first item when category changes
  useEffect(() => {
    if (filteredItems.length > 0) {
      setSelectedRecordId(filteredItems[0].item.id);
    } else {
      setSelectedRecordId(null);
    }
  }, [selectedCategory]);

  // Ensure selection remains valid when filtered list changes (e.g. deletion)
  useEffect(() => {
    if (selectedRecordId && !filteredItems.some((r) => r.item.id === selectedRecordId)) {
      setSelectedRecordId(filteredItems.length > 0 ? filteredItems[0].item.id : null);
    }
  }, [filteredItems, selectedRecordId]);

  // Keyboard shortcut listeners
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput =
        target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

      if (e.key === 'Escape') {
        if (activeView === 'settings' || activeView === 'import') {
          setActiveView('vault');
          return;
        }
        if (confirmDeleteId) {
          setConfirmDeleteId(null);
          return;
        }
        if (showAddDrawer) {
          setShowAddDrawer(false);
          setDrawerError(null);
          return;
        }
        if (mobileDrawerOpen) {
          setMobileDrawerOpen(false);
          setConfirmDeleteId(null);
          return;
        }
        if (searchQuery) {
          setSearchQuery('');
          searchInputRef.current?.blur();
          return;
        }
        if (selectedRecordId) {
          setSelectedRecordId(null);
          setConfirmDeleteId(null);
          return;
        }
        return;
      }

      if (!isInput) {
        if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
          e.preventDefault();
          searchInputRef.current?.focus();
          return;
        }

        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          if (filteredItems.length === 0) return;
          e.preventDefault();
          const currentIndex = filteredItems.findIndex((r) => r.item.id === selectedRecordId);
          if (e.key === 'ArrowDown') {
            const nextIndex = currentIndex < filteredItems.length - 1 ? currentIndex + 1 : 0;
            setSelectedRecordId(filteredItems[nextIndex].item.id);
          } else {
            const prevIndex = currentIndex > 0 ? currentIndex - 1 : filteredItems.length - 1;
            setSelectedRecordId(filteredItems[prevIndex].item.id);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeView,
    confirmDeleteId,
    showAddDrawer,
    mobileDrawerOpen,
    selectedRecordId,
    searchQuery,
    filteredItems,
  ]);

  const categoryNavItems: Array<{
    id: CategoryFilter;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    color?: string;
  }> = [
    { id: 'ALL', label: 'All Items', icon: Layers },
    { id: 'FAVORITES', label: 'Favorites', icon: Star, color: 'text-amber-400' },
    { id: 'LOGIN', label: 'Logins', icon: Key, color: 'text-blue-400' },
    { id: 'CARD', label: 'Cards', icon: CreditCard, color: 'text-amber-400' },
    { id: 'API_KEY', label: 'API Keys', icon: Terminal, color: 'text-indigo-400' },
    { id: 'SECURE_NOTE', label: 'Notes', icon: FileText, color: 'text-emerald-400' },
  ];

  return (
    <div className="h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-zinc-800 selection:text-white overflow-hidden">
      {/* Top Navbar */}
      <header className="border-b border-zinc-800 bg-zinc-950/90 backdrop-blur-md shrink-0 z-20">
        <div className="w-full px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center space-x-3 sm:space-x-4">
            {activeView === 'import' ? (
              <div className="flex items-center space-x-2.5">
                <button
                  onClick={() => setActiveView('vault')}
                  className="flex items-center space-x-1.5 py-1 px-2.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition focus-ring"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Back to Vault</span>
                </button>
                <span className="text-zinc-700">/</span>
                <span className="text-xs font-semibold text-zinc-200">Import</span>
              </div>
            ) : activeView === 'settings' ? (
              <div className="flex items-center space-x-2.5">
                <button
                  onClick={() => setActiveView('vault')}
                  className="flex items-center space-x-1.5 py-1 px-2.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition focus-ring"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Back to Vault</span>
                </button>
                <span className="text-zinc-700">/</span>
                <span className="text-xs font-semibold text-zinc-200">Settings</span>
              </div>
            ) : (
              <button
                onClick={onReturnToOverview}
                className="flex items-center space-x-2.5 p-1 rounded-lg hover:bg-zinc-900 transition focus-ring group"
                title="Return to Overview"
              >
                <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-100 p-1.5 group-hover:border-zinc-500 transition">
                  <MountainIcon className="w-full h-full" />
                </div>
                <span className="font-semibold text-sm tracking-tight text-zinc-100">Mountain</span>
              </button>
            )}
          </div>

          <div className="flex items-center space-x-2">
            {activeView === 'import' || activeView === 'settings' ? (
              <>
                <button
                  onClick={() => setActiveView('vault')}
                  className="py-1.5 px-3 text-xs font-medium text-zinc-400 hover:text-zinc-200 transition rounded-lg hover:bg-zinc-900"
                >
                  {activeView === 'import' ? 'Cancel' : 'Done'}
                </button>
                <button
                  onClick={onLock}
                  className="flex items-center space-x-1.5 py-1.5 px-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-zinc-100 rounded-lg text-xs font-medium border border-zinc-800 transition focus-ring"
                  title="Lock Vault"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Lock</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setActiveView('import')}
                  className="flex items-center space-x-1.5 py-1.5 px-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white rounded-lg text-xs font-medium border border-zinc-800 transition focus-ring"
                  title="Import Passwords & Data"
                >
                  <FileUp className="w-3.5 h-3.5 text-zinc-400" />
                  <span className="hidden sm:inline">Import</span>
                </button>

                <button
                  onClick={() => openSettings('security')}
                  className="flex items-center space-x-1.5 py-1.5 px-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white rounded-lg text-xs font-medium border border-zinc-800 transition focus-ring"
                  title="Vault Settings, Backup & Privacy"
                >
                  <Settings className="w-3.5 h-3.5 text-zinc-400" />
                  <span className="hidden sm:inline">Settings</span>
                  {(companion?.isPaired || mcp?.status === 'connected') && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-emerald-400 ml-0.5"
                      title="Companion or MCP Bridge Connected"
                    />
                  )}
                </button>

                <button
                  onClick={onLock}
                  className="flex items-center space-x-1.5 py-1.5 px-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-zinc-100 rounded-lg text-xs font-medium border border-zinc-800 transition focus-ring"
                  title="Lock Vault"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Lock</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      {activeView === 'import' ? (
        <Suspense fallback={<div className="flex-1 flex items-center justify-center text-xs text-zinc-500">Loading importer...</div>}>
          <VaultImportView
            snapshot={snapshot}
            activeKey={activeKey}
            existingItems={items}
            onBack={() => setActiveView('vault')}
            onImportComplete={async () => {
              await onRefreshItems();
            }}
            onShowToast={showToast}
          />
        </Suspense>
      ) : activeView === 'settings' ? (
        <Suspense fallback={<div className="flex-1 flex items-center justify-center text-xs text-zinc-500">Loading settings...</div>}>
          <VaultSettingsView
            initialTab={settingsTab}
            snapshot={snapshot}
            timeoutMinutes={timeoutMinutes}
            onTimeoutChange={setTimeoutMinutes}
            allowFavicons={allowFavicons}
            onToggleFavicons={setAllowFavicons}
            companion={companion}
            mcp={mcp}
            onBack={() => setActiveView('vault')}
            onShowToast={showToast}
            onBackupSuccess={() => showToast('Backup saved successfully')}
          />
        </Suspense>
      ) : (
        <>
          <div className="flex-1 flex overflow-hidden w-full relative">
            {/* PANE 1: Left Navigation Sidebar (Desktop) */}
            <aside className="hidden md:flex flex-col w-56 lg:w-64 border-r border-zinc-800 bg-zinc-950 shrink-0 select-none">
              <div className="p-3 space-y-1">
                <div className="px-3 py-1.5 text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                  Categories
                </div>
                {categoryNavItems.map((cat) => {
                  const Icon = cat.icon;
                  const isActive = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition focus-ring ${
                        isActive
                          ? 'bg-zinc-800/90 text-white font-semibold shadow-sm'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className={`w-4 h-4 ${isActive ? 'text-white' : cat.color || 'text-zinc-400'}`} />
                        <span>{cat.label}</span>
                      </div>
                      <span
                        className={`text-[11px] font-mono px-1.5 py-0.5 rounded-md ${
                          isActive ? 'bg-zinc-700/70 text-zinc-100' : 'bg-zinc-900 text-zinc-500'
                        }`}
                      >
                        {counts[cat.id]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-auto p-3">
                <div className="p-2.5 rounded-xl bg-zinc-900/40 border border-zinc-800/60 flex items-center justify-between text-xs text-zinc-400">
                  <span className="text-[11px] font-mono text-zinc-400">v1.2.1</span>
                  <span className="text-[11px] font-mono text-zinc-400">Auto-lock {timeoutMinutes}m</span>
                </div>
              </div>
            </aside>

            {/* PANE 2: Middle Master Item List */}
            <section className="flex-1 md:flex-initial md:w-80 lg:w-96 xl:w-[420px] 2xl:w-[460px] border-r border-zinc-800 bg-zinc-950/60 flex flex-col shrink-0 min-w-0 h-full">
              <div className="p-3 border-b border-zinc-800/80 space-y-2.5 shrink-0 bg-zinc-950/80">
                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search vault..."
                    className="w-full pl-9 pr-14 py-1.5 bg-zinc-900 border border-zinc-800 focus-ring rounded-xl text-xs text-zinc-100 placeholder:text-zinc-500 outline-none transition"
                  />
                  {!searchQuery ? (
                    <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none flex items-center">
                      <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 bg-zinc-800/90 border border-zinc-700/60 rounded shadow-sm select-none">
                        {isMac ? '⌘K' : 'Ctrl K'}
                      </kbd>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-200 rounded-md transition focus-ring"
                      aria-label="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="md:hidden flex items-center gap-1 overflow-x-auto scrollbar-none pb-1">
                  {categoryNavItems.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition focus-ring ${
                        selectedCategory === cat.id
                          ? 'bg-zinc-800 text-white border border-zinc-700'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-transparent'
                      }`}
                    >
                      <span>{cat.label}</span>
                      <span className="text-[10px] font-mono text-zinc-400">{counts[cat.id]}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <div className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                    <span>{categoryNavItems.find((c) => c.id === selectedCategory)?.label || 'Items'}</span>
                    <span className="text-xs font-mono text-zinc-400">({filteredItems.length})</span>
                  </div>

                  <button
                    onClick={() =>
                      openAddDrawer(
                        selectedCategory !== 'ALL' && selectedCategory !== 'FAVORITES'
                          ? selectedCategory
                          : 'LOGIN'
                      )
                    }
                    className="flex items-center space-x-1.5 py-1.5 px-3 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold rounded-xl transition shadow-sm tactile-btn focus-ring"
                  >
                    <Plus className="w-3.5 h-3.5 text-zinc-950" />
                    <span>New</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {filteredItems.length === 0 ? (
                  <div className="py-16 text-center space-y-3 px-4">
                    <div className="w-10 h-10 mx-auto rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500">
                      <Search className="w-4 h-4" />
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-zinc-300">
                        {searchQuery
                          ? 'No matches found'
                          : selectedCategory === 'FAVORITES'
                          ? 'No favorite records'
                          : 'No records found'}
                      </div>
                      <p className="text-[11px] text-zinc-500 max-w-xs mx-auto">
                        {searchQuery
                          ? `No entries match "${searchQuery}".`
                          : selectedCategory === 'FAVORITES'
                          ? 'Click the star icon on any record to pin it to your favorites.'
                          : 'This category is empty. Click "+ New" to add an item.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  filteredItems.map(({ item, secret }) => {
                    const isSelected = selectedRecordId === item.id;
                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          setSelectedRecordId(item.id);
                          setMobileDrawerOpen(true);
                        }}
                        className={`group relative p-2.5 rounded-xl transition duration-150 cursor-pointer flex items-center justify-between gap-3 border ${
                          isSelected
                            ? 'bg-zinc-800/90 border-zinc-700/80 shadow-sm text-white before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r before:bg-emerald-400'
                            : 'border-zinc-900 hover:border-zinc-800 hover:bg-zinc-900/60 text-zinc-300'
                        }`}
                      >
                        <div className="flex items-center space-x-3 min-w-0 flex-1 pl-0.5">
                          <RecordItemIconBadge
                            type={item.type}
                            url={item.type === 'LOGIN' ? secret?.url || item.title : undefined}
                            title={item.title}
                            size="sm"
                            allowExternalFetch={allowFavicons}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {renderFormattedTitle(item.title)}
                            </div>
                            <div className="text-xs text-zinc-300 truncate mt-1 flex items-center gap-1.5">
                              {item.type === 'LOGIN' && (
                                <span className="truncate font-mono text-[11.5px] text-zinc-300">
                                  {secret?.username || (secret?.url ? extractDomain(secret.url) : 'No username')}
                                </span>
                              )}
                              {item.type === 'CARD' && (
                                <span className="truncate font-mono text-xs text-zinc-300">
                                  {secret?.cardNumber ? `•••• ${secret.cardNumber.slice(-4)}` : 'Card'}
                                </span>
                              )}
                              {item.type === 'API_KEY' && (
                                <span className="truncate text-zinc-300">
                                  {secret?.serviceName || 'API Key'}
                                </span>
                              )}
                              {item.type === 'SECURE_NOTE' && (
                                <span className="truncate text-zinc-400 italic">
                                  {secret?.content ? 'Encrypted note' : 'Empty note'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center space-x-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={(e) => handleToggleFavorite(item.id, e)}
                            className={`p-1 rounded-lg transition focus-ring ${
                              item.favorite
                                ? 'text-amber-400 hover:text-amber-300'
                                : 'text-zinc-600 hover:text-amber-400 opacity-40 sm:opacity-0 sm:group-hover:opacity-100'
                            }`}
                            title={item.favorite ? 'Remove from favorites' : 'Add to favorites'}
                          >
                            <Star className={`w-3.5 h-3.5 ${item.favorite ? 'fill-amber-400' : ''}`} />
                          </button>

                          {item.type === 'LOGIN' && secret?.password && (
                            <button
                              onClick={() =>
                                copyToClipboard(
                                  secret.password,
                                  `list-pass-${item.id}`,
                                  'Password copied (auto-clears in 30s)'
                                )
                              }
                              className="p-1 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition opacity-40 sm:opacity-0 sm:group-hover:opacity-100 focus-ring"
                              title="Copy password"
                            >
                              {copiedId === `list-pass-${item.id}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}

                          {item.type === 'CARD' && secret?.cardNumber && (
                            <button
                              onClick={() =>
                                copyToClipboard(secret.cardNumber, `list-card-${item.id}`, 'Card number copied')
                              }
                              className="p-1 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition opacity-40 sm:opacity-0 sm:group-hover:opacity-100 focus-ring"
                              title="Copy card number"
                            >
                              {copiedId === `list-card-${item.id}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* PANE 3: Right Inspector / Add-Edit Drawer (Single responsive form instance) */}
            {showAddDrawer ? (
              <RecordFormDrawer
                isOpen={true}
                editingRecord={editingRecord}
                defaultType={drawerDefaultType}
                isSaving={isSaving}
                drawerError={drawerError}
                onClose={() => {
                  setShowAddDrawer(false);
                  setEditingRecord(null);
                  setDrawerError(null);
                }}
                onSave={handleSaveItem}
              />
            ) : (
              <section className="hidden md:flex flex-1 flex-col h-full min-w-0 bg-zinc-950/40 relative overflow-hidden">
                {selectedRecord ? (
                  <RecordDetailPane
                    inline={true}
                    record={selectedRecord}
                    revealedFields={revealedFields}
                    copiedId={copiedId}
                    confirmDeleteId={confirmDeleteId}
                    totpCodes={totpCodes}
                    allowExternalFavicon={allowFavicons}
                    onClose={() => setSelectedRecordId(null)}
                    onToggleField={toggleFieldVisibility}
                    onCopy={copyToClipboard}
                    onEdit={(rec) => openEditDrawer(rec)}
                    onDelete={handleDeleteItem}
                    onSetConfirmDelete={setConfirmDeleteId}
                  />
                ) : (
                  <div className="h-full w-full overflow-y-auto p-6 sm:p-10 flex flex-col items-center justify-center">
                    <div className="max-w-sm w-full flex flex-col items-center text-center space-y-4 animate-fade-in">
                      <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500 shadow-sm">
                        <MountainIcon className="w-6 h-6 text-zinc-400" />
                      </div>

                      <div className="space-y-1">
                        <h3 className="text-sm font-semibold text-zinc-200 tracking-tight">
                          No record selected
                        </h3>
                        <p className="text-xs text-zinc-400 leading-relaxed max-w-xs mx-auto">
                          Select an item from the list to view its credentials, or add a new record to your vault.
                        </p>
                      </div>

                      <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                        <button
                          onClick={() => openAddDrawer('LOGIN')}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold rounded-xl transition shadow-sm tactile-btn focus-ring"
                        >
                          <Plus className="w-3.5 h-3.5 text-zinc-950" />
                          <span>New Record</span>
                        </button>
                        <button
                          onClick={() => openAddDrawer('CARD')}
                          className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs font-medium rounded-xl border border-zinc-800 transition focus-ring"
                        >
                          Card
                        </button>
                        <button
                          onClick={() => openAddDrawer('API_KEY')}
                          className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs font-medium rounded-xl border border-zinc-800 transition focus-ring"
                        >
                          API Key
                        </button>
                        <button
                          onClick={() => openAddDrawer('SECURE_NOTE')}
                          className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs font-medium rounded-xl border border-zinc-800 transition focus-ring"
                        >
                          Note
                        </button>
                      </div>

                      <div className="pt-6 border-t border-zinc-800/60 w-full flex items-center justify-center gap-3 text-[11px] text-zinc-400 font-mono">
                        <span className="flex items-center gap-1.5">
                          <kbd className="px-1.5 py-0.5 bg-zinc-900 border border-zinc-800 rounded text-zinc-400 shadow-sm">⌘K</kbd>
                          <span>search</span>
                        </span>
                        <span className="text-zinc-800">•</span>
                        <span className="flex items-center gap-1.5">
                          <kbd className="px-1.5 py-0.5 bg-zinc-900 border border-zinc-800 rounded text-zinc-400 shadow-sm">↑ / ↓</kbd>
                          <span>navigate</span>
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Mobile-only Slide-Over Detail Drawer (< md screens) */}
          {mobileDrawerOpen && selectedRecord && !showAddDrawer && (
            <div className="md:hidden">
              <RecordDetailPane
                inline={false}
                record={selectedRecord}
                revealedFields={revealedFields}
                copiedId={copiedId}
                confirmDeleteId={confirmDeleteId}
                totpCodes={totpCodes}
                allowExternalFavicon={allowFavicons}
                onClose={() => setMobileDrawerOpen(false)}
                onToggleField={toggleFieldVisibility}
                onCopy={copyToClipboard}
                onEdit={(rec) => {
                  setMobileDrawerOpen(false);
                  openEditDrawer(rec);
                }}
                onDelete={(id) => {
                  setMobileDrawerOpen(false);
                  handleDeleteItem(id);
                }}
                onSetConfirmDelete={setConfirmDeleteId}
              />
            </div>
          )}
        </>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-xs font-medium text-zinc-100 shadow-xl flex items-center space-x-2 animate-fade-in pointer-events-none">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};

export default VaultDashboard;
