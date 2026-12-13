import { useState, useRef, useCallback, useEffect } from 'react';
import { DecryptedRecord } from '../models/vault.js';
import { normalizeDomain, matchesDomainOrTitle } from './useCompanionBridge.js';

export type McpConnectionStatus = 'disconnected' | 'connecting' | 'connected';

export interface McpBridgeHook {
  status: McpConnectionStatus;
  token: string;
  connect: () => void;
  disconnect: () => void;
  toggle: () => void;
  regenerateToken: () => string;
}

const MCP_TOKEN_STORAGE_KEY = 'mountain_mcp_auth_token';

function generateMcpToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return 'mntn_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function loadOrCreateMcpToken(): string {
  try {
    const stored = localStorage.getItem(MCP_TOKEN_STORAGE_KEY);
    if (stored && stored.startsWith('mntn_') && stored.length >= 20) {
      return stored;
    }
    const created = generateMcpToken();
    localStorage.setItem(MCP_TOKEN_STORAGE_KEY, created);
    return created;
  } catch {
    return generateMcpToken();
  }
}

export function useMcpBridge(options: {
  isUnlocked: boolean;
  items: DecryptedRecord[];
  onNotify?: (msg: string) => void;
}): McpBridgeHook {
  const { isUnlocked, items, onNotify } = options;

  const isUnlockedRef = useRef(isUnlocked);
  isUnlockedRef.current = isUnlocked;

  const itemsRef = useRef(items);
  itemsRef.current = items;

  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  const [status, setStatus] = useState<McpConnectionStatus>('disconnected');
  const [token, setToken] = useState<string>(loadOrCreateMcpToken);
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const wsRef = useRef<WebSocket | null>(null);

  const disconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setStatus('disconnected');
  }, []);

  // Automatically sever the bridge whenever the vault locks or unmounts
  useEffect(() => {
    if (!isUnlocked) {
      disconnect();
    }
  }, [isUnlocked, disconnect]);

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  const handleMcpRequest = useCallback((msg: Record<string, unknown>) => {
    const action = msg.action;
    const requestId = msg.requestId;
    const domain = typeof msg.domain === 'string' ? msg.domain : '';

    switch (action) {
      case 'PING':
      case 'CHECK_STATUS':
        return {
          source: 'MOUNTAIN_SPA',
          type: 'PONG',
          requestId,
          unlocked: isUnlockedRef.current,
          itemCount: isUnlockedRef.current ? itemsRef.current.length : 0,
        };

      case 'GET_ALL_ITEMS': {
        if (!isUnlockedRef.current) {
          return {
            source: 'MOUNTAIN_SPA',
            type: 'ALL_ITEMS_RESPONSE',
            requestId,
            unlocked: false,
            error: 'VAULT_LOCKED',
            items: [],
          };
        }
        const allItems = itemsRef.current
          .filter((rec) => (rec.item.type || '').toUpperCase() === 'LOGIN')
          .map((rec) => ({
            id: rec.item.id,
            title: rec.item.title || '',
            domain: normalizeDomain(rec.secret?.url || ''),
            hasTotp: !!rec.secret?.totpSecret,
            type: rec.item.type,
          }));
        return {
          source: 'MOUNTAIN_SPA',
          type: 'ALL_ITEMS_RESPONSE',
          requestId,
          unlocked: true,
          items: allItems,
        };
      }

      case 'GET_CREDENTIAL': {
        const credDomain = normalizeDomain(domain);
        if (!isUnlockedRef.current) {
          return {
            source: 'MOUNTAIN_SPA',
            type: 'CREDENTIAL_RESPONSE',
            requestId,
            unlocked: false,
            error: 'VAULT_LOCKED',
          };
        }
        if (!credDomain) {
          return {
            source: 'MOUNTAIN_SPA',
            type: 'CREDENTIAL_RESPONSE',
            requestId,
            unlocked: true,
            error: 'MISSING_DOMAIN',
          };
        }
        const matched = itemsRef.current
          .filter((rec) => (rec.item.type || '').toUpperCase() === 'LOGIN')
          .find((rec) =>
            matchesDomainOrTitle(
              rec.secret?.url || '',
              rec.item.title || '',
              credDomain
            )
          );
        return {
          source: 'MOUNTAIN_SPA',
          type: 'CREDENTIAL_RESPONSE',
          requestId,
          unlocked: true,
          credential: matched
            ? {
                title: matched.item.title || '',
                username: matched.secret?.username || '',
                password: matched.secret?.password || '',
                url: matched.secret?.url || '',
              }
            : null,
        };
      }

      default:
        return null;
    }
  }, []);

  const connect = useCallback(() => {
    if (!isUnlockedRef.current) {
      onNotifyRef.current?.('Unlock vault before connecting MCP bridge');
      return;
    }
    if (wsRef.current) {
      disconnect();
      return;
    }

    setStatus('connecting');
    try {
      const activeToken = tokenRef.current;
      const ws = new WebSocket(`ws://localhost:27182/spa?token=${encodeURIComponent(activeToken)}`);

      ws.addEventListener('open', () => {
        setStatus('connected');
        ws.send(JSON.stringify({ action: 'SET_TOKEN', token: activeToken }));
        onNotifyRef.current?.('MCP bridge connected');
      });

      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg?.source !== 'MOUNTAIN_MCP_BRIDGE') return;
          const response = handleMcpRequest(msg);
          if (response && wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify(response));
          }
        } catch {}
      });

      ws.addEventListener('close', () => {
        setStatus('disconnected');
        wsRef.current = null;
      });

      ws.addEventListener('error', () => {
        setStatus('disconnected');
        onNotifyRef.current?.('Could not connect — is mountain-mcp running?');
        wsRef.current = null;
        ws.close();
      });

      wsRef.current = ws;
    } catch {
      setStatus('disconnected');
      onNotifyRef.current?.('Failed to connect to MCP bridge');
    }
  }, [disconnect, handleMcpRequest]);

  const toggle = useCallback(() => {
    if (wsRef.current) {
      disconnect();
    } else {
      connect();
    }
  }, [connect, disconnect]);

  const regenerateToken = useCallback(() => {
    const newToken = generateMcpToken();
    try {
      localStorage.setItem(MCP_TOKEN_STORAGE_KEY, newToken);
    } catch {}
    setToken(newToken);
    tokenRef.current = newToken;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: 'SET_TOKEN', token: newToken }));
    }
    onNotifyRef.current?.('New MCP Token generated & rotated');
    return newToken;
  }, []);

  return {
    status,
    token,
    connect,
    disconnect,
    toggle,
    regenerateToken,
  };
}
