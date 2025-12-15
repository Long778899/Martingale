
import { GridStrategy } from '../lib/strategy/GridStrategy';

// Mock Data
const klines = [
    { time: 1000, open: 100, high: 100, low: 100, close: 100, volume: 0 },
    { time: 1060, open: 100, high: 100, low: 98, close: 98, volume: 0 }, // Drop 2%
    { time: 1120, open: 98, high: 101, low: 98, close: 101, volume: 0 }, // Rise back up
];

const runSimulation = () => {
    console.log("Starting Simulation...");
    const strategy = new GridStrategy({
        initialCapital: 10000,
        baseOrderSize: 100,
        gridCount: 5,
        priceDeviation: 1.0 // 1%
    });

    strategy.start(100); // Start at 100
    // Grid Levels: 99, 98.01, 97.02...

    console.log("Active Orders (Init):", strategy.getResult().activeOrders.length);
    strategy.getResult().activeOrders.forEach(o => console.log(`Order: ${o.type} ${o.price.toFixed(2)}`));

    // Tick 1: Drop to 98 (Should fill 99 and 98.01)
    console.log("\n--- Tick 1: Low 98 ---");
    const tick1 = { ...klines[1], time: 1060 } as any;
    strategy.update(tick1);

    const res1 = strategy.getResult();
    console.log("Trades:", res1.trades.length);
    res1.trades.forEach(t => console.log(`Trade: ${t.type} @ ${t.price.toFixed(2)}`));
    console.log("Active Orders:", res1.activeOrders.length);
    res1.activeOrders.forEach(o => console.log(`Order: ${o.type} ${o.price.toFixed(2)}`));

    // Tick 2: Rise to 101 (Should fill SELLs)
    console.log("\n--- Tick 2: High 101 ---");
    const tick2 = { ...klines[2], time: 1120 } as any;
    strategy.update(tick2);

    const res2 = strategy.getResult();
    console.log("Trades:", res2.trades.length);
    res2.trades.forEach(t => console.log(`Trade: ${t.type} @ ${t.price.toFixed(2)} Profit: ${t.profit.toFixed(2)}`));
    console.log("Total Profit:", res2.profit.toFixed(4));
};

runSimulation();
