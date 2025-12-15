import { BinanceKline } from '@/services/binance';

export interface StrategyParams {
    initialCapital: number;
    baseOrderSize: number;
    safetyOrderSize: number; // usually same as base or larger
    maxSafetyOrders: number; // logic usually implies unlimited or max count. Let's assume dynamic based on capital or user limit.
    priceDeviation: number; // percentage drop to trigger safety order (e.g., 1 for 1%)
    volumeMultiplier: number; // e.g., 2.0
    priceDeviationMultiplier: number; // e.g. 1.0 (linear) or >1 (exponential step) - let's stick to simple constant deviation for now based on prompt.
    takeProfit: number; // percentage e.g. 1%
}

export interface TradeResult {
    id: number;
    timestamp: number;
    type: 'BUY_BASE' | 'BUY_SAFETY' | 'SELL_TP';
    price: number;
    amount: number; // coin amount
    cost: number; // USDT cost
    profit: number; // realized profit
    totalVolume: number; // accumulated volume
    averagePrice: number; // current avg price
}

export interface SimulationResult {
    trades: TradeResult[];
    equityCurve: { time: number; value: number }[];
    finalCapital: number;
    totalProfit: number;
    maxDrawdown: number;
    distribution: { [key: string]: number }; // safety order count distribution
}

export class MartingaleEngine {
    private params: StrategyParams;

    constructor(params: StrategyParams) {
        this.params = params;
    }

    public runBacktest(klines: BinanceKline[]): SimulationResult {
        let capital = this.params.initialCapital;
        let position = { amount: 0, avgPrice: 0, cost: 0, safetyOrderCount: 0 };
        const trades: TradeResult[] = [];
        const equityCurve = [];
        const distribution: { [key: string]: number } = {};
        let tradeId = 1;

        // Use Close price for simplicity, or Low for buys and High for sells?
        // A robust backtest checks High/Low. Let's try to simulate intra-candle if possible, or just Close for MVP.
        // Better: Check Low for Buy triggers, High for Sell triggers.

        // State machine:
        // WAITING -> HOLDING -> (BUY_SAFETY or SELL_TP)

        let isHolding = false;
        let nextBuyPrice = 0;
        let targetSellPrice = 0;

        for (const k of klines) {
            // 1. Check if we can Buy Base Order (if not holding)
            // For this simple strategy, let's assume we maintain a position or start immediately.
            // "Start immediately" strategy:

            if (!isHolding) {
                // Buy immediately at Open of the candle (or current if real-time, but this is backtest)
                const price = k.open;
                const amount = this.params.baseOrderSize / price;

                if (capital >= this.params.baseOrderSize) {
                    capital -= this.params.baseOrderSize;
                    position = {
                        amount: amount,
                        avgPrice: price,
                        cost: this.params.baseOrderSize,
                        safetyOrderCount: 0
                    };
                    isHolding = true;

                    nextBuyPrice = price * (1 - this.params.priceDeviation / 100);
                    targetSellPrice = price * (1 + this.params.takeProfit / 100);

                    trades.push({
                        id: tradeId++,
                        timestamp: k.time as number,
                        type: 'BUY_BASE',
                        price,
                        amount,
                        cost: this.params.baseOrderSize,
                        profit: 0,
                        totalVolume: amount,
                        averagePrice: price
                    });

                    if (!distribution['Base']) distribution['Base'] = 0;
                    distribution['Base']++;
                }
            }

            if (isHolding) {
                // Check triggers within candle range [Low, High]

                // Priority 1: Check Safety Order (Buy)
                // If Low drops below nextBuyPrice
                // Note: Realistically, if both TP and Safety are hit in same candle, it's ambiguous.
                // Usually, we assume worst case (Safety hit first) or check Open relation.
                // Let's check Safety Buy first.

                if (k.low <= nextBuyPrice) {
                    // Execute Safety Buy
                    // Price is nextBuyPrice (limit order assumption) or High if gap down? 
                    // Let's assume limit order filled at nextBuyPrice for backtest accuracy.
                    // However if Open < nextBuyPrice, we missed it? No, we fill at Open.
                    // Simplified: Fill at nextBuyPrice if in range.

                    const fillPrice = nextBuyPrice;
                    const safetyCost = this.params.baseOrderSize * Math.pow(this.params.volumeMultiplier, position.safetyOrderCount + 1); // logic check: base=10, volMult=2. SO1 = 10*2^0? or SO1=20? 
                    // Usually SO1 is Base * Mult? Or just explicit step.
                    // Interpretation: "Volume Multiplier: e.g. 2x previous amount". 
                    // SO1 amount = Base * Mult?
                    // Let's assume: SO_1 = Base * Mult. SO_2 = SO_1 * Mult.

                    // Actually, standard Martingale doubles volume.
                    const previousCost = (position.safetyOrderCount === 0) ? this.params.baseOrderSize : (this.params.baseOrderSize * Math.pow(this.params.volumeMultiplier, position.safetyOrderCount));
                    const currentOrderCost = previousCost * this.params.volumeMultiplier;

                    if (capital >= currentOrderCost) {
                        const amount = currentOrderCost / fillPrice;
                        capital -= currentOrderCost;

                        position.amount += amount;
                        position.cost += currentOrderCost;
                        position.safetyOrderCount++;
                        position.avgPrice = position.cost / position.amount;

                        trades.push({
                            id: tradeId++,
                            timestamp: k.time as number,
                            type: 'BUY_SAFETY',
                            price: fillPrice,
                            amount,
                            cost: currentOrderCost,
                            profit: 0,
                            totalVolume: position.amount,
                            averagePrice: position.avgPrice
                        });

                        const label = `SO_${position.safetyOrderCount}`;
                        if (!distribution[label]) distribution[label] = 0;
                        distribution[label]++;

                        // Update targets
                        nextBuyPrice = position.avgPrice * (1 - this.params.priceDeviation / 100); // Dynamic approach? Or fixed from start?
                        // Usually Martingale uses fixed steps from First Order, OR dynamic from Avg Price.
                        // "Rolling Martingale" uses Avg Price. The User said "Price Deviation %".
                        // Let's assume dynamic from Avg Price to average down faster? 
                        // Or fixed deviation from entry? Standard grid uses fixed.
                        // But "Avg Price" implies we want to lower our TP.
                        // Let's Stick to: Next SO is X% below LAST BUY price? Or X% below Avg Price?
                        // Standard: "Step scale". Usually X% below last order price.
                        // Let's use: Next buy at (Last Buy Price * (1 - deviation)).
                        nextBuyPrice = fillPrice * (1 - this.params.priceDeviation / 100);

                        // Update TP based on new Avg Price
                        targetSellPrice = position.avgPrice * (1 + this.params.takeProfit / 100);
                    }
                }

                // Priority 2: Check Take Profit (Sell)
                // If High >= TargetSellPrice
                // Need to be careful: if we bought in this same candle, can we sell?
                // If (Open > nextBuy) and (Low < nextBuy) -> We bought.
                // If afterwards price went to High > TP -> We Sold.
                // For 1h candles, likely possible.

                // We use 'position' which might have been updated above.
                // Check if High reached TP
                if (k.high >= targetSellPrice) {
                    const revenue = position.amount * targetSellPrice;
                    const profit = revenue - position.cost;
                    capital += revenue;

                    trades.push({
                        id: tradeId++,
                        timestamp: k.time as number,
                        type: 'SELL_TP',
                        price: targetSellPrice,
                        amount: position.amount,
                        cost: 0,
                        profit: profit,
                        totalVolume: 0,
                        averagePrice: 0
                    });

                    // Reset
                    position = { amount: 0, avgPrice: 0, cost: 0, safetyOrderCount: 0 };
                    isHolding = false;
                }
            }

            // Record Equity (Capital + Unrealized PnL)
            const currentPrice = k.close;
            const unrealizedPnL = isHolding ? (position.amount * currentPrice - position.cost) : 0;
            equityCurve.push({
                time: k.time as number,
                value: capital + unrealizedPnL
            });
        }

        // End of data: close position? Or modify result to show current holding?
        // Let's mark as final Hold valuation.
        const finalVal = equityCurve[equityCurve.length - 1].value;

        return {
            trades,
            equityCurve,
            finalCapital: finalVal,
            totalProfit: finalVal - this.params.initialCapital,
            maxDrawdown: 0, // TODO: calculate max drawdown
            distribution
        };
    }
}
