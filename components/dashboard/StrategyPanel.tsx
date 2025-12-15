'use client';

import React from 'react';
import { GridStrategyParams } from '@/lib/strategy/GridStrategy';

interface StrategyPanelProps {
    params: GridStrategyParams;
    setParams: (p: GridStrategyParams) => void;
    onRun: () => void;
    isLoading: boolean;
}

export const StrategyPanel: React.FC<StrategyPanelProps> = ({ params, setParams, onRun, isLoading }) => {

    const handleChange = (key: keyof GridStrategyParams, value: string) => {
        const num = parseFloat(value);
        setParams({ ...params, [key]: isNaN(num) ? 0 : num });
    };

    return (
        <div className="bg-gray-900 border-l border-gray-800 p-4 h-full overflow-y-auto">
            <h2 className="text-xl font-bold text-white mb-6">网格策略配置 (Grid Strategy)</h2>

            <div className="space-y-4">
                <div>
                    <label className="block text-gray-400 text-sm mb-1">初始资金 (Initial Capital, USDT)</label>
                    <input
                        type="number"
                        className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                        value={params.initialCapital}
                        onChange={(e) => handleChange('initialCapital', e.target.value)}
                    />
                </div>

                <div>
                    <label className="block text-gray-400 text-sm mb-1">单格金额 (Amount per Grid, USDT)</label>
                    <input
                        type="number"
                        className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                        value={params.baseOrderSize}
                        onChange={(e) => handleChange('baseOrderSize', e.target.value)}
                    />
                </div>

                <div>
                    <label className="block text-gray-400 text-sm mb-1">网格数量 (Grid Count)</label>
                    <input
                        type="number"
                        step="1"
                        className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                        value={params.gridCount}
                        onChange={(e) => handleChange('gridCount', e.target.value)}
                    />
                </div>

                <div>
                    <label className="block text-gray-400 text-sm mb-1">网格间距 (Step %, 1 = 1%)</label>
                    <input
                        type="number"
                        step="0.1"
                        className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white focus:outline-none focus:border-blue-500"
                        value={params.priceDeviation}
                        onChange={(e) => handleChange('priceDeviation', e.target.value)}
                    />
                </div>

                <div className="pt-4">
                    <button
                        onClick={onRun}
                        disabled={isLoading}
                        className={`w-full py-3 rounded font-bold transition-colors ${isLoading ? 'bg-gray-600 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-500 text-white'}`}
                    >
                        {isLoading ? 'Running...' : '运行策略 (Run Strategy)'}
                    </button>
                </div>
            </div>
        </div>
    );
};
