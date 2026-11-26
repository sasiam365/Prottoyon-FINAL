import React, { useMemo, useState } from 'react';
import { BarChart3, PieChart, TrendingUp, Layers } from 'lucide-react';
import {
  AdministrativeUnit,
  Application,
  HoldingTaxRecord,
  TradeLicenseRecord,
} from '../../types';

interface PaymentAnalyticsChartsProps {
  applications: Application[];
  allApplications: Application[];
  holdingTaxes?: HoldingTaxRecord[];
  tradeLicenses?: TradeLicenseRecord[];
  institutions?: AdministrativeUnit[];
  isCrossUnit?: boolean;
}

const METHOD_META: Record<string, { label: string; color: string; bg: string }> = {
  bkash: { label: 'বিকাশ (bKash)', color: '#E2136E', bg: 'bg-pink-600' },
  eps: { label: 'ইপিএস (EPS)', color: '#1D4ED8', bg: 'bg-blue-700' },
  cash: { label: 'নগদ (Cash)', color: '#16A34A', bg: 'bg-green-600' },
};

function toDateKey(iso?: string): string {
  if (!iso) return 'অজানা';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toMonthKey(iso?: string): string {
  if (!iso) return 'অজানা';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 7);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatShortDateBn(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length === 3) {
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('bn-BD', { day: '2-digit', month: 'short' });
    }
  }
  if (parts.length === 2) {
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('bn-BD', { month: 'short', year: '2-digit' });
    }
  }
  return ymd;
}

export const PaymentAnalyticsCharts: React.FC<PaymentAnalyticsChartsProps> = ({
  applications,
  allApplications,
  holdingTaxes = [],
  tradeLicenses = [],
  institutions = [],
  isCrossUnit = false,
}) => {
  const [trendMode, setTrendMode] = useState<'daily' | 'monthly'>('daily');
  const [breakdownMode, setBreakdownMode] = useState<'service' | 'source' | 'institution'>('service');
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);

  const paidApps = useMemo(
    () => applications.filter((a) => a.payment_status === 'paid'),
    [applications]
  );

  // 1. Time-series revenue buckets (Daily or Monthly)
  const trendData = useMemo(() => {
    const map = new Map<string, { key: string; label: string; amount: number; count: number }>();
    for (const app of paidApps) {
      const iso = app.paid_at || app.created_at;
      const key = trendMode === 'daily' ? toDateKey(iso) : toMonthKey(iso);
      const prev = map.get(key) || {
        key,
        label: formatShortDateBn(key),
        amount: 0,
        count: 0,
      };
      prev.amount += Number(app.fee_amount) || 0;
      prev.count += 1;
      map.set(key, prev);
    }
    return Array.from(map.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-14);
  }, [paidApps, trendMode]);

  const maxTrendAmount = useMemo(
    () => Math.max(100, ...trendData.map((d) => d.amount)),
    [trendData]
  );

  // 2. Payment Method Donut Data
  const methodData = useMemo(() => {
    const totals = new Map<string, { key: string; amount: number; count: number }>();
    for (const key of Object.keys(METHOD_META)) {
      totals.set(key, { key, amount: 0, count: 0 });
    }
    for (const app of paidApps) {
      const m = (app.payment_method || 'bkash').toLowerCase();
      const bucket = totals.get(m) || { key: m, amount: 0, count: 0 };
      bucket.amount += Number(app.fee_amount) || 0;
      bucket.count += 1;
      totals.set(m, bucket);
    }
    const grandTotal = paidApps.reduce((s, a) => s + (Number(a.fee_amount) || 0), 0);
    return {
      grandTotal,
      slices: Array.from(totals.values())
        .filter((s) => s.amount > 0)
        .map((s) => ({
          ...s,
          meta: METHOD_META[s.key] || { label: s.key.toUpperCase(), color: '#08783F', bg: 'bg-emerald-700' },
          pct: grandTotal > 0 ? Math.round((s.amount / grandTotal) * 100) : 0,
        }))
        .sort((a, b) => b.amount - a.amount),
    };
  }, [paidApps]);

  // 3. Service / Overall Source / Institution Breakdown
  const breakdownItems = useMemo(() => {
    if (breakdownMode === 'source') {
      const serviceFeeTotal = allApplications
        .filter((a) => a.payment_status === 'paid')
        .reduce((s, a) => s + (Number(a.fee_amount) || 0), 0);
      const holdingCollected = holdingTaxes
        .filter((h) => h.status === 'paid')
        .reduce((s, h) => s + (Number(h.annual_tax) || 0), 0);
      const tradeLicenseRevenue = tradeLicenses
        .filter((t) => t.status === 'active')
        .reduce((s, t) => s + (Number(t.fee_amount) || 0), 0);

      return [
        {
          id: 'src_cert',
          label: 'অনলাইন সনদ ও সেবা ফি',
          count: allApplications.filter((a) => a.payment_status === 'paid').length,
          amount: serviceFeeTotal,
          color: '#08783F',
        },
        {
          id: 'src_holding',
          label: 'হোল্ডিং কর আদায়',
          count: holdingTaxes.filter((h) => h.status === 'paid').length,
          amount: holdingCollected,
          color: '#0284C7',
        },
        {
          id: 'src_trade',
          label: 'ট্রেড লাইসেন্স ফি',
          count: tradeLicenses.filter((t) => t.status === 'active').length,
          amount: tradeLicenseRevenue,
          color: '#D97706',
        },
      ].sort((a, b) => b.amount - a.amount);
    }

    if (breakdownMode === 'institution' && isCrossUnit) {
      const instMap = new Map<string, { id: string; label: string; count: number; amount: number }>();
      for (const app of paidApps) {
        const inst = institutions.find((i) => i.id === app.administrative_unit_id);
        const id = app.administrative_unit_id || 'unknown';
        const prev = instMap.get(id) || {
          id,
          label: inst?.name_bn || id,
          count: 0,
          amount: 0,
        };
        prev.count += 1;
        prev.amount += Number(app.fee_amount) || 0;
        instMap.set(id, prev);
      }
      return Array.from(instMap.values())
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 7)
        .map((item) => ({ ...item, color: '#0D9488' }));
    }

    // Default: Service-wise revenue breakdown
    const srvMap = new Map<string, { id: string; label: string; count: number; amount: number }>();
    for (const app of paidApps) {
      const id = app.service_id || app.service_name_bn;
      const prev = srvMap.get(id) || {
        id,
        label: app.service_name_bn,
        count: 0,
        amount: 0,
      };
      prev.count += 1;
      prev.amount += Number(app.fee_amount) || 0;
      srvMap.set(id, prev);
    }
    return Array.from(srvMap.values())
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6)
      .map((item) => ({ ...item, color: '#08783F' }));
  }, [breakdownMode, allApplications, holdingTaxes, tradeLicenses, paidApps, institutions, isCrossUnit]);

  const maxBreakdownAmount = useMemo(
    () => Math.max(1, ...breakdownItems.map((i) => i.amount)),
    [breakdownItems]
  );

  // SVG Donut Geometry
  const donutRadius = 56;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let cumulativeFraction = 0;

  return (
    <div className="space-y-4">
      {/* Row 1: Overall Trend Bar Chart (2 cols) + Payment Method Donut Chart (1 col) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Bar Chart Card */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#08783F]" />
                <span>সামগ্রিক রাজস্ব প্রবণতা চার্ট</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                নির্বাচিত তারিখের পরিশোধিত ফি আদায় ({paidApps.length}টি লেনদেন)
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setTrendMode('daily')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  trendMode === 'daily'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                তারিখভিত্তিক
              </button>
              <button
                type="button"
                onClick={() => setTrendMode('monthly')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  trendMode === 'monthly'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                মাসিক
              </button>
            </div>
          </div>

          {trendData.length === 0 ? (
            <div className="h-52 flex flex-col items-center justify-center text-xs text-slate-400">
              <TrendingUp className="w-7 h-7 mb-2 text-slate-300" />
              <span>নির্বাচিত সময়ে কোনো পরিশোধিত লেনদেন নেই</span>
            </div>
          ) : (
            <div className="pt-4 relative">
              {/* Active Tooltip Strip */}
              <div className="h-6 mb-1 flex items-center justify-between text-[11px] tabular-nums">
                {hoveredBarIdx !== null && trendData[hoveredBarIdx] ? (
                  <div className="flex items-center gap-2 text-slate-700 font-semibold">
                    <span>{trendData[hoveredBarIdx].label}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-bold text-emerald-800">
                      ৳{trendData[hoveredBarIdx].amount.toLocaleString('bn-BD')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500">{trendData[hoveredBarIdx].count}টি লেনদেন</span>
                  </div>
                ) : (
                  <span className="text-slate-400">বিস্তারিত দেখতে যেকোনো বার-এ মাউস রাখুন</span>
                )}
                <span className="font-mono text-slate-500">
                  সর্বোচ্চ: ৳{maxTrendAmount.toLocaleString('bn-BD')}
                </span>
              </div>

              {/* Clean Responsive SVG Column Chart */}
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox="0 0 560 200"
                  className="w-full h-52 min-w-[320px]"
                  role="img"
                  aria-label="Overall Revenue Bar Chart"
                >
                  {/* Horizontal Gridlines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                    const y = 165 - ratio * 140;
                    const tickVal = Math.round(maxTrendAmount * ratio);
                    return (
                      <g key={idx}>
                        <line
                          x1={46}
                          y1={y}
                          x2={550}
                          y2={y}
                          stroke="#E2E8F0"
                          strokeDasharray={ratio === 0 ? undefined : '3 3'}
                          strokeWidth={1}
                        />
                        <text
                          x={40}
                          y={y + 3}
                          textAnchor="end"
                          className="fill-slate-400 text-[9px] font-mono"
                        >
                          ৳{tickVal}
                        </text>
                      </g>
                    );
                  })}

                  {/* Bars */}
                  {trendData.map((d, idx) => {
                    const chartW = 496;
                    const slotW = chartW / trendData.length;
                    const barW = Math.min(36, Math.max(14, slotW * 0.56));
                    const x = 50 + idx * slotW + (slotW - barW) / 2;
                    const barH = Math.max(4, (d.amount / maxTrendAmount) * 140);
                    const y = 165 - barH;
                    const isHovered = hoveredBarIdx === idx;

                    return (
                      <g
                        key={d.key}
                        onMouseEnter={() => setHoveredBarIdx(idx)}
                        onMouseLeave={() => setHoveredBarIdx(null)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={barH}
                          rx={4}
                          fill={isHovered ? '#064E32' : '#08783F'}
                          opacity={hoveredBarIdx === null || isHovered ? 1 : 0.6}
                          className="transition-opacity duration-150"
                        />
                        {/* Value above bar */}
                        <text
                          x={x + barW / 2}
                          y={Math.max(14, y - 5)}
                          textAnchor="middle"
                          className={`text-[9px] font-mono ${
                            isHovered ? 'fill-slate-900 font-bold' : 'fill-slate-600'
                          }`}
                        >
                          ৳{d.amount}
                        </text>
                        {/* X-Axis label */}
                        <text
                          x={x + barW / 2}
                          y={184}
                          textAnchor="middle"
                          className="fill-slate-500 text-[9px]"
                        >
                          {d.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </div>

        {/* Donut Chart Card: Payment Method Breakdown */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
          <div className="pb-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <PieChart className="w-4 h-4 text-sky-600" />
              <span>পেমেন্ট মাধ্যমভিত্তিক চার্ট</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              বিকাশ (bKash), ইপিএস (EPS) ও সরাসরি নগদ (Cash) অনুযায়ী আদায়ের অনুপাত
            </p>
          </div>

          {methodData.slices.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">
              কোনো পরিশোধিত মাধ্যমের তথ্য নেই
            </div>
          ) : (
            <div className="pt-4 flex flex-col sm:flex-row items-center gap-5">
              <div className="relative w-36 h-36 shrink-0">
                <svg viewBox="0 0 144 144" className="w-full h-full -rotate-90">
                  <circle
                    cx="72"
                    cy="72"
                    r={donutRadius}
                    fill="none"
                    stroke="#F1F5F9"
                    strokeWidth="18"
                  />
                  {methodData.slices.map((slice) => {
                    const fraction = methodData.grandTotal > 0 ? slice.amount / methodData.grandTotal : 0;
                    const dashLength = fraction * donutCircumference;
                    const dashOffset = -cumulativeFraction * donutCircumference;
                    cumulativeFraction += fraction;
                    const isFocused = hoveredSlice === null || hoveredSlice === slice.key;
                    return (
                      <circle
                        key={slice.key}
                        cx="72"
                        cy="72"
                        r={donutRadius}
                        fill="none"
                        stroke={slice.meta.color}
                        strokeWidth={hoveredSlice === slice.key ? 21 : 18}
                        strokeDasharray={`${dashLength} ${donutCircumference}`}
                        strokeDashoffset={dashOffset}
                        opacity={isFocused ? 1 : 0.35}
                        onMouseEnter={() => setHoveredSlice(slice.key)}
                        onMouseLeave={() => setHoveredSlice(null)}
                        className="cursor-pointer transition-opacity duration-150"
                      />
                    );
                  })}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none tabular-nums">
                  <span className="text-[10px] text-slate-500 font-semibold">মোট আদায়</span>
                  <span className="text-sm font-black text-slate-900 font-mono">
                    ৳{methodData.grandTotal.toLocaleString('bn-BD')}
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2.5 text-xs tabular-nums">
                {methodData.slices.map((slice) => (
                  <div
                    key={slice.key}
                    onMouseEnter={() => setHoveredSlice(slice.key)}
                    onMouseLeave={() => setHoveredSlice(null)}
                    className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-b-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: slice.meta.color }}
                      />
                      <span className="font-semibold text-slate-800 truncate">{slice.meta.label}</span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono font-bold text-slate-900">
                        ৳{slice.amount.toLocaleString('bn-BD')}
                      </span>
                      <span className="text-[11px] text-slate-500 ml-1.5">
                        ({slice.pct}% · {slice.count}টি)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Overall Revenue Breakdown (By Service / Overall Revenue Sources / By Institution) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-teal-700" />
              <span>খাত ও সেবাভিত্তিক সামগ্রিক রাজস্ব বিশ্লেষণ</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              কোন খাত বা সেবা থেকে কত টাকা আদায় হয়েছে তার তুলনামূলক চিত্র
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setBreakdownMode('service')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                breakdownMode === 'service'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              সেবাভিত্তিক
            </button>
            <button
              type="button"
              onClick={() => setBreakdownMode('source')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                breakdownMode === 'source'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              সামগ্রিক খাত (ফি + কর + লাইসেন্স)
            </button>
            {isCrossUnit && (
              <button
                type="button"
                onClick={() => setBreakdownMode('institution')}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  breakdownMode === 'institution'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                প্রতিষ্ঠানভিত্তিক
              </button>
            )}
          </div>
        </div>

        {breakdownItems.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            কোনো রাজস্ব বিশ্লেষণের তথ্য পাওয়া যায়নি
          </div>
        ) : (
          <div className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3.5 text-xs tabular-nums">
            {breakdownItems.map((item) => {
              const pct = Math.max(4, Math.round((item.amount / maxBreakdownAmount) * 100));
              return (
                <div key={item.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 truncate">{item.label}</span>
                    <div className="shrink-0 text-right">
                      <span className="font-mono font-bold text-slate-900">
                        ৳{item.amount.toLocaleString('bn-BD')}
                      </span>
                      <span className="text-[11px] text-slate-500 ml-1.5">({item.count}টি)</span>
                    </div>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
