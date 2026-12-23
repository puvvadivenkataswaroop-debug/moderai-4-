import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type {
  AdminSession,
  AppView,
  AuthMode,
  AwsBlueprint,
  Classification,
  DashboardTab,
  HealthStatus,
  ModerationRecord,
  NotificationItem,
  ReviewStatus,
} from './types/moderation';
import { LandingPage } from './components/LandingPage';
import { DashboardShell } from './components/DashboardShell';
import { DashboardOverview } from './components/DashboardOverview';
import { UploadScannerView, type ScanCompleteMeta } from './components/UploadScannerView';
import { ModerationQueueView } from './components/ModerationQueueView';
import { AlertsView } from './components/AlertsView';
import { AwsArchitectureView } from './components/AwsArchitectureView';
import { AuthPage } from './components/AuthPage';
import { LaunchScreen3D } from './components/LaunchScreen3D';

const EMPTY_SESSION: AdminSession = {
  signedIn: false,
  name: '',
  email: '',
  role: 'BTech Reviewer',
  sessionType: 'server_auth',
};

export default function App() {
  const [showLaunch, setShowLaunch] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (
      params.get('autostart') === '1' ||
      params.get('auth') === 'signup' ||
      params.get('auth') === 'signin' ||
      params.get('skipLaunch') === '1'
    ) {
      return false;
    }
    return true;
  });
  const [view, setView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('auth') === 'signup' || params.get('auth') === 'signin') return 'auth';
    return params.get('autostart') === '1' ? 'dashboard' : 'landing';
  });
  const [authMode, setAuthMode] = useState<AuthMode>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('auth') === 'signup' ? 'signup' : 'signin';
  });
  const [returnTarget, setReturnTarget] = useState<{ view: AppView; tab: DashboardTab }>({
    view: 'dashboard',
    tab: 'overview',
  });
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('overview');
  const [records, setRecords] = useState<ModerationRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [blueprints, setBlueprints] = useState<AwsBlueprint[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<ModerationRecord | null>(null);
  // Server-issued Bearer token held strictly in memory (never in localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [session, setSession] = useState<AdminSession>(EMPTY_SESSION);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3800);
  }, []);

  const authHeaders = useCallback((): Record<string, string> => {
    if (!authToken) return {};
    return { Authorization: `Bearer ${authToken}` };
  }, [authToken]);

  const fetchAllData = useCallback(async () => {
    try {
      const [hRes, rRes, nRes, bRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/records'),
        fetch('/api/notifications'),
        fetch('/api/blueprints'),
      ]);

      if (!hRes.ok || !rRes.ok || !nRes.ok || !bRes.ok) {
        throw new Error('Failed to load moderation data from backend.');
      }

      const [hData, rData, nData, bData] = await Promise.all([
        hRes.json() as Promise<HealthStatus>,
        rRes.json() as Promise<{ records: ModerationRecord[] }>,
        nRes.json() as Promise<{ notifications: NotificationItem[] }>,
        bRes.json() as Promise<{ blueprints: AwsBlueprint[] }>,
      ]);

      setHealth(hData);
      setRecords(rData.records);
      setNotifications(nData.notifications);
      setBlueprints(bData.blueprints);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach MODERAI API.';
      showToast('error', message);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  function openAuth(mode: AuthMode = 'signin') {
    if (view !== 'auth') {
      setReturnTarget({ view, tab: dashboardTab });
    }
    setAuthMode(mode);
    setView('auth');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleOpenDashboard(tab: DashboardTab = 'overview') {
    setDashboardTab(tab);
    setView('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleAuthenticated(token: string, user: AdminSession) {
    setAuthToken(token);
    setSession(user);
    setDashboardTab(returnTarget.tab);
    setView('dashboard');
    showToast('success', `Welcome, ${user.name}. Your session is active.`);
  }

  async function handleSignOut() {
    if (authToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: authHeaders(),
        });
      } catch {
        // clear client state regardless
      }
    }
    setAuthToken(null);
    setSession(EMPTY_SESSION);
    showToast('success', 'You have been signed out.');
  }

  function handleScanComplete(
    record: ModerationRecord,
    _note: string,
    meta?: ScanCompleteMeta
  ) {
    setRecords((prev) => [record, ...prev.filter((r) => r.imageId !== record.imageId)].slice(0, 40));
    if (meta?.notification) {
      const created = meta.notification;
      setNotifications((prev) => [created, ...prev.filter((n) => n.id !== created.id)].slice(0, 50));
    }
    if (typeof meta?.recordsCount === 'number' || typeof meta?.unreadNotifications === 'number') {
      setHealth((prev) =>
        prev
          ? {
              ...prev,
              recordsCount: meta.recordsCount ?? prev.recordsCount,
              unreadNotifications: meta.unreadNotifications ?? prev.unreadNotifications,
            }
          : prev
      );
    }
    showToast(
      'success',
      `Scan complete: ${record.classification.replace('_', ' ')} (${record.maxConfidence}%).`
    );
  }

  async function handleUpdateRecord(
    imageId: string,
    patch: { reviewStatus: ReviewStatus; classification: Classification; reviewNote: string }
  ) {
    try {
      const res = await fetch(`/api/records/${encodeURIComponent(imageId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { record?: ModerationRecord; error?: string };
      if (res.status === 401) {
        openAuth('signin');
        showToast('error', data.error || 'Please sign in to update moderation verdicts.');
        return;
      }
      if (!res.ok || !data.record) {
        throw new Error(data.error || 'Could not save review verdict.');
      }
      const updated = data.record;
      setRecords((prev) => prev.map((r) => (r.imageId === imageId ? updated : r)));
      setSelectedRecord(updated);
      showToast('success', `Updated verdict to ${updated.classification.replace('_', ' ')}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update record.');
    }
  }

  async function handleDeleteRecord(imageId: string) {
    try {
      const res = await fetch(`/api/records/${encodeURIComponent(imageId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const data = (await res.json()) as { error?: string };
      if (res.status === 401) {
        openAuth('signin');
        showToast('error', data.error || 'Please sign in to delete moderation records.');
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Failed to delete moderation record.');
      setRecords((prev) => prev.filter((r) => r.imageId !== imageId));
      setNotifications((prev) => prev.filter((n) => n.imageId !== imageId));
      showToast('success', 'Record removed from queue.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not delete record.');
    }
  }

  async function handleMarkRead(id: string) {
    try {
      const res = await fetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
        headers: authHeaders(),
      });
      if (res.status === 401) {
        openAuth('signin');
        showToast('error', 'Please sign in to update alerts.');
        return;
      }
      if (!res.ok) return;
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch {
      showToast('error', 'Could not mark notification as read.');
    }
  }

  async function handleMarkAllRead() {
    try {
      const res = await fetch('/api/notifications/mark-all-read', {
        method: 'POST',
        headers: authHeaders(),
      });
      if (res.status === 401) {
        openAuth('signin');
        showToast('error', 'Please sign in to mark alerts as read.');
        return;
      }
      if (!res.ok) return;
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      showToast('success', 'All alerts marked read.');
    } catch {
      showToast('error', 'Could not update alerts.');
    }
  }

  function handleInspectById(imageId: string) {
    const found = records.find((r) => r.imageId === imageId);
    if (!found) {
      showToast('error', 'Referenced image is no longer in the queue.');
      return;
    }
    setSelectedRecord(found);
    setDashboardTab('queue');
    setView('dashboard');
  }

  const unreadAlerts = notifications.filter((n) => !n.read).length;
  const pendingQueue = records.filter((r) => r.reviewStatus === 'PENDING_REVIEW').length;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {showLaunch && (
          <LaunchScreen3D
            key="launch-screen-3d"
            onLaunch={() => setShowLaunch(false)}
          />
        )}
      </AnimatePresence>

      {view === 'auth' ? (
        <AuthPage
          initialMode={authMode}
          onModeChange={setAuthMode}
          onAuthenticated={handleAuthenticated}
          onBack={() => setView(returnTarget.view === 'dashboard' ? 'dashboard' : 'landing')}
        />
      ) : view === 'landing' ? (
        <LandingPage
          onOpenDashboard={handleOpenDashboard}
          onOpenSignIn={() => openAuth(session.signedIn ? 'signin' : 'signin')}
          onOpenSignUp={() => openAuth('signup')}
          session={session}
        />
      ) : (
        <DashboardShell
          activeTab={dashboardTab}
          onChangeTab={setDashboardTab}
          onBackHome={() => setView('landing')}
          onOpenSignIn={() => openAuth('signin')}
          onSignOut={handleSignOut}
          unreadAlerts={unreadAlerts}
          pendingQueue={pendingQueue}
          health={health}
          session={session}
        >
          {loading ? (
            <div className="space-y-4">
              <div className="h-9 w-64 rounded-lg bg-slate-800/60 animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-32 rounded-2xl bg-slate-800/40 animate-pulse" />
                ))}
              </div>
              <div className="h-80 rounded-2xl bg-slate-800/40 animate-pulse" />
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={dashboardTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                {dashboardTab === 'overview' && (
                  <DashboardOverview
                    records={records}
                    onNavigate={setDashboardTab}
                    onSelectRecord={(rec) => {
                      setSelectedRecord(rec);
                      setDashboardTab('queue');
                    }}
                  />
                )}
                {dashboardTab === 'scanner' && (
                  <UploadScannerView
                    health={health}
                    onScanComplete={handleScanComplete}
                    onOpenInQueue={(rec) => {
                      setSelectedRecord(rec);
                      setDashboardTab('queue');
                    }}
                  />
                )}
                {dashboardTab === 'queue' && (
                  <ModerationQueueView
                    records={records}
                    session={session}
                    selectedRecord={selectedRecord}
                    onSelectRecord={setSelectedRecord}
                    onUpdateRecord={handleUpdateRecord}
                    onDeleteRecord={handleDeleteRecord}
                    onRequestSignIn={() => openAuth('signup')}
                  />
                )}
                {dashboardTab === 'alerts' && (
                  <AlertsView
                    notifications={notifications}
                    onMarkRead={handleMarkRead}
                    onMarkAllRead={handleMarkAllRead}
                    onInspectImage={handleInspectById}
                  />
                )}
                {dashboardTab === 'architecture' && (
                  <AwsArchitectureView blueprints={blueprints} health={health} />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </DashboardShell>
      )}

      {/* Toast Feedback */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            role="status"
            aria-live="polite"
            className={`fixed bottom-5 right-5 z-[60] max-w-sm px-4 py-3 rounded-xl glass-panel shadow-2xl flex items-center gap-2.5 text-xs font-medium border ${
              toast.kind === 'error'
                ? 'border-[#EF4444]/40 text-[#FCA5A5]'
                : 'border-[#22C55E]/40 text-[#F8FAFC]'
            }`}
          >
            {toast.kind === 'error' ? (
              <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" aria-hidden="true" />
            )}
            <span>{toast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
