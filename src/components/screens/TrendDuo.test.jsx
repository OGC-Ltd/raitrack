import { describe, it, expect } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TrendDuo } from './TrendStat';

// Fuel's strip, 2026-12-01: requested and issued as paired bars in one cell
const SERIES = [
  { day: '2026-11-30', need: 12000, issued: 3400 },
  { day: '2026-12-01', need: 9000, issued: 8800 },
];
const PARTS = [
  { key: 'need', label: 'Requested', value: '21,000' },
  { key: 'issued', label: 'Issued', value: '12,200' },
];
const html = (props = {}) => renderToStaticMarkup(h(TrendDuo, {
  title: 'Fuel requested vs issued', series: SERIES, parts: PARTS, unit: 'L', sub: 'last 1d vs previous 1d', ...props,
}));

describe('the paired-bar stat cell', () => {
  it('names both series beside their totals, so colour is never the only key', () => {
    const out = html();
    expect(out).toContain('Fuel requested vs issued');
    expect(out).toContain('Requested');
    expect(out).toContain('21,000');
    expect(out).toContain('Issued');
    expect(out).toContain('12,200');
    expect(out).toContain('last 1d vs previous 1d');
  });

  it('draws two bars a day on one scale, the taller series setting it', () => {
    const out = html();
    const bars = out.match(/dr-duo__bar--/g) ?? [];
    expect(bars).toHaveLength(4);
    // 12,000 L is the highest figure of either series, so its bar is full height
    expect(out).toMatch(/dr-duo__bar--a[^>]*height="59"/);
    // and 3,400 L on the same scale is a touch over a quarter of it
    expect(out).toMatch(/dr-duo__bar--b[^>]*height="16\.7/);
  });

  it('gives each day one hit target that reads out both figures', () => {
    const out = html();
    expect(out).toContain('Dec 1: requested 9,000 L, issued 8,800 L');
  });

  it('says so rather than drawing an empty box when nothing was recorded', () => {
    const out = html({ series: [{ day: '2026-12-01', need: 0, issued: 0 }] });
    expect(out).toContain('Nothing recorded in this window');
  });
});
