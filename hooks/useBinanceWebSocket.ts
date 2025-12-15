import { useEffect, useRef, useState } from 'react';
import { BinanceKline, fetchKlines } from '@/services/binance';

type WebSocketCallback = (kline: BinanceKline) => void;

export const useBinanceWebSocket = (symbol: string, interval: string, onUpdate: WebSocketCallback) => {
    const [isConnected, setIsConnected] = useState(false);
    const [usingPolling, setUsingPolling] = useState(false);
    const wsRef = useRef<WebSocket | null>(null);
    const onUpdateRef = useRef(onUpdate);
    const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);

    // Keep callback ref updated
    useEffect(() => {
        onUpdateRef.current = onUpdate;
    }, [onUpdate]);

    useEffect(() => {
        // Use port 443 (default https/wss port)
        const wsUrl = `wss://stream.binance.com:443/ws/${symbol.toLowerCase()}@kline_${interval}`;
        let retryCount = 0;
        const MAX_RETRIES = 1; // Retry once before switching to polling
        let active = true;

        const startPolling = () => {
            if (pollingIntervalRef.current) return;
            console.log('Starting Polling Fallback...');
            setUsingPolling(true);

            const poll = async () => {
                if (!active) return;
                try {
                    // Fetch just the latest candle (limit 1)
                    const data = await fetchKlines(symbol, interval, 1);
                    if (data && data.length > 0) {
                        const lastKline = data[data.length - 1];
                        if (onUpdateRef.current) {
                            onUpdateRef.current(lastKline);
                        }
                        if (active) setIsConnected(true);
                    }
                } catch (error) {
                    console.error('Polling Error:', error);
                    if (active) setIsConnected(false);
                }
            };

            poll(); // Immediate run
            pollingIntervalRef.current = setInterval(poll, 3000); // 3s interval
        };

        const connect = () => {
            // If decided to poll, stick to it for this session
            if (pollingIntervalRef.current) return;

            const ws = new WebSocket(wsUrl);

            ws.onopen = () => {
                console.log('Binance WebSocket Connected');
                if (active) setIsConnected(true);
                retryCount = 0;
            };

            ws.onmessage = (event) => {
                const message = JSON.parse(event.data);
                if (message.e === 'kline') {
                    const k = message.k;
                    const kline: BinanceKline = {
                        time: (k.t / 1000) as any,
                        open: parseFloat(k.o),
                        high: parseFloat(k.h),
                        low: parseFloat(k.l),
                        close: parseFloat(k.c),
                        volume: parseFloat(k.v)
                    };
                    if (onUpdateRef.current) {
                        onUpdateRef.current(kline);
                    }
                }
            };

            ws.onclose = () => {
                console.log('Binance WebSocket Disconnected');
                if (active) setIsConnected(false);

                if (active && retryCount < MAX_RETRIES) {
                    retryCount++;
                    console.log(`Retrying WS connection (${retryCount}/${MAX_RETRIES})...`);
                    setTimeout(() => {
                        if (active) connect();
                    }, 2000);
                } else if (active) {
                    console.warn('Max WS retries reached. Switching to Polling.');
                    startPolling();
                }
            };

            ws.onerror = (error) => {
                // It's common to have WS errors in restricted regions.
                // We log as warn because we have a fallback.
                console.warn('Binance WebSocket connection failed (expected if blocked). Switching to fallback...');
                ws.close();
            };

            wsRef.current = ws;
        };

        connect();

        return () => {
            active = false;
            if (wsRef.current) {
                wsRef.current.onclose = null;
                wsRef.current.close();
                wsRef.current = null;
            }
            if (pollingIntervalRef.current) {
                clearInterval(pollingIntervalRef.current);
                pollingIntervalRef.current = null;
            }
        };
    }, [symbol, interval]);

    return { isConnected, usingPolling };
};
