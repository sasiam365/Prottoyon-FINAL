import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  X,
  CheckCircle,
  AlertCircle,
  Building2,
  Loader2,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../services/api';
import { Application, PublicUnionPaymentGatewayInfo } from '../../types';

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  amount: number;
  serviceTitle: string;
  trackingNo: string;
  unitId: string;
  unitNameBn?: string;
  chairmanNameBn?: string;
  authToken?: string;
  onEnsureApplicationCreated: () => Promise<Application>;
  onPaymentVerified: (verifiedApp: Application) => void;
  lang?: 'bn' | 'en';
}

interface PendingGatewaySession {
  applicationId: string;
  trackingNo: string;
  provider: 'bkash' | 'eps';
  paymentRef: string;
  redirectUrl: string;
  gatewayMode: 'sandbox' | 'live';
  merchantAccount?: string;
  messageBn?: string;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  isOpen,
  onClose,
  amount,
  serviceTitle,
  trackingNo,
  unitId,
  unitNameBn,
  chairmanNameBn,
  authToken,
  onEnsureApplicationCreated,
  onPaymentVerified,
}) => {
  const [method, setMethod] = useState<'eps' | 'bkash'>('eps');
  const [step, setStep] = useState<'select' | 'initiating' | 'gateway_redirect' | 'verifying' | 'verified' | 'failed'>('select');
  const [payerMobile, setPayerMobile] = useState('');
  const [error, setError] = useState('');
  const [gatewayInfo, setGatewayInfo] = useState<PublicUnionPaymentGatewayInfo | null>(null);
  const [loadingGateway, setLoadingGateway] = useState(false);
  const [pendingSession, setPendingSession] = useState<PendingGatewaySession | null>(null);
  const [verifiedTrxId, setVerifiedTrxId] = useState('');

  useEffect(() => {
    if (!isOpen || !unitId) return;
    setStep('select');
    setError('');
    setPayerMobile('');
    setPendingSession(null);
    setVerifiedTrxId('');
    setLoadingGateway(true);
    api
      .getPublicUnionPaymentGateways(unitId)
      .then((info) => {
        setGatewayInfo(info);
        // Prefer EPS (active in Sandbox) when enabled, else bKash
        if (info.eps.enabled) {
          setMethod('eps');
        } else if (info.bkash.enabled) {
          setMethod('bkash');
        }
      })
      .catch(() => {
        setGatewayInfo(null);
      })
      .finally(() => setLoadingGateway(false));
  }, [isOpen, unitId]);

  if (!isOpen) return null;

  const epsEnabled = gatewayInfo ? gatewayInfo.eps.enabled : true;
  const bkashEnabled = gatewayInfo ? gatewayInfo.bkash.enabled : true;
  const activeGateway = method === 'bkash' ? gatewayInfo?.bkash : gatewayInfo?.eps;
  const recipientUnitName = gatewayInfo?.unit_name_bn || unitNameBn || 'ইউনিয়ন পরিষদ';
  const recipientChairmanName = gatewayInfo?.chairman_name_bn || chairmanNameBn || 'চেয়ারম্যান';

  const handleStartRealCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const digits = payerMobile.replace(/\D/g, '');
    if (digits.length < 11 || !digits.startsWith('01')) {
      setError('সঠিক ১১ সংখ্যার বাংলাদেশের মোবাইল নম্বর লিখুন (যেমন: 01XXXXXXXXX)।');
      return;
    }
    if (!activeGateway?.enabled) {
      setError('নির্বাচিত পেমেন্ট মাধ্যমটি বর্তমানে নিষ্ক্রিয় রয়েছে।');
      return;
    }

    setStep('initiating');
    try {
      const appRecord = await onEnsureApplicationCreated();
      const checkout = await api.checkoutPayment(
        {
          applicationId: appRecord.id,
          method,
          amount,
          payerMobile: digits,
        },
        authToken
      );

      if (!checkout.pending_verification || !checkout.redirect_url || !checkout.payment_ref) {
        throw new Error(
          checkout.message_bn || 'অফিসিয়াল পেমেন্ট গেটওয়ে সেশন তৈরি করা যায়নি। পুনরায় চেষ্টা করুন।'
        );
      }

      try {
        sessionStorage.setItem(
          'pottoyon_payment_return_context',
          JSON.stringify({
            view: 'apply',
            trackingNo: appRecord.tracking_no,
            applicationId: appRecord.id,
            serviceId: appRecord.service_id,
            unitId: appRecord.administrative_unit_id,
          })
        );
      } catch {
        // ignore storage errors
      }

      window.location.assign(checkout.redirect_url);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'পেমেন্ট গেটওয়ে সেশন শুরু করা যায়নি। ইউনিয়নের গেটওয়ে কনফিগারেশন যাচাই করুন।'
      );
      setStep('select');
    }
  };

  const handleVerifyRealPayment = async () => {
    if (!pendingSession) return;
    setError('');
    setStep('verifying');
    try {
      const verified =
        pendingSession.provider === 'bkash'
          ? await api.verifyBkashPayment(pendingSession.applicationId, pendingSession.paymentRef)
          : await api.verifyEpsPayment(pendingSession.applicationId, pendingSession.paymentRef);

      if (!verified.success || !verified.application || verified.application.payment_status !== 'paid') {
        throw new Error('পেমেন্ট ব্যর্থ বা অসম্পূর্ণ হয়েছে! অফিসিয়াল গেটওয়েতে আপনার পেমেন্ট সম্পন্ন হয়নি।');
      }

      setVerifiedTrxId(verified.transaction_id);
      setStep('verified');
      setTimeout(() => {
        onPaymentVerified(verified.application);
      }, 900);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'পেমেন্ট ব্যর্থ বা অসম্পূর্ণ হয়েছে! অফিসিয়াল গেটওয়ে পেজে OTP ও PIN দিয়ে পেমেন্ট সম্পন্ন না হওয়া পর্যন্ত এটি ভেরিফাইড হবে না।'
      );
      setStep('failed');
    }
  };

  const headerColor =
    step === 'failed'
      ? 'bg-red-700'
      : step === 'select'
      ? 'bg-emerald-900'
      : method === 'bkash'
      ? 'bg-[#E2136E]'
      : 'bg-[#1D4ED8]';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden border border-slate-200 animate-fadeIn">
        {/* Header */}
        <div className={`${headerColor} text-white px-5 py-4 flex items-center justify-between transition-colors`}>
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5" />
            <div>
              <h3 className="font-bold text-sm leading-tight">
                {step === 'select'
                  ? 'অফিসিয়াল ইউনিয়ন পেমেন্ট গেটওয়ে'
                  : method === 'bkash'
                  ? 'bKash PGW অফিসিয়াল চেকআউট'
                  : 'EPS পেমেন্ট গেটওয়ে চেকআউট'}
              </h3>
              <p className="text-[11px] opacity-90">ট্র্যাকিং: {pendingSession?.trackingNo || trackingNo}</p>
            </div>
          </div>
          {step !== 'initiating' && step !== 'verifying' && step !== 'verified' && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-full hover:bg-white/20 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Recipient Union Routing Banner */}
        <div className="bg-emerald-50 border-b border-emerald-200 px-5 py-2.5 flex items-start gap-2.5">
          <Building2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 text-[11px]">
            <div className="font-bold text-emerald-950 truncate">
              প্রাপক: {recipientUnitName} ({recipientChairmanName})
            </div>
            <div className="text-emerald-800 flex flex-wrap items-center gap-x-2">
              {loadingGateway ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> গেটওয়ে তথ্য যাচাই হচ্ছে...
                </span>
              ) : activeGateway ? (
                <>
                  <span>
                    {method === 'bkash' ? 'bKash:' : 'EPS:'}{' '}
                    <strong className="font-mono">{activeGateway.merchant_number_masked}</strong>
                  </span>
                  <span className="px-1.5 py-0.2 rounded bg-emerald-200/80 text-emerald-950 font-bold text-[10px] uppercase">
                    {activeGateway.mode}
                  </span>
                  <span
                    className={`px-1.5 py-0.2 rounded font-bold text-[10px] ${
                      activeGateway.api_configured
                        ? 'bg-emerald-700 text-white'
                        : 'bg-amber-200 text-amber-950'
                    }`}
                  >
                    {activeGateway.api_configured ? 'API প্রস্তুত' : 'API সেটআপ বাকি'}
                  </span>
                </>
              ) : (
                <span>নির্বাচিত ইউনিয়নের চেয়ারম্যানের গেটওয়েতে সরাসরি জমা হবে</span>
              )}
            </div>
          </div>
        </div>

        {/* Summary Bar */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 flex items-center justify-between text-xs">
          <div className="min-w-0 pr-2">
            <span className="text-slate-500 block">সেবার নাম</span>
            <span className="font-semibold text-slate-800 truncate block">{serviceTitle}</span>
          </div>
          <div className="text-right shrink-0">
            <span className="text-slate-500 block">মোট ফি</span>
            <span className="font-bold text-lg text-emerald-800">৳{amount}</span>
          </div>
        </div>

        {/* Content */}
        <div className="p-5">
          {error && step !== 'failed' && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          {step === 'select' && (
            <form onSubmit={handleStartRealCheckout} className="space-y-4">
              <p className="text-xs font-semibold text-slate-700">
                পেমেন্ট মাধ্যম নির্বাচন করুন (রিয়েল-টাইম সার্ভার ভেরিফিকেশন):
              </p>

              <div className="grid grid-cols-2 gap-3">
                {/* EPS Option (Sandbox Active) */}
                <button
                  type="button"
                  disabled={!epsEnabled}
                  onClick={() => {
                    setMethod('eps');
                    setError('');
                  }}
                  className={`p-3.5 rounded-xl border-2 text-left transition-all flex flex-col items-start gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    method === 'eps' && epsEnabled
                      ? 'border-[#1D4ED8] bg-blue-50/70 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="w-10 h-10 rounded-lg bg-[#1D4ED8] text-white font-black text-xs flex items-center justify-center shadow-xs">
                      EPS
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                        epsEnabled ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {epsEnabled ? gatewayInfo?.eps.mode || 'sandbox' : 'বন্ধ'}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">ইপিএস (EPS)</div>
                    <div className="text-[11px] text-slate-500">Easy Payment System</div>
                    <div className="text-[10px] font-semibold mt-1 text-blue-800">
                      {gatewayInfo?.eps.api_configured ? 'অফিসিয়াল API সক্রিয় ✓' : 'চেয়ারম্যান API সেটআপ প্রয়োজন'}
                    </div>
                  </div>
                </button>

                {/* bKash Option */}
                <button
                  type="button"
                  disabled={!bkashEnabled}
                  onClick={() => {
                    setMethod('bkash');
                    setError('');
                  }}
                  className={`p-3.5 rounded-xl border-2 text-left transition-all flex flex-col items-start gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    method === 'bkash' && bkashEnabled
                      ? 'border-[#E2136E] bg-pink-50/70 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="w-10 h-10 rounded-lg bg-[#E2136E] text-white font-black text-xs flex items-center justify-center shadow-xs">
                      bKash
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                        bkashEnabled ? 'bg-pink-100 text-pink-800' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {bkashEnabled ? gatewayInfo?.bkash.mode || 'live' : 'বন্ধ'}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-slate-900">বিকাশ (bKash)</div>
                    <div className="text-[11px] text-slate-500">Tokenized PGW</div>
                    <div className="text-[10px] font-semibold mt-1 text-pink-800">
                      {gatewayInfo?.bkash.api_configured ? 'অফিসিয়াল API সক্রিয় ✓' : 'চেয়ারম্যান API সেটআপ প্রয়োজন'}
                    </div>
                  </div>
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  আপনার মোবাইল নম্বর প্রদান করুন (পেমেন্ট কনফার্মেশনের জন্য) *
                </label>
                <input
                  type="tel"
                  required
                  value={payerMobile}
                  onChange={(e) => setPayerMobile(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  autoComplete="tel"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-emerald-600 text-sm font-mono tracking-wider text-slate-900"
                />
                <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                  OTP ও PIN সরাসরি অফিসিয়াল {method === 'bkash' ? 'bKash' : 'EPS'} সুরক্ষিত গেটওয়ে পেজে যাচাই হবে। এখানে কোনো পিন সংরক্ষণ করা হয় না।
                </p>
              </div>

              <button
                type="submit"
                disabled={(!bkashEnabled && !epsEnabled) || loadingGateway}
                className={`w-full py-2.5 text-white rounded-xl font-bold text-sm transition-colors shadow-sm cursor-pointer disabled:opacity-50 ${
                  method === 'bkash' ? 'bg-[#E2136E] hover:bg-[#c81061]' : 'bg-[#1D4ED8] hover:bg-[#1e40af]'
                }`}
              >
                {method === 'bkash'
                  ? `অফিসিয়াল bKash গেটওয়েতে যান (৳${amount})`
                  : `অফিসিয়াল EPS গেটওয়েতে যান (৳${amount})`}
              </button>
            </form>
          )}

          {step === 'initiating' && (
            <div className="py-10 text-center space-y-3">
              <div className="w-12 h-12 border-4 border-emerald-200 border-t-emerald-700 rounded-full animate-spin mx-auto"></div>
              <p className="text-sm font-bold text-slate-800">
                {method === 'bkash' ? 'bKash PGW' : 'EPS Gateway'} অফিসিয়াল সেশন তৈরি হচ্ছে...
              </p>
              <p className="text-xs text-slate-500">
                {recipientUnitName}-এর চেয়ারম্যানের গেটওয়ে সার্ভারে সংযোগ স্থাপন করা হচ্ছে...
              </p>
            </div>
          )}

          {step === 'gateway_redirect' && pendingSession && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950 space-y-1.5">
                <div className="font-bold flex items-center justify-between">
                  <span>পেমেন্ট সেশন প্রস্তুত</span>
                  <span className="uppercase text-[10px] font-mono bg-blue-200 px-2 py-0.5 rounded">
                    {pendingSession.provider} · {pendingSession.gatewayMode}
                  </span>
                </div>
                <div className="text-[11px] text-blue-900">
                  রেফারেন্স আইডি: <strong className="font-mono">{pendingSession.paymentRef}</strong>
                </div>
                <p className="text-[11px] text-blue-800 leading-relaxed">
                  ১. নিচের বাটনে ক্লিক করে অফিসিয়াল {pendingSession.provider === 'bkash' ? 'bKash' : 'EPS'} গেটওয়ে পেজে আপনার নম্বর, OTP ও PIN দিয়ে পেমেন্ট সম্পন্ন করুন।
                  <br />
                  ২. পেমেন্ট শেষে এই পেজে ফিরে এসে <strong>“পেমেন্ট যাচাই করুন”</strong> বাটনে ক্লিক করুন।
                </p>
              </div>

              <a
                href={pendingSession.redirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`w-full py-3 text-white rounded-xl font-bold text-sm transition-colors shadow-md flex items-center justify-center gap-2 ${
                  pendingSession.provider === 'bkash'
                    ? 'bg-[#E2136E] hover:bg-[#c81061]'
                    : 'bg-[#1D4ED8] hover:bg-[#1e40af]'
                }`}
              >
                <ExternalLink className="w-4 h-4" />
                <span>
                  অফিসিয়াল {pendingSession.provider === 'bkash' ? 'bKash' : 'EPS'} পেমেন্ট পেজ খুলুন
                </span>
              </a>

              <button
                type="button"
                onClick={handleVerifyRealPayment}
                className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>পেমেন্ট সম্পন্ন করেছি — সার্ভার থেকে যাচাই করুন</span>
              </button>
            </div>
          )}

          {step === 'verifying' && (
            <div className="py-10 text-center space-y-3">
              <div className="w-12 h-12 border-4 border-emerald-200 border-t-emerald-700 rounded-full animate-spin mx-auto"></div>
              <p className="text-sm font-bold text-slate-800">
                অফিসিয়াল {method === 'bkash' ? 'bKash' : 'EPS'} সার্ভার থেকে লেনদেন যাচাই হচ্ছে...
              </p>
              <p className="text-xs text-slate-500">অনুগ্রহ করে অপেক্ষা করুন...</p>
            </div>
          )}

          {step === 'verified' && (
            <div className="py-8 text-center space-y-3">
              <div className="w-14 h-14 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle className="w-8 h-8" />
              </div>
              <h4 className="text-base font-bold text-emerald-900">পেমেন্ট সফলভাবে যাচাই ও সম্পন্ন হয়েছে!</h4>
              {verifiedTrxId && (
                <div className="inline-block px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-mono text-xs font-bold text-emerald-900">
                  TrxID: {verifiedTrxId}
                </div>
              )}
              <p className="text-xs text-slate-600">
                {recipientUnitName}-এর গেটওয়েতে আপনার আবেদন ও রসিদ সংরক্ষিত হয়েছে...
              </p>
            </div>
          )}

          {step === 'failed' && pendingSession && (
            <div className="py-4 text-center space-y-4">
              <div className="w-14 h-14 bg-red-100 text-red-700 rounded-full flex items-center justify-center mx-auto">
                <AlertCircle className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 font-extrabold text-[11px] uppercase tracking-wider">
                  Payment Failed / Unverified
                </span>
                <h4 className="text-base font-bold text-red-900">
                  পেমেন্ট ব্যর্থ বা অসম্পূর্ণ (Failed)!
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {error ||
                    `অফিসিয়াল ${
                      pendingSession.provider === 'bkash' ? 'bKash' : 'EPS'
                    } সার্ভার থেকে পেমেন্ট নিশ্চিত হয়নি। গেটওয়েতে পেমেন্ট সম্পন্ন না করলে আবেদনটি ভেরিফাইড হবে না।`}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-left text-[11px] text-slate-700 space-y-1">
                <div>
                  রেফারেন্স আইডি: <strong className="font-mono">{pendingSession.paymentRef}</strong>
                </div>
                <div>
                  স্ট্যাটাস: <strong className="text-red-700">অপরিশোধিত / ভেরিফিকেশন ব্যর্থ (Failed)</strong>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <a
                  href={pendingSession.redirectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`w-full py-2.5 text-white rounded-xl font-bold text-xs transition-colors shadow-sm flex items-center justify-center gap-2 ${
                    pendingSession.provider === 'bkash'
                      ? 'bg-[#E2136E] hover:bg-[#c81061]'
                      : 'bg-[#1D4ED8] hover:bg-[#1e40af]'
                  }`}
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>
                    অফিসিয়াল {pendingSession.provider === 'bkash' ? 'bKash' : 'EPS'} পেজে গিয়ে পেমেন্ট সম্পন্ন করুন
                  </span>
                </a>

                <button
                  type="button"
                  onClick={handleVerifyRealPayment}
                  className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>পেমেন্ট সম্পন্ন করার পর পুনরায় সার্ভার থেকে যাচাই করুন</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStep('select');
                  }}
                  className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold text-xs transition-colors cursor-pointer"
                >
                  নতুন পেমেন্ট সেশন শুরু করুন
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-5 py-2.5 border-t border-slate-200 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <Lock className="w-3.5 h-3.5 text-emerald-700" />
          <span>সরাসরি সার্ভার-ভেরিফাইড bKash ও EPS গেটওয়ে</span>
        </div>
      </div>
    </div>
  );
};
