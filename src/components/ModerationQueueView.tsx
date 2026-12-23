import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileImage,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminSession,
  Classification,
  ModerationRecord,
  ReviewStatus,
} from '../types/moderation';
import {
  exportRecordsToCsv,
  filterAndSortRecords,
  formatBytes,
} from '../utils/moderationRules';
import { ClassificationLabel, ReviewStatusLabel, dataSourceText } from './StatusText';

interface ModerationQueueViewProps {
  records: ModerationRecord[];
  session: AdminSession;
  selectedRecord: ModerationRecord | null;
  onSelectRecord: (record: ModerationRecord | null) => void;
  onUpdateRecord: (
    imageId: string,
    patch: { reviewStatus: ReviewStatus; classification: Classification; reviewNote: string }
  ) => Promise<void>;
  onDeleteRecord: (imageId: string) => Promise<void>;
  onRequestSignIn: () => void;
}

type FilterOption = 'ALL' | 'PENDING_REVIEW' | Classification;

const FILTERS: Array<{ key: FilterOption; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'PENDING_REVIEW', label: 'Pending' },
  { key: 'SAFE', label: 'Safe' },
  { key: 'MANUAL_REVIEW', label: 'Manual Review' },
  { key: 'INAPPROPRIATE', label: 'Inappropriate' },
];

export function ModerationQueueView({
  records,
  session,
  selectedRecord,
  onSelectRecord,
  onUpdateRecord,
  onDeleteRecord,
  onRequestSignIn,
}: ModerationQueueViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterOption>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'risk_desc' | 'confidence_desc' | 'name_asc'>('newest');
  const [noteDraft, setNoteDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNoteDraft(selectedRecord?.reviewNote ?? '');
  }, [selectedRecord?.imageId, selectedRecord?.reviewNote]);

  const filtered = useMemo(
    () => filterAndSortRecords(records, { search, filter, sortBy }),
    [records, search, filter, sortBy]
  );

  function handleExportCsv() {
    const csv = exportRecordsToCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `moderai-records-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function submitDecision(classification: Classification, reviewStatus: ReviewStatus) {
    if (!selectedRecord) return;
    setSaving(true);
    try {
      await onUpdateRecord(selectedRecord.imageId, {
        classification,
        reviewStatus,
        reviewNote: noteDraft,
      });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!selectedRecord) return;
    setSaving(true);
    try {
      await onDeleteRecord(selectedRecord.imageId);
      onSelectRecord(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#F8FAFC]">
            Moderation Queue
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Review automated classifications, override flagged decisions, and maintain an auditable log.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-200 border border-slate-700 hover:border-slate-500 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 text-[#22D3EE]" aria-hidden="true" />
          <span>Export CSV ({filtered.length})</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="glass-panel rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div
          role="tablist"
          aria-label="Filter moderation records"
          className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#080B18] border border-slate-800"
        >
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'bg-[#3B82F6] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search filename, ID, or label..."
              aria-label="Search moderation records"
              className="w-full rounded-lg bg-[#080B18] border border-slate-800 pl-9 pr-3 py-2 text-xs text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          <select
            aria-label="Sort moderation records"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-lg bg-[#080B18] border border-slate-800 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-[#3B82F6]"
          >
            <option value="newest">Newest First</option>
            <option value="risk_desc">Highest Risk</option>
            <option value="confidence_desc">Highest Confidence</option>
            <option value="name_asc">Filename A–Z</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-[#F8FAFC]">No matching moderation records</p>
            <p className="text-xs text-slate-400">
              Try adjusting your search query or switching to the All filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400 bg-[#080B18]/45">
                  <th className="py-3 px-4">Image</th>
                  <th className="py-3 px-4">Classification</th>
                  <th className="py-3 px-4 text-right">Confidence</th>
                  <th className="py-3 px-4 text-right">Risk</th>
                  <th className="py-3 px-4">Top Label</th>
                  <th className="py-3 px-4">Review Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-xs">
                {filtered.map((record) => (
                  <tr
                    key={record.imageId}
                    className={`hover:bg-white/[0.03] transition-colors ${
                      selectedRecord?.imageId === record.imageId ? 'bg-[#3B82F6]/8' : ''
                    }`}
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3 min-w-0">
                        {record.imageUrl ? (
                          <img
                            src={record.imageUrl}
                            alt={record.fileName}
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover bg-[#080B18] border border-slate-800 shrink-0"
                          />
                        ) : (
                          <div
                            className="w-10 h-10 rounded-lg bg-[#080B18] border border-slate-800 flex items-center justify-center shrink-0"
                            aria-label={record.fileName}
                          >
                            <FileImage className="w-4 h-4 text-slate-500" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-[#F8FAFC] truncate max-w-[190px]">
                            {record.fileName}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {record.imageId} &middot; {dataSourceText(record.dataSource)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <ClassificationLabel classification={record.classification} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[#F8FAFC] tabular-nums">
                      {record.maxConfidence.toFixed(1)}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                      {record.riskScore.toFixed(0)}
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {record.labels[0]?.name ?? 'None'}
                    </td>
                    <td className="py-3 px-4">
                      <ReviewStatusLabel status={record.reviewStatus} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectRecord(record)}
                        className="px-3 py-1.5 text-xs font-medium text-[#22D3EE] hover:text-white border border-slate-700 hover:border-[#3B82F6] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inspection & Admin Review Modal */}
      <AnimatePresence>
        {selectedRecord && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-end"
            role="dialog"
            aria-modal="true"
            aria-labelledby="review-drawer-title"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => onSelectRecord(null)}
              className="absolute inset-0 bg-[#04060E]/75 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 h-full w-full max-w-lg bg-[#0B1120] border-l border-slate-800 flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <h2 id="review-drawer-title" className="text-base font-semibold text-[#F8FAFC] truncate">
                    {selectedRecord.fileName}
                  </h2>
                  <p className="font-mono text-[11px] text-slate-400">
                    {selectedRecord.imageId} &middot; {formatBytes(selectedRecord.fileSizeBytes)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectRecord(null)}
                  aria-label="Close inspection drawer"
                  className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                <div className="rounded-xl overflow-hidden bg-[#080B18] border border-slate-800 max-h-64 min-h-28 flex items-center justify-center">
                  {selectedRecord.imageUrl ? (
                    <img
                      src={selectedRecord.imageUrl}
                      alt={selectedRecord.fileName}
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full max-h-64 object-contain"
                    />
                  ) : (
                    <div className="py-8 flex flex-col items-center gap-2 text-xs text-slate-500">
                      <FileImage className="w-6 h-6 text-slate-600" aria-hidden="true" />
                      <span>Preview omitted for legacy oversized upload</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-slate-800/80 text-xs">
                  <ClassificationLabel classification={selectedRecord.classification} uppercase />
                  <ReviewStatusLabel status={selectedRecord.reviewStatus} />
                  <span className="font-mono text-slate-300 tabular-nums">
                    Conf: {selectedRecord.maxConfidence.toFixed(1)}%
                  </span>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">{selectedRecord.summary}</p>

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-200">Detected Labels</h3>
                  <div className="space-y-2">
                    {selectedRecord.labels.map((label, idx) => (
                      <div key={idx} className="p-3 rounded-lg bg-[#080B18] border border-slate-800/80 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#F8FAFC]">{label.name}</span>
                          <span className="font-mono text-slate-300 tabular-nums">
                            {label.confidence.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${label.confidence}%`,
                              backgroundColor:
                                label.severity === 'HIGH'
                                  ? '#EF4444'
                                  : label.severity === 'MEDIUM'
                                    ? '#F59E0B'
                                    : '#22C55E',
                            }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {label.parentName} &middot; {label.severity}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="text-xs text-slate-400 space-y-1 p-3 rounded-lg bg-[#080B18]/70 border border-slate-800/80">
                  <div>
                    <span className="text-slate-500">Source:</span> {dataSourceText(selectedRecord.dataSource)}
                  </div>
                  <div className="font-mono text-[11px] break-all">
                    <span className="text-slate-500">
                      {selectedRecord.s3UploadedReal
                        ? selectedRecord.classification !== 'SAFE' && selectedRecord.s3Bucket === 'aws-lambda-s3'
                          ? 'Amazon S3 (Lambda returned key):'
                          : 'Amazon S3 (Uploaded):'
                        : selectedRecord.classification !== 'SAFE'
                          ? 'Amazon S3 (Skipped — not SAFE):'
                          : 'S3 Key (schema):'}
                    </span>{' '}
                    {!selectedRecord.s3UploadedReal && selectedRecord.classification !== 'SAFE'
                      ? 'Not stored (SAFE-only policy)'
                      : selectedRecord.s3Bucket === 'aws-lambda-s3'
                        ? selectedRecord.s3Key
                        : `${selectedRecord.s3Bucket}/${selectedRecord.s3Key}`}
                  </div>
                  <div>
                    <span className="text-slate-500">SNS Alert:</span>{' '}
                    {selectedRecord.snsAlertSent ? 'Simulated alert dispatched' : 'Not triggered'}
                  </div>
                  {selectedRecord.reviewedBy && (
                    <div>
                      <span className="text-slate-500">Last reviewed by:</span> {selectedRecord.reviewedBy}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label htmlFor="admin-review-note" className="block text-xs font-semibold text-slate-200">
                    Administrator Review Note
                  </label>
                  <textarea
                    id="admin-review-note"
                    rows={3}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Add verification context or reason for overriding classification..."
                    className="w-full rounded-lg bg-[#080B18] border border-slate-700/80 px-3 py-2 text-xs text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                  />
                  {!session.signedIn && (
                    <button
                      type="button"
                      onClick={onRequestSignIn}
                      className="text-xs text-[#22D3EE] hover:underline cursor-pointer"
                    >
                      Sign in or create an account to save review verdicts and delete records.
                    </button>
                  )}
                </div>
              </div>

              <div className="p-5 border-t border-slate-800 bg-[#080B18]/70 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => submitDecision('SAFE', 'APPROVED_SAFE')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-[#22C55E] border border-[#22C55E]/40 hover:bg-[#22C55E]/10 rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Approve Safe</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => submitDecision('MANUAL_REVIEW', 'PENDING_REVIEW')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-[#F59E0B] border border-[#F59E0B]/40 hover:bg-[#F59E0B]/10 rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Escalate</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => submitDecision('INAPPROPRIATE', 'CONFIRMED_FLAGGED')}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-[#EF4444] border border-[#EF4444]/40 hover:bg-[#EF4444]/10 rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Confirm Flag</span>
                  </button>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={confirmDelete}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs text-slate-400 hover:text-[#EF4444] hover:bg-[#EF4444]/5 rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Delete Record from Queue</span>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
