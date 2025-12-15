export interface OHLCData {
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
}

/**
 * Calculates Simple Moving Average (SMA)
 * @param data Array of OHLC data
 * @param period Window size for SMA
 * @returns Array of numbers corresponding to input data (null for initial period-1 elements)
 */
export const calculateSMA = (data: OHLCData[], period: number): (number | null)[] => {
    const sma = [];
    for (let i = 0; i < data.length; i++) {
        if (i < period - 1) {
            sma.push(null);
            continue;
        }
        let sum = 0;
        for (let j = 0; j < period; j++) {
            sum += data[i - j].close;
        }
        sma.push(sum / period);
    }
    return sma;
};

/**
 * Calculates Bollinger Bands
 * @param data Array of OHLC data
 * @param period Window size for SMA (usually 20)
 * @param multiplier Standard deviation multiplier (usually 2)
 * @returns Object with upper, middle, and lower bands arrays
 */
export const calculateBollingerBands = (data: OHLCData[], period: number = 20, multiplier: number = 2) => {
    const upper = [];
    const middle = []; // This is just SMA
    const lower = [];

    for (let i = 0; i < data.length; i++) {
        if (i < period - 1) {
            upper.push(null);
            middle.push(null);
            lower.push(null);
            continue;
        }

        // Calculate SMA (Middle Band)
        let sum = 0;
        for (let j = 0; j < period; j++) {
            sum += data[i - j].close;
        }
        const avg = sum / period;
        middle.push(avg);

        // Calculate Standard Deviation
        let sumSqDiff = 0;
        for (let j = 0; j < period; j++) {
            sumSqDiff += Math.pow(data[i - j].close - avg, 2);
        }
        const stdDev = Math.sqrt(sumSqDiff / period);

        upper.push(avg + multiplier * stdDev);
        lower.push(avg - multiplier * stdDev);
    }

    return { upper, middle, lower };
};
