'use client';

import React from 'react';
import { SimulationResult } from '@/lib/strategy/MartingaleEngine';

interface TradeHistoryProps {
    simulationResult: SimulationResult | null;
}

export const TradeHistory: React.FC<TradeHistoryProps> = ({ simulationResult }) => {
    if (!simulationResult) {
        return (
            <div className="h-full flex items-center justify-center text-gray-500">
                暂无交易记录 (No trades yet)
            </div>
        );
    }

    // Prepare Trade Table Data (Reverse chronological)
    const sortedTrades = [...simulationResult.trades].sort((a, b) => b.timestamp - a.timestamp);

    return (
        <div className="h-full bg-gray-800 border border-gray-700 flex flex-col rounded overflow-hidden">
            <div className="px-4 py-2 border-b border-gray-700 font-bold text-gray-300 flex justify-between bg-gray-900">
                <span>交易记录 (Trade History)</span>
                <span className={`${simulationResult.totalProfit >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                    Total Profit: {simulationResult.totalProfit.toFixed(2)} USDT
                </span>
            </div>
            <div className="flex-1 overflow-auto">
                <table className="w-full text-left text-sm text-gray-400">
                    <thead className="bg-gray-900 text-xs uppercase sticky top-0">
                        <tr>
                            <th className="px-4 py-2">Time</th>
                            <th className="px-4 py-2">Type</th>
                            <th className="px-4 py-2">Price</th>
                            <th className="px-4 py-2">Amount</th>
                            <th className="px-4 py-2">Cost/Rev</th>
                            <th className="px-4 py-2">Profit</th>
                        </tr>
                    </thead>
                    <tbody>
                        {sortedTrades.map((t) => (
                            <tr key={t.id} className="border-b border-gray-700 hover:bg-gray-700">
                                <td className="px-4 py-1">{new Date(t.timestamp * 1000).toLocaleString()}</td>
                                <td className={`px-4 py-1 font-bold ${t.type === 'SELL_TP' ? 'text-green-400' : t.type === 'BUY_BASE' ? 'text-blue-400' : 'text-purple-400'}`}>
                                    {t.type}
                                </td>
                                <td className="px-4 py-1">{t.price.toFixed(4)}</td>
                                <td className="px-4 py-1">{t.amount.toFixed(6)}</td>
                                <td className="px-4 py-1">{t.cost > 0 ? `-${t.cost.toFixed(2)}` : `+${(t.amount * t.price).toFixed(2)}`}</td>
                                <td className={`px-4 py-1 ${t.profit > 0 ? 'text-green-500' : ''}`}>
                                    {t.profit !== 0 ? t.profit.toFixed(2) : '-'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
