import { useEffect, useRef, useState } from 'react';
import { getAuthToken } from '../services/api';
import { LivePriceTick, PriceAlert, TriggeredNotification, WsServerEvent } from '../types/crypto';

export type WsConnectionStatus = 'connecting' | 'live' | 'reconnecting';

interface UseCryptoSocketOptions {
  onTicks: (ticks: Record<string, LivePriceTick>) => void;
  onAlertTriggered: (notification: TriggeredNotification, alert: PriceAlert) => void;
  authKey: string;
}

export function useCryptoSocket({
  onTicks,
  onAlertTriggered,
  authKey,
}: UseCryptoSocketOptions) {
  const [status, setStatus] = useState<WsConnectionStatus>('connecting');
  const [lastTickAt, setLastTickAt] = useState<number | null>(null);
  const [solanaSlot, setSolanaSlot] = useState<number | null>(null);
  const onTicksRef = useRef(onTicks);
  const onAlertRef = useRef(onAlertTriggered);

  onTicksRef.current = onTicks;
  onAlertRef.current = onAlertTriggered;

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByCleanup = false;
    let attempt = 0;

    function connect(): void {
      if (closedByCleanup) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getAuthToken();
      const qs = token ? `?token=${encodeURIComponent(token)}` : '';
      const url = `${protocol}//${window.location.host}/ws${qs}`;

      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      ws = new WebSocket(url);

      ws.onopen = () => {
        attempt = 0;
        setStatus('live');
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as WsServerEvent;
          if (parsed.type === 'market:ticks') {
            setLastTickAt(parsed.timestamp);
            if (typeof parsed.solanaSlot === 'number') {
              setSolanaSlot(parsed.solanaSlot);
            }
            onTicksRef.current(parsed.ticks);
          } else if (parsed.type === 'alert:triggered') {
            onAlertRef.current(parsed.notification, parsed.alert);
          }
        } catch {
          // Ignore invalid socket frames
        }
      };

      ws.onclose = () => {
        if (closedByCleanup) return;
        attempt += 1;
        setStatus('reconnecting');
        const delay = Math.min(15000, 1200 * Math.pow(1.5, Math.min(attempt, 6)));
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    }

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      } else if (ws && ws.readyState === WebSocket.CONNECTING) {
        ws.onopen = () => ws?.close();
      }
    };
  }, [authKey]);

  return { status, lastTickAt, solanaSlot };
}
