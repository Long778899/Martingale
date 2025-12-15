'use client';

import React, { useEffect, useState } from 'react';
import { fetchKlines, BinanceKline } from '@/services/binance';
import { StrategyPanel } from '@/components/dashboard/StrategyPanel';
import { StatsCharts } from '@/components/dashboard/StatsCharts';
import { TradeHistory } from '@/components/dashboard/TradeHistory';
import { GridStrategy, GridStrategyParams, GridTradeResult } from '@/lib/strategy/GridStrategy';
import dynamic from 'next/dynamic';

const ChartComponent = dynamic(
    () => import('@/components/charts/ChartComponent').then((mod) => mod.ChartComponent),
    { ssr: false }
);

import { useBinanceWebSocket } from '@/hooks/useBinanceWebSocket';

export default function Home() {
    const [klines, setKlines] = useState<BinanceKline[]>([]);
    const [mounted, setMounted] = useState(false);
    const [loading, setLoading] = useState(true);
    const [trades, setTrades] = useState<GridTradeResult[]>([]);
    const [activeTab, setActiveTab] = useState<'config' | 'stats' | 'history' | 'buy_orders' | 'sell_orders'>('config');
    const [gridEngine, setGridEngine] = useState<GridStrategy | null>(null);
    const [isRunning, setIsRunning] = useState(false);
    const [activeOrders, setActiveOrders] = useState<any[]>([]);
    const [equityCurve, setEquityCurve] = useState<{ time: number; value: number }[]>([]);

    // Resizable Layout State
    const [chartHeight, setChartHeight] = useState(60); // Percentage
    const [isDragging, setIsDragging] = useState(false);

    const startResizing = React.useCallback(() => {
        setIsDragging(true);
    }, []);

    const stopResizing = React.useCallback(() => {
        setIsDragging(false);
    }, []);

    const resize = React.useCallback((e: MouseEvent) => {
        if (isDragging) {
            const newHeight = (e.clientY / window.innerHeight) * 100;
            // Limit between 20% and 80%
            if (newHeight > 20 && newHeight < 80) {
                setChartHeight(newHeight);
            }
        }
    }, [isDragging]);

    useEffect(() => {
        if (isDragging) {
            window.addEventListener('mousemove', resize);
            window.addEventListener('mouseup', stopResizing);
        } else {
            window.removeEventListener('mousemove', resize);
            window.removeEventListener('mouseup', stopResizing);
        }
        return () => {
            window.removeEventListener('mousemove', resize);
            window.removeEventListener('mouseup', stopResizing);
        };
    }, [isDragging, resize, stopResizing]);

    // Default Params
    const [params, setParams] = useState<GridStrategyParams>({
        initialCapital: 10000,
        baseOrderSize: 100,
        gridCount: 10,
        priceDeviation: 1.0, // 1%
    });

    // Load State from LocalStorage on Mount
    useEffect(() => {
        setMounted(true);
        const storedState = localStorage.getItem('gridState');

        let restoredEngine: GridStrategy | null = null;

        if (storedState) {
            try {
                const parsed = JSON.parse(storedState);
                if (parsed) {
                    // Restore Engine
                    const engine = new GridStrategy(parsed.engine.params);
                    engine.fromJSON(parsed.engine);
                    restoredEngine = engine;

                    setGridEngine(engine);
                    setTrades(parsed.trades || []);
                    setEquityCurve(parsed.equityCurve || []);
                    setIsRunning(parsed.engine.running);
                    setActiveOrders(parsed.engine.activeOrders);
                    console.log('Restored Grid State:', parsed);
                }
            } catch (e) {
                console.error("Failed to restore state", e);
            }
        }

        const loadData = async () => {
            // ... data loading matches existing logic
            setLoading(true);
            try {
                const data = await fetchKlines('BTCUSDT', '3d', 1000);
                setKlines(data);

                // If we restored an engine, we might want to "catch up" or at least set initial processing?
                // Actually, engine state is restored. update() loop will handle next tick.
            } catch (e) {
                console.error("Failed to fetch initial data", e);
            }
            setLoading(false);
        };
        loadData();
    }, []);

    // Save State on Updates (Throttle this? Or just save on key updates)
    useEffect(() => {
        if (!mounted || !gridEngine) return;

        // Save minimal state required to resume
        const stateToSave = {
            engine: gridEngine.toJSON(),
            trades: trades,
            equityCurve: equityCurve
        };

        localStorage.setItem('gridState', JSON.stringify(stateToSave));
    }, [gridEngine, trades, equityCurve, mounted]);

    // Real-time WebSocket Updates
    const { isConnected, usingPolling } = useBinanceWebSocket('BTCUSDT', '3d', (newKline) => {
        setKlines(prev => {
            if (prev.length === 0) return prev;
            const lastKline = prev[prev.length - 1];

            // If same timestamp (within 2s tolerance), update the last candle
            if (Math.abs((newKline.time as number) - (lastKline.time as number)) < 2) {
                if (newKline.close !== lastKline.close || newKline.high !== lastKline.high || newKline.low !== lastKline.low) {
                    const updated = [...prev];
                    updated[updated.length - 1] = newKline;

                    if (isRunning && gridEngine) {
                        const result = gridEngine.update(newKline);
                        setTrades(result.trades);
                        setActiveOrders(result.activeOrders);

                        // Calculate Net Worth: Capital + (Position * Close)
                        const currentEquity = result.capital + (result.position * newKline.close);

                        // Use WALL CLOCK time (Date.now()) for equity curve to show real-time changes
                        // even if the candle (3d) itself hasn't closed/changed its start time.
                        const now = Math.floor(Date.now() / 1000);

                        setEquityCurve(prev => {
                            // Sliding Window Logic: Max ~300 points (User requested limit, e.g. 30, but 300 gives better history while staying light)
                            // User example was "30", we can try 100 for a balance.
                            const MAX_POINTS = 300;

                            // Strategy: Append if > 10s from last point
                            const lastPoint = prev[prev.length - 1];
                            // Only update if time advanced (resolution 1s)
                            if (lastPoint && lastPoint.time === now) {
                                // Update existing point
                                const updated = [...prev];
                                updated[updated.length - 1] = { time: now, value: currentEquity };
                                return updated;
                            }

                            const newCurve = [...prev, { time: now, value: currentEquity }];
                            if (newCurve.length > MAX_POINTS) {
                                // Remove oldest (Shift)
                                return newCurve.slice(newCurve.length - MAX_POINTS);
                            }
                            return newCurve;
                        });
                    }

                    return updated;
                }
                return prev;
            }
            // If new time is newer, append
            if (newKline.time > lastKline.time) {
                console.log('New Candle Appended:', newKline.time);

                if (isRunning && gridEngine) {
                    const result = gridEngine.update(newKline);
                    setTrades(result.trades);
                    setActiveOrders(result.activeOrders);

                    // Append Equity (Wall Clock)
                    const currentEquity = result.capital + (result.position * newKline.close);
                    const now = Math.floor(Date.now() / 1000);
                    setEquityCurve(prev => {
                        // Copy same sliding logic here for consistency
                        const MAX_POINTS = 300;
                        const newCurve = [...prev, { time: now, value: currentEquity }];
                        if (newCurve.length > MAX_POINTS) {
                            return newCurve.slice(newCurve.length - MAX_POINTS);
                        }
                        return newCurve;
                    });
                }

                return [...prev, newKline];
            }
            return prev;
        });
    });

    if (!mounted) return null;

    const handleRunStrategy = () => {
        if (klines.length === 0) return;

        // Get current price (latest kline close)
        const currentPrice = klines[klines.length - 1].close;

        // Create new Grid Engine
        const engine = new GridStrategy(params);
        engine.start(currentPrice);

        setGridEngine(engine);
        setIsRunning(true);

        // Load initial trades (Initial Buy)
        const result = engine.getResult();
        setTrades(result.trades);
        setActiveOrders(result.activeOrders);

        // Initialize Equity Curve
        const initialEquity = result.capital + (result.position * currentPrice);
        setEquityCurve([{ time: klines[klines.length - 1].time as number, value: initialEquity }]);

        console.log(`Grid Strategy started at price: ${currentPrice}`);

        // Auto switch to history tab to see results
        setActiveTab('history');
    };

    // Convert trade history to Lightweight Charts markers
    const chartMarkers = trades.map(t => ({
        time: t.timestamp as any,
        position: t.type === 'SELL' ? 'aboveBar' : 'belowBar',
        color: t.type === 'SELL' ? '#4caf50' : '#2196f3',
        shape: t.type === 'SELL' ? 'arrowDown' : 'arrowUp',
        text: t.type === 'SELL' ? 'SELL' : 'BUY',
    })) || [];

    // Derived Current Price
    const currentPrice = klines.length > 0 ? klines[klines.length - 1].close : 0;
    const priceColor = klines.length > 1 && currentPrice > klines[klines.length - 1].open ? 'text-green-500' : 'text-red-500';

    return (
        <main className="flex flex-col w-full h-screen bg-black text-white font-sans overflow-hidden">
            {/* Header */}
            <div className="h-10 flex-shrink-0 border-b border-gray-800 flex items-center justify-between px-4 bg-gray-900 z-50">
                <div className="flex items-center">
                    <h1 className="font-bold text-sm text-blue-400">Binance K-line & Grid Strategy</h1>
                    <span className="ml-4 text-xs text-gray-500">BTC/USDT 3D • Real-time (UTC+8)</span>
                    {isRunning && <span className="ml-4 text-xs text-green-500 font-bold">● RUNNING</span>}
                </div>
                <div className="flex items-center">
                    <span className="text-gray-400 text-sm mr-2">Price:</span>
                    <span className={`text-lg font-mono font-bold ${priceColor}`}>
                        {currentPrice.toFixed(2)}
                    </span>
                </div>
            </div>

            {/* Top Section: Chart (Resizable) */}
            <div
                className="w-full flex-shrink-0 border-b border-gray-800 relative bg-[#111827]"
                style={{ height: `${chartHeight}%` }}
            >
                {loading && klines.length === 0 && (
                    <div className="absolute inset-0 flex items-center justify-center z-10 bg-black bg-opacity-50">
                        {isConnected ? (usingPolling ? 'Loading Data (Polling)...' : 'Loading Data...') : 'Connecting...'}
                    </div>
                )}
                {!loading && (
                    <div className="absolute top-2 right-2 z-20 flex flex-col items-end gap-1">
                        {!isConnected && (
                            <div className="bg-red-900/80 text-red-200 text-xs px-2 py-1 rounded border border-red-700">
                                Disconnected
                            </div>
                        )}
                        {usingPolling && isConnected && (
                            <div className="bg-yellow-900/80 text-yellow-200 text-xs px-2 py-1 rounded border border-yellow-700">
                                Live (Polling Mode)
                            </div>
                        )}
                        {!usingPolling && isConnected && (
                            <div className="bg-green-900/80 text-green-200 text-xs px-2 py-1 rounded border border-green-700">
                                Live (WebSocket)
                            </div>
                        )}
                    </div>
                )}
                <ChartComponent
                    data={klines}
                    trades={chartMarkers as any}
                    gridLines={activeOrders}
                />
            </div>

            {/* Resizer Handle */}
            <div
                className="w-full h-1 bg-gray-700 hover:bg-blue-500 cursor-row-resize flex items-center justify-center z-50 transition-colors"
                onMouseDown={startResizing}
            >
                <div className="w-10 h-1 bg-gray-500 rounded-full opacity-50"></div>
            </div>

            {/* Bottom Section: Tabs & Content (Responsive Fill) */}
            <div className="flex-1 flex flex-col min-h-0 bg-gray-900">
                {/* Tab Bar */}
                <div className="flex h-10 border-b border-gray-800 bg-gray-800">
                    <button
                        onClick={() => setActiveTab('config')}
                        className={`px-6 py-2 text-sm font-medium transition-colors ${activeTab === 'config' ? 'bg-gray-700 text-blue-400 border-b-2 border-blue-400' : 'text-gray-400 hover:text-gray-200'}`}
                    >
                        策略配置 (Config)
                    </button>
                    <button
                        onClick={() => setActiveTab('stats')}
                        className={`px-6 py-2 text-sm font-medium transition-colors ${activeTab === 'stats' ? 'bg-gray-700 text-blue-400 border-b-2 border-blue-400' : 'text-gray-400 hover:text-gray-200'}`}
                    >
                        统计 (Stats)
                    </button>
                    <button
                        onClick={() => setActiveTab('buy_orders')}
                        className={`px-6 py-2 text-sm font-medium transition-colors ${activeTab === 'buy_orders' ? 'bg-gray-700 text-green-400 border-b-2 border-green-400' : 'text-gray-400 hover:text-gray-200'}`}
                    >
                        买单 (Buys)
                    </button>
                    <button
                        onClick={() => setActiveTab('sell_orders')}
                        className={`px-6 py-2 text-sm font-medium transition-colors ${activeTab === 'sell_orders' ? 'bg-gray-700 text-red-500 border-b-2 border-red-500' : 'text-gray-400 hover:text-gray-200'}`}
                    >
                        卖单 (Sells)
                    </button>
                    <button
                        onClick={() => setActiveTab('history')}
                        className={`px-6 py-2 text-sm font-medium transition-colors ${activeTab === 'history' ? 'bg-gray-700 text-blue-400 border-b-2 border-blue-400' : 'text-gray-400 hover:text-gray-200'}`}
                    >
                        历史 (History)
                    </button>
                </div>

                {/* Tab Content Area */}
                <div className="flex-1 p-4 overflow-auto">
                    {activeTab === 'config' && (
                        <div className="h-full max-w-4xl mx-auto">
                            <StrategyPanel
                                params={params}
                                setParams={setParams}
                                onRun={handleRunStrategy}
                                isLoading={loading && klines.length > 0}
                            />
                        </div>
                    )}

                    {activeTab === 'stats' && gridEngine && (
                        <div className="h-full max-w-6xl mx-auto">
                            <StatsCharts data={{
                                equityCurve: equityCurve,
                                distribution: [
                                    { name: 'USDT Balance', value: gridEngine.getResult().capital },
                                    { name: 'BTC Value', value: gridEngine.getResult().position * (klines[klines.length - 1]?.close || 0) }
                                ],
                                metrics: {
                                    winRate: gridEngine.getResult().metrics?.winRate || 0,
                                    purchaseRatio: gridEngine.getResult().metrics?.purchaseRatio || 0,
                                    averagePrice: gridEngine.getResult().averagePrice,
                                    currentPrice: klines[klines.length - 1]?.close || 0,
                                    totalProfit: gridEngine.getResult().profit
                                }
                            }} />
                        </div>
                    )}

                    {/* Active BUY Orders Tab */}
                    {activeTab === 'buy_orders' && (
                        <div className="h-full max-w-6xl mx-auto">
                            <div className="bg-gray-800 rounded p-4">
                                <h3 className="text-green-400 font-bold mb-4">当前挂买单 ({activeOrders.filter(o => o.type === 'BUY').length})</h3>
                                <div className="space-y-2">
                                    {activeOrders.filter(o => o.type === 'BUY').sort((a, b) => b.price - a.price).map((order) => (
                                        <div key={order.id} className="flex justify-between items-center bg-gray-700 p-3 rounded text-sm hover:bg-gray-600 transition">
                                            <div>
                                                <span className="text-gray-400 mr-2">Price:</span>
                                                <span className="font-mono text-green-300 font-bold">{order.price.toFixed(2)}</span>
                                            </div>
                                            <div>
                                                <span className="text-gray-400 mr-2">Amount:</span>
                                                <span className="font-mono">{order.amount.toFixed(4)}</span>
                                            </div>
                                            <div>
                                                <span className="text-gray-400 mr-2">Total:</span>
                                                <span className="font-mono text-gray-200">{(order.price * order.amount).toFixed(2)} USDT</span>
                                            </div>
                                            <div className="text-xs px-2 py-1 bg-green-900/50 text-green-400 rounded border border-green-800">
                                                WAITING
                                            </div>
                                        </div>
                                    ))}
                                    {activeOrders.filter(o => o.type === 'BUY').length === 0 && (
                                        <p className="text-gray-500 text-center">无挂单 (No Active Buy Orders)</p>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Active SELL Orders Tab */}
                    {activeTab === 'sell_orders' && (
                        <div className="h-full max-w-6xl mx-auto">
                            <div className="bg-gray-800 rounded p-4">
                                <h3 className="text-red-400 font-bold mb-4">当前挂卖单 ({activeOrders.filter(o => o.type === 'SELL').length})</h3>
                                <div className="space-y-2">
                                    {activeOrders.filter(o => o.type === 'SELL').sort((a, b) => a.price - b.price).map((order) => (
                                        <div key={order.id} className="flex justify-between items-center bg-gray-700 p-3 rounded text-sm hover:bg-gray-600 transition">
                                            <div>
                                                <span className="text-gray-400 mr-2">Price:</span>
                                                <span className="font-mono text-red-300 font-bold">{order.price.toFixed(2)}</span>
                                            </div>
                                            <div>
                                                <span className="text-gray-400 mr-2">Amount:</span>
                                                <span className="font-mono">{order.amount.toFixed(4)}</span>
                                            </div>
                                            <div>
                                                <span className="text-gray-400 mr-2">Total:</span>
                                                <span className="font-mono text-gray-200">{(order.price * order.amount).toFixed(2)} USDT</span>
                                            </div>
                                            <div className="text-xs px-2 py-1 bg-red-900/50 text-red-400 rounded border border-red-800">
                                                WAITING
                                            </div>
                                        </div>
                                    ))}
                                    {activeOrders.filter(o => o.type === 'SELL').length === 0 && (
                                        <p className="text-gray-500 text-center">无挂单 (No Active Sell Orders)</p>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'history' && (
                        <div className="h-full max-w-6xl mx-auto">
                            <div className="bg-gray-800 rounded p-4">
                                <h3 className="text-white font-bold mb-4">交易历史 (Trade History)</h3>
                                {trades.length === 0 ? (
                                    <p className="text-gray-400 text-center py-4">No trades yet. Click "Run Strategy" to start.</p>
                                ) : (
                                    <div className="space-y-2 max-h-96 overflow-y-auto">
                                        {trades.map(t => (
                                            <div key={t.id} className="bg-gray-700 rounded p-3 text-sm">
                                                <div className="flex justify-between items-center">
                                                    <span className={`font-bold ${t.type === 'BUY' ? 'text-blue-400' : 'text-green-400'}`}>
                                                        {t.type}
                                                    </span>
                                                    <span className="text-gray-300">
                                                        {new Date(t.timestamp).toLocaleString('zh-CN')}
                                                    </span>
                                                </div>
                                                <div className="mt-2 text-gray-300">
                                                    <div>Price: {t.price.toFixed(2)} USDT</div>
                                                    <div>Amount: {t.amount.toFixed(6)} BTC</div>
                                                    <div>Cost: {t.cost.toFixed(2)} USDT</div>
                                                    {t.profit > 0 && (
                                                        <div className="text-green-400 font-bold">Profit: +{t.profit.toFixed(2)} USDT</div>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </main>
    );
}
