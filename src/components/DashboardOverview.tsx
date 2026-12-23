import { motion } from 'framer-motion';
import { ArrowRight, FileImage, UploadCloud } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardTab, ModerationRecord } from '../types/moderation';
import { computeDashboardMetrics } from '../utils/moderationRules';
import { ClassificationLabel, ReviewStatusLabel, dataSourceText } from './StatusText';

interface DashboardOverviewProps {
  records: ModerationRecord[];
  onNavigate: (tab: DashboardTab) => void;
  onSelectRecord: (record: ModerationRecord) => void;
}

export function DashboardOverview({
  records,
  onNavigate,
  onSelectRecord,
}: DashboardOverviewProps) {
  const metrics = computeDashboardMetrics(records);

  const kpis = [
    {
      label: 'Total Analyzed',
      value: metrics.total.toLocaleString(),
      sub: `Avg. ${metrics.avgProcessingMs} ms pipeline time`,
      color: '#3B82F6',
    },
    {
      label: 'Safe Content',
      value: metrics.safe.toLocaleString(),
      sub: `${metrics.safeRatePct}% clearance rate`,
      color: '#22C55E',
    },
    {
      label: 'Manual Review',
      value: metrics.manualReview.toLocaleString(),
      sub: `${metrics.pendingReview} awaiting admin action`,
      color: '#F59E0B',
    },
    {
      label: 'Inappropriate',
      value: metrics.inappropriate.toLocaleString(),
      sub: `Avg. confidence ${metrics.avgConfidence}%`,
      color: '#EF4444',
    },
  ];

  const recent = records.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#F8FAFC]">
            Moderation Overview
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Analytics aggregated from the local DynamoDB-schema store (seed dataset + your scans).
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('scanner')}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <UploadCloud className="w-4 h-4" aria-hidden="true" />
          <span>Upload &amp; Scan</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi, idx) => (
          <motion.div
            key={kpi.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
            className="glass-panel rounded-2xl p-5 flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">{kpi.label}</span>
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: kpi.color }}
                aria-hidden="true"
              />
            </div>
            <div className="font-mono text-3xl font-semibold text-[#F8FAFC] tabular-nums tracking-tight">
              {kpi.value}
            </div>
            <div className="text-xs text-slate-400 tabular-nums">{kpi.sub}</div>
          </motion.div>
        ))}
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Moderation Volume Trend</h2>
              <p className="text-xs text-slate-400 mt-0.5">Daily outcome distribution across recent scans</p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#22C55E]" aria-hidden="true" /> Safe
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#F59E0B]" aria-hidden="true" /> Review
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#EF4444]" aria-hidden="true" /> Flagged
              </span>
            </div>
          </div>

          <div className="h-[260px] w-full">
            {metrics.trendByDay.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Scan an image to populate trend data.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={metrics.trendByDay} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="safeArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22C55E" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#22C55E" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="reviewArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#F59E0B" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="flagArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#EF4444" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#EF4444" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
                  <XAxis dataKey="day" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} allowDecimals={false} domain={[0, (dataMax: number) => Math.max(2, dataMax + 1)]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1120',
                      borderColor: 'rgba(148,163,184,0.2)',
                      borderRadius: 10,
                      fontSize: 12,
                      color: '#F8FAFC',
                    }}
                  />
                  <Area type="monotone" dataKey="safe" name="Safe" stroke="#22C55E" strokeWidth={2} fill="url(#safeArea)" />
                  <Area type="monotone" dataKey="review" name="Manual Review" stroke="#F59E0B" strokeWidth={2} fill="url(#reviewArea)" />
                  <Area type="monotone" dataKey="flagged" name="Inappropriate" stroke="#EF4444" strokeWidth={2} fill="url(#flagArea)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Classification Donut */}
        <div className="lg:col-span-4 glass-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">Classification Split</h2>
            <p className="text-xs text-slate-400 mt-0.5">Share of records by verdict tier</p>
          </div>
          <div className="relative h-[200px] w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={metrics.classificationBreakdown}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={58}
                  outerRadius={82}
                  paddingAngle={3}
                  stroke="none"
                >
                  {metrics.classificationBreakdown.map((item) => (
                    <Cell key={item.key} fill={item.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B1120',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                    color: '#F8FAFC',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
                {metrics.total}
              </span>
              <span className="text-[11px] text-slate-400">Images</span>
            </div>
          </div>
          <div className="space-y-2 text-xs">
            {metrics.classificationBreakdown.map((item) => (
              <div key={item.key} className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: item.color }} aria-hidden="true" />
                  {item.name}
                </span>
                <span className="font-mono text-[#F8FAFC] tabular-nums">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Label Frequency + Recent Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 glass-panel rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">Top Flagged Labels</h2>
            <p className="text-xs text-slate-400 mt-0.5">Most frequent non-safe taxonomy triggers</p>
          </div>
          <div className="h-[240px] w-full">
            {metrics.labelFrequency.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No flagged labels recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.labelFrequency} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} stroke="#64748B" fontSize={11} />
                  <YAxis type="category" dataKey="name" width={148} stroke="#94A3B8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1120',
                      borderColor: 'rgba(148,163,184,0.2)',
                      borderRadius: 10,
                      fontSize: 12,
                      color: '#F8FAFC',
                    }}
                  />
                  <Bar dataKey="count" name="Occurrences" fill="#8B5CF6" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="xl:col-span-7 glass-panel rounded-2xl p-5 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Recent Moderated Images</h2>
              <p className="text-xs text-slate-400 mt-0.5">Click any row to inspect labels or perform admin review</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('queue')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#22D3EE] hover:text-[#67E8F9] cursor-pointer whitespace-nowrap"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400">
                  <th className="py-2.5 pr-2">File</th>
                  <th className="py-2.5 px-2">Verdict</th>
                  <th className="py-2.5 px-2 text-right">Conf.</th>
                  <th className="py-2.5 px-2">Status</th>
                  <th className="py-2.5 pl-2 text-right">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {recent.map((item) => (
                  <tr
                    key={item.imageId}
                    onClick={() => onSelectRecord(item)}
                    className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                  >
                    <td className="py-2.5 pr-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.fileName}
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-lg object-cover bg-[#080B18] border border-slate-800 shrink-0"
                          />
                        ) : (
                          <div
                            className="w-8 h-8 rounded-lg bg-[#080B18] border border-slate-800 flex items-center justify-center shrink-0"
                            aria-label={item.fileName}
                          >
                            <FileImage className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-[#F8FAFC] truncate max-w-[140px]">{item.fileName}</div>
                          <div className="font-mono text-[10px] text-slate-500">{item.imageId}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2">
                      <ClassificationLabel classification={item.classification} />
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-[#F8FAFC] tabular-nums">
                      {item.maxConfidence.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2">
                      <ReviewStatusLabel status={item.reviewStatus} />
                    </td>
                    <td className="py-2.5 pl-2 text-right text-slate-400 whitespace-nowrap">
                      {dataSourceText(item.dataSource).replace(' Dataset', '').replace(' Pipeline', '')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
