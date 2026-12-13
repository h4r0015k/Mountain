import React from 'react';
import { DecryptedRecord } from '../../models/vault.js';
import {
  X,
  Copy,
  Check,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  ExternalLink,
  Key,
  Lock,
  CreditCard,
  Terminal,
  FileText,
} from 'lucide-react';
import { formatCardNumber, getCardBrand } from './VirtualCardPreview.js';
import { TotpDisplay } from './TotpDisplay.js';
import { CategoryTypeBadge, RecordItemIconBadge } from './CategoryBadges.js';

interface Props {
  record: DecryptedRecord;
  revealedFields: Record<string, boolean>;
  copiedId: string | null;
  confirmDeleteId: string | null;
  totpCodes: Record<string, { code: string; secondsRemaining: number }>;
  allowExternalFavicon?: boolean;
  inline?: boolean;
  onClose: () => void;
  onToggleField: (fieldKey: string) => void;
  onCopy: (text: string, id: string, label?: string) => void;
  onEdit: (record: DecryptedRecord) => void;
  onDelete: (itemId: string) => void;
  onSetConfirmDelete: (itemId: string | null) => void;
}

interface CopyFieldRowProps {
  label: string;
  displayValue: string;
  copyValue: string;
  copyKey: string;
  copyToast: string;
  copiedId: string | null;
  onCopy: (text: string, id: string, label?: string) => void;
  revealKey?: string;
  isRevealed?: boolean;
  onToggleField?: (fieldKey: string) => void;
  compact?: boolean;
  valueClassName?: string;
  headerRight?: React.ReactNode;
}

const CopyFieldRow: React.FC<CopyFieldRowProps> = ({
  label,
  displayValue,
  copyValue,
  copyKey,
  copyToast,
  copiedId,
  onCopy,
  revealKey,
  isRevealed,
  onToggleField,
  compact = false,
  valueClassName = 'text-sm text-zinc-100',
  headerRight,
}) => {
  const isCopied = copiedId === copyKey;
  return (
    <div className="space-y-1.5 min-w-0">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-zinc-300">{label}</label>
        {headerRight}
      </div>
      <div
        onClick={() => onCopy(copyValue, copyKey, copyToast)}
        className={`group flex items-center justify-between p-3 rounded-xl border transition cursor-pointer select-none min-w-0 ${
          compact ? 'gap-1.5' : 'gap-2'
        } ${
          isCopied
            ? 'bg-emerald-950/25 border-emerald-500/50'
            : 'bg-zinc-950 hover:bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
        }`}
        title={`Click anywhere to copy ${label.toLowerCase()}`}
      >
        <span className={`font-mono truncate min-w-0 flex-1 ${valueClassName}`}>
          {displayValue}
        </span>
        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          {revealKey && onToggleField && (
            <button
              type="button"
              onClick={() => onToggleField(revealKey)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 border border-zinc-800 transition focus-ring"
              title={isRevealed ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            >
              {isRevealed ? (
                <EyeOff className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              ) : (
                <Eye className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onCopy(copyValue, copyKey, copyToast)}
            className={`flex items-center gap-1 rounded-lg border text-xs transition focus-ring ${
              compact ? 'p-1.5' : 'px-2.5 py-1'
            } ${
              isCopied
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                : 'bg-zinc-900 group-hover:bg-zinc-800 border-zinc-800 text-zinc-400 group-hover:text-zinc-200'
            }`}
            title={`Copy ${label.toLowerCase()}`}
          >
            {isCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {!compact && <span>{isCopied ? 'Copied' : 'Copy'}</span>}
          </button>
        </div>
      </div>
    </div>
  );
};

function sanitizeExternalHref(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export const RecordDetailPane: React.FC<Props> = ({
  record,
  revealedFields,
  copiedId,
  confirmDeleteId,
  totpCodes,
  allowExternalFavicon = false,
  inline = false,
  onClose,
  onToggleField,
  onCopy,
  onEdit,
  onDelete,
  onSetConfirmDelete,
}) => {
  const { item, secret } = record;

  const innerContent = (
    <div
      role={inline ? 'region' : undefined}
      aria-label={inline ? 'Record Details' : undefined}
      className={`flex flex-col min-w-0 ${
        inline
          ? 'h-full w-full bg-zinc-950/60 overflow-hidden'
          : 'relative z-10 w-full sm:w-[480px] max-w-[92vw] h-full bg-zinc-900 border-l border-zinc-800 shadow-2xl'
      }`}
    >
      {/* Header */}
      <div className={`p-4 sm:p-5 border-b border-zinc-800/80 shrink-0 ${inline ? 'bg-zinc-950/80' : 'bg-zinc-900'}`}>
        <div className={`${inline ? 'max-w-2xl xl:max-w-3xl w-full mx-auto' : 'w-full'} flex items-center justify-between gap-4`}>
          <div className="flex items-center space-x-3.5 min-w-0">
            <RecordItemIconBadge
              type={item.type}
              url={item.type === 'LOGIN' ? secret?.url : item.type === 'API_KEY' ? secret?.endpointUrl : undefined}
              title={item.title}
              size="md"
              allowExternalFetch={allowExternalFavicon}
            />
            <div className="min-w-0">
              <h3 id="record-detail-title" className="text-base sm:text-lg font-bold text-zinc-100 truncate tracking-tight">
                {item.title}
              </h3>
              <div className="flex items-center gap-2 mt-0.5">
                <CategoryTypeBadge type={item.type} />
                {item.type === 'CARD' && secret?.cardNumber && getCardBrand(secret.cardNumber) !== 'generic' && (
                  <span className="text-[10px] font-mono uppercase tracking-wider font-semibold px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-300 border border-zinc-700/50">
                    {getCardBrand(secret.cardNumber).toUpperCase()}
                  </span>
                )}
                {item.type === 'LOGIN' && secret?.url && (
                  <a
                    href={sanitizeExternalHref(secret.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1 transition-colors truncate focus-ring rounded"
                  >
                    <span className="truncate max-w-[180px]">
                      {secret.url.replace(/^https?:\/\//i, '')}
                    </span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                )}
                {item.type === 'API_KEY' && secret?.serviceName && (
                  <span className="text-xs text-zinc-400 truncate max-w-[180px]">
                    {secret.serviceName}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Actions cluster */}
          <div className="flex items-center space-x-2 shrink-0">
            {inline && (
              <>
                {confirmDeleteId === item.id ? (
                  <div className="flex items-center space-x-1.5">
                    <button
                      onClick={() => onDelete(item.id)}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium transition shadow-sm focus-ring"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Confirm</span>
                    </button>
                    <button
                      onClick={() => onSetConfirmDelete(null)}
                      className="px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition focus-ring"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => onSetConfirmDelete(item.id)}
                    className="p-2 rounded-xl text-zinc-400 hover:text-rose-400 hover:bg-rose-950/20 border border-zinc-800 hover:border-rose-900/40 transition focus-ring"
                    title="Delete record"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  onClick={() => onEdit(record)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition shadow-sm tactile-btn focus-ring"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
              </>
            )}

            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/80 transition focus-ring shrink-0"
              aria-label={inline ? 'Deselect item' : 'Close record detail'}
              title={inline ? 'Deselect item (Esc)' : 'Close (Esc)'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable details body */}
      <div className="p-4 sm:p-6 overflow-y-auto flex-1 min-w-0">
        <div className={`${inline ? 'max-w-2xl xl:max-w-3xl w-full mx-auto' : 'w-full'} space-y-4`}>
          {/* LOGIN */}
          {item.type === 'LOGIN' && (
            <>
              {!secret?.username && !secret?.password && !secret?.url && !secret?.totpSecret && (
                <div className="p-8 rounded-2xl bg-zinc-900/40 border border-zinc-800/80 text-center space-y-3">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-800/80 border border-zinc-700/60 flex items-center justify-center text-zinc-400">
                    <Key className="w-5 h-5 text-zinc-400" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-zinc-200">No credentials saved yet</div>
                    <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                      This login entry only has a title. Click &quot;Edit&quot; to add a username, password, or website.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEdit(record)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition shadow-sm tactile-btn"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Add Credentials</span>
                  </button>
                </div>
              )}

              {secret?.username && (
                <CopyFieldRow
                  label="Username / Email"
                  displayValue={secret.username}
                  copyValue={secret.username}
                  copyKey={`user-${item.id}`}
                  copyToast="Username copied"
                  copiedId={copiedId}
                  onCopy={onCopy}
                />
              )}

              {secret?.password && (
                <CopyFieldRow
                  label="Password"
                  displayValue={revealedFields[`pass-${item.id}`] ? secret.password : '••••••••••••••••••••'}
                  copyValue={secret.password}
                  copyKey={`pass-${item.id}`}
                  copyToast="Password copied (auto-clears in 30s)"
                  copiedId={copiedId}
                  onCopy={onCopy}
                  revealKey={`pass-${item.id}`}
                  isRevealed={!!revealedFields[`pass-${item.id}`]}
                  onToggleField={onToggleField}
                  valueClassName="text-sm text-zinc-100 tracking-wider"
                />
              )}

              {secret?.totpSecret && (
                <div className="space-y-1.5 min-w-0">
                  <label className="text-xs font-medium text-zinc-300">Two-Factor Authentication</label>
                  {totpCodes[item.id] ? (
                    <TotpDisplay
                      code={totpCodes[item.id].code}
                      secondsRemaining={totpCodes[item.id].secondsRemaining}
                      onCopy={(c) => onCopy(c, `totp-${item.id}`, 'TOTP code copied')}
                      copied={copiedId === `totp-${item.id}`}
                    />
                  ) : (
                    <div className="p-3 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-400 font-mono">
                      Generating TOTP passcode...
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* CARD */}
          {item.type === 'CARD' && (
            <div className="space-y-4">
              {!secret?.cardNumber && !secret?.cardholderName && (
                <div className="p-8 rounded-2xl bg-zinc-900/40 border border-zinc-800/80 text-center space-y-3">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-800/80 border border-zinc-700/60 flex items-center justify-center text-amber-400">
                    <CreditCard className="w-5 h-5 text-amber-400" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-zinc-200">No card details saved</div>
                    <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                      Click &quot;Edit&quot; to add your cardholder name, number, expiration, and CVV.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEdit(record)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition shadow-sm tactile-btn"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Add Card Details</span>
                  </button>
                </div>
              )}

              {secret?.cardNumber && (
                <CopyFieldRow
                  label="Card Number"
                  displayValue={
                    revealedFields[`card-${item.id}`]
                      ? formatCardNumber(secret.cardNumber)
                      : `•••• •••• •••• ${secret.cardNumber.replace(/\s+/g, '').slice(-4)}`
                  }
                  copyValue={secret.cardNumber.replace(/\s+/g, '')}
                  copyKey={`card-num-${item.id}`}
                  copyToast="Card number copied"
                  copiedId={copiedId}
                  onCopy={onCopy}
                  revealKey={`card-${item.id}`}
                  isRevealed={!!revealedFields[`card-${item.id}`]}
                  onToggleField={onToggleField}
                  valueClassName="text-sm sm:text-base tracking-widest text-zinc-100"
                  headerRight={
                    getCardBrand(secret.cardNumber) !== 'generic' ? (
                      <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                        {getCardBrand(secret.cardNumber).toUpperCase()}
                      </span>
                    ) : null
                  }
                />
              )}

              {secret?.cardholderName && (
                <CopyFieldRow
                  label="Cardholder Name"
                  displayValue={secret.cardholderName}
                  copyValue={secret.cardholderName}
                  copyKey={`card-holder-${item.id}`}
                  copyToast="Cardholder copied"
                  copiedId={copiedId}
                  onCopy={onCopy}
                  valueClassName="text-sm text-zinc-100 uppercase"
                />
              )}

              {(secret?.expirationDate || secret?.cvv || secret?.pin) && (
                <div className={`grid gap-3 min-w-0 ${secret?.pin ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'}`}>
                  {secret?.expirationDate && (
                    <CopyFieldRow
                      label="Expires"
                      displayValue={secret.expirationDate}
                      copyValue={secret.expirationDate}
                      copyKey={`card-exp-${item.id}`}
                      copyToast="Expiration date copied"
                      copiedId={copiedId}
                      onCopy={onCopy}
                      compact
                    />
                  )}
                  {secret?.cvv && (
                    <CopyFieldRow
                      label="CVV / CVC"
                      displayValue={revealedFields[`cvv-${item.id}`] ? secret.cvv : '•••'}
                      copyValue={secret.cvv}
                      copyKey={`card-cvv-${item.id}`}
                      copyToast="CVV copied"
                      copiedId={copiedId}
                      onCopy={onCopy}
                      revealKey={`cvv-${item.id}`}
                      isRevealed={!!revealedFields[`cvv-${item.id}`]}
                      onToggleField={onToggleField}
                      compact
                      valueClassName="text-sm text-zinc-100 tracking-wider"
                    />
                  )}
                  {secret?.pin && (
                    <CopyFieldRow
                      label="Card PIN"
                      displayValue={revealedFields[`pin-${item.id}`] ? secret.pin : '••••'}
                      copyValue={secret.pin}
                      copyKey={`card-pin-${item.id}`}
                      copyToast="PIN copied"
                      copiedId={copiedId}
                      onCopy={onCopy}
                      revealKey={`pin-${item.id}`}
                      isRevealed={!!revealedFields[`pin-${item.id}`]}
                      onToggleField={onToggleField}
                      compact
                      valueClassName="text-sm text-zinc-100 tracking-wider"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {/* API_KEY */}
          {item.type === 'API_KEY' && (
            <div className="space-y-3">
              {!secret?.apiKey && !secret?.apiSecret && !secret?.endpointUrl && (
                <div className="p-8 rounded-2xl bg-zinc-900/40 border border-zinc-800/80 text-center space-y-3">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-800/80 border border-zinc-700/60 flex items-center justify-center text-indigo-400">
                    <Terminal className="w-5 h-5 text-indigo-400" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-zinc-200">No API key saved</div>
                    <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                      Click &quot;Edit&quot; to enter your service API key, token, or endpoint URL.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEdit(record)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition shadow-sm tactile-btn"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Add API Key</span>
                  </button>
                </div>
              )}

              {secret?.apiKey && (
                <CopyFieldRow
                  label="API Key / Token"
                  displayValue={revealedFields[`api-${item.id}`] ? secret.apiKey : '••••••••••••••••••••••••'}
                  copyValue={secret.apiKey}
                  copyKey={`api-key-${item.id}`}
                  copyToast="API key copied (auto-clears in 30s)"
                  copiedId={copiedId}
                  onCopy={onCopy}
                  revealKey={`api-${item.id}`}
                  isRevealed={!!revealedFields[`api-${item.id}`]}
                  onToggleField={onToggleField}
                  valueClassName="text-xs text-zinc-100"
                />
              )}

              {secret?.apiSecret && (
                <CopyFieldRow
                  label="API Secret / Client Secret"
                  displayValue={revealedFields[`secret-${item.id}`] ? secret.apiSecret : '••••••••••••••••••••••••'}
                  copyValue={secret.apiSecret}
                  copyKey={`api-secret-${item.id}`}
                  copyToast="API secret copied (auto-clears in 30s)"
                  copiedId={copiedId}
                  onCopy={onCopy}
                  revealKey={`secret-${item.id}`}
                  isRevealed={!!revealedFields[`secret-${item.id}`]}
                  onToggleField={onToggleField}
                  valueClassName="text-xs text-zinc-100"
                />
              )}

              {secret?.endpointUrl && (
                <CopyFieldRow
                  label="Endpoint URL"
                  displayValue={secret.endpointUrl}
                  copyValue={secret.endpointUrl}
                  copyKey={`api-endpoint-${item.id}`}
                  copyToast="Endpoint URL copied"
                  copiedId={copiedId}
                  onCopy={onCopy}
                  valueClassName="text-xs text-zinc-200"
                />
              )}
            </div>
          )}

          {/* SECURE_NOTE */}
          {item.type === 'SECURE_NOTE' && (
            <div className="space-y-1.5">
              {!secret?.content ? (
                <div className="p-8 rounded-2xl bg-zinc-900/40 border border-zinc-800/80 text-center space-y-3">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-800/80 border border-zinc-700/60 flex items-center justify-center text-emerald-400">
                    <FileText className="w-5 h-5 text-emerald-400" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-zinc-200">Empty secure note</div>
                    <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                      Click &quot;Edit&quot; to write encrypted private notes, recovery codes, or sensitive info.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEdit(record)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition shadow-sm tactile-btn"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Write Note</span>
                  </button>
                </div>
              ) : (
                <>
                  <label className="text-xs font-medium text-zinc-300">Note Content</label>
                  <div className="p-3 bg-zinc-950 rounded-xl border border-zinc-800 text-xs text-zinc-200 whitespace-pre-wrap font-mono leading-relaxed max-h-60 overflow-y-auto">
                    {secret.content}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Shared Notes */}
          {secret?.notes && (
            <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
              <label className="text-xs font-medium text-zinc-400">Additional Notes</label>
              <div className="p-3 bg-zinc-950/70 rounded-xl border border-zinc-800/80 text-xs text-zinc-300 whitespace-pre-wrap">
                {secret.notes}
              </div>
            </div>
          )}

          {/* Timestamps & Security Badge */}
          <div className="pt-4 border-t border-zinc-800/80 text-[11px] font-mono text-zinc-500 flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-3">
              <span>Created {new Date(item.createdAt).toLocaleDateString()}</span>
              <span>•</span>
              <span>Updated {new Date(item.updatedAt).toLocaleDateString()}</span>
            </div>
            <div className="flex items-center gap-1.5 text-zinc-400">
              <Lock className="w-3 h-3 text-zinc-400" />
              <span>Encrypted</span>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Actions (Only for mobile drawer when not inline) */}
      {!inline && (
        <div className="p-4 border-t border-zinc-800 bg-zinc-900 flex items-center justify-between shrink-0">
          {confirmDeleteId === item.id ? (
            <div className="flex items-center space-x-2">
              <button
                onClick={() => onDelete(item.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium transition shadow-sm focus-ring"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm Delete</span>
              </button>
              <button
                onClick={() => onSetConfirmDelete(null)}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition focus-ring"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              onClick={() => onSetConfirmDelete(item.id)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 text-xs font-medium transition focus-ring"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete</span>
            </button>
          )}

          <button
            onClick={() => onEdit(record)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition shadow-sm tactile-btn focus-ring"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Edit Record</span>
          </button>
        </div>
      )}
    </div>
  );

  if (inline) {
    return innerContent;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-detail-title"
      className="fixed inset-0 z-50 flex justify-end animate-fade-in"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      {innerContent}
    </div>
  );
};
