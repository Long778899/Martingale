
import { BinanceKline } from '@/services/binance';

export interface GridStrategyParams {
    initialCapital: number;
    baseOrderSize: number; // Amount (USDT) per grid
    gridCount: number; // Number of grids
    priceDeviation: number; // Percentage step (e.g. 1.0 = 1%)
}

export interface GridOrder {
    id: string;
    type: 'BUY' | 'SELL';
    price: number;
    amount: number; // Coin amount
    status: 'OPEN' | 'FILLED' | 'CANCELED';
    timestamp: number;
}

export interface GridTradeResult {
    id: number;
    timestamp: number;
    type: 'BUY' | 'SELL';
    price: number;
    amount: number;
    cost: number;
    profit: number;
}

export class GridStrategy {
    private params: GridStrategyParams;
    private activeOrders: GridOrder[] = [];
    private trades: GridTradeResult[] = [];

    // State
    private currentCapital: number;
    private currentPosition: number = 0; // Total Coin holding
    private averagePrice: number = 0;
    private running: boolean = false;
    private tradeIdCounter: number = 1;

    // Statistics
    private realizedProfit: number = 0;

    constructor(params: GridStrategyParams) {
        this.params = params;
        this.currentCapital = params.initialCapital;
    }

    public start(currentPrice: number) {
        this.running = true;
        this.activeOrders = [];
        this.trades = []; // Optional: Clear trades on restart
        this.currentCapital = this.params.initialCapital; // Reset capital tracking or keep? Usually reset for new run.
        this.currentPosition = 0;
        this.averagePrice = 0;
        this.realizedProfit = 0;

        console.log(`Starting Grid Strategy at ${currentPrice} with params:`, this.params);

        // 1. Execute Immediate Initial BUY (Entry)
        const initialAmount = this.params.baseOrderSize / currentPrice;

        // Manual "Fill" of initial order
        const initialOrder: GridOrder = {
            id: `init_buy_${Date.now()}`,
            type: 'BUY',
            price: currentPrice,
            amount: initialAmount,
            status: 'OPEN', // Temporarily open to pass to executeTrade
            timestamp: Date.now()
        };

        this.executeTrade(initialOrder, Date.now());
        console.log(`Executed Initial BUY at ${currentPrice}`);

        // 2. Initial SELL is strictly handled by executeTrade -> DCA Logic
        // We do NOT manually place a SELL here anymore.
        // The executeTrade call above has already calculated AvgPrice (which is just entry) and placed the TP order.


        // 3. Generate Downside Grid (BUYs)
        const deviationFactor = 1 - (this.params.priceDeviation / 100);
        // Geometric Spacing: Price_i = StartPrice * (1 - deviation)^i
        for (let i = 1; i <= this.params.gridCount; i++) {
            const stepPrice = currentPrice * Math.pow(deviationFactor, i);
            const amount = this.params.baseOrderSize / stepPrice;
            this.placeOrder('BUY', stepPrice, amount, Date.now());
        }

        console.log(`Generated ${this.activeOrders.length} active orders.`);
    }

    public update(kline: BinanceKline) {
        if (!this.running) return this.getResult();

        const low = kline.low;
        const high = kline.high;
        const time = kline.time as number;

        // Check for Fills
        // Update: To avoid "Phantom Fills" on historical candles (e.g. 3D candle low from 2 days ago),
        // we STRICTLY use the Current Close Price for "Live" execution simulation.

        const currentPrice = kline.close;
        let filledThisTick = false;

        // 1. Check BUY Orders
        for (const order of this.activeOrders) {
            if (order.status !== 'OPEN') continue;

            // Live Tick Logic: If current price drops below buy price
            if (order.type === 'BUY' && currentPrice <= order.price) {
                // BUY FILLED
                this.executeTrade(order, time);
                filledThisTick = true;

                // Place corresponding SELL Order (DCA Update)
                // Note: executeTrade() resets Sells. We should break to avoid iterating potentially modified array 
                // (though filter creates new array, for...of operates on original ref).
                // Safest to handle one fill per tick or strictly break.
                break;
            }
        }

        // 2. Check SELL Orders
        for (const order of this.activeOrders) {
            if (order.status !== 'OPEN') continue;

            // Live Tick Logic: If current price rises above sell price
            if (order.type === 'SELL' && currentPrice >= order.price) {
                // SELL FILLED
                this.executeTrade(order, time);
                filledThisTick = true;

                // Important: executeTrade calls start() which resets activeOrders.
                // We MUST break loop immediately to prevent processing stale order references.
                break;
            }
        }

        // Cleanup filled orders
        if (filledThisTick) {
            this.activeOrders = this.activeOrders.filter(o => o.status === 'OPEN');
        }

        return this.getResult();
    }

    private executeTrade(order: GridOrder, time: number) {
        order.status = 'FILLED';
        const cost = order.amount * order.price;

        let tradeProfit = 0;
        let pnl = 0; // Realized PnL for this specific trade action

        if (order.type === 'BUY') {
            // Update Average Cost
            const totalCost = (this.currentPosition * this.averagePrice) + cost;
            const newPosition = this.currentPosition + order.amount;
            this.averagePrice = totalCost / newPosition;

            this.currentCapital -= cost;
            this.currentPosition = newPosition; // Update position AFTER average calc

            // DCA LOGIC:
            // 1. Cancel ALL existing SELL orders (Old TP targets are invalid)
            this.activeOrders = this.activeOrders.filter(o => o.type !== 'SELL');

            // 2. Place NEW Aggregated Take-Profit Order
            // Target = AveragePrice * (1 + deviation)
            const deviationFactor = 1 + (this.params.priceDeviation / 100);
            const tpPrice = this.averagePrice * deviationFactor;

            // We sell the ENTIRE position
            this.placeOrder('SELL', tpPrice, this.currentPosition, time);

            console.log(`DCA BUY Executed. New Avg: ${this.averagePrice.toFixed(2)}, New TP: ${tpPrice.toFixed(2)}`);

        } else {
            // SELL (Take Profit)
            this.currentCapital += cost;

            // Profit = (SellPrice - AvgPrice) * Amount
            pnl = (order.price - this.averagePrice) * order.amount;
            this.realizedProfit += pnl;
            tradeProfit = pnl;

            console.log(`TAKE PROFIT Executed! Profit: ${pnl.toFixed(2)}`);

            // Reset Cycle
            this.currentPosition = 0;
            this.averagePrice = 0;

            // Clear ALL orders (Active Grid Buys are now obsolete relative to new price level)
            this.activeOrders = [];

            // RESTART CYCLE
            // We need to restart the strategy at the current price level
            // Use setTimeout to avoid stack overflow or immediate re-execution within same tick loop if possible?
            // Actually, we can just call start() directly, but careful with recursive update loops.
            // Since we are inside 'update -> executeTrade', calling 'start' might modify activeOrders *while* update is iterating them.
            // But 'update' iterates a COPY or index?
            // The 'update' loop iterates 'this.activeOrders'.
            // If we clear 'this.activeOrders' here, the loop in 'update' might crash or behave oddly.
            // We should utilize a flag or return instruction.

            // Hack for safely restarting: We will rely on 'activeOrders = []' clearing the current loop's future work?
            // In 'update', we iterate a copy? No, we iterate 'this.activeOrders' directly in the 'for...of' loop above.
            // Wait, we used 'for (const order of this.activeOrders)'. This iterates the LIVE array in JS?
            // If we modify array during iteration, it's risky.
            // Better to restart in the next tick or handling it after the loop.

            // For now, let's just clear and set a flag, or simple restart.
            // Re-calling start() will reset activeOrders.
            this.start(order.price);
        }

        const trade: GridTradeResult = {
            id: this.tradeIdCounter++,
            timestamp: time,
            type: order.type,
            price: order.price,
            amount: order.amount,
            cost: cost,
            profit: tradeProfit
        };

        this.trades.unshift(trade); // Newest first
    }

    private placeOrder(type: 'BUY' | 'SELL', price: number, amount: number, time: number) {
        this.activeOrders.push({
            id: `ord_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            type: type,
            price: price,
            amount: amount,
            status: 'OPEN',
            timestamp: time
        });
    }

    public getResult() {
        const totalTrades = this.trades.length;
        const winTrades = this.trades.filter(t => t.profit > 0).length;
        const winRate = totalTrades > 0 ? (winTrades / totalTrades) * 100 : 0;

        // Investment Ratio (Current Position Cost / Total Equity)
        // Total Equity = Capital + PositionValue
        const positionValue = this.currentPosition * this.averagePrice; // Use Cost Basis or Market Value? 
        // User asked for "Cycle Purchase Ratio". Usually Cost Basis / Total Capital.
        const totalEquity = this.currentCapital + positionValue;
        const purchaseRatio = totalEquity > 0 ? (positionValue / totalEquity) * 100 : 0;

        return {
            trades: this.trades,
            activeOrders: this.activeOrders,
            capital: this.currentCapital,
            position: this.currentPosition,
            averagePrice: this.averagePrice,
            profit: this.realizedProfit,
            metrics: {
                winRate,
                purchaseRatio,
                totalEquity
            }
        };
    }

    public toJSON() {
        return {
            params: this.params,
            activeOrders: this.activeOrders,
            trades: this.trades,
            currentCapital: this.currentCapital,
            currentPosition: this.currentPosition,
            averagePrice: this.averagePrice,
            running: this.running,
            tradeIdCounter: this.tradeIdCounter,
            realizedProfit: this.realizedProfit
        };
    }

    public fromJSON(json: any) {
        if (!json) return;
        this.params = json.params || this.params;
        this.activeOrders = json.activeOrders || [];
        this.trades = json.trades || [];
        this.currentCapital = json.currentCapital ?? this.params.initialCapital;
        this.currentPosition = json.currentPosition || 0;
        this.averagePrice = json.averagePrice || 0;
        this.running = json.running || false;
        this.tradeIdCounter = json.tradeIdCounter || 1;
        this.realizedProfit = json.realizedProfit || 0;
    }
}
