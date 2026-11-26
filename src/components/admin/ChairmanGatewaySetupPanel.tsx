import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Save,
  CheckCircle2,
  AlertCircle,
  Lock,
  Wallet,
  Building2,
  RefreshCw,
  KeyRound,
  Activity,
} from 'lucide-react';
import { AdministrativeUnit, GatewayMode, UnionPaymentGatewayConfig, UserSession } from '../../types';
import { api } from '../../services/api';

interface ChairmanGatewaySetupPanelProps {
  userSession: UserSession;
  unit?: AdministrativeUnit;
}

export const ChairmanGatewaySetupPanel: React.FC<ChairmanGatewaySetupPanelProps> = ({
  userSession,
  unit,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingProvider, setTestingProvider] = useState<'bkash' | 'eps' | null>(null);
  const [config, setConfig] = useState<UnionPaymentGatewayConfig | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [testResult, setTestResult] = useState<{
    provider: 'bkash' | 'eps';
    ok: boolean;
    message: string;
  } | null>(null);

  // bKash PGW Form State
  const [bkashEnabled, setBkashEnabled] = useState(true);
  const [bkashMode, setBkashMode] = useState<GatewayMode>('live');
  const [bkashMerchantNumber, setBkashMerchantNumber] = useState('');
  const [bkashAccountLabel, setBkashAccountLabel] = useState('');
  const [bkashUsername, setBkashUsername] = useState('');
  const [bkashPassword, setBkashPassword] = useState('');
  const [bkashAppKey, setBkashAppKey] = useState('');
  const [bkashAppSecret, setBkashAppSecret] = useState('');

  // EPS PGW Form State
  const [epsEnabled, setEpsEnabled] = useState(true);
  const [epsMode, setEpsMode] = useState<GatewayMode>('sandbox');
  const [epsAccountLabel, setEpsAccountLabel] = useState('');
  const [epsMerchantId, setEpsMerchantId] = useState('');
  const [epsStoreId, setEpsStoreId] = useState('');
  const [epsUsername, setEpsUsername] = useState('');
  const [epsPassword, setEpsPassword] = useState('');
  const [epsHashKey, setEpsHashKey] = useState('');

  const applyConfigToForm = (cfg: UnionPaymentGatewayConfig) => {
    setConfig(cfg);
    setBkashEnabled(cfg.bkash_enabled);
    setBkashMode(cfg.bkash_mode);
    setBkashMerchantNumber(cfg.bkash_merchant_number || '');
    setBkashAccountLabel(cfg.bkash_account_label || '');
    setBkashUsername(cfg.bkash_username || '');
    setBkashAppKey(cfg.bkash_app_key || '');
    setBkashPassword('');
    setBkashAppSecret('');

    setEpsEnabled(cfg.eps_enabled);
    setEpsMode(cfg.eps_mode);
    setEpsAccountLabel(cfg.eps_account_label || '');
    setEpsMerchantId(cfg.eps_merchant_id || '');
    setEpsStoreId(cfg.eps_store_id || '');
    setEpsUsername(cfg.eps_username || '');
    setEpsPassword('');
    setEpsHashKey('');
  };

  useEffect(() => {
    if (!userSession.token) return;
    setLoading(true);
    setFeedback(null);
    api
      .getChairmanPaymentGateways(userSession.token)
      .then((cfg) => applyConfigToForm(cfg))
      .catch((err) => {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'গেটওয়ে সেটিংস লোড করা যায়নি।',
        });
      })
      .finally(() => setLoading(false));
  }, [userSession.token, userSession.administrative_unit_id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userSession.token) return;
    setSaving(true);
    setFeedback(null);
    setTestResult(null);

    try {
      const res = await api.saveChairmanPaymentGateways(userSession.token, {
        bkash_enabled: bkashEnabled,
        bkash_mode: bkashMode,
        bkash_merchant_number: bkashMerchantNumber.trim(),
        bkash_account_label: bkashAccountLabel.trim(),
        bkash_username: bkashUsername.trim(),
        bkash_password: bkashPassword.trim() || undefined,
        bkash_app_key: bkashAppKey.trim(),
        bkash_app_secret: bkashAppSecret.trim() || undefined,
        eps_enabled: epsEnabled,
        eps_mode: epsMode,
        eps_account_label: epsAccountLabel.trim(),
        eps_merchant_id: epsMerchantId.trim(),
        eps_store_id: epsStoreId.trim(),
        eps_username: epsUsername.trim(),
        eps_password: epsPassword.trim() || undefined,
        eps_hash_key: epsHashKey.trim() || undefined,
      });
      applyConfigToForm(res.config);
      setFeedback({ type: 'success', message: res.message_bn });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'গেটওয়ে সেটিংস সংরক্ষণ ব্যর্থ হয়েছে।',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (provider: 'bkash' | 'eps') => {
    if (!userSession.token) return;
    setTestingProvider(provider);
    setTestResult(null);
    setFeedback(null);
    try {
      // Automatically persist any credentials currently typed in the form before testing connection
      const saved = await api.saveChairmanPaymentGateways(userSession.token, {
        bkash_enabled: bkashEnabled,
        bkash_mode: bkashMode,
        bkash_merchant_number: bkashMerchantNumber.trim(),
        bkash_account_label: bkashAccountLabel.trim(),
        bkash_username: bkashUsername.trim(),
        bkash_password: bkashPassword.trim() || undefined,
        bkash_app_key: bkashAppKey.trim(),
        bkash_app_secret: bkashAppSecret.trim() || undefined,
        eps_enabled: epsEnabled,
        eps_mode: epsMode,
        eps_account_label: epsAccountLabel.trim(),
        eps_merchant_id: epsMerchantId.trim(),
        eps_store_id: epsStoreId.trim(),
        eps_username: epsUsername.trim(),
        eps_password: epsPassword.trim() || undefined,
        eps_hash_key: epsHashKey.trim() || undefined,
      });
      applyConfigToForm(saved.config);

      const res = await api.testChairmanPaymentGateway(userSession.token, provider);
      setTestResult({ provider, ok: res.ok, message: res.message_bn });
    } catch (err) {
      setTestResult({
        provider,
        ok: false,
        message: err instanceof Error ? err.message : 'সংযোগ পরীক্ষা ব্যর্থ হয়েছে।',
      });
    } finally {
      setTestingProvider(null);
    }
  };

  const handleFillOfficialEpsSandbox = () => {
    setEpsEnabled(true);
    setEpsMode('sandbox');
    setEpsMerchantId('29e86e70-0ac6-45eb-ba04-9fcb0aaed12a');
    setEpsStoreId('d44e705f-9e3a-41de-98b1-1674631637da');
    setEpsUsername('Epsdemo@gmail.com');
    setEpsPassword('Epsdemo258@');
    setEpsHashKey('FHZxyzeps56789gfhg678ygu876o=');
    setFeedback({
      type: 'success',
      message:
        'অফিসিয়াল EPS Sandbox ক্রেডেনশিয়াল ফর্মে পূরণ করা হয়েছে। এখন “EPS সংযোগ পরীক্ষা” বা “গেটওয়ে সেটিংস সংরক্ষণ করুন” বাটনে ক্লিক করুন।',
    });
  };

  if (loading) {
    return (
      <div className="p-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-emerald-700" />
          <span>আপনার ইউনিয়ন পরিষদের পেমেন্ট গেটওয়ে সেটিংস লোড হচ্ছে...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-5 min-w-0 max-w-full">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-700" />
            <span>পেমেন্ট গেটওয়ে সেটআপ (bKash ও EPS)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            চেয়ারম্যানের নিজস্ব ইউনিয়ন পরিষদের সকল অনলাইন সেবার ফি সরাসরি এই গেটওয়ে ও অ্যাকাউন্টে জমা হবে।
          </p>
        </div>
        {config?.updated_at && (
          <div className="text-[11px] bg-slate-100 text-slate-600 px-3 py-1.5 rounded-lg border border-slate-200">
            সর্বশেষ হালনাগাদ: <span className="font-semibold">{new Date(config.updated_at).toLocaleString('bn-BD')}</span>
          </div>
        )}
      </div>

      {/* Union Isolation Security Banner */}
      <div className="bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-900 text-white rounded-2xl p-4 sm:p-5 border border-emerald-800 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                একক ইউনিয়ন সুরক্ষিত পেমেন্ট রাউটিং · শুধুমাত্র চেয়ারম্যান অনুমোদিত
              </div>
              <h3 className="text-base sm:text-lg font-extrabold mt-0.5">
                {config?.unit_name_bn || unit?.name_bn || 'ইউনিয়ন পরিষদ'}
              </h3>
              <p className="text-xs text-emerald-100/90 mt-0.5">
                চেয়ারম্যান: <strong>{config?.chairman_name_bn || userSession.name}</strong> — কোনো নাগরিক বা ব্যবহারকারী এই ইউনিয়ন নির্বাচন করে সেবার ফি পরিশোধ করলে তা সরাসরি আপনার সেটআপ করা bKash বা EPS অ্যাকাউন্টেই যাবে। অন্য কোনো ইউনিয়নের সাথে এর কোনো সম্পর্ক নেই।
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-bold bg-emerald-800/80 border border-emerald-500/40 px-3 py-1.5 rounded-xl shrink-0 self-start">
            <Lock className="w-3.5 h-3.5 text-emerald-300" />
            <span>এনক্রিপ্টেড সংরক্ষণ</span>
          </div>
        </div>
      </div>

      {/* Feedback Alerts */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {testResult && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            testResult.ok
              ? 'bg-blue-50 border-blue-300 text-blue-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <Activity className={`w-4 h-4 shrink-0 ${testResult.ok ? 'text-blue-700' : 'text-amber-700'}`} />
          <span>
            <strong>{testResult.provider === 'bkash' ? 'bKash পরীক্ষা:' : 'EPS পরীক্ষা:'}</strong> {testResult.message}
          </span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* ========================================================== */}
          {/* bKash Tokenized Checkout PGW Card                           */}
          {/* ========================================================== */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
            <div className="bg-gradient-to-r from-[#D12053] to-[#E2136E] text-white p-4 sm:p-5 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-lg font-black tracking-tight">bKash PGW</span>
                  <span className="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-md">
                    Tokenized Checkout
                  </span>
                </div>
                <p className="text-[11px] text-pink-100 mt-0.5">
                  অফিসিয়াল bKash PGW Merchant Backend (Grant → Create → Execute)
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer bg-white/15 px-3 py-1.5 rounded-xl text-xs font-bold">
                <input
                  type="checkbox"
                  checked={bkashEnabled}
                  onChange={(e) => setBkashEnabled(e.target.checked)}
                  className="w-4 h-4 accent-white rounded"
                />
                <span>{bkashEnabled ? 'সক্রিয়' : 'নিষ্ক্রিয়'}</span>
              </label>
            </div>

            <div className="p-4 sm:p-5 space-y-4 flex-1 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    bKash মার্চেন্ট / অ্যাকাউন্ট নম্বর *
                  </label>
                  <input
                    type="text"
                    value={bkashMerchantNumber}
                    onChange={(e) => setBkashMerchantNumber(e.target.value)}
                    placeholder="যেমন: 017XXXXXXXX"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 font-mono font-semibold text-slate-900 focus:ring-2 focus:ring-pink-500 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">গেটওয়ে মোড (Mode)</label>
                  <select
                    value={bkashMode}
                    onChange={(e) => setBkashMode(e.target.value as GatewayMode)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold text-slate-900"
                  >
                    <option value="live">Live (সরাসরি অফিসিয়াল bKash API)</option>
                    <option value="sandbox">Sandbox (অফিসিয়াল bKash স্যান্ডবক্স API)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">প্রাপক অ্যাকাউন্ট শিরোনাম (Display Label)</label>
                <input
                  type="text"
                  value={bkashAccountLabel}
                  onChange={(e) => setBkashAccountLabel(e.target.value)}
                  placeholder="যেমন: গোয়েশপুর ইউনিয়ন পরিষদ — চেয়ারম্যান bKash"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-slate-900"
                />
              </div>

              <div className="pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 mb-2.5">
                  <KeyRound className="w-3.5 h-3.5 text-pink-600" />
                  <span>bKash PGW API ক্রেডেনশিয়াল (Live / Sandbox Tokenized Checkout)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Username</label>
                    <input
                      type="text"
                      value={bkashUsername}
                      onChange={(e) => setBkashUsername(e.target.value)}
                      placeholder="bKash PGW Username"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">Password</label>
                      {config?.has_bkash_password && (
                        <span className="text-[10px] font-bold text-emerald-700">সংরক্ষিত আছে ✓</span>
                      )}
                    </div>
                    <input
                      type="password"
                      value={bkashPassword}
                      onChange={(e) => setBkashPassword(e.target.value)}
                      placeholder={config?.has_bkash_password ? 'অপরিবর্তিত রাখতে ফাঁকা রাখুন' : 'bKash PGW Password'}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">App Key</label>
                    <input
                      type="text"
                      value={bkashAppKey}
                      onChange={(e) => setBkashAppKey(e.target.value)}
                      placeholder="bKash App Key"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">App Secret</label>
                      {config?.has_bkash_app_secret && (
                        <span className="text-[10px] font-bold text-emerald-700">সংরক্ষিত আছে ✓</span>
                      )}
                    </div>
                    <input
                      type="password"
                      value={bkashAppSecret}
                      onChange={(e) => setBkashAppSecret(e.target.value)}
                      placeholder={config?.has_bkash_app_secret ? 'অপরিবর্তিত রাখতে ফাঁকা রাখুন' : 'bKash App Secret'}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
                <span className="text-[11px] text-slate-500">
                  Endpoint: <code className="font-mono text-[10px]">{bkashMode === 'live' ? 'tokenized.pay.bka.sh' : 'tokenized.sandbox.bka.sh'}</code>
                </span>
                <button
                  type="button"
                  disabled={testingProvider !== null}
                  onClick={() => void handleTest('bkash')}
                  className="px-3.5 py-2 rounded-xl border border-pink-300 bg-pink-50 hover:bg-pink-100 text-pink-800 font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {testingProvider === 'bkash' ? 'পরীক্ষা হচ্ছে...' : 'bKash সংযোগ পরীক্ষা'}
                </button>
              </div>
            </div>
          </div>

          {/* ========================================================== */}
          {/* EPS (Easy Payment System) PGW Card                          */}
          {/* ========================================================== */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
            <div className="bg-gradient-to-r from-[#0F3D8C] to-[#1D4ED8] text-white p-4 sm:p-5 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-lg font-black tracking-tight">EPS Gateway</span>
                  <span className="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-md">
                    HMAC-SHA512 (x-hash)
                  </span>
                </div>
                <p className="text-[11px] text-blue-100 mt-0.5">
                  অফিসিয়াল EPS PGW (GetToken → InitializeEPS → CheckTransactionStatus)
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer bg-white/15 px-3 py-1.5 rounded-xl text-xs font-bold">
                <input
                  type="checkbox"
                  checked={epsEnabled}
                  onChange={(e) => setEpsEnabled(e.target.checked)}
                  className="w-4 h-4 accent-white rounded"
                />
                <span>{epsEnabled ? 'সক্রিয়' : 'নিষ্ক্রিয়'}</span>
              </label>
            </div>

            <div className="p-4 sm:p-5 space-y-4 flex-1 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">গেটওয়ে মোড (Mode)</label>
                  <select
                    value={epsMode}
                    onChange={(e) => setEpsMode(e.target.value as GatewayMode)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold text-slate-900"
                  >
                    <option value="sandbox">Sandbox (অফিসিয়াল EPS স্যান্ডবক্স API — সক্রিয়)</option>
                    <option value="live">Live (সরাসরি অফিসিয়াল EPS API)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">প্রাপক অ্যাকাউন্ট শিরোনাম (Display Label)</label>
                  <input
                    type="text"
                    value={epsAccountLabel}
                    onChange={(e) => setEpsAccountLabel(e.target.value)}
                    placeholder="যেমন: গোয়েশপুর ইউনিয়ন পরিষদ — চেয়ারম্যান EPS"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-slate-900"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                    <KeyRound className="w-3.5 h-3.5 text-blue-700" />
                    <span>EPS API ক্রেডেনশিয়াল (Merchant ID, Store ID ও Hash Key)</span>
                  </div>
                  {epsMode === 'sandbox' && (
                    <button
                      type="button"
                      onClick={handleFillOfficialEpsSandbox}
                      className="text-[11px] font-bold text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                    >
                      অফিসিয়াল Sandbox ক্রেডেনশিয়াল লোড করুন
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Merchant ID</label>
                    <input
                      type="text"
                      value={epsMerchantId}
                      onChange={(e) => setEpsMerchantId(e.target.value)}
                      placeholder="EPS Merchant ID (UUID)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Store ID</label>
                    <input
                      type="text"
                      value={epsStoreId}
                      onChange={(e) => setEpsStoreId(e.target.value)}
                      placeholder="EPS Store ID (UUID)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Username (Email/ID)</label>
                    <input
                      type="text"
                      value={epsUsername}
                      onChange={(e) => setEpsUsername(e.target.value)}
                      placeholder="EPS API Username"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">Password</label>
                      {config?.has_eps_password && (
                        <span className="text-[10px] font-bold text-emerald-700">সংরক্ষিত আছে ✓</span>
                      )}
                    </div>
                    <input
                      type="password"
                      value={epsPassword}
                      onChange={(e) => setEpsPassword(e.target.value)}
                      placeholder={config?.has_eps_password ? 'অপরিবর্তিত রাখতে ফাঁকা রাখুন' : 'EPS API Password'}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">Hash Key (x-hash স্বাক্ষরের জন্য গোপন কী)</label>
                      {config?.has_eps_hash_key && (
                        <span className="text-[10px] font-bold text-emerald-700">সংরক্ষিত আছে ✓</span>
                      )}
                    </div>
                    <input
                      type="password"
                      value={epsHashKey}
                      onChange={(e) => setEpsHashKey(e.target.value)}
                      placeholder={config?.has_eps_hash_key ? 'অপরিবর্তিত রাখতে ফাঁকা রাখুন' : 'EPS Secret Hash Key'}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
                <span className="text-[11px] text-slate-500">
                  Endpoint: <code className="font-mono text-[10px]">{epsMode === 'live' ? 'pgapi.eps.com.bd' : 'sandboxpgapi.eps.com.bd'}</code>
                </span>
                <button
                  type="button"
                  disabled={testingProvider !== null}
                  onClick={() => void handleTest('eps')}
                  className="px-3.5 py-2 rounded-xl border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {testingProvider === 'eps' ? 'পরীক্ষা হচ্ছে...' : 'EPS সংযোগ পরীক্ষা'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Save Action Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              সকল পাসওয়ার্ড, App Secret ও Hash Key সার্ভারে এনক্রিপ্ট করে সংরক্ষিত হয় এবং নাগরিক বা অন্য কোনো ইউনিয়নের কাছে কখনো প্রদর্শিত হয় না।
            </span>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold px-6 py-2.5 rounded-xl text-xs sm:text-sm shadow-sm transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'গেটওয়ে সেটিংস সংরক্ষণ করুন'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
