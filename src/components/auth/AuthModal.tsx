import React, { useEffect, useState } from 'react';
import {
  Shield,
  Lock,
  KeyRound,
  CheckCircle2,
  X,
  UserPlus,
  LogIn,
  Eye,
  EyeOff,
  User,
  Phone,
  Mail,
  ArrowLeft,
  Briefcase,
} from 'lucide-react';
import { UserSession } from '../../types';
import { api } from '../../services/api';

export type AuthModalTab = 'citizen_login' | 'admin_login' | 'register';

interface AuthModalProps {
  isOpen: boolean;
  initialTab?: AuthModalTab;
  onClose: () => void;
  onAuthSuccess: (session: UserSession) => void;
  lang?: 'bn' | 'en';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialTab = 'citizen_login',
  onClose,
  onAuthSuccess,
  lang = 'bn',
}) => {
  const [mode, setMode] = useState<AuthModalTab | 'reset'>(initialTab);

  // Login state (ONLY ID & Password — no institution or role selection)
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [require2FA, setRequire2FA] = useState(false);
  const [twoFactorOtp, setTwoFactorOtp] = useState('');

  // Register state (Citizens only)
  const [regName, setRegName] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Password reset state
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<1 | 2>(1);
  const [resetMessage, setResetMessage] = useState('');
  const [returnLoginMode, setReturnLoginMode] = useState<'citizen_login' | 'admin_login'>('citizen_login');

  // Shared UI status
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setMode(initialTab);
      setError('');
      setResetMessage('');
      setRequire2FA(false);
      setTwoFactorOtp('');
      setResetStep(1);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const switchTab = (next: AuthModalTab) => {
    setMode(next);
    setError('');
    setRequire2FA(false);
    setTwoFactorOtp('');
  };

  const isLoginView = mode === 'citizen_login' || mode === 'admin_login';
  const isAdminPortal = mode === 'admin_login';

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!username.trim() || !password) {
      setError(
        lang === 'bn'
          ? 'অনুগ্রহ করে আপনার আইডি এবং পাসওয়ার্ড দিন।'
          : 'Please enter your ID and password.'
      );
      return;
    }

    setLoading(true);
    try {
      const result = await api.login({
        username: username.trim(),
        password,
        otp: isAdminPortal && require2FA ? twoFactorOtp.trim() : undefined,
        login_portal: isAdminPortal ? 'admin' : 'citizen',
      });
      onAuthSuccess(result.session);
      onClose();
    } catch (err: unknown) {
      const apiErr = err as Error & { status?: number; data?: { mfa_required?: boolean } };
      if (isAdminPortal && apiErr?.data?.mfa_required) {
        setRequire2FA(true);
        setTwoFactorOtp('');
        setError('');
      } else {
        setError(
          apiErr instanceof Error
            ? apiErr.message
            : lang === 'bn'
            ? 'লগইন ব্যর্থ হয়েছে।'
            : 'Login failed.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!regName.trim() || !regMobile.trim() || !regUsername.trim() || !regPassword) {
      setError(
        lang === 'bn'
          ? 'সকল আবশ্যক তথ্য (নাম, মোবাইল, ইউজার আইডি ও পাসওয়ার্ড) পূরণ করুন।'
          : 'Please fill in all required fields.'
      );
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setError(
        lang === 'bn'
          ? 'পাসওয়ার্ড এবং নিশ্চিত পাসওয়ার্ড মেলেনি।'
          : 'Passwords do not match.'
      );
      return;
    }

    setLoading(true);
    try {
      const result = await api.register({
        name_bn: regName.trim(),
        mobile: regMobile.trim(),
        username: regUsername.trim().toLowerCase(),
        email: regEmail.trim() || undefined,
        password: regPassword,
      });
      onAuthSuccess(result.session);
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'bn'
          ? 'রেজিস্ট্রেশন ব্যর্থ হয়েছে।'
          : 'Registration failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResetMessage('');
    setLoading(true);
    try {
      const res = await api.requestPasswordReset(resetIdentifier.trim());
      setResetMessage(res.message_bn);
      setResetStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'রিসেট অনুরোধ ব্যর্থ হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResetMessage('');
    setLoading(true);
    try {
      const res = await api.confirmPasswordReset(resetToken.trim(), resetNewPassword);
      setResetMessage(res.message_bn);
      setUsername(resetIdentifier.trim());
      setPassword(resetNewPassword);
      setTimeout(() => {
        setMode(returnLoginMode);
        setRequire2FA(false);
        setError('');
      }, 900);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  const headerGradient =
    mode === 'admin_login'
      ? 'from-slate-900 via-indigo-950 to-slate-900'
      : mode === 'register'
      ? 'from-amber-600 via-orange-600 to-amber-700'
      : 'from-[#064E32] via-[#08783F] to-emerald-800';

  return (
    <div
      className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'register' ? 'Register' : 'Login'}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden my-auto animate-fadeIn"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className={`relative bg-gradient-to-br ${headerGradient} text-white px-5 pt-5 pb-4 transition-colors`}>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3 pr-8">
            <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0 shadow-xs">
              {mode === 'admin_login' ? (
                <Shield className="w-5 h-5 text-amber-300" />
              ) : mode === 'register' ? (
                <UserPlus className="w-5 h-5 text-white" />
              ) : mode === 'reset' ? (
                <KeyRound className="w-5 h-5 text-amber-300" />
              ) : (
                <User className="w-5 h-5 text-emerald-200" />
              )}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight leading-snug">
                {mode === 'admin_login'
                  ? lang === 'bn'
                    ? 'প্রশাসনিক কর্মকর্তা লগইন'
                    : 'Administrative Officer Login'
                  : mode === 'register'
                  ? lang === 'bn'
                    ? 'নতুন নাগরিক রেজিস্ট্রেশন'
                    : 'Citizen Registration'
                  : mode === 'reset'
                  ? lang === 'bn'
                    ? 'পাসওয়ার্ড পুনরুদ্ধার'
                    : 'Reset Password'
                  : lang === 'bn'
                  ? 'নাগরিক লগইন পোর্টাল'
                  : 'Citizen Login Portal'}
              </h2>
              <p className="text-[11px] text-white/85 mt-0.5">
                {mode === 'admin_login'
                  ? lang === 'bn'
                    ? 'শুধুমাত্র প্রশাসনিক কর্মকর্তাদের জন্য (আইডি ও পাসওয়ার্ড)'
                    : 'Strictly for administrative officers (ID & password only)'
                  : mode === 'register'
                  ? lang === 'bn'
                    ? 'আপনার ব্যক্তিগত নাগরিক সেবা একাউন্ট তৈরি করুন'
                    : 'Create your personal citizen service account'
                  : mode === 'reset'
                  ? lang === 'bn'
                    ? 'নতুন নিরাপদ পাসওয়ার্ড সেট করুন'
                    : 'Set a new secure password'
                  : lang === 'bn'
                  ? 'শুধুমাত্র সাধারণ নাগরিকদের জন্য (ইউজার আইডি / মোবাইল ও পাসওয়ার্ড)'
                  : 'Strictly for citizens (User ID / mobile & password)'}
              </p>
            </div>
          </div>

          {/* Two Separate Login Sections + Register Tab */}
          {mode !== 'reset' && (
            <div className="mt-4 grid grid-cols-3 gap-1 bg-black/25 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => switchTab('citizen_login')}
                className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                  mode === 'citizen_login'
                    ? 'bg-white text-[#064E32] shadow-sm'
                    : 'text-white/85 hover:text-white hover:bg-white/10'
                }`}
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{lang === 'bn' ? 'নাগরিক লগইন' : 'Citizen'}</span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('admin_login')}
                className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                  mode === 'admin_login'
                    ? 'bg-white text-indigo-950 shadow-sm'
                    : 'text-white/85 hover:text-white hover:bg-white/10'
                }`}
              >
                <Briefcase className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{lang === 'bn' ? 'প্রশাসনিক লগইন' : 'Admin'}</span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('register')}
                className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-orange-700 shadow-sm'
                    : 'text-white/85 hover:text-white hover:bg-white/10'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{lang === 'bn' ? 'রেজিস্টার' : 'Register'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-6 text-xs">
          {/* CITIZEN LOGIN & ADMIN LOGIN (ID & Password ONLY — strictly separated) */}
          {isLoginView && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {/* Portal Badge Indicator */}
              <div
                className={`px-3 py-2 rounded-xl border text-[11px] font-semibold flex items-center gap-2 ${
                  isAdminPortal
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                {isAdminPortal ? (
                  <>
                    <Shield className="w-4 h-4 text-indigo-700 shrink-0" />
                    <span>
                      {lang === 'bn'
                        ? 'প্রশাসনিক লগইন: শুধুমাত্র অনুমোদিত সরকারি কর্মকর্তার আইডি ও পাসওয়ার্ড দিন।'
                        : 'Admin Portal: Only authorized officer accounts can sign in here.'}
                    </span>
                  </>
                ) : (
                  <>
                    <User className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      {lang === 'bn'
                        ? 'নাগরিক লগইন: শুধুমাত্র সাধারণ নাগরিকের ইউজার আইডি/মোবাইল ও পাসওয়ার্ড দিন।'
                        : 'Citizen Portal: Only citizen accounts can sign in here.'}
                    </span>
                  </>
                )}
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">
                  {isAdminPortal
                    ? lang === 'bn'
                      ? 'প্রশাসনিক আইডি / ইউজারনেম *'
                      : 'Officer ID / Username *'
                    : lang === 'bn'
                    ? 'নাগরিক আইডি / মোবাইল নম্বর *'
                    : 'Citizen ID / Mobile Number *'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    autoFocus
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (require2FA) setRequire2FA(false);
                    }}
                    placeholder={
                      isAdminPortal
                        ? lang === 'bn'
                          ? 'যেমন: goyeshpur.chairman বা superadmin'
                          : 'e.g. goyeshpur.chairman or superadmin'
                        : lang === 'bn'
                        ? 'যেমন: citizen অথবা 01712-345678'
                        : 'e.g. citizen or 01712-345678'
                    }
                    className={`w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-slate-900 font-mono text-xs focus:ring-2 focus:outline-hidden ${
                      isAdminPortal
                        ? 'focus:ring-indigo-600 focus:border-indigo-600'
                        : 'focus:ring-[#08783F] focus:border-[#08783F]'
                    }`}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-bold text-slate-700">
                    {lang === 'bn' ? 'পাসওয়ার্ড *' : 'Password *'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setReturnLoginMode(isAdminPortal ? 'admin_login' : 'citizen_login');
                      setResetIdentifier(username);
                      setResetStep(1);
                      setError('');
                      setResetMessage('');
                      setMode('reset');
                    }}
                    className={`hover:underline font-semibold flex items-center gap-1 cursor-pointer ${
                      isAdminPortal ? 'text-indigo-700' : 'text-[#08783F]'
                    }`}
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>{lang === 'bn' ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot password?'}</span>
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className={`w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 text-slate-900 font-mono text-xs focus:ring-2 focus:outline-hidden ${
                      isAdminPortal
                        ? 'focus:ring-indigo-600 focus:border-indigo-600'
                        : 'focus:ring-[#08783F] focus:border-[#08783F]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Dynamic 2FA OTP step (only for administrative officers when server requests 2FA) */}
              {isAdminPortal && require2FA && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl space-y-2 animate-fadeIn">
                  <span className="font-bold text-amber-900 block">
                    {lang === 'bn'
                      ? 'দ্বিমুখী নিরাপত্তা কোড (2FA OTP)'
                      : 'Two-Factor Verification (2FA OTP)'}
                  </span>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    {lang === 'bn'
                      ? 'প্রশাসনিক একাউন্ট যাচাইয়ের জন্য আপনার নিবন্ধিত মোবাইলে প্রেরিত ৬ ডিজিটের কোড প্রদান করুন।'
                      : 'Enter the 6-digit verification code sent to your registered mobile number.'}
                  </p>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={twoFactorOtp}
                    onChange={(e) => setTwoFactorOtp(e.target.value)}
                    placeholder="••••••"
                    className="w-full px-3 py-2 text-center tracking-widest text-base font-mono font-bold rounded-lg border border-amber-300 bg-white focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                  />
                </div>
              )}

              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 font-medium leading-relaxed">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className={`w-full disabled:opacity-60 text-white font-bold py-2.5 rounded-xl transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2 cursor-pointer ${
                  isAdminPortal
                    ? 'bg-gradient-to-r from-indigo-700 to-slate-900 hover:from-indigo-800 hover:to-slate-950'
                    : 'bg-gradient-to-r from-[#08783F] to-emerald-700 hover:from-[#064E32] hover:to-[#08783F]'
                }`}
              >
                <LogIn className="w-4 h-4" />
                <span>
                  {loading
                    ? lang === 'bn'
                      ? 'যাচাই হচ্ছে...'
                      : 'Signing in...'
                    : isAdminPortal && require2FA
                    ? lang === 'bn'
                      ? '2FA নিশ্চিত করে প্রবেশ করুন'
                      : 'Verify 2FA & Sign In'
                    : isAdminPortal
                    ? lang === 'bn'
                      ? 'প্রশাসনিক লগইন করুন'
                      : 'Sign In as Officer'
                    : lang === 'bn'
                    ? 'নাগরিক লগইন করুন'
                    : 'Sign In as Citizen'}
                </span>
              </button>

              {!isAdminPortal && (
                <div className="text-center text-[11px] text-slate-600">
                  {lang === 'bn' ? 'নতুন নাগরিক একাউন্ট নেই? ' : "Don't have a citizen account? "}
                  <button
                    type="button"
                    onClick={() => switchTab('register')}
                    className="text-orange-600 hover:underline font-bold cursor-pointer"
                  >
                    {lang === 'bn' ? 'এখনই রেজিস্টার করুন' : 'Register now'}
                  </button>
                </div>
              )}

            </form>
          )}

          {/* REGISTER TAB */}
          {mode === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {lang === 'bn' ? 'পূর্ণ নাম *' : 'Full Name *'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    autoFocus
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder={lang === 'bn' ? 'যেমন: মোঃ তানভীর ইসলাম' : 'e.g. Md. Tanvir Islam'}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:ring-2 focus:ring-orange-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={regMobile}
                      onChange={(e) => setRegMobile(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-slate-900 font-mono focus:ring-2 focus:ring-orange-500 focus:outline-hidden"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    {lang === 'bn' ? 'ইউজার আইডি *' : 'Username / ID *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="tanvir.pabna"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 font-mono focus:ring-2 focus:ring-orange-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {lang === 'bn' ? 'ইমেইল (ঐচ্ছিক)' : 'Email (Optional)'}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-slate-900 focus:ring-2 focus:ring-orange-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    {lang === 'bn' ? 'পাসওয়ার্ড *' : 'Password *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="কমপক্ষে ৮ অক্ষর"
                      className="w-full pl-3 pr-9 py-2 rounded-xl border border-slate-300 text-slate-900 font-mono focus:ring-2 focus:ring-orange-500 focus:outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword(!showRegPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showRegPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    {lang === 'bn' ? 'নিশ্চিত পাসওয়ার্ড *' : 'Confirm Password *'}
                  </label>
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    required
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="পুনরায় দিন"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-slate-900 font-mono focus:ring-2 focus:ring-orange-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                {lang === 'bn'
                  ? 'পাসওয়ার্ডে কমপক্ষে ৮টি অক্ষর এবং ইংরেজি বর্ণ ও সংখ্যা উভয়ই থাকতে হবে।'
                  : 'Password must be at least 8 characters with both letters and numbers.'}
              </p>

              {error && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-red-700 font-medium">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 disabled:opacity-60 text-white font-bold py-2.5 rounded-xl transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>
                  {loading
                    ? lang === 'bn'
                      ? 'একাউন্ট তৈরি হচ্ছে...'
                      : 'Creating account...'
                    : lang === 'bn'
                    ? 'রেজিস্ট্রেশন সম্পন্ন করুন'
                    : 'Complete Registration'}
                </span>
              </button>
            </form>
          )}

          {/* PASSWORD RESET VIEW */}
          {mode === 'reset' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setMode(returnLoginMode);
                  setError('');
                  setResetMessage('');
                }}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-[#08783F] font-semibold cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'লগইনে ফিরে যান' : 'Back to login'}</span>
              </button>

              {resetMessage && (
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{resetMessage}</span>
                </div>
              )}

              {error && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800">{error}</div>
              )}

              {resetStep === 1 ? (
                <form onSubmit={handleRequestReset} className="space-y-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      {lang === 'bn' ? 'ইউজার আইডি, ইমেইল অথবা মোবাইল *' : 'Username, Email or Mobile *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={resetIdentifier}
                      onChange={(e) => setResetIdentifier(e.target.value)}
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-[#08783F] focus:outline-hidden"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 rounded-xl bg-[#08783F] hover:bg-[#064E32] text-white font-bold cursor-pointer"
                  >
                    {loading ? 'পাঠানো হচ্ছে...' : 'রিসেট টোকেন পাঠান'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">রিসেট টোকেন *</label>
                    <input
                      type="text"
                      required
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-[#08783F] focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">নতুন পাসওয়ার্ড *</label>
                    <input
                      type="password"
                      required
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="যেমন: PabnaGov@2027"
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-[#08783F] focus:outline-hidden"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 rounded-xl bg-[#08783F] hover:bg-[#064E32] text-white font-bold cursor-pointer"
                  >
                    {loading ? 'সংরক্ষণ হচ্ছে...' : 'নতুন পাসওয়ার্ড সেট করুন'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Footer Security Strip */}
        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 text-center text-[10px] text-slate-500">
          {lang === 'bn'
            ? 'পৃথক নাগরিক ও প্রশাসনিক প্রবেশদ্বার • এনক্রিপ্টেড পাসওয়ার্ড ও RBAC নিরাপত্তা সক্রিয়'
            : 'Dedicated Citizen & Officer portals with encrypted password verification'}
        </div>
      </div>
    </div>
  );
};
