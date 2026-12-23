import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  BellRing,
  Code2,
  LayoutDashboard,
  ListChecks,
  Menu,
  ScanLine,
  UploadCloud,
  X,
} from 'lucide-react';
import type { AdminSession, DashboardTab, HealthStatus } from '../types/moderation';
import { ASSET_PATHS } from '../data/seedData';
import { BrandMark } from './BrandMark';

interface DashboardShellProps {
  activeTab: DashboardTab;
  onChangeTab: (tab: DashboardTab) => void;
  onBackHome: () => void;
  onOpenSignIn: () => void;
  onSignOut: () => void;
  unreadAlerts: number;
  pendingQueue: number;
  health: HealthStatus | null;
  session: AdminSession;
  children: ReactNode;
}

const TAB_TITLES: Record<DashboardTab, string> = {
  overview: 'Overview',
  scanner: 'Upload & Scan',
  queue: 'Moderation Queue',
  alerts: 'Alerts & SNS',
  architecture: 'AWS Architecture',
};

export function DashboardShell({
  activeTab,
  onChangeTab,
  onBackHome,
  onOpenSignIn,
  onSignOut,
  unreadAlerts,
  pendingQueue,
  health,
  session,
  children,
}: DashboardShellProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const navItems: Array<{ id: DashboardTab; label: string; icon: typeof LayoutDashboard; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'scanner', label: 'Upload & Scan', icon: ScanLine },
    { id: 'queue', label: 'Moderation Queue', icon: ListChecks, count: pendingQueue },
    { id: 'alerts', label: 'Alerts & SNS', icon: BellRing, count: unreadAlerts },
    { id: 'architecture', label: 'AWS Architecture', icon: Code2 },
  ];

  function selectTab(tab: DashboardTab) {
    onChangeTab(tab);
    setMobileDrawerOpen(false);
  }

  const SidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80 shrink-0">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#F8FAFC] cursor-pointer whitespace-nowrap"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          <BrandMark className="w-7 h-7" />
          <span>MODERAI</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#3B82F6]/15 text-[#F8FAFC] border border-[#3B82F6]/35'
                  : 'text-slate-400 hover:text-[#F8FAFC] hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              <span className="inline-flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[#22D3EE]' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span className="font-mono text-[11px] text-[#22D3EE] tabular-nums shrink-0">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-slate-800/80">
          <button
            type="button"
            onClick={onBackHome}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-[#F8FAFC] hover:bg-white/[0.04] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Back to Home</span>
          </button>
        </div>
      </nav>

      {/* Honest Environment Card & Reviewer Profile */}
      <div className="p-3 border-t border-slate-800/80 space-y-3 shrink-0">
        <div className="px-3 py-2.5 rounded-lg bg-[#080B18] border border-slate-800/80 text-[11px] space-y-1">
          <div className="font-medium text-slate-300">Amazon S3 &amp; Pipeline</div>
          <div className="text-slate-400 leading-snug truncate">
            {health?.s3Configured && health.s3Bucket
              ? `S3 live · ${health.s3Bucket}`
              : health?.awsApiGatewayConfigured
                ? 'API Gateway live · Lambda & S3'
                : 'S3 ready · Demo store active'}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSignIn}
          className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-white/[0.04] transition-colors text-left cursor-pointer"
        >
          <img
            src={ASSET_PATHS.adminAvatar}
            alt="Reviewer profile avatar"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[#F8FAFC] truncate">
              {session.signedIn ? session.name : 'Sign In / Sign Up'}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {session.signedIn ? session.role : 'Create reviewer account'}
            </div>
          </div>
        </button>

        {session.signedIn && (
          <button
            type="button"
            onClick={onSignOut}
            className="w-full py-1.5 text-xs font-medium text-slate-400 hover:text-[#EF4444] rounded-md hover:bg-[#EF4444]/5 transition-colors cursor-pointer"
          >
            Sign Out
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#080B18] text-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-800/80 bg-[#0B1120] sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileDrawerOpen(false)}
              className="absolute inset-0 bg-[#04060E]/80 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-64 max-w-[82vw] h-full bg-[#0B1120] border-r border-slate-800"
            >
              {SidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-800/80 bg-[#080B18]/85 backdrop-blur-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open workspace navigation"
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/5"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline">Workspace</span>
              <span className="text-slate-600 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-[#F8FAFC] truncate">{TAB_TITLES[activeTab]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== 'scanner' && activeTab !== 'overview' && (
              <button
                type="button"
                onClick={() => onChangeTab('scanner')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Scan Image</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
