import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type { AdminSession, AuthMode } from '../types/moderation';
import {
  evaluatePasswordStrength,
  validateSignInForm,
  validateSignUpForm,
} from '../utils/authRules';
import { ASSET_PATHS } from '../data/seedData';
import { BrandMark } from './BrandMark';

interface AuthPageProps {
  initialMode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  onAuthenticated: (token: string, user: AdminSession) => void;
  onBack: () => void;
}

const ROLES: AdminSession['role'][] = ['Lead Moderator', 'Cloud Architect', 'BTech Reviewer'];

export function AuthPage({
  initialMode,
  onModeChange,
  onAuthenticated,
  onBack,
}: AuthPageProps) {
  const mode = initialMode;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<AdminSession['role']>('BTech Reviewer');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const strength = evaluatePasswordStrength(password);

  function switchMode(next: AuthMode) {
    setError('');
    onModeChange(next);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    const validationError =
      mode === 'signup'
        ? validateSignUpForm({ name, email, password, confirmPassword })
        : validateSignInForm({ email, password });

    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const body =
        mode === 'signup'
          ? { name, email, password, confirmPassword, role }
          : { email, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = (await res.json()) as {
        token?: string;
        user?: { id: string; name: string; email: string; role: AdminSession['role'] };
        error?: string;
      };

      if (!res.ok || !data.token || !data.user) {
        throw new Error(data.error || 'Authentication failed.');
      }

      onAuthenticated(data.token, {
        signedIn: true,
        id: data.user.id,
        name: data.user.name,
        email: data.user.email,
        role: data.user.role,
        sessionType: 'server_auth',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#080B18] text-[#F8FAFC] flex flex-col lg:flex-row relative overflow-x-clip">
      {/* Subtle Ambient Glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <div className="absolute -top-40 left-1/4 w-[560px] h-[560px] rounded-full bg-[#3B82F6]/12 blur-[140px]" />
        <div className="absolute bottom-0 right-1/4 w-[480px] h-[480px] rounded-full bg-[#8B5CF6]/10 blur-[140px]" />
      </div>

      {/* Left Brand Panel */}
      <div className="relative z-10 hidden lg:flex lg:w-[46%] xl:w-[48%] flex-col justify-between p-12 border-r border-slate-800/70 bg-[#0B1120]/70">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#F8FAFC] cursor-pointer"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <BrandMark className="w-7 h-7" />
            <span>MODERAI</span>
          </button>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-[#F8FAFC] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Home</span>
          </button>
        </div>

        <div className="my-10 space-y-6 max-w-md">
          <div className="w-full max-w-[300px] aspect-square rounded-2xl overflow-hidden border border-slate-700/60 bg-[#080B18] shadow-[0_20px_60px_rgba(34,211,238,0.12)]">
            <img
              src={ASSET_PATHS.heroShield}
              alt="MODERAI security shield illustration"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-2.5">
            <h1 className="text-3xl font-bold tracking-tight text-[#F8FAFC] leading-tight">
              Protected Moderation Access
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Create your reviewer account to approve or flag images, manage SNS alert notifications, and record auditable decisions tied to your identity.
            </p>
          </div>
          <ul className="space-y-2 text-xs text-slate-400">
            <li className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#22C55E] shrink-0" aria-hidden="true" />
              <span>Passwords hashed server-side with unique random salt</span>
            </li>
            <li className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#22D3EE] shrink-0" aria-hidden="true" />
              <span>Signed session tokens kept strictly in memory</span>
            </li>
          </ul>
        </div>

        <div className="text-xs text-slate-500">
          See the Risk &middot; Detect the Content &middot; Protect the Digital World
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="relative z-10 flex-1 flex flex-col justify-center items-center px-6 py-10 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile Header */}
          <div className="flex lg:hidden items-center justify-between mb-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-[#F8FAFC]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <BrandMark className="w-7 h-7" />
              <span>MODERAI</span>
            </button>
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="glass-panel rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6"
          >
            {/* Segmented Switch */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#080B18] border border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => switchMode('signin')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'signin' ? 'bg-[#3B82F6] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'signup' ? 'bg-[#3B82F6] text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sign Up
              </button>
            </div>

            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
                {mode === 'signup' ? 'Create Account' : 'Welcome Back'}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {mode === 'signup'
                  ? 'Set up a password-protected reviewer profile for MODERAI.'
                  : 'Sign in with your email and password to manage the review queue.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {mode === 'signup' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Arjun Nair"
                    className="w-full rounded-lg bg-[#080B18] border border-slate-700/80 px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg bg-[#080B18] border border-slate-700/80 px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6]"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 8 characters with a number' : 'Enter your password'}
                    className="w-full rounded-lg bg-[#080B18] border border-slate-700/80 pl-3.5 pr-10 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {mode === 'signup' && password.length > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className="h-1 flex-1 rounded-full bg-slate-800 overflow-hidden"
                        >
                          <div
                            className="h-full transition-all duration-200"
                            style={{
                              width: strength.score >= step ? '100%' : '0%',
                              backgroundColor: strength.color,
                            }}
                          />
                        </div>
                      ))}
                      <span
                        className="text-[11px] font-medium ml-1 shrink-0"
                        style={{ color: strength.color }}
                      >
                        {strength.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400">
                      <span className={strength.checks.minLength ? 'text-[#22C55E]' : ''}>
                        {strength.checks.minLength ? '✓ ' : '· '}8+ chars
                      </span>
                      <span className={strength.checks.hasNumber ? 'text-[#22C55E]' : ''}>
                        {strength.checks.hasNumber ? '✓ ' : '· '}Number
                      </span>
                      <span className={strength.checks.hasUpper ? 'text-[#22C55E]' : ''}>
                        {strength.checks.hasUpper ? '✓ ' : '· '}Uppercase
                      </span>
                      <span className={strength.checks.hasSymbol ? 'text-[#22C55E]' : ''}>
                        {strength.checks.hasSymbol ? '✓ ' : '· '}Symbol
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {mode === 'signup' && (
                <>
                  <div>
                    <label htmlFor="auth-confirm" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <input
                        id="auth-confirm"
                        type={showConfirm ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="w-full rounded-lg bg-[#080B18] border border-slate-700/80 pl-3.5 pr-10 py-2.5 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((v) => !v)}
                        aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {confirmPassword.length > 0 && confirmPassword === password && (
                      <p className="inline-flex items-center gap-1 text-[11px] text-[#22C55E] mt-1">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        Passwords match
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="auth-role" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Workspace Role
                    </label>
                    <select
                      id="auth-role"
                      value={role}
                      onChange={(e) => setRole(e.target.value as AdminSession['role'])}
                      className="w-full rounded-lg bg-[#080B18] border border-slate-700/80 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#3B82F6] focus:ring-1 focus:ring-[#3B82F6]"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#FCA5A5]"
                >
                  <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{mode === 'signup' ? 'Create Account' : 'Sign In'}</span>
              </button>
            </form>

            <p className="text-center text-xs text-slate-400">
              {mode === 'signup' ? 'Already have an account? ' : "Don't have an account yet? "}
              <button
                type="button"
                onClick={() => switchMode(mode === 'signup' ? 'signin' : 'signup')}
                className="text-[#22D3EE] hover:underline font-medium cursor-pointer"
              >
                {mode === 'signup' ? 'Sign In' : 'Sign Up'}
              </button>
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
