import React, { useEffect } from 'react';
import { Printer, X, Download, FileSpreadsheet } from 'lucide-react';
import { AdministrativeUnit, Application, RefundRequest, UserSession } from '../../types';
import { BangladeshEmblem } from './BangladeshEmblem';
import { printElementById } from '../../utils/documentActions';

export interface PaymentStatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  titleBn?: string;
  subtitleBn?: string;
  institution?: AdministrativeUnit;
  isCrossUnit?: boolean;
  userSession?: UserSession;
  startDate: string;
  endDate: string;
  transactions: Application[];
  refundRequests?: RefundRequest[];
  methodFilterLabel?: string;
  statusFilterLabel?: string;
  onExportCsv?: () => void;
}

const METHOD_LABELS: Record<string, string> = {
  bkash: 'বিকাশ (bKash)',
  eps: 'ইপিএস (EPS)',
  cash: 'নগদ (Cash)',
};

const STATUS_LABELS: Record<string, string> = {
  paid: 'পরিশোধিত',
  unpaid: 'বকেয়া',
  refunded: 'রিফান্ডকৃত',
};

function formatBnDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('bn-BD', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

function formatInputDateBn(ymd: string): string {
  if (!ymd) return 'শুরু হতে';
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('bn-BD', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export const PaymentStatementModal: React.FC<PaymentStatementModalProps> = ({
  isOpen,
  onClose,
  titleBn = 'পেমেন্ট ও রাজস্ব হিসাব বিবরণী',
  subtitleBn,
  institution,
  isCrossUnit = false,
  userSession,
  startDate,
  endDate,
  transactions,
  refundRequests = [],
  methodFilterLabel = 'সকল মাধ্যম',
  statusFilterLabel = 'সকল অবস্থা',
  onExportCsv,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add('printing-statement-modal');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('printing-statement-modal');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const paidItems = transactions.filter((t) => t.payment_status === 'paid');
  const unpaidItems = transactions.filter((t) => t.payment_status === 'unpaid');
  const refundedItems = transactions.filter((t) => t.payment_status === 'refunded');

  const totalCollected = paidItems.reduce((sum, a) => sum + (Number(a.fee_amount) || 0), 0);
  const totalPending = unpaidItems.reduce((sum, a) => sum + (Number(a.fee_amount) || 0), 0);
  const totalRefundedApps = refundedItems.reduce((sum, a) => sum + (Number(a.fee_amount) || 0), 0);

  const txIds = new Set(transactions.map((t) => t.id));
  const approvedRefundAmount = refundRequests
    .filter((r) => r.status === 'approved' && (txIds.size === 0 || txIds.has(r.application_id)))
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);

  const totalRefunded = Math.max(totalRefundedApps, approvedRefundAmount);
  const netCollected = Math.max(0, totalCollected - totalRefunded);

  // Payment method summary inside this custom date range
  const methodTotals = ['bkash', 'eps', 'cash'].map((method) => {
    const matching = paidItems.filter((a) => (a.payment_method || 'bkash') === method);
    return {
      method,
      label: METHOD_LABELS[method] || method,
      count: matching.length,
      amount: matching.reduce((s, a) => s + (Number(a.fee_amount) || 0), 0),
    };
  });

  const dateRangeLabel =
    startDate && endDate
      ? `${formatInputDateBn(startDate)} — ${formatInputDateBn(endDate)}`
      : startDate
      ? `${formatInputDateBn(startDate)} হতে বর্তমান`
      : endDate
      ? `শুরু হতে ${formatInputDateBn(endDate)}`
      : 'সকল সময়কাল (All Time)';

  const statementRefNo = `STMT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(
    transactions.length
  ).padStart(3, '0')}`;

  const handlePrint = () => {
    void printElementById('printable-statement', {
      title: `${titleBn} - ${statementRefNo}`,
      pageMargin: '8mm',
    });
  };

  return (
    <div
      className="statement-print-shell fixed inset-0 z-[110] bg-slate-950/70 backdrop-blur-xs flex flex-col items-center overflow-y-auto p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Payment Statement Print Preview"
    >
      {/* Top Action Toolbar (hidden when printing) */}
      <div className="no-print w-full max-w-4xl bg-slate-900 text-white rounded-t-2xl px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 sticky top-0 z-10">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileSpreadsheet className="w-5 h-5 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-bold truncate">কাস্টম তারিখ পেমেন্ট স্টেটমেন্ট প্রিভিউ</h3>
            <p className="text-[11px] text-slate-300 truncate">
              সময়কাল: {dateRangeLabel} · মোট লেনদেন: {transactions.length}টি
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onExportCsv && (
            <button
              type="button"
              onClick={onExportCsv}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold flex items-center gap-1.5 border border-slate-600 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV ডাউনলোড</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>প্রিন্ট / PDF সংরক্ষণ</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close statement preview"
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Printable A4 Sheet */}
      <div
        id="printable-statement"
        className="w-full max-w-4xl bg-white text-slate-900 rounded-b-2xl shadow-2xl border border-slate-200 p-6 sm:p-10 space-y-6"
      >
        {/* Official Government / Institutional Letterhead */}
        <div className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <BangladeshEmblem size={52} />
            <div>
              <p className="text-[11px] font-semibold text-slate-600">
                গণপ্রজাতন্ত্রী বাংলাদেশ সরকার · স্থানীয় সরকার ডিজিটাল সেবা (PottoyonBD)
              </p>
              <h1 className="text-lg sm:text-xl font-black text-slate-950 leading-tight mt-0.5">
                {isCrossUnit
                  ? 'পাবনা সদর উপজেলা (১০টি ইউনিয়ন পরিষদ)'
                  : institution?.name_bn || 'পাবনা সদর ইউনিয়ন পরিষদ কার্যালয়'}
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                {subtitleBn ||
                  (institution
                    ? `${institution.office_address_bn} · ফোন: ${institution.contact_phone}`
                    : 'পাবনা সদর উপজেলা, পাবনা')}
              </p>
            </div>
          </div>

          <div className="sm:text-right text-xs space-y-0.5 tabular-nums border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-200">
            <div className="font-bold text-slate-900 text-sm">{titleBn}</div>
            <div className="text-slate-600 font-mono">সূত্র নং: {statementRefNo}</div>
            <div className="text-slate-600">
              প্রিন্ট তারিখ: {new Date().toLocaleDateString('bn-BD')}
            </div>
          </div>
        </div>

        {/* Statement Filter & Period Metadata Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs">
          <div>
            <span className="text-slate-500 block">হিসাবের সময়কাল</span>
            <span className="font-bold text-slate-900">{dateRangeLabel}</span>
          </div>
          <div>
            <span className="text-slate-500 block">ফিল্টার</span>
            <span className="font-semibold text-slate-800">
              {methodFilterLabel} · {statusFilterLabel}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">প্রস্তুতকারী</span>
            <span className="font-semibold text-slate-800">
              {userSession?.name || 'ব্যবহারকারী'} ({userSession?.title_bn || 'ডিজিটাল পোর্টাল'})
            </span>
          </div>
        </div>

        {/* Financial Summary Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
          <div className="border border-slate-200 rounded-xl p-3.5 bg-white">
            <span className="text-[11px] font-semibold text-slate-500 block">মোট পরিশোধিত আদায়</span>
            <span className="text-lg font-black text-emerald-800 font-mono block mt-0.5">
              ৳{totalCollected.toLocaleString('bn-BD')}
            </span>
            <span className="text-[11px] text-slate-500">{paidItems.length}টি লেনদেন</span>
          </div>

          <div className="border border-slate-200 rounded-xl p-3.5 bg-white">
            <span className="text-[11px] font-semibold text-slate-500 block">বকেয়া / অপেক্ষমাণ</span>
            <span className="text-lg font-black text-amber-700 font-mono block mt-0.5">
              ৳{totalPending.toLocaleString('bn-BD')}
            </span>
            <span className="text-[11px] text-slate-500">{unpaidItems.length}টি আবেদন</span>
          </div>

          <div className="border border-slate-200 rounded-xl p-3.5 bg-white">
            <span className="text-[11px] font-semibold text-slate-500 block">রিফান্ডকৃত অর্থ</span>
            <span className="text-lg font-black text-rose-700 font-mono block mt-0.5">
              ৳{totalRefunded.toLocaleString('bn-BD')}
            </span>
            <span className="text-[11px] text-slate-500">অনুমোদিত রিফান্ড</span>
          </div>

          <div className="border border-emerald-300 rounded-xl p-3.5 bg-emerald-50/60">
            <span className="text-[11px] font-semibold text-emerald-900 block">নিট সংগৃহীত রাজস্ব</span>
            <span className="text-lg font-black text-emerald-950 font-mono block mt-0.5">
              ৳{netCollected.toLocaleString('bn-BD')}
            </span>
            <span className="text-[11px] text-emerald-800">আদায় − রিফান্ড</span>
          </div>
        </div>

        {/* Payment Method Breakdown Summary Row */}
        <div className="border border-slate-200 rounded-xl p-3.5 text-xs">
          <div className="font-bold text-slate-800 mb-2">মাধ্যমভিত্তিক আদায় সারসংক্ষেপ</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 tabular-nums">
            {methodTotals.map((m) => (
              <div key={m.method} className="flex items-center justify-between border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/70">
                <span className="font-semibold text-slate-700">{m.label}</span>
                <div className="text-right">
                  <span className="font-mono font-bold text-slate-900 block">
                    ৳{m.amount.toLocaleString('bn-BD')}
                  </span>
                  <span className="text-[10px] text-slate-500">{m.count}টি</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Itemized Ledger Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-slate-300 tabular-nums">
            <thead>
              <tr className="bg-slate-100 text-slate-800">
                <th className="border border-slate-300 px-2.5 py-2 text-center font-bold w-10">ক্রমিক</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left font-bold">তারিখ</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left font-bold">ট্রানজেকশন / আবেদন নং</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left font-bold">আবেদনকারী</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left font-bold">সেবার নাম</th>
                <th className="border border-slate-300 px-2.5 py-2 text-center font-bold">মাধ্যম</th>
                <th className="border border-slate-300 px-2.5 py-2 text-center font-bold">অবস্থা</th>
                <th className="border border-slate-300 px-2.5 py-2 text-right font-bold">পরিমাণ (৳)</th>
              </tr>
            </thead>
            <tbody>
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="border border-slate-300 px-4 py-8 text-center text-slate-500">
                    নির্বাচিত তারিখের মধ্যে কোনো পেমেন্ট লেনদেন পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                transactions.map((app, index) => (
                  <tr key={app.id} className="even:bg-slate-50/60">
                    <td className="border border-slate-300 px-2.5 py-2 text-center font-mono">
                      {index + 1}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 whitespace-nowrap">
                      {formatBnDate(app.paid_at || app.created_at)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2">
                      <div className="font-mono font-bold text-slate-900">
                        {app.transaction_id || '—'}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">{app.tracking_no}</div>
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 font-semibold text-slate-900">
                      {app.applicant_name_bn}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-slate-700">
                      {app.service_name_bn}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-center font-semibold text-slate-700">
                      {app.payment_method ? METHOD_LABELS[app.payment_method] || app.payment_method.toUpperCase() : '—'}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-center font-semibold">
                      {STATUS_LABELS[app.payment_status] || app.payment_status}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right font-mono font-bold text-slate-900">
                      ৳{(Number(app.fee_amount) || 0).toLocaleString('bn-BD')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {transactions.length > 0 && (
              <tfoot>
                <tr className="bg-emerald-50 font-bold text-slate-950">
                  <td colSpan={7} className="border border-slate-300 px-3 py-2.5 text-right">
                    নির্বাচিত সময়ে মোট পরিশোধিত আদায় ({paidItems.length}টি লেনদেন):
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2.5 text-right font-mono text-sm text-emerald-900">
                    ৳{totalCollected.toLocaleString('bn-BD')}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Official Signature Block */}
        <div className="pt-10 grid grid-cols-2 sm:grid-cols-3 gap-6 text-xs text-center">
          <div className="pt-8 border-t border-slate-400">
            <div className="font-bold text-slate-900">হিসাব সহকারী / প্রস্তুতকারী</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {userSession?.name || 'অনলাইন পোর্টাল'}
            </div>
          </div>
          <div className="hidden sm:block pt-8 border-t border-slate-400">
            <div className="font-bold text-slate-900">
              {institution?.secretary_or_ceo_title_bn || 'ইউনিয়ন পরিষদ সচিব'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {institution?.secretary_or_ceo_name_bn || 'যাচাইকারী কর্মকর্তা'}
            </div>
          </div>
          <div className="pt-8 border-t border-slate-400">
            <div className="font-bold text-slate-900">
              {institution?.chairman_or_mayor_title_bn || 'চেয়ারম্যান, ইউনিয়ন পরিষদ'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {institution?.chairman_or_mayor_name_bn || 'অনুমোদনকারী কর্তৃপক্ষ'}
            </div>
          </div>
        </div>

        <div className="text-[10px] text-slate-500 text-center border-t border-slate-200 pt-3">
          এটি PottoyonBD অনলাইন সিস্টেম হতে স্বয়ংক্রিয়ভাবে প্রস্তুতকৃত হিসাব বিবরণী। তারিখ ও সূত্র নং দ্বারা যাচাইযোগ্য।
        </div>
      </div>
    </div>
  );
};
