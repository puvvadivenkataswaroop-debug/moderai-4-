import { useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, BellRing, CheckCheck, Code2, ShieldAlert } from 'lucide-react';
import type { NotificationItem } from '../types/moderation';

interface AlertsViewProps {
  notifications: NotificationItem[];
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onInspectImage: (imageId: string) => void;
}

export function AlertsView({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onInspectImage,
}: AlertsViewProps) {
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'CRITICAL' | 'WARNING'>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const visible = notifications.filter((n) => {
    if (filter === 'UNREAD') return !n.read;
    if (filter === 'CRITICAL') return n.severity === 'CRITICAL';
    if (filter === 'WARNING') return n.severity === 'WARNING';
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#F8FAFC]">
            Alerts &amp; SNS Feed
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Simulated Amazon SNS notifications generated when images exceed manual-review or inappropriate thresholds.
          </p>
        </div>
        <button
          type="button"
          onClick={onMarkAllRead}
          disabled={unreadCount === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-200 border border-slate-700 hover:border-slate-500 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <CheckCheck className="w-4 h-4 text-[#22D3EE]" aria-hidden="true" />
          <span>Mark All Read ({unreadCount})</span>
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Filter alert notifications"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#10172A] border border-slate-800"
      >
        {(
          [
            { id: 'ALL', label: 'All Alerts' },
            { id: 'UNREAD', label: `Unread (${unreadCount})` },
            { id: 'CRITICAL', label: 'Critical' },
            { id: 'WARNING', label: 'Review Warnings' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              filter === tab.id ? 'bg-[#3B82F6] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="glass-panel rounded-2xl p-12 text-center space-y-2">
          <BellRing className="w-6 h-6 text-slate-500 mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-[#F8FAFC]">No alerts in this view</p>
          <p className="text-xs text-slate-400">
            Flagged uploads and manual review triggers will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((item, idx) => {
            const isCritical = item.severity === 'CRITICAL';
            const expanded = expandedId === item.id;
            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: idx * 0.03 }}
                className={`glass-panel rounded-2xl p-5 space-y-3 transition-colors ${
                  !item.read ? 'border-[#3B82F6]/45' : ''
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`mt-0.5 p-2 rounded-lg border shrink-0 ${
                        isCritical
                          ? 'border-[#EF4444]/35 bg-[#EF4444]/10 text-[#EF4444]'
                          : 'border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#F59E0B]'
                      }`}
                    >
                      {isCritical ? (
                        <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-semibold ${isCritical ? 'text-[#EF4444]' : 'text-[#F59E0B]'}`}>
                          {item.severity}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">&middot;</span>
                        <span className="text-slate-400">{item.channel.replace('_', ' ')}</span>
                        <span className="text-slate-600" aria-hidden="true">&middot;</span>
                        <span className="text-slate-400">Simulated SNS</span>
                        {!item.read && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">&middot;</span>
                            <span className="text-[#22D3EE] font-medium">Unread</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm text-[#F8FAFC] leading-relaxed">{item.message}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {new Date(item.timestamp).toLocaleString()} &middot; {item.imageId}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 sm:pt-1">
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : item.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-300 border border-slate-700 hover:border-slate-500 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{expanded ? 'Hide Payload' : 'SNS JSON'}</span>
                    </button>
                    {!item.read && (
                      <button
                        type="button"
                        onClick={() => onMarkRead(item.id)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-200 border border-slate-700 hover:border-slate-500 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Mark Read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onInspectImage(item.imageId)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Inspect
                    </button>
                  </div>
                </div>

                {expanded && (
                  <pre className="p-3.5 rounded-xl bg-[#040711] border border-slate-800 font-mono text-[11px] text-slate-300 overflow-x-auto">
                    {JSON.stringify(
                      {
                        Type: 'Notification',
                        TopicArn: item.topicArn,
                        Simulated: true,
                        Subject: `[MODERAI] ${item.classification} Image Detected`,
                        Message: {
                          imageId: item.imageId,
                          fileName: item.fileName,
                          classification: item.classification,
                          confidence: item.maxConfidence,
                          severity: item.severity,
                        },
                        Timestamp: item.timestamp,
                      },
                      null,
                      2
                    )}
                  </pre>
                )}
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
