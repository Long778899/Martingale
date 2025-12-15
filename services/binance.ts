import { CandlestickData, Time } from 'lightweight-charts';

// Use Next.js API Route Proxy to avoid CORS errors in browser
const PROXY_URL = '/api/proxy';

export interface BinanceKline {
  time: Time;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export const fetchKlines = async (symbol: string = 'BTCUSDT', interval: string = '1h', limit: number = 1000): Promise<BinanceKline[]> => {
  // Construct URL for local proxy
  const url = `${PROXY_URL}?symbol=${symbol}&interval=${interval}&limit=${limit}`;

  try {
    const response = await fetch(url);
    if (!response.ok) {
      // Try to parse error message from JSON if possible
      let errorMessage = response.statusText;
      try {
        const errData = await response.json();
        if (errData.error) errorMessage = errData.error;
      } catch (e) { }
      throw new Error(`Proxy Error (${response.status}): ${errorMessage}`);
    }

    const data = await response.json();

    if (data.error) {
      throw new Error(data.error);
    }

    if (!Array.isArray(data)) {
      console.error("Invalid data format received from proxy", data);
      throw new Error("Invalid response format");
    }

    return data.map((k: any) => ({
      time: (k[0] / 1000) as Time,
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4]),
      volume: parseFloat(k[5]),
    }));

  } catch (error) {
    console.error('Failed to fetch klines via proxy:', error);
    // Return empty array so UI doesn't crash, just shows no data
    return [];
  }
};
