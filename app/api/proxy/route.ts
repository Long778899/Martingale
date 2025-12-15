import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const symbol = searchParams.get('symbol');
    const interval = searchParams.get('interval');
    const limit = searchParams.get('limit');

    if (!symbol || !interval) {
        return NextResponse.json({ error: 'Missing symbol or interval' }, { status: 400 });
    }

    const ENDPOINTS = [
        'https://api.binance.com',
        'https://api-gcp.binance.com',
        'https://data-api.binance.vision'
    ];

    let lastError;

    for (const baseUrl of ENDPOINTS) {
        try {
            const apiUrl = `${baseUrl}/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit || 1000}`;
            const response = await fetch(apiUrl, { signal: AbortSignal.timeout(5000) });

            if (response.ok) {
                const data = await response.json();
                return NextResponse.json(data);
            } else {
                console.warn(`Proxy fail ${baseUrl}: ${response.status}`);
                lastError = { status: response.status, statusText: response.statusText };
            }
        } catch (error) {
            console.warn(`Proxy error ${baseUrl}:`, error);
        }
    }

    return NextResponse.json(
        { error: 'All endpoints failed', details: lastError },
        { status: lastError?.status || 500 }
    );
}
