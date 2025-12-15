'use client';

import React from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

interface StatsChartsProps {
    data: {
        equityCurve: { time: number; value: number }[];
        distribution: { name: string; value: number }[];
        metrics?: {
            winRate: number;
            purchaseRatio: number; // Position / Total
            averagePrice: number;
            currentPrice: number;
            totalProfit: number;
        };
    } | null;
}

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#AF19FF', '#FF1919'];

export const StatsCharts: React.FC<StatsChartsProps> = ({ data }) => {
    if (!data || data.equityCurve.length === 0) {
        return (
            <div className="h-full flex items-center justify-center text-gray-500">
                请运行策略以查看统计数据 (Total Trades: 0, Profit: 0.00 USDT)
            </div>
        );
    }

    // Metrics
    const { winRate, purchaseRatio, averagePrice, currentPrice, totalProfit } = data.metrics || {
        winRate: 0, purchaseRatio: 0, averagePrice: 0, currentPrice: 0, totalProfit: 0
    };

    // Calculate PnL %
    // If average price > 0, we can compare current price
    const pnlPercent = averagePrice > 0 ? ((currentPrice - averagePrice) / averagePrice) * 100 : 0;

    const [timeframe, setTimeframe] = React.useState<'1m' | '1d' | '1w' | '1M'>('1m');

    // Filter Data based on Timeframe
    const chartData = React.useMemo(() => {
        if (!data) return [];
        const raw = data.equityCurve;
        if (timeframe === '1m') return raw;

        // Aggregate Data
        const aggregated: { time: number; value: number }[] = [];
        const seen = new Set<string>();

        for (const point of raw) {
            const date = new Date(point.time * 1000);
            let key = '';

            if (timeframe === '1d') key = date.toDateString();
            else if (timeframe === '1w') {
                const day = date.getDay();
                const diff = date.getDate() - day + (day === 0 ? -6 : 1);
                const monday = new Date(date.setDate(diff));
                key = monday.toDateString();
            }
            else if (timeframe === '1M') key = `${date.getFullYear()}-${date.getMonth()}`;

            if (!seen.has(key)) {
                aggregated.push(point);
                seen.add(key);
            } else {
                // Update last point for this key
                aggregated[aggregated.length - 1] = point;
            }
        }
        return aggregated;
    }, [data, timeframe]);

    // Prepare Pie Data
    const pieData = data.distribution;

    return (
        <div className="flex flex-col h-full w-full gap-4">
            {/* Top Cards: Advanced Metrics */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                <div className="bg-gray-800 rounded p-3 border border-gray-700">
                    <p className="text-xs text-gray-400">历史胜率 (Win Rate)</p>
                    <p className={`text-lg font-mono font-bold ${winRate >= 50 ? 'text-green-500' : 'text-red-500'}`}>
                        {winRate.toFixed(1)}%
                    </p>
                </div>
                <div className="bg-gray-800 rounded p-3 border border-gray-700">
                    <p className="text-xs text-gray-400">持仓成本 (Avg Cost)</p>
                    <p className="text-lg font-mono font-bold text-white">{averagePrice.toFixed(2)}</p>
                </div>
                <div className="bg-gray-800 rounded p-3 border border-gray-700">
                    <p className="text-xs text-gray-400">持仓/总资金 (Usage)</p>
                    <p className="text-lg font-mono font-bold text-blue-400">{purchaseRatio.toFixed(1)}%</p>
                </div>
                <div className="bg-gray-800 rounded p-3 border border-gray-700">
                    <p className="text-xs text-gray-400">浮动盈亏 (PnL)</p>
                    <p className={`text-lg font-mono font-bold ${pnlPercent >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                        {pnlPercent > 0 ? '+' : ''}{pnlPercent.toFixed(2)}%
                    </p>
                </div>
                <div className="bg-gray-800 rounded p-3 border border-gray-700">
                    <p className="text-xs text-gray-400">总盈利 (Total Profit)</p>
                    <p className={`text-lg font-mono font-bold ${totalProfit >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                        {totalProfit.toFixed(2)}
                    </p>
                </div>
            </div>

            <div className="flex flex-col md:flex-row gap-4 h-full w-full overflow-hidden">
                {/* Line Chart: Net Worth */}
                <div className="flex-1 bg-gray-800 rounded p-4 border border-gray-700 h-full flex flex-col">
                    <div className="flex justify-between items-center mb-2 flex-shrink-0">
                        <h3 className="text-sm font-bold text-gray-300">资产净值曲线 (Net Worth)</h3>
                        <div className="flex gap-1">
                            {['1m', '1h', '1d', '1w', '1M'].map((tf) => (
                                <button
                                    key={tf}
                                    onClick={() => setTimeframe(tf as any)}
                                    className={`px-2 py-1 text-xs rounded border transition-colors ${timeframe === tf
                                        ? 'bg-blue-600 text-white border-blue-500'
                                        : 'bg-gray-700 text-gray-400 border-gray-600 hover:bg-gray-600'
                                        }`}
                                >
                                    {tf}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="flex-1 min-h-0">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={chartData}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#444" />
                                <XAxis
                                    dataKey="time"
                                    tick={{ fontSize: 10 }}
                                    tickFormatter={(tick) => new Date(tick * 1000).toLocaleDateString()}
                                    stroke="#666"
                                />
                                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} stroke="#666" width={40} />
                                <Tooltip
                                    contentStyle={{ backgroundColor: '#1f2937', border: 'none' }}
                                    labelFormatter={(label) => new Date(label * 1000).toLocaleString()}
                                />
                                <Area type="monotone" dataKey="value" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.1} />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div >

                {/* Pie Chart: Distribution */}
                < div className="w-full md:w-[300px] bg-gray-800 rounded p-4 border border-gray-700 h-full flex flex-col items-center" >
                    <h3 className="text-sm font-bold text-gray-300 mb-2 flex-shrink-0">加仓分布 (Order Distribution)</h3>
                    <div className="flex-1 min-h-0 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={pieData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={40}
                                    outerRadius={60}
                                    fill="#8884d8"
                                    paddingAngle={5}
                                    dataKey="value"
                                >
                                    {pieData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                    ))}
                                </Pie>
                                <Tooltip contentStyle={{ backgroundColor: '#1f2937', border: 'none' }} />
                                <Legend layout="vertical" align="right" verticalAlign="middle" wrapperStyle={{ fontSize: '10px' }} />
                            </PieChart>
                        </ResponsiveContainer>
                    </div>
                </div >
            </div >
        </div>
    );
};
