'use client';

import React, { useEffect, useRef } from 'react';
import { createChart, ColorType, IChartApi, ISeriesApi, Time, IPriceLine } from 'lightweight-charts';
import { calculateSMA, calculateBollingerBands } from '@/utils/indicators';

interface ChartComponentProps {
    data: { time: Time; open: number; high: number; low: number; close: number }[];
    trades?: { time: number; color: string; text: string; position: 'aboveBar' | 'belowBar'; shape: 'arrowUp' | 'arrowDown' }[];
    gridLines?: { price: number; type: 'BUY' | 'SELL'; amount: number }[];
}

export const ChartComponent: React.FC<ChartComponentProps> = ({ data, trades, gridLines }) => {
    const chartContainerRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<IChartApi | null>(null);

    // Series Refs
    const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
    const ma10SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
    const ma20SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
    const ma30SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
    const bbUpperSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
    const bbLowerSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
    const gridPriceLinesRef = useRef<IPriceLine[]>([]);

    useEffect(() => {
        if (!chartContainerRef.current) return;

        // Initialize Chart
        const chart = createChart(chartContainerRef.current, {
            layout: {
                background: { type: ColorType.Solid, color: '#111827' }, // gray-900
                textColor: '#9ca3af', // gray-400
            },
            grid: {
                vertLines: { color: '#1f2937' }, // gray-800
                horzLines: { color: '#1f2937' },
            },
            width: chartContainerRef.current.clientWidth,
            height: chartContainerRef.current.clientHeight,
            localization: {
                locale: 'zh-CN',
                dateFormat: 'yyyy/MM/dd',
                timeFormatter: (time: number) => {
                    const date = new Date(time * 1000);
                    return date.toLocaleString('zh-CN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                        timeZone: 'Asia/Shanghai'
                    });
                }
            },
            timeScale: {
                timeVisible: true,
                secondsVisible: false,
                borderColor: '#374151',
                // Fix timezone to UTC+8 (China Standard Time) and formatted to YYYY-MM-DD
                tickMarkFormatter: (time: number, tickMarkType: any, locale: string) => {
                    const date = new Date(time * 1000);
                    // Use simple interpolation for YYYY-MM-DD
                    const year = date.getFullYear();
                    const month = (date.getMonth() + 1).toString().padStart(2, '0');
                    const day = date.getDate().toString().padStart(2, '0');
                    return `${year}-${month}-${day}`;
                },
            },
            rightPriceScale: {
                borderColor: '#374151',
            },
            crosshair: {
                mode: 1, // CrosshairMode.Normal
            }
        });

        // Apply Time Scale options properly
        chart.timeScale().applyOptions({
            timeVisible: true,
            secondsVisible: false,
        });

        // Add Series
        const candlestickSeries = chart.addCandlestickSeries({
            upColor: '#26a69a',
            downColor: '#ef5350',
            borderVisible: false,
            wickUpColor: '#26a69a',
            wickDownColor: '#ef5350',
        });
        candleSeriesRef.current = candlestickSeries;

        const ma10Series = chart.addLineSeries({ color: '#fdd835', lineWidth: 1, title: 'MA10' }); // Yellow
        ma10SeriesRef.current = ma10Series;

        const ma20Series = chart.addLineSeries({ color: '#ba68c8', lineWidth: 1, title: 'MA20' }); // Purple
        ma20SeriesRef.current = ma20Series;

        const ma30Series = chart.addLineSeries({ color: '#42a5f5', lineWidth: 1, title: 'MA30' }); // Blue
        ma30SeriesRef.current = ma30Series;

        const bbUpperSeries = chart.addLineSeries({ color: '#009688', lineWidth: 1, lineStyle: 2, title: 'BB Up' }); // Teal, Dashed
        bbUpperSeriesRef.current = bbUpperSeries;

        const bbLowerSeries = chart.addLineSeries({ color: '#009688', lineWidth: 1, lineStyle: 2, title: 'BB Low' }); // Teal, Dashed
        bbLowerSeriesRef.current = bbLowerSeries;

        chartRef.current = chart;

        // Resize Observer
        const resizeObserver = new ResizeObserver((entries) => {
            if (entries.length === 0 || !entries[0].target) return;
            const newRect = entries[0].contentRect;
            chart.applyOptions({ width: newRect.width, height: newRect.height });
        });

        if (chartContainerRef.current) {
            resizeObserver.observe(chartContainerRef.current);
        }

        return () => {
            resizeObserver.disconnect();
            chart.remove();
        };
    }, []);

    // Update Data Effect
    useEffect(() => {
        if (!data || data.length === 0) return;

        // 1. Candlestick Data
        candleSeriesRef.current?.setData(data as any);

        // 2. Indicators Calculation
        const ma10 = calculateSMA(data as any, 10);
        const ma20 = calculateSMA(data as any, 20);
        const ma30 = calculateSMA(data as any, 30);
        const bb = calculateBollingerBands(data as any, 20, 2);

        // 3. Map to Series Data format
        const mapToSeries = (values: (number | null)[]) => {
            return values.map((v, i) => {
                if (v === null) return null;
                return { time: data[i].time, value: v };
            }).filter(item => item !== null) as { time: Time, value: number }[];
        };

        ma10SeriesRef.current?.setData(mapToSeries(ma10));
        ma20SeriesRef.current?.setData(mapToSeries(ma20));
        ma30SeriesRef.current?.setData(mapToSeries(ma30));

        bbUpperSeriesRef.current?.setData(mapToSeries(bb.upper));
        bbLowerSeriesRef.current?.setData(mapToSeries(bb.lower));

    }, [data]);

    // Update Markers
    useEffect(() => {
        if (candleSeriesRef.current && trades) {
            const markers = trades.map(t => ({
                time: t.time as any,
                position: t.position,
                color: t.color,
                shape: t.shape,
                text: t.text,
            }));
            candleSeriesRef.current.setMarkers(markers as any);
        }
    }, [trades]);

    // Update Grid Lines
    useEffect(() => {
        if (!candleSeriesRef.current || !gridLines) return;

        // Determine if we need to update lines
        // For simplicity, remove all old lines and add new ones
        // In lightweight-charts, lines are attached to series.wrapper? No, to the series.
        // We need to keep track of added lines to remove them.

        // Remove old lines
        gridPriceLinesRef.current.forEach(line => {
            candleSeriesRef.current?.removePriceLine(line);
        });
        gridPriceLinesRef.current = [];

        // Add new lines
        gridLines.forEach(order => {
            const line = candleSeriesRef.current?.createPriceLine({
                price: order.price,
                color: order.type === 'BUY' ? '#22c55e' : '#ef4444', // Green / Red
                lineWidth: 1,
                lineStyle: 2, // Dashed
                axisLabelVisible: true,
                title: `${order.type} ${order.amount.toFixed(4)}`, // Text on line
            });
            if (line) {
                gridPriceLinesRef.current.push(line);
            }
        });

    }, [gridLines]);

    return (
        <div className="w-full h-full relative" ref={chartContainerRef} />
    );
};
