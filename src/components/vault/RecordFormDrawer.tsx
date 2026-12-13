import React, { useMemo, useState, useEffect } from 'react';
import {
  VaultItemType,
  VaultSecretPayload,
  DecryptedRecord,
  LoginFields,
  CardFields,
  ApiKeyFields,
  SecureNoteFields,
} from '../../models/vault.js';
import {
  X,
  Plus,
  Pencil,
  AlertTriangle,
  Key,
  CreditCard,
  Terminal,
  FileText,
  KeyRound,
  RefreshCw,
  Eye,
  EyeOff,
} from 'lucide-react';
import { getTypeLabel, RecordItemIconBadge } from './CategoryBadges.js';
import { evaluatePasswordStrength } from '../../crypto/strength.js';
import { generatePassword } from '../../crypto/generator.js';

interface Props {
  isOpen: boolean;
  editingRecord: DecryptedRecord | null;
  defaultType: VaultItemType;
  isSaving: boolean;
  drawerError: string | null;
  onClose: () => void;
  onSave: (data: {
    editingItemId: string | null;
    type: VaultItemType;
    title: string;
    secretPayload: VaultSecretPayload;
  }) => Promise<void>;
}

export const RecordFormDrawer: React.FC<Props> = ({
  isOpen,
  editingRecord,
  defaultType,
  isSaving,
  drawerError,
  onClose,
  onSave,
}) => {
  const editingItemId = editingRecord?.item.id ?? null;

  const [itemType, setItemType] = useState<VaultItemType>(defaultType);
  const [title, setTitle] = useState('');
  // LOGIN
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  // CARD
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExp, setCardExp] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardPin, setCardPin] = useState('');
  // API_KEY
  const [apiService, setApiService] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [apiEndpoint, setApiEndpoint] = useState('');
  // SECURE_NOTE
  const [noteContent, setNoteContent] = useState('');
  // SHARED
  const [notes, setNotes] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);

  // Inline Password Generator State
  const [showInlineGen, setShowInlineGen] = useState(false);
  const [genLength, setGenLength] = useState(20);
  const [genUppercase, setGenUppercase] = useState(true);
  const [genLowercase, setGenLowercase] = useState(true);
  const [genDigits, setGenDigits] = useState(true);
  const [genSymbols, setGenSymbols] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    setShowPassword(false);
    setShowApiKey(false);
    setShowInlineGen(false);

    if (editingRecord) {
      const { item, secret } = editingRecord;
      setItemType(item.type);
      setTitle(item.title);
      setNotes(secret?.notes || '');
      setUsername(item.type === 'LOGIN' ? secret?.username || '' : '');
      setPassword(item.type === 'LOGIN' ? secret?.password || '' : '');
      setUrl(item.type === 'LOGIN' ? secret?.url || '' : '');
      setTotpSecret(item.type === 'LOGIN' ? secret?.totpSecret || '' : '');
      setCardHolder(item.type === 'CARD' ? secret?.cardholderName || '' : '');
      setCardNumber(item.type === 'CARD' ? secret?.cardNumber || '' : '');
      setCardExp(item.type === 'CARD' ? secret?.expirationDate || '' : '');
      setCardCvv(item.type === 'CARD' ? secret?.cvv || '' : '');
      setCardPin(item.type === 'CARD' ? secret?.pin || '' : '');
      setApiService(item.type === 'API_KEY' ? secret?.serviceName || '' : '');
      setApiKey(item.type === 'API_KEY' ? secret?.apiKey || '' : '');
      setApiSecret(item.type === 'API_KEY' ? secret?.apiSecret || '' : '');
      setApiEndpoint(item.type === 'API_KEY' ? secret?.endpointUrl || '' : '');
      setNoteContent(item.type === 'SECURE_NOTE' ? secret?.content || '' : '');
    } else {
      setItemType(defaultType);
      setTitle('');
      setUsername('');
      setPassword('');
      setUrl('');
      setTotpSecret('');
      setCardHolder('');
      setCardNumber('');
      setCardExp('');
      setCardCvv('');
      setCardPin('');
      setApiService('');
      setApiKey('');
      setApiSecret('');
      setApiEndpoint('');
      setNoteContent('');
      setNotes('');
    }
  }, [isOpen, editingRecord, defaultType]);

  const generateAndSetPassword = (
    len = genLength,
    upper = genUppercase,
    lower = genLowercase,
    digs = genDigits,
    syms = genSymbols
  ) => {
    try {
      const pwd = generatePassword({
        length: len,
        uppercase: upper,
        lowercase: lower,
        digits: digs,
        symbols: syms,
        avoidAmbiguous: true,
      });
      setPassword(pwd);
    } catch {}
  };

  const handleTogglePasswordGen = () => {
    if (!showInlineGen) {
      generateAndSetPassword();
      setShowInlineGen(true);
      setShowPassword(true);
    } else {
      setShowInlineGen(false);
    }
  };

  const handleGenerateApiKey = () => {
    try {
      const token = generatePassword({
        length: 32,
        uppercase: true,
        lowercase: true,
        digits: true,
        symbols: false,
      });
      setApiKey(`sk_live_${token}`);
      setShowApiKey(true);
    } catch {}
  };

  const passwordStrength = useMemo(() => evaluatePasswordStrength(password), [password]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showInlineGen) {
          e.stopPropagation();
          setShowInlineGen(false);
          return;
        }
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showInlineGen, onClose]);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    let secretPayload: VaultSecretPayload;
    if (itemType === 'LOGIN') {
      secretPayload = {
        username,
        password,
        url: url || undefined,
        totpSecret: totpSecret.trim() || undefined,
        notes: notes || undefined,
      } as LoginFields;
    } else if (itemType === 'CARD') {
      secretPayload = {
        cardholderName: cardHolder,
        cardNumber: cardNumber.replace(/\s+/g, ''),
        expirationDate: cardExp || '',
        cvv: cardCvv || '',
        pin: cardPin || undefined,
        notes: notes || undefined,
      } as CardFields;
    } else if (itemType === 'API_KEY') {
      secretPayload = {
        serviceName: apiService || undefined,
        apiKey,
        apiSecret: apiSecret || undefined,
        endpointUrl: apiEndpoint || undefined,
        notes: notes || undefined,
      } as ApiKeyFields;
    } else {
      secretPayload = {
        title: title.trim(),
        content: noteContent,
        ...(notes ? { notes } : {}),
      } as SecureNoteFields;
    }

    await onSave({
      editingItemId,
      type: itemType,
      title: title.trim(),
      secretPayload,
    });
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
      className="fixed inset-0 z-50 flex justify-end animate-fade-in md:static md:inset-auto md:z-auto md:flex-1 md:h-full md:min-w-0"
    >
      {/* Mobile Backdrop */}
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity md:hidden"
        onClick={onClose}
      />

      <div className="relative z-10 w-full sm:w-[480px] max-w-[92vw] h-full bg-zinc-900 border-l border-zinc-800 shadow-2xl flex flex-col min-w-0 md:z-auto md:w-full md:max-w-none md:bg-zinc-950/60 md:border-l-0 md:shadow-none md:overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-zinc-800/80 shrink-0 bg-zinc-900 md:bg-zinc-950/80">
          <div className="w-full md:max-w-2xl xl:max-w-3xl md:mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center space-x-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-100 shrink-0">
                {editingItemId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <h3 id="drawer-title" className="text-sm sm:text-base font-semibold text-zinc-100 truncate">
                  {editingItemId ? `Edit ${getTypeLabel(itemType)}` : `New ${getTypeLabel(itemType)}`}
                </h3>
                <p className="text-xs text-zinc-400 truncate">
                  {editingItemId ? 'Update encrypted record' : 'Encrypted with AES-256-GCM client-side'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors focus-ring shrink-0"
              title="Close (Esc)"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {drawerError && (
          <div className="m-4 md:max-w-2xl xl:max-w-3xl md:w-full md:mx-auto md:mt-4 p-3 bg-rose-950/40 border border-rose-800/60 rounded-xl text-xs text-rose-300 flex items-start space-x-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
            <span className="leading-snug">{drawerError}</span>
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 min-w-0">
          <div className="w-full md:max-w-2xl xl:max-w-3xl md:mx-auto space-y-4">
            {/* Type Switcher */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-300">Record Type</label>
                {editingItemId && (
                  <span className="text-[11px] text-zinc-500">Cannot change type while editing</span>
                )}
              </div>

              {editingItemId ? (
                <div className="flex items-center gap-2.5 px-3 py-2 bg-zinc-950/60 border border-zinc-800/80 rounded-xl">
                  <RecordItemIconBadge type={itemType} size="sm" />
                  <span className="text-xs font-medium text-zinc-200">{getTypeLabel(itemType)}</span>
                  <span className="text-[11px] text-zinc-500 ml-auto">Editing existing item</span>
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-1 p-1 bg-zinc-950/90 border border-zinc-800/80 rounded-xl">
                  {(['LOGIN', 'CARD', 'API_KEY', 'SECURE_NOTE'] as VaultItemType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setItemType(t)}
                      className={`py-2 px-1 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-all focus-ring ${
                        itemType === t
                          ? 'bg-zinc-800 text-white shadow-sm border border-zinc-700/80 font-semibold'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/40 border border-transparent'
                      }`}
                    >
                      {t === 'LOGIN' && <Key className="w-3.5 h-3.5" />}
                      {t === 'CARD' && <CreditCard className="w-3.5 h-3.5 text-amber-400" />}
                      {t === 'API_KEY' && <Terminal className="w-3.5 h-3.5 text-indigo-400" />}
                      {t === 'SECURE_NOTE' && <FileText className="w-3.5 h-3.5" />}
                      <span className="truncate">
                        {t === 'LOGIN' ? 'Login' : t === 'CARD' ? 'Card' : t === 'API_KEY' ? 'Key' : 'Note'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Title */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                Title <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. GitHub, AWS Production, Personal Debit"
                className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm text-zinc-100 placeholder-zinc-500 outline-none transition"
              />
            </div>

            {/* Type Specific Fields */}
            {itemType === 'LOGIN' && (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Username / Email</label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="user@example.com"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm text-zinc-100 placeholder-zinc-500 outline-none transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-zinc-300">Password</label>
                    <button
                      type="button"
                      onClick={handleTogglePasswordGen}
                      className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1 focus-ring rounded font-medium transition"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{showInlineGen ? 'Hide Generator' : 'Generate Password'}</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••••••••••"
                      className="w-full pl-3.5 pr-10 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm font-mono text-zinc-100 placeholder-zinc-500 outline-none transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-2.5 p-1 text-zinc-400 hover:text-zinc-200 rounded transition"
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {showInlineGen && (
                    <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3 animate-fade-in text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400 font-medium">Length</span>
                        <div className="flex items-center gap-1.5">
                          {[16, 20, 24, 32].map((len) => (
                            <button
                              key={len}
                              type="button"
                              onClick={() => {
                                setGenLength(len);
                                generateAndSetPassword(len);
                              }}
                              className={`px-2.5 py-1 rounded-lg font-mono text-xs transition ${
                                genLength === len
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-semibold'
                                  : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-400 border border-zinc-800'
                              }`}
                            >
                              {len}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={genUppercase}
                            onChange={(e) => {
                              setGenUppercase(e.target.checked);
                              generateAndSetPassword(genLength, e.target.checked);
                            }}
                            className="rounded border-zinc-700 text-emerald-500 focus:ring-0 bg-zinc-900"
                          />
                          <span>Uppercase (A-Z)</span>
                        </label>
                        <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={genLowercase}
                            onChange={(e) => {
                              setGenLowercase(e.target.checked);
                              generateAndSetPassword(genLength, genUppercase, e.target.checked);
                            }}
                            className="rounded border-zinc-700 text-emerald-500 focus:ring-0 bg-zinc-900"
                          />
                          <span>Lowercase (a-z)</span>
                        </label>
                        <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={genDigits}
                            onChange={(e) => {
                              setGenDigits(e.target.checked);
                              generateAndSetPassword(genLength, genUppercase, genLowercase, e.target.checked);
                            }}
                            className="rounded border-zinc-700 text-emerald-500 focus:ring-0 bg-zinc-900"
                          />
                          <span>Numbers (0-9)</span>
                        </label>
                        <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={genSymbols}
                            onChange={(e) => {
                              setGenSymbols(e.target.checked);
                              generateAndSetPassword(genLength, genUppercase, genLowercase, genDigits, e.target.checked);
                            }}
                            className="rounded border-zinc-700 text-emerald-500 focus:ring-0 bg-zinc-900"
                          />
                          <span>Symbols (!@#$)</span>
                        </label>
                      </div>

                      <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => generateAndSetPassword()}
                          className="flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 font-medium transition"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Regenerate</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowInlineGen(false)}
                          className="text-zinc-500 hover:text-zinc-300 transition"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  )}

                  {password && (
                    <div className="pt-1 space-y-1">
                      <div className="flex justify-between text-[11px] font-mono">
                        <span className="text-zinc-500">Strength:</span>
                        <span className="text-zinc-300 font-semibold">{passwordStrength.label}</span>
                      </div>
                      <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${passwordStrength.color} transition-all duration-300`}
                          style={{ width: `${passwordStrength.percent}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Website URL</label>
                  <input
                    type="text"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://github.com/login"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm text-zinc-100 placeholder-zinc-500 outline-none transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">2FA Secret Key (TOTP)</label>
                  <input
                    type="text"
                    value={totpSecret}
                    onChange={(e) => setTotpSecret(e.target.value)}
                    placeholder="e.g. JBSWY3DPEHPK3PXP"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm font-mono text-zinc-100 placeholder-zinc-500 outline-none transition uppercase"
                  />
                </div>
              </div>
            )}

            {itemType === 'CARD' && (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Cardholder Name</label>
                  <input
                    type="text"
                    value={cardHolder}
                    onChange={(e) => setCardHolder(e.target.value)}
                    placeholder="Full Name as on Card"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm text-zinc-100 placeholder-zinc-500 outline-none transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Card Number</label>
                  <input
                    type="text"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    placeholder="•••• •••• •••• ••••"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm font-mono tracking-widest text-zinc-100 placeholder-zinc-500 outline-none transition"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-300">Expiry</label>
                    <input
                      type="text"
                      value={cardExp}
                      onChange={(e) => setCardExp(e.target.value)}
                      placeholder="MM/YY"
                      maxLength={5}
                      className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm font-mono text-zinc-100 placeholder-zinc-500 outline-none transition text-center"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-300">CVV</label>
                    <input
                      type="password"
                      value={cardCvv}
                      onChange={(e) => setCardCvv(e.target.value)}
                      placeholder="123"
                      maxLength={4}
                      className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm font-mono text-zinc-100 placeholder-zinc-500 outline-none transition text-center"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-zinc-300">PIN (Opt)</label>
                    <input
                      type="password"
                      value={cardPin}
                      onChange={(e) => setCardPin(e.target.value)}
                      placeholder="••••"
                      maxLength={6}
                      className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm font-mono text-zinc-100 placeholder-zinc-500 outline-none transition text-center"
                    />
                  </div>
                </div>
              </div>
            )}

            {itemType === 'API_KEY' && (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Service Name</label>
                  <input
                    type="text"
                    value={apiService}
                    onChange={(e) => setApiService(e.target.value)}
                    placeholder="e.g. OpenAI, Stripe, AWS"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm text-zinc-100 placeholder-zinc-500 outline-none transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-zinc-300">API Key / Token</label>
                    <button
                      type="button"
                      onClick={handleGenerateApiKey}
                      className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1 focus-ring rounded font-medium transition"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Generate Secure Key</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="sk_live_..."
                      className="w-full pl-3.5 pr-10 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm font-mono text-zinc-100 placeholder-zinc-500 outline-none transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-2.5 top-2.5 p-1 text-zinc-400 hover:text-zinc-200 rounded transition"
                      title={showApiKey ? 'Hide key' : 'Show key'}
                    >
                      {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">API Secret (Optional)</label>
                  <input
                    type="password"
                    value={apiSecret}
                    onChange={(e) => setApiSecret(e.target.value)}
                    placeholder="whsec_..."
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm font-mono text-zinc-100 placeholder-zinc-500 outline-none transition"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Endpoint URL (Optional)</label>
                  <input
                    type="text"
                    value={apiEndpoint}
                    onChange={(e) => setApiEndpoint(e.target.value)}
                    placeholder="https://api.example.com/v1"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm text-zinc-100 placeholder-zinc-500 outline-none transition"
                  />
                </div>
              </div>
            )}

            {itemType === 'SECURE_NOTE' && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Secret Note Content</label>
                <textarea
                  rows={6}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Write private notes, server configurations, backup recovery seeds..."
                  className="w-full p-3.5 bg-zinc-950 border border-zinc-800 focus-ring rounded-xl text-xs sm:text-sm font-mono text-zinc-100 placeholder-zinc-500 outline-none transition resize-y"
                />
              </div>
            )}

            {/* Shared Notes */}
            <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
              <label className="text-xs font-medium text-zinc-400">Notes (Optional)</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any additional context or details"
                className="w-full p-3 bg-zinc-950/70 border border-zinc-800/80 focus-ring rounded-xl text-xs text-zinc-100 placeholder-zinc-600 outline-none transition resize-y"
              />
            </div>

            <div className="pt-4 flex items-center justify-end space-x-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition focus-ring"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving || !title.trim()}
                className="px-5 py-2.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition shadow-sm tactile-btn disabled:opacity-40 disabled:pointer-events-none focus-ring"
              >
                {isSaving ? 'Encrypting & Saving...' : editingItemId ? 'Update Record' : 'Save Record'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
