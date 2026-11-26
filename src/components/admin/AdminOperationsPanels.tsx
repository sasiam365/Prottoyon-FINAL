import React, { useState } from 'react';
import {
  Plus,
  CheckCircle,
  RefreshCw,
  Trash2,
  CreditCard,
  ShieldCheck,
  UserCheck,
  UserX,
  Save,
  Lock,
  Download,
  RotateCcw,
  Calendar,
  Printer,
  Filter,
} from 'lucide-react';
import {
  AdministrativeUnit,
  Application,
  CertificateEvent,
  CertificateTemplate,
  CertificateVerificationLog,
  ContactInquiry,
  HoldingTaxRecord,
  Notice,
  RefundRequest,
  RolePermissionEntry,
  Service,
  StaffMember,
  SystemSettings,
  TradeLicenseRecord,
  UserRole,
  UserSession,
  WardOrDepartment,
  getServiceFeeForUnit,
} from '../../types';
import { api } from '../../services/api';
import { ResponsiveDataTable, TableColumn } from '../common/ResponsiveDataTable';
import { PaymentAnalyticsCharts } from './PaymentAnalyticsCharts';
import { PaymentStatementModal } from '../common/PaymentStatementModal';

interface SharedPanelProps {
  userSession: UserSession;
  institutions: AdministrativeUnit[];
  isCrossUnit: boolean;
  canFinalApprove: boolean;
  currentUnit: AdministrativeUnit;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
  onRefreshAll: () => Promise<void>;
}

export const PaymentsPanel: React.FC<
  SharedPanelProps & {
    applications: Application[];
    totalRevenue: number;
    refundRequests?: RefundRequest[];
    holdingTaxes?: HoldingTaxRecord[];
    tradeLicenses?: TradeLicenseRecord[];
  }
> = ({
  userSession,
  institutions,
  isCrossUnit,
  currentUnit,
  applications,
  totalRevenue,
  refundRequests = [],
  holdingTaxes = [],
  tradeLicenses = [],
  onSuccess,
  onError,
  onRefreshAll,
}) => {
  const paidAppsAll = applications.filter((a) => a.payment_status === 'paid');
  const perms = userSession.permissions || {};
  const canRequestRefund = Boolean(perms['payments.request_refund']);
  const canApproveRefund = Boolean(perms['payments.approve_refund']);

  // Custom date range & filter state
  const [datePreset, setDatePreset] = useState<'all' | 'today' | '7d' | 'month' | '30d' | 'year' | 'custom'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | 'bkash' | 'eps' | 'cash'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'unpaid' | 'refunded'>('all');
  const [statementOpen, setStatementOpen] = useState(false);

  const [refundModalOpen, setRefundModalOpen] = useState(false);
  const [refundAppId, setRefundAppId] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);

  const toYmd = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const applyPreset = (preset: 'all' | 'today' | '7d' | 'month' | '30d' | 'year') => {
    setDatePreset(preset);
    const now = new Date();
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    const end = toYmd(now);
    let start = end;
    if (preset === '7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      start = toYmd(d);
    } else if (preset === '30d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 29);
      start = toYmd(d);
    } else if (preset === 'month') {
      start = toYmd(new Date(now.getFullYear(), now.getMonth(), 1));
    } else if (preset === 'year') {
      start = toYmd(new Date(now.getFullYear(), 0, 1));
    }
    setStartDate(start);
    setEndDate(end);
  };

  const filteredTransactions = applications
    .filter((app) => {
      if (statusFilter !== 'all' && app.payment_status !== statusFilter) return false;
      if (methodFilter !== 'all' && (app.payment_method || '').toLowerCase() !== methodFilter) return false;

      const rawIso = app.paid_at || app.created_at;
      const appDate = rawIso ? new Date(rawIso) : null;
      if (appDate && !Number.isNaN(appDate.getTime())) {
        const ymd = toYmd(appDate);
        if (startDate && ymd < startDate) return false;
        if (endDate && ymd > endDate) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const ta = new Date(a.paid_at || a.created_at).getTime() || 0;
      const tb = new Date(b.paid_at || b.created_at).getTime() || 0;
      return tb - ta;
    });

  const filteredPaidApps = filteredTransactions.filter((a) => a.payment_status === 'paid');
  const filteredUnpaidApps = filteredTransactions.filter((a) => a.payment_status === 'unpaid');
  const periodCollectedTaka = filteredPaidApps.reduce((sum, a) => sum + (Number(a.fee_amount) || 0), 0);
  const periodPendingTaka = filteredUnpaidApps.reduce((sum, a) => sum + (Number(a.fee_amount) || 0), 0);
  const avgPerTx =
    filteredPaidApps.length > 0 ? Math.round(periodCollectedTaka / filteredPaidApps.length) : 0;

  const holdingTaxCollectedAll = holdingTaxes
    .filter((h) => h.status === 'paid')
    .reduce((sum, h) => sum + (Number(h.annual_tax) || 0), 0);
  const tradeLicenseCollectedAll = tradeLicenses
    .filter((t) => t.status === 'active')
    .reduce((sum, t) => sum + (Number(t.fee_amount) || 0), 0);
  const overallCombinedRevenue = totalRevenue + holdingTaxCollectedAll + tradeLicenseCollectedAll;

  const approvedRefundTotal = refundRequests
    .filter((r) => r.status === 'approved')
    .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  const netPeriodRevenue = Math.max(0, periodCollectedTaka - approvedRefundTotal);
  const pendingRefundCount = refundRequests.filter((r) => r.status === 'pending').length;

  const handleExportCsv = () => {
    const header = [
      'Date',
      'Transaction ID',
      'Tracking No',
      'Applicant Name',
      'Service',
      'Payment Method',
      'Payment Status',
      'Amount (BDT)',
    ];
    const rows = filteredTransactions.map((a) => [
      (a.paid_at || a.created_at || '').slice(0, 10),
      a.transaction_id || '',
      a.tracking_no,
      a.applicant_name_bn,
      a.service_name_bn,
      a.payment_method || '',
      a.payment_status,
      String(a.fee_amount || 0),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `PottoyonBD_Payment_Statement_${startDate || 'all'}_to_${endDate || 'now'}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCreateRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userSession.token || !refundAppId) return;
    setRefundBusy(true);
    try {
      const targetApp = paidAppsAll.find((a) => a.id === refundAppId);
      await api.createRefundRequest(userSession.token, {
        application_id: refundAppId,
        amount: targetApp?.fee_amount,
        reason_bn: refundReason.trim() || 'ভুল বা অতিরিক্ত ফি পরিশোধের কারণে রিফান্ড অনুরোধ',
      });
      setRefundModalOpen(false);
      setRefundAppId('');
      setRefundReason('');
      onSuccess('রিফান্ড অনুরোধ সফলভাবে দাখিল করা হয়েছে।');
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'রিফান্ড অনুরোধ দাখিল ব্যর্থ হয়েছে।');
    } finally {
      setRefundBusy(false);
    }
  };

  const handleDecideRefund = async (rr: RefundRequest, decision: 'approved' | 'rejected') => {
    if (!userSession.token) return;
    setRefundBusy(true);
    try {
      await api.decideRefundRequest(userSession.token, rr.id, decision);
      onSuccess(
        decision === 'approved'
          ? `রিফান্ড অনুরোধ (${rr.id}) অনুমোদিত হয়েছে।`
          : `রিফান্ড অনুরোধ (${rr.id}) প্রত্যাখ্যাত হয়েছে।`
      );
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'রিফান্ড সিদ্ধান্ত সংরক্ষণ ব্যর্থ হয়েছে।');
    } finally {
      setRefundBusy(false);
    }
  };

  const columns: TableColumn<Application>[] = [
    {
      key: 'date',
      header: 'তারিখ',
      minWidth: '105px',
      render: (a) => {
        const d = new Date(a.paid_at || a.created_at);
        return (
          <span className="font-mono text-slate-600 whitespace-nowrap">
            {Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('bn-BD')}
          </span>
        );
      },
    },
    {
      key: 'trx',
      header: 'ট্রানজেকশন আইডি',
      minWidth: '130px',
      stickyLeft: true,
      render: (a) => (
        <span className="font-mono font-bold text-slate-900">
          {a.transaction_id || (a.payment_status === 'paid' ? 'BKS-AUTO' : '—')}
        </span>
      ),
    },
    {
      key: 'tracking',
      header: 'আবেদন নং',
      minWidth: '120px',
      render: (a) => <span className="font-mono text-emerald-900">{a.tracking_no}</span>,
    },
    {
      key: 'applicant',
      header: 'আবেদনকারী',
      minWidth: '140px',
      render: (a) => <span className="font-semibold text-slate-800">{a.applicant_name_bn}</span>,
    },
    {
      key: 'service',
      header: 'সেবা',
      minWidth: '140px',
      render: (a) => <span className="text-slate-700">{a.service_name_bn}</span>,
    },
    {
      key: 'method',
      header: 'মাধ্যম ও গেটওয়ে',
      minWidth: '125px',
      render: (a) => (
        <div className="space-y-0.5">
          <span
            className={`inline-block font-bold px-2 py-0.5 rounded-md text-[11px] border ${
              a.payment_method === 'cash'
                ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                : a.payment_method === 'bkash'
                ? 'text-pink-800 bg-pink-50 border-pink-200'
                : a.payment_method === 'eps'
                ? 'text-blue-800 bg-blue-50 border-blue-200'
                : 'text-slate-700 bg-slate-50 border-slate-200'
            }`}
          >
            {a.payment_method === 'cash'
              ? 'নগদ (Cash)'
              : a.payment_method === 'bkash'
              ? 'bKash'
              : a.payment_method === 'eps'
              ? 'EPS'
              : '—'}
          </span>
          {a.gateway_merchant_account && (
            <div className="text-[10px] font-mono text-slate-500">{a.gateway_merchant_account}</div>
          )}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'পরিমাণ (৳)',
      align: 'right',
      minWidth: '95px',
      render: (a) => (
        <span className="font-mono font-bold text-emerald-800">
          ৳{(Number(a.fee_amount) || 0).toLocaleString('bn-BD')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'অবস্থা',
      align: 'center',
      minWidth: '90px',
      render: (a) => (
        <span
          className={`font-bold text-[11px] ${
            a.payment_status === 'paid'
              ? 'text-emerald-700'
              : a.payment_status === 'refunded'
              ? 'text-rose-700'
              : 'text-amber-700'
          }`}
        >
          {a.payment_status === 'paid'
            ? 'পরিশোধিত'
            : a.payment_status === 'refunded'
            ? 'রিফান্ডকৃত'
            : 'বকেয়া'}
        </span>
      ),
    },
  ];

  const methodFilterLabel =
    methodFilter === 'all'
      ? 'সকল মাধ্যম'
      : methodFilter === 'cash'
      ? 'নগদ (Cash)'
      : methodFilter.toUpperCase();
  const statusFilterLabel =
    statusFilter === 'all'
      ? 'সকল অবস্থা'
      : statusFilter === 'paid'
      ? 'পরিশোধিত'
      : statusFilter === 'unpaid'
      ? 'বকেয়া'
      : 'রিফান্ডকৃত';

  return (
    <>
      <div className="print-hide-when-modal p-4 sm:p-6 space-y-6 min-w-0 max-w-full">
        {/* Page Header + Primary Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">পেমেন্ট, রাজস্ব চার্ট ও স্টেটমেন্ট</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              মোট আদায়কৃত টাকা দেখুন, কাস্টম তারিখ অনুযায়ী স্টেটমেন্ট প্রিন্ট করুন এবং সামগ্রিক রাজস্ব চার্ট বিশ্লেষণ করুন
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV ডাউনলোড</span>
            </button>
            <button
              type="button"
              onClick={() => setStatementOpen(true)}
              className="bg-[#08783F] hover:bg-[#064E32] text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>কাস্টম স্টেটমেন্ট প্রিন্ট</span>
            </button>
            {canRequestRefund && paidAppsAll.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRefundAppId(paidAppsAll[0]?.id || '');
                  setRefundModalOpen(true);
                }}
                className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>রিফান্ড অনুরোধ</span>
              </button>
            )}
          </div>
        </div>

        {/* Custom Date Range & Filter Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Calendar className="w-4 h-4 text-[#08783F]" />
              <span>তারিখ ও লেনদেন ফিল্টার</span>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-[11px] font-semibold">
              {[
                { key: 'all', label: 'সব তারিখ' },
                { key: 'today', label: 'আজ' },
                { key: '7d', label: 'গত ৭ দিন' },
                { key: 'month', label: 'চলতি মাস' },
                { key: '30d', label: 'গত ৩০ দিন' },
                { key: 'year', label: 'চলতি বছর' },
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p.key as 'all' | 'today' | '7d' | 'month' | '30d' | 'year')}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    datePreset === p.key
                      ? 'bg-white text-slate-900 shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">হতে তারিখ (Start Date)</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setDatePreset('custom');
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-mono focus:ring-2 focus:ring-[#08783F] focus:outline-hidden"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">পর্যন্ত তারিখ (End Date)</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setDatePreset('custom');
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-mono focus:ring-2 focus:ring-[#08783F] focus:outline-hidden"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">পেমেন্ট মাধ্যম</label>
              <select
                value={methodFilter}
                onChange={(e) =>
                  setMethodFilter(e.target.value as 'all' | 'bkash' | 'eps' | 'cash')
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold focus:ring-2 focus:ring-[#08783F] focus:outline-hidden"
              >
                <option value="all">সকল মাধ্যম</option>
                <option value="bkash">বিকাশ (bKash)</option>
                <option value="eps">ইপিএস (EPS)</option>
                <option value="cash">নগদ (Cash)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">পেমেন্ট অবস্থা</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'paid' | 'unpaid' | 'refunded')}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold focus:ring-2 focus:ring-[#08783F] focus:outline-hidden"
              >
                <option value="all">সকল লেনদেন</option>
                <option value="paid">শুধু পরিশোধিত</option>
                <option value="unpaid">শুধু বকেয়া</option>
                <option value="refunded">রিফান্ডকৃত</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStatementOpen(true)}
                className="flex-1 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>স্টেটমেন্ট দেখুন</span>
              </button>
              {(startDate || endDate || methodFilter !== 'all' || statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    applyPreset('all');
                    setMethodFilter('all');
                    setStatusFilter('all');
                  }}
                  title="ফিল্টার রিসেট করুন"
                  className="p-2 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <Filter className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 4-Column Financial Summary Strip (Clear Taka Totals) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 tabular-nums">
          <div className="bg-white p-5 rounded-2xl border border-emerald-200">
            <span className="text-xs text-slate-500 font-semibold block">
              {startDate || endDate ? 'নির্বাচিত সময়ে মোট আদায়' : 'অনলাইন সেবা ফি আদায়'}
            </span>
            <span className="text-2xl font-black text-emerald-800 font-mono block mt-1">
              ৳{periodCollectedTaka.toLocaleString('bn-BD')}
            </span>
            <div className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-1.5">
              <span>{filteredPaidApps.length}টি পরিশোধিত</span>
              <span aria-hidden="true">·</span>
              <span>গড় ৳{avgPerTx.toLocaleString('bn-BD')}</span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <span className="text-xs text-slate-500 font-semibold block">
              সর্বমোট সংগৃহীত রাজস্ব (সকল খাত)
            </span>
            <span className="text-2xl font-black text-slate-900 font-mono block mt-1">
              ৳{overallCombinedRevenue.toLocaleString('bn-BD')}
            </span>
            <div className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-1.5">
              <span>ফি ৳{totalRevenue.toLocaleString('bn-BD')}</span>
              <span aria-hidden="true">·</span>
              <span>কর+লাইসেন্স ৳{(holdingTaxCollectedAll + tradeLicenseCollectedAll).toLocaleString('bn-BD')}</span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <span className="text-xs text-slate-500 font-semibold block">বকেয়া / অপেক্ষমাণ ফি</span>
            <span className="text-2xl font-black text-amber-700 font-mono block mt-1">
              ৳{periodPendingTaka.toLocaleString('bn-BD')}
            </span>
            <div className="text-[11px] text-slate-500 mt-1.5">
              {filteredUnpaidApps.length}টি আবেদনের ফি এখনো বকেয়া
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200">
            <span className="text-xs text-slate-500 font-semibold block">নিট আদায় ও রিফান্ড</span>
            <span className="text-2xl font-black text-sky-800 font-mono block mt-1">
              ৳{netPeriodRevenue.toLocaleString('bn-BD')}
            </span>
            <div className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-1.5">
              <span>রিফান্ড ৳{approvedRefundTotal.toLocaleString('bn-BD')}</span>
              <span aria-hidden="true">·</span>
              <span>{pendingRefundCount}টি অপেক্ষমাণ</span>
            </div>
          </div>
        </div>

        {/* Interactive Overall Payment & Revenue Charts */}
        <PaymentAnalyticsCharts
          applications={filteredTransactions}
          allApplications={applications}
          holdingTaxes={holdingTaxes}
          tradeLicenses={tradeLicenses}
          institutions={institutions}
          isCrossUnit={isCrossUnit}
        />

        {/* Payment Ledger Table with Grand Total Footer */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">পেমেন্ট লেনদেন বিবরণী</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                মোট {filteredTransactions.length}টি রেকর্ড · পরিশোধিত {filteredPaidApps.length}টি · বকেয়া {filteredUnpaidApps.length}টি
              </p>
            </div>
            <div className="text-xs font-mono font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg tabular-nums">
              মোট আদায়: ৳{periodCollectedTaka.toLocaleString('bn-BD')}
            </div>
          </div>

          <ResponsiveDataTable
            data={filteredTransactions}
            columns={columns}
            rowKey={(a) => a.id}
            mobileCardTitle={(a) => `${a.service_name_bn} — ৳${a.fee_amount}`}
            emptyTitle="নির্বাচিত তারিখে কোনো লেনদেন পাওয়া যায়নি"
            emptyDescription="অন্য তারিখ বা ফিল্টার নির্বাচন করে পুনরায় দেখুন।"
          />

          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <span className="font-semibold text-slate-600">
              নির্বাচিত সময়কাল: {startDate || 'শুরু'} থেকে {endDate || 'বর্তমান'} ({filteredTransactions.length}টি লেনদেন)
            </span>
            <div className="flex items-center gap-4">
              <span className="text-amber-700 font-bold font-mono">
                বকেয়া: ৳{periodPendingTaka.toLocaleString('bn-BD')}
              </span>
              <span className="text-emerald-900 font-black font-mono text-sm">
                সর্বমোট পরিশোধিত: ৳{periodCollectedTaka.toLocaleString('bn-BD')}
              </span>
            </div>
          </div>
        </div>

        {/* Refund Requests Section */}
        {(refundRequests.length > 0 || canRequestRefund || canApproveRefund) && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-sm font-bold text-slate-900">রিফান্ড অনুরোধ ও অনুমোদন ({refundRequests.length})</h3>
            </div>
            {refundRequests.length === 0 ? (
              <p className="text-xs text-slate-400">কোনো রিফান্ড অনুরোধ নেই।</p>
            ) : (
              <div className="space-y-2 text-xs">
                {refundRequests.map((rr) => (
                  <div
                    key={rr.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 tabular-nums">
                        <span className="font-mono font-bold text-slate-900">{rr.application_id}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-bold text-emerald-800">৳{rr.amount}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`text-[11px] font-bold ${
                            rr.status === 'approved'
                              ? 'text-emerald-700'
                              : rr.status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {rr.status === 'approved'
                            ? 'অনুমোদিত'
                            : rr.status === 'rejected'
                            ? 'প্রত্যাখ্যাত'
                            : 'অপেক্ষমাণ'}
                        </span>
                      </div>
                      <p className="text-slate-700">{rr.reason_bn}</p>
                      <p className="text-[11px] text-slate-500">আবেদনকারী কর্মকর্তা: {rr.requested_by_name_bn}</p>
                    </div>
                    {canApproveRefund && rr.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={refundBusy}
                          onClick={() => handleDecideRefund(rr, 'approved')}
                          className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                        >
                          অনুমোদন করুন
                        </button>
                        <button
                          type="button"
                          disabled={refundBusy}
                          onClick={() => handleDecideRefund(rr, 'rejected')}
                          className="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                        >
                          প্রত্যাখ্যান
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {refundModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form onSubmit={handleCreateRefund} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 text-xs">
              <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">
                নতুন ফি রিফান্ড অনুরোধ দাখিল
              </h3>
              <div>
                <label className="font-bold block mb-1">পরিশোধিত আবেদন নির্বাচন করুন *</label>
                <select
                  required
                  value={refundAppId}
                  onChange={(e) => setRefundAppId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  {paidAppsAll.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.tracking_no} — {a.applicant_name_bn} (৳{a.fee_amount})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">রিফান্ডের কারণ *</label>
                <textarea
                  rows={3}
                  required
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="যেমন: নাগরিক ভুলবশত দুইবার ফি পরিশোধ করেছেন..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={refundBusy}
                  className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold"
                >
                  {refundBusy ? 'দাখিল হচ্ছে...' : 'অনুরোধ পাঠান'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* Printable Custom-Date Statement Modal */}
      <PaymentStatementModal
        isOpen={statementOpen}
        onClose={() => setStatementOpen(false)}
        titleBn="পেমেন্ট ও রাজস্ব হিসাব বিবরণী"
        institution={currentUnit}
        isCrossUnit={isCrossUnit}
        userSession={userSession}
        startDate={startDate}
        endDate={endDate}
        transactions={filteredTransactions}
        refundRequests={refundRequests}
        methodFilterLabel={methodFilterLabel}
        statusFilterLabel={statusFilterLabel}
        onExportCsv={handleExportCsv}
      />
    </>
  );
};

export const HoldingTaxPanel: React.FC<
  SharedPanelProps & {
    holdingTaxes: HoldingTaxRecord[];
  }
> = ({ userSession, institutions, isCrossUnit, currentUnit, holdingTaxes, onSuccess, onError, onRefreshAll }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [holdingNo, setHoldingNo] = useState('');
  const [wardNo, setWardNo] = useState(1);
  const [ownerName, setOwnerName] = useState('');
  const [ownerMobile, setOwnerMobile] = useState('01700-000000');
  const [structureType, setStructureType] = useState('আধাপাকা বসতবাড়ি');
  const [annualTax, setAnnualTax] = useState(600);
  const [unitId, setUnitId] = useState(currentUnit.id);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handlePay = async (ht: HoldingTaxRecord) => {
    if (!userSession.token) return;
    setBusyId(ht.id);
    try {
      await api.payHoldingTax(userSession.token, ht.id);
      onSuccess(`হোল্ডিং নং ${ht.holding_no} এর কর সফলভাবে আদায় (PAID) হয়েছে।`);
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'হোল্ডিং কর আদায়ে সমস্যা হয়েছে।');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userSession.token) return;
    try {
      await api.createHoldingTax(userSession.token, {
        administrative_unit_id: isCrossUnit ? unitId : currentUnit.id,
        holding_no: holdingNo.trim(),
        ward_no: wardNo,
        owner_name_bn: ownerName.trim(),
        owner_mobile: ownerMobile.trim(),
        structure_type: structureType,
        annual_tax: annualTax,
      });
      setModalOpen(false);
      setHoldingNo('');
      setOwnerName('');
      onSuccess('নতুন হোল্ডিং ট্যাক্স অ্যাসেসমেন্ট সফলভাবে যুক্ত হয়েছে।');
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'হোল্ডিং যোগ ব্যর্থ হয়েছে।');
    }
  };

  const canReconcileTax = Boolean(userSession.permissions?.['payments.reconcile']);

  const columns: TableColumn<HoldingTaxRecord>[] = [
    {
      key: 'holding_no',
      header: 'হোল্ডিং নং',
      minWidth: '110px',
      stickyLeft: true,
      render: (ht) => <span className="font-mono font-bold text-slate-900">{ht.holding_no}</span>,
    },
    {
      key: 'ward',
      header: 'ওয়ার্ড',
      minWidth: '80px',
      render: (ht) => <span>{ht.ward_no} নং</span>,
    },
    {
      key: 'owner',
      header: 'মালিক',
      minWidth: '150px',
      render: (ht) => <span className="font-bold text-slate-900">{ht.owner_name_bn}</span>,
    },
    {
      key: 'structure',
      header: 'স্থাপনা',
      minWidth: '130px',
      render: (ht) => <span className="text-slate-600">{ht.structure_type}</span>,
    },
    {
      key: 'annual',
      header: 'বাৎসরিক কর',
      align: 'right',
      minWidth: '100px',
      render: (ht) => <span className="font-mono font-semibold">৳{ht.annual_tax}</span>,
    },
    {
      key: 'due',
      header: 'বকেয়া',
      align: 'right',
      minWidth: '95px',
      render: (ht) => <span className="font-mono font-bold text-amber-700">৳{ht.current_due}</span>,
    },
    {
      key: 'status',
      header: 'অবস্থা',
      align: 'center',
      minWidth: '95px',
      render: (ht) => (
        <span
          className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
            ht.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
          }`}
        >
          {ht.status === 'paid' ? 'পরিশোধিত' : 'বকেয়া'}
        </span>
      ),
    },
    ...(canReconcileTax
      ? [
          {
            key: 'action',
            header: 'পদক্ষেপ',
            align: 'right' as const,
            minWidth: '130px',
            hideInMobileCard: true,
            render: (ht: HoldingTaxRecord) =>
              ht.status !== 'paid' ? (
                <button
                  type="button"
                  disabled={busyId === ht.id}
                  onClick={() => handlePay(ht)}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-3 py-1 rounded text-[11px] flex items-center gap-1 ml-auto"
                >
                  <CreditCard className="w-3 h-3" />
                  <span>{busyId === ht.id ? '...' : 'কর আদায়'}</span>
                </button>
              ) : (
                <span className="text-emerald-700 font-semibold text-[11px]">সম্পন্ন</span>
              ),
          },
        ]
      : []),
  ];

  return (
    <div className="p-4 sm:p-6 space-y-5 min-w-0 max-w-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">হোল্ডিং ট্যাক্স রেজিস্ট্রি</h2>
          <p className="text-xs text-slate-500">বসতবাড়ি ও বাণিজ্যিক ভবনের মূল্যায়ন ও কর আদায়</p>
        </div>
        {canReconcileTax && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন হোল্ডিং যোগ</span>
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <ResponsiveDataTable
          data={holdingTaxes}
          columns={columns}
          rowKey={(ht) => ht.id}
          mobileCardTitle={(ht) => `হোল্ডিং #${ht.holding_no} — ${ht.owner_name_bn}`}
          mobileCardActions={(ht) =>
            canReconcileTax && ht.status !== 'paid' ? (
              <button
                type="button"
                onClick={() => handlePay(ht)}
                className="bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-[11px]"
              >
                কর আদায় (৳{ht.current_due})
              </button>
            ) : null
          }
        />
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">
              নতুন হোল্ডিং ট্যাক্স রেকর্ড যুক্ত করুন
            </h3>
            {isCrossUnit && (
              <div>
                <label className="font-bold block mb-1">প্রতিষ্ঠান</label>
                <select
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  {institutions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name_bn}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">হোল্ডিং নম্বর *</label>
                <input
                  type="text"
                  required
                  value={holdingNo}
                  onChange={(e) => setHoldingNo(e.target.value)}
                  placeholder="যেমন: ৩৫৪/ক"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">ওয়ার্ড নম্বর *</label>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={wardNo}
                  onChange={(e) => setWardNo(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
            </div>
            <div>
              <label className="font-bold block mb-1">মালিকের নাম *</label>
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">স্থাপনার ধরন</label>
                <input
                  type="text"
                  value={structureType}
                  onChange={(e) => setStructureType(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">বাৎসরিক কর (৳)</label>
                <input
                  type="number"
                  min={50}
                  value={annualTax}
                  onChange={(e) => setAnnualTax(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                />
              </div>
            </div>
            <div>
              <label className="font-bold block mb-1">মোবাইল নম্বর</label>
              <input
                type="text"
                value={ownerMobile}
                onChange={(e) => setOwnerMobile(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const TradeLicensePanel: React.FC<
  SharedPanelProps & {
    tradeLicenses: TradeLicenseRecord[];
  }
> = ({ userSession, institutions, isCrossUnit, currentUnit, tradeLicenses, onSuccess, onError, onRefreshAll }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [businessType, setBusinessType] = useState('ব্যবসা ও বিপণন');
  const [address, setAddress] = useState('সদর বাজার');
  const [feeAmount, setFeeAmount] = useState(500);
  const [unitId, setUnitId] = useState(currentUnit.id);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleRenew = async (tl: TradeLicenseRecord) => {
    if (!userSession.token) return;
    setBusyId(tl.id);
    try {
      await api.renewTradeLicense(userSession.token, tl.id);
      onSuccess(`ট্রেড লাইসেন্স ${tl.license_no} সফলভাবে ১ বছরের জন্য নবায়ন হয়েছে।`);
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'নবায়ন ব্যর্থ হয়েছে।');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userSession.token) return;
    try {
      await api.createTradeLicense(userSession.token, {
        administrative_unit_id: isCrossUnit ? unitId : currentUnit.id,
        business_name_bn: businessName.trim(),
        owner_name_bn: ownerName.trim(),
        business_type: businessType.trim(),
        address_bn: address.trim(),
        fee_amount: feeAmount,
      });
      setModalOpen(false);
      setBusinessName('');
      setOwnerName('');
      onSuccess('নতুন ট্রেড লাইসেন্স সফলভাবে ইস্যু করা হয়েছে।');
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'ট্রেড লাইসেন্স তৈরি ব্যর্থ হয়েছে।');
    }
  };

  const canManageTrade = Boolean(
    userSession.permissions?.['payments.reconcile'] || userSession.permissions?.['services.manage']
  );

  const columns: TableColumn<TradeLicenseRecord>[] = [
    {
      key: 'license_no',
      header: 'লাইসেন্স নং',
      minWidth: '125px',
      stickyLeft: true,
      render: (tl) => <span className="font-mono font-bold text-slate-900">{tl.license_no}</span>,
    },
    {
      key: 'business',
      header: 'প্রতিষ্ঠান',
      minWidth: '160px',
      render: (tl) => <span className="font-bold text-slate-900">{tl.business_name_bn}</span>,
    },
    {
      key: 'owner',
      header: 'মালিকের নাম',
      minWidth: '140px',
      render: (tl) => <span className="text-slate-800">{tl.owner_name_bn}</span>,
    },
    {
      key: 'type',
      header: 'ধরন',
      minWidth: '130px',
      render: (tl) => <span className="text-slate-600">{tl.business_type}</span>,
    },
    {
      key: 'expiry',
      header: 'মেয়াদ',
      align: 'center',
      minWidth: '100px',
      render: (tl) => <span className="font-mono">{tl.expiry_date}</span>,
    },
    {
      key: 'status',
      header: 'অবস্থা',
      align: 'center',
      minWidth: '90px',
      render: (tl) => (
        <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold text-[10px]">
          {tl.status === 'active' ? 'সক্রিয়' : tl.status}
        </span>
      ),
    },
    ...(canManageTrade
      ? [
          {
            key: 'action',
            header: 'পদক্ষেপ',
            align: 'right' as const,
            minWidth: '115px',
            hideInMobileCard: true,
            render: (tl: TradeLicenseRecord) => (
              <button
                type="button"
                disabled={busyId === tl.id}
                onClick={() => handleRenew(tl)}
                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-2.5 py-1 rounded text-[11px] flex items-center gap-1 ml-auto"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{busyId === tl.id ? '...' : 'নবায়ন'}</span>
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="p-4 sm:p-6 space-y-5 min-w-0 max-w-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">ট্রেড লাইসেন্স রেজিস্ট্রি</h2>
          <p className="text-xs text-slate-500">ব্যবসায়িক প্রতিষ্ঠান নিবন্ধন, লাইসেন্স ইস্যু ও নবায়ন</p>
        </div>
        {canManageTrade && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন লাইসেন্স ইস্যু</span>
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <ResponsiveDataTable
          data={tradeLicenses}
          columns={columns}
          rowKey={(tl) => tl.id}
          mobileCardTitle={(tl) => `${tl.business_name_bn} (${tl.license_no})`}
          mobileCardActions={(tl) =>
            canManageTrade ? (
              <button
                type="button"
                onClick={() => handleRenew(tl)}
                className="bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-[11px]"
              >
                ১ বছর নবায়ন করুন
              </button>
            ) : null
          }
        />
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleCreate} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">
              নতুন ট্রেড লাইসেন্স ইস্যু
            </h3>
            {isCrossUnit && (
              <div>
                <label className="font-bold block mb-1">প্রতিষ্ঠান</label>
                <select
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  {institutions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name_bn}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="font-bold block mb-1">ব্যবসা প্রতিষ্ঠানের নাম *</label>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="মেসার্স পদ্মা ট্রেডার্স"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">স্বত্বাধিকারীর নাম *</label>
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">ব্যবসার ধরন</label>
                <input
                  type="text"
                  value={businessType}
                  onChange={(e) => setBusinessType(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">লাইসেন্স ফি (৳)</label>
                <input
                  type="number"
                  min={100}
                  value={feeAmount}
                  onChange={(e) => setFeeAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                />
              </div>
            </div>
            <div>
              <label className="font-bold block mb-1">ঠিকানা</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold"
              >
                লাইসেন্স ইস্যু করুন
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const StaffPanel: React.FC<
  SharedPanelProps & {
    staff: StaffMember[];
  }
> = ({ userSession, institutions, isCrossUnit, canFinalApprove, currentUnit, staff, onSuccess, onError, onRefreshAll }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [nameBn, setNameBn] = useState('');
  const [designationBn, setDesignationBn] = useState('');
  const [role, setRole] = useState<UserRole>('union_service_operator');
  const [mobile, setMobile] = useState('01700-000000');
  const [deptBn, setDeptBn] = useState('সাধারণ শাখা');
  const [unitId, setUnitId] = useState(currentUnit.id);

  const handleToggleStatus = async (s: StaffMember) => {
    if (!userSession.token) return;
    try {
      const next = s.status === 'active' ? 'inactive' : 'active';
      await api.updateStaff(userSession.token, s.id, { status: next });
      onSuccess(`${s.name_bn} এর অবস্থা ${next === 'active' ? 'সক্রিয়' : 'নিষ্ক্রিয়'} করা হয়েছে।`);
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'স্ট্যাটাস পরিবর্তন ব্যর্থ।');
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userSession.token) return;
    try {
      await api.createStaff(userSession.token, {
        administrative_unit_id: isCrossUnit ? unitId : currentUnit.id,
        name_bn: nameBn.trim(),
        designation_bn: designationBn.trim(),
        role,
        mobile: mobile.trim(),
        ward_or_dept_bn: deptBn.trim(),
      });
      setModalOpen(false);
      setNameBn('');
      setDesignationBn('');
      onSuccess('নতুন কর্মকর্তা/কর্মচারী সফলভাবে নিবন্ধিত হয়েছে।');
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'কর্মকর্তা সংরক্ষণ ব্যর্থ হয়েছে।');
    }
  };

  const canManageStaff = Boolean(userSession.permissions?.['employees.manage']);

  const columns: TableColumn<StaffMember>[] = [
    {
      key: 'code',
      header: 'কর্মকর্তা কোড',
      minWidth: '115px',
      stickyLeft: true,
      render: (s) => <span className="font-mono font-bold text-emerald-900">{s.employee_code}</span>,
    },
    {
      key: 'name',
      header: 'নাম',
      minWidth: '150px',
      render: (s) => <span className="font-bold text-slate-900">{s.name_bn}</span>,
    },
    {
      key: 'designation',
      header: 'পদবি',
      minWidth: '140px',
      render: (s) => <span className="text-slate-700">{s.designation_bn}</span>,
    },
    {
      key: 'unit',
      header: 'প্রতিষ্ঠান',
      minWidth: '150px',
      render: (s) => (
        <span className="text-slate-600">
          {institutions.find((u) => u.id === s.administrative_unit_id)?.name_bn || s.administrative_unit_id}
        </span>
      ),
    },
    {
      key: 'ward_dept',
      header: 'শাখা / ওয়ার্ড',
      minWidth: '130px',
      render: (s) => <span className="text-slate-600">{s.ward_or_dept_bn || '—'}</span>,
    },
    {
      key: 'mobile',
      header: 'মোবাইল',
      minWidth: '115px',
      render: (s) => <span className="font-mono text-slate-700">{s.mobile}</span>,
    },
    {
      key: 'status',
      header: 'অবস্থা',
      align: 'center',
      minWidth: '90px',
      render: (s) => (
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
            s.status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
          }`}
        >
          {s.status === 'active' ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
        </span>
      ),
    },
    ...(canManageStaff
      ? [
          {
            key: 'action',
            header: 'পদক্ষেপ',
            align: 'right' as const,
            minWidth: '115px',
            hideInMobileCard: true,
            render: (s: StaffMember) => (
              <button
                type="button"
                onClick={() => handleToggleStatus(s)}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 font-bold text-[11px] flex items-center gap-1 ml-auto"
              >
                {s.status === 'active' ? (
                  <>
                    <UserX className="w-3 h-3 text-red-600" />
                    <span>নিষ্ক্রিয়</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-3 h-3 text-emerald-700" />
                    <span>সক্রিয়</span>
                  </>
                )}
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="p-4 sm:p-6 space-y-5 min-w-0 max-w-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">কর্মকর্তা ও কর্মচারী ব্যবস্থাপনা</h2>
          <p className="text-xs text-slate-500">ইউনিয়ন পরিষদভিত্তিক চেয়ারম্যান, সচিব ও ইউডিসি অপারেটরদের তালিকা</p>
        </div>
        {canManageStaff && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন কর্মকর্তা যোগ</span>
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <ResponsiveDataTable
          data={staff}
          columns={columns}
          rowKey={(s) => s.id}
          mobileCardTitle={(s) => `${s.name_bn} — ${s.designation_bn}`}
        />
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handleAddStaff} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">
              নতুন কর্মকর্তা / কর্মচারী যুক্ত করুন
            </h3>
            {isCrossUnit && (
              <div>
                <label className="font-bold block mb-1">প্রতিষ্ঠান</label>
                <select
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  {institutions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name_bn}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="font-bold block mb-1">পূর্ণ নাম (বাংলা) *</label>
              <input
                type="text"
                required
                value={nameBn}
                onChange={(e) => setNameBn(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">পদবি (বাংলা) *</label>
                <input
                  type="text"
                  required
                  value={designationBn}
                  onChange={(e) => setDesignationBn(e.target.value)}
                  placeholder="যেমন: ইউনিয়ন সেবা অপারেটর (UDC)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">সিস্টেম রোল</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="chairman">চেয়ারম্যান / অনুমোদনকারী কর্মকর্তা</option>
                    <option value="secretary">ইউনিয়ন পরিষদ সচিব</option>
                    <option value="union_service_operator">ইউনিয়ন সেবা অপারেটর (UDC)</option>
                  </select>
                </div>
              <div>
                <label className="font-bold block mb-1">মোবাইল</label>
                <input
                  type="text"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                />
              </div>
            </div>
            <div>
              <label className="font-bold block mb-1">শাখা / ওয়ার্ড</label>
              <input
                type="text"
                value={deptBn}
                onChange={(e) => setDeptBn(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const WardsAndNoticesPanel: React.FC<
  SharedPanelProps & {
    mode: 'wards_depts' | 'notices';
    wardsDepts: WardOrDepartment[];
    notices: Notice[];
  }
> = ({
  mode,
  userSession,
  institutions,
  isCrossUnit,
  canFinalApprove,
  currentUnit,
  wardsDepts,
  notices,
  onSuccess,
  onError,
  onRefreshAll,
}) => {
  // Ward/Dept modal
  const [wdModal, setWdModal] = useState(false);
  const [wdKind, setWdKind] = useState<'ward' | 'department'>('ward');
  const [wdCode, setWdCode] = useState('');
  const [wdName, setWdName] = useState('');
  const [wdHead, setWdHead] = useState('');
  const [wdMobile, setWdMobile] = useState('01700-000000');

  // Notice modal
  const [noticeModal, setNoticeModal] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeCat, setNoticeCat] = useState('সাধারণ বিজ্ঞপ্তি');
  const [noticeContent, setNoticeContent] = useState('');

  const handleAddWardDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userSession.token) return;
    try {
      await api.createWardOrDepartment(userSession.token, {
        administrative_unit_id: currentUnit.id,
        kind: wdKind,
        code_or_no: wdCode.trim() || 'NEW',
        name_bn: wdName.trim(),
        head_name_bn: wdHead.trim(),
        head_mobile: wdMobile.trim(),
      });
      setWdModal(false);
      setWdCode('');
      setWdName('');
      setWdHead('');
      onSuccess('নতুন ওয়ার্ড/বিভাগ সফলভাবে সংরক্ষিত হয়েছে।');
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ হয়েছে।');
    }
  };

  const handlePublishNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userSession.token) return;
    try {
      await api.createNotice(userSession.token, {
        administrative_unit_id: isCrossUnit ? undefined : currentUnit.id,
        title_bn: noticeTitle.trim(),
        category: noticeCat,
        content_bn: noticeContent.trim(),
      });
      setNoticeModal(false);
      setNoticeTitle('');
      setNoticeContent('');
      onSuccess('নতুন নোটিশ সফলভাবে প্রকাশিত হয়েছে।');
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'নোটিশ প্রকাশ ব্যর্থ হয়েছে।');
    }
  };

  const handleDeleteNotice = async (id: string) => {
    if (!userSession.token) return;
    try {
      await api.deleteNotice(userSession.token, id);
      onSuccess('নোটিশটি তালিকা থেকে অপসারণ করা হয়েছে।');
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'নোটিশ মোছা যায়নি।');
    }
  };

  if (mode === 'wards_depts') {
    const columns: TableColumn<WardOrDepartment>[] = [
      {
        key: 'code',
        header: 'কোড / নং',
        minWidth: '90px',
        stickyLeft: true,
        render: (w) => <span className="font-mono font-bold text-emerald-900">{w.code_or_no}</span>,
      },
      {
        key: 'kind',
        header: 'ধরন',
        minWidth: '90px',
        render: () => (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
            ওয়ার্ড
          </span>
        ),
      },
      {
        key: 'name',
        header: 'নাম',
        minWidth: '150px',
        render: (w) => <span className="font-bold text-slate-900">{w.name_bn}</span>,
      },
      {
        key: 'unit',
        header: 'প্রতিষ্ঠান',
        minWidth: '150px',
        render: (w) => (
          <span className="text-slate-600">
            {institutions.find((u) => u.id === w.administrative_unit_id)?.name_bn || w.administrative_unit_id}
          </span>
        ),
      },
      {
        key: 'head',
        header: 'দায়িত্বপ্রাপ্ত প্রধান',
        minWidth: '150px',
        render: (w) => <span className="font-semibold text-slate-800">{w.head_name_bn}</span>,
      },
      {
        key: 'mobile',
        header: 'মোবাইল',
        minWidth: '115px',
        render: (w) => <span className="font-mono text-slate-600">{w.head_mobile}</span>,
      },
      {
        key: 'count',
        header: 'খানা / জনবল',
        align: 'right',
        minWidth: '95px',
        render: (w) => <span className="font-mono font-bold">{w.households_or_staff_count}</span>,
      },
    ];

    return (
      <div className="p-4 sm:p-6 space-y-5 min-w-0 max-w-full">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">ইউনিয়ন ওয়ার্ড ব্যবস্থাপনা</h2>
            <p className="text-xs text-slate-500">
              পাবনা সদর উপজেলার ১০টি ইউনিয়ন পরিষদের ওয়ার্ডভিত্তিক কাঠামো (প্রতি ইউনিয়নে ৯টি ওয়ার্ড)
            </p>
          </div>
          {Boolean(
            userSession.permissions?.['employees.assign_department'] ||
              userSession.permissions?.['employees.manage']
          ) && (
            <button
              type="button"
              onClick={() => setWdModal(true)}
              className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>নতুন ওয়ার্ড যোগ</span>
            </button>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <ResponsiveDataTable
            data={wardsDepts}
            columns={columns}
            rowKey={(w) => w.id}
            mobileCardTitle={(w) => `${w.name_bn} (${w.code_or_no})`}
          />
        </div>

        {wdModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <form onSubmit={handleAddWardDept} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 text-xs">
              <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">
                নতুন ওয়ার্ড যুক্ত করুন
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">ধরন</label>
                  <select
                    value={wdKind}
                    onChange={(e) => setWdKind(e.target.value as 'ward' | 'department')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="ward">ইউনিয়ন ওয়ার্ড</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold block mb-1">ওয়ার্ড নং</label>
                  <input
                    type="text"
                    required
                    value={wdCode}
                    onChange={(e) => setWdCode(e.target.value)}
                    placeholder="যেমন: W-09"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold block mb-1">ওয়ার্ডের নাম *</label>
                <input
                  type="text"
                  required
                  value={wdName}
                  onChange={(e) => setWdName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">দায়িত্বপ্রাপ্ত প্রধানের নাম *</label>
                <input
                  type="text"
                  required
                  value={wdHead}
                  onChange={(e) => setWdHead(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">মোবাইল</label>
                <input
                  type="text"
                  value={wdMobile}
                  onChange={(e) => setWdMobile(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWdModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold"
                >
                  সংরক্ষণ করুন
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  const canManageNotices = Boolean(userSession.permissions?.['notices.manage']);

  // NOTICES PANEL
  return (
    <div className="p-4 sm:p-6 space-y-5 min-w-0 max-w-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">নোটিশ ও প্রজ্ঞাপন ব্যবস্থাপনা</h2>
          <p className="text-xs text-slate-500">নাগরিক পোর্টালে প্রদর্শিত বিজ্ঞপ্তি প্রকাশ ও হালনাগাদ</p>
        </div>
        {canManageNotices && (
          <button
            type="button"
            onClick={() => setNoticeModal(true)}
            className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>নতুন নোটিশ প্রকাশ</span>
          </button>
        )}
      </div>

      <div className="space-y-3">
        {notices.map((n) => (
          <div key={n.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs space-y-2">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="bg-emerald-50 text-emerald-800 font-bold px-2.5 py-0.5 rounded border border-emerald-200">
                  {n.category}
                </span>
                <span className="font-mono text-slate-500">{n.published_at}</span>
              </div>
              {canManageNotices && (
                <button
                  type="button"
                  onClick={() => handleDeleteNotice(n.id)}
                  className="text-red-600 hover:text-red-800 p-1 rounded"
                  title="মুছুন"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
            <h4 className="font-bold text-slate-900 text-sm">{n.title_bn}</h4>
            <p className="text-xs text-slate-600 leading-relaxed">{n.content_bn}</p>
          </div>
        ))}
      </div>

      {noticeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form onSubmit={handlePublishNotice} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-3 text-xs">
            <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">
              নতুন সরকারি বিজ্ঞপ্তি প্রকাশ করুন
            </h3>
            <div>
              <label className="font-bold block mb-1">বিজ্ঞপ্তির শিরোনাম *</label>
              <input
                type="text"
                required
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">শ্রেণি</label>
              <select
                value={noticeCat}
                onChange={(e) => setNoticeCat(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white"
              >
                <option value="সাধারণ বিজ্ঞপ্তি">সাধারণ বিজ্ঞপ্তি</option>
                <option value="ট্রেড লাইসেন্স">ট্রেড লাইসেন্স</option>
                <option value="হোল্ডিং ট্যাক্স">হোল্ডিং ট্যাক্স</option>
                <option value="নতুন সেবা">নতুন সেবা</option>
              </select>
            </div>
            <div>
              <label className="font-bold block mb-1">বিস্তারিত বিবরণ *</label>
              <textarea
                rows={4}
                required
                value={noticeContent}
                onChange={(e) => setNoticeContent(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNoticeModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-700 text-white font-bold"
              >
                প্রকাশ করুন
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const ReportsAndSettingsPanel: React.FC<
  SharedPanelProps & {
    mode: 'reports' | 'services_config' | 'settings';
    templates: CertificateTemplate[];
    events: CertificateEvent[];
    verificationLogs: CertificateVerificationLog[];
    inquiries: ContactInquiry[];
    rolePermissions: RolePermissionEntry[];
    systemSettings: SystemSettings | null;
    services: Service[];
  }
> = ({
  mode,
  userSession,
  institutions,
  isCrossUnit,
  canFinalApprove,
  currentUnit,
  templates,
  events,
  verificationLogs,
  inquiries,
  rolePermissions,
  systemSettings,
  services,
  onSuccess,
  onError,
  onRefreshAll,
}) => {
  const [instPhone, setInstPhone] = useState(currentUnit.contact_phone);
  const [instEmail, setInstEmail] = useState(currentUnit.contact_email);
  const [instAddress, setInstAddress] = useState(currentUnit.office_address_bn);
  const [instHead, setInstHead] = useState(currentUnit.chairman_or_mayor_name_bn);
  const [instSec, setInstSec] = useState(currentUnit.secretary_or_ceo_name_bn);

  const [platName, setPlatName] = useState(systemSettings?.platform_name_bn || 'PottoyonBD');
  const [supPhone, setSupPhone] = useState(systemSettings?.support_phone || '০১৭০০-০০০০০০');
  const [supEmail, setSupEmail] = useState(systemSettings?.support_email || 'info@pottoyonbd.gov.bd');
  const [allowOnline, setAllowOnline] = useState(systemSettings?.allow_online_applications ?? true);
  const [autoSms, setAutoSms] = useState(systemSettings?.auto_sms_notifications ?? true);

  const [selectedFeeUnitId, setSelectedFeeUnitId] = useState<string>(
    userSession.administrative_unit_id || currentUnit.id
  );
  const [editingFee, setEditingFee] = useState<Record<string, number>>({});
  const [savingServiceId, setSavingServiceId] = useState<string | null>(null);
  const [savingAllFees, setSavingAllFees] = useState<boolean>(false);

  const isSuperAdmin = userSession.role === 'super_admin';
  const feeTargetUnitId = isCrossUnit
    ? selectedFeeUnitId || currentUnit.id
    : userSession.administrative_unit_id || currentUnit.id;
  const feeTargetUnit =
    institutions.find((u) => u.id === feeTargetUnitId) || currentUnit;

  const canManageInstitution = Boolean(userSession.permissions?.['settings.manage']);
  const canManageGlobalSettings = userSession.permissions?.['settings.manage'] === 'global';
  const canManageRoles = Boolean(userSession.permissions?.['roles.manage']);
  const canManageBackups = Boolean(userSession.permissions?.['backups.manage']);
  const canConfigureServices = Boolean(
    userSession.role === 'chairman' ||
      userSession.permissions?.['services.configure_fees'] ||
      userSession.permissions?.['services.manage']
  );

  const handleSaveInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userSession.token) return;
    try {
      await api.updateInstitution(userSession.token, currentUnit.id, {
        contact_phone: instPhone,
        contact_email: instEmail,
        office_address_bn: instAddress,
        chairman_or_mayor_name_bn: instHead,
        secretary_or_ceo_name_bn: instSec,
      });
      onSuccess(`${currentUnit.name_bn} এর দাপ্তরিক তথ্য সফলভাবে হালনাগাদ হয়েছে।`);
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'হালনাগাদ ব্যর্থ হয়েছে।');
    }
  };

  const handleSaveSystemSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userSession.token) return;
    try {
      await api.updateSystemSettings(userSession.token, {
        platform_name_bn: platName,
        support_phone: supPhone,
        support_email: supEmail,
        allow_online_applications: allowOnline,
        auto_sms_notifications: autoSms,
      });
      onSuccess('প্ল্যাটফর্ম সিস্টেম সেটিংস সফলভাবে সংরক্ষিত হয়েছে।');
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'সেটিংস সংরক্ষণ ব্যর্থ হয়েছে।');
    }
  };

  const handleTogglePermission = async (
    entry: RolePermissionEntry,
    field: keyof Omit<RolePermissionEntry, 'role' | 'label_bn' | 'scope_bn'>
  ) => {
    if (!userSession.token || !isSuperAdmin) return;
    try {
      await api.updateRolePermission(userSession.token, entry.role, {
        [field]: !entry[field],
      });
      onSuccess(`${entry.label_bn} এর পারমিশন হালনাগাদ করা হয়েছে।`);
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'পারমিশন পরিবর্তন ব্যর্থ হয়েছে।');
    }
  };

  const getEditKey = (srvId: string) => `${feeTargetUnitId}:${srvId}`;

  const handleUpdateServiceFee = async (srv: Service) => {
    if (!userSession.token) return;
    const key = getEditKey(srv.id);
    const currentUnionFee = getServiceFeeForUnit(srv, feeTargetUnitId);
    const fee = editingFee[key] ?? currentUnionFee;
    setSavingServiceId(srv.id);
    try {
      await api.updateService(userSession.token, srv.id, {
        default_fee: fee,
        unit_id: feeTargetUnitId,
      });
      onSuccess(
        `${feeTargetUnit.name_bn}-এর জন্য "${srv.name_bn}" সেবার ফি ৳${fee} নির্ধারিত হয়েছে (অন্য ইউনিয়নের ফি অপরিবর্তিত)।`
      );
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'সেবা ফি পরিবর্তন ব্যর্থ হয়েছে।');
    } finally {
      setSavingServiceId(null);
    }
  };

  const handleSaveAllEditedFees = async () => {
    if (!userSession.token) return;
    const prefix = `${feeTargetUnitId}:`;
    const entries = Object.entries(editingFee).filter(([k]) => k.startsWith(prefix));
    if (entries.length === 0) return;
    setSavingAllFees(true);
    try {
      for (const [k, feeVal] of entries) {
        const srvId = k.slice(prefix.length);
        await api.updateService(userSession.token, srvId, {
          default_fee: feeVal,
          unit_id: feeTargetUnitId,
        });
      }
      onSuccess(
        `${feeTargetUnit.name_bn}-এর পরিবর্তিত ${entries.length}টি সেবার ফি সফলভাবে সংরক্ষিত হয়েছে।`
      );
      await onRefreshAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'সেবা ফি সংরক্ষণ ব্যর্থ হয়েছে।');
    } finally {
      setSavingAllFees(false);
    }
  };

  if (mode === 'services_config') {
    const editedCountForUnion = Object.keys(editingFee).filter((k) =>
      k.startsWith(`${feeTargetUnitId}:`)
    ).length;

    const srvCols: TableColumn<Service>[] = [
      {
        key: 'name',
        header: 'সেবার নাম',
        minWidth: '190px',
        stickyLeft: true,
        render: (s) => (
          <div>
            <div className="font-bold text-slate-900">{s.name_bn}</div>
            <div className="text-[10px] text-slate-500">{s.name_en}</div>
          </div>
        ),
      },
      {
        key: 'union',
        header: 'প্রযোজ্য ইউনিয়ন',
        minWidth: '170px',
        render: () => (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
            {feeTargetUnit.name_bn}
          </span>
        ),
      },
      {
        key: 'days',
        header: 'নিষ্পত্তি সময়',
        minWidth: '100px',
        render: (s) => <span className="font-mono">{s.delivery_time_days} কর্মদিবস</span>,
      },
      {
        key: 'fee',
        header: `${feeTargetUnit.name_bn} ফি (৳)`,
        minWidth: '150px',
        render: (s) => {
          const key = getEditKey(s.id);
          const unionFee = getServiceFeeForUnit(s, feeTargetUnitId);
          return (
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-500">৳</span>
              <input
                type="number"
                min={0}
                disabled={!canConfigureServices}
                value={editingFee[key] ?? unionFee}
                onChange={(e) =>
                  setEditingFee((prev) => ({
                    ...prev,
                    [key]: Math.max(0, Number(e.target.value)),
                  }))
                }
                className="w-24 px-2.5 py-1.5 border border-emerald-300 focus:border-emerald-600 rounded-lg font-mono font-bold text-xs bg-white text-slate-900"
              />
            </div>
          );
        },
      },
      {
        key: 'authority',
        header: 'অনুমোদনকারী',
        minWidth: '160px',
        render: (s) => <span className="text-slate-600">{s.approval_authority_bn}</span>,
      },
      {
        key: 'save',
        header: 'সংরক্ষণ',
        align: 'right',
        minWidth: '110px',
        render: (s) =>
          canConfigureServices ? (
            <button
              type="button"
              disabled={savingServiceId === s.id}
              onClick={() => handleUpdateServiceFee(s)}
              className="bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold px-3 py-1.5 rounded-lg text-[11px] cursor-pointer"
            >
              {savingServiceId === s.id ? 'সংরক্ষণ হচ্ছে...' : 'ফি আপডেট'}
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">শুধুমাত্র দেখুন</span>
          ),
      },
    ];

    return (
      <div className="p-4 sm:p-6 space-y-5 min-w-0 max-w-full">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold bg-emerald-100 text-emerald-900 px-2.5 py-0.5 rounded-md">
                ইউনিয়নভিত্তিক স্বতন্ত্র ফি ব্যবস্থাপনা
              </span>
              <span className="text-[11px] font-bold text-slate-500">
                মোট সেবা: {services.length}টি
              </span>
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              {feeTargetUnit.name_bn} — সেবা ও সরকারি ফি নির্ধারণ
            </h2>
            <p className="text-xs text-slate-600">
              চেয়ারম্যান শুধুমাত্র তাঁর নিজ ইউনিয়নের সেবা ফি পরিবর্তন করতে পারবেন। এখানে কোনো সেবার ফি পরিবর্তন করলে অন্য কোনো ইউনিয়নের ফি পরিবর্তন হবে না; নিজ নিজ ইউনিয়নে নিজ নিজ ফি কার্যকর থাকবে।
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {isCrossUnit ? (
              <div className="flex items-center gap-2 text-xs">
                <label className="font-bold text-slate-700">ইউনিয়ন নির্বাচন:</label>
                <select
                  value={feeTargetUnitId}
                  onChange={(e) => setSelectedFeeUnitId(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-xl bg-white font-bold text-emerald-950"
                >
                  {institutions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name_bn}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">
                আপনার নির্ধারিত ইউনিয়ন: {feeTargetUnit.name_bn}
              </div>
            )}

            {canConfigureServices && editedCountForUnion > 0 && (
              <button
                type="button"
                disabled={savingAllFees}
                onClick={handleSaveAllEditedFees}
                className="bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingAllFees
                    ? 'সংরক্ষণ হচ্ছে...'
                    : `পরিবর্তিত সকল ফি সংরক্ষণ (${editedCountForUnion})`}
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <ResponsiveDataTable
            data={services}
            columns={srvCols}
            rowKey={(s) => s.id}
            mobileCardTitle={(s) =>
              `${s.name_bn} — ৳${getServiceFeeForUnit(s, feeTargetUnitId)}`
            }
          />
        </div>
      </div>
    );
  }

  if (mode === 'settings') {
    return (
      <div className="p-4 sm:p-6 space-y-6 min-w-0 max-w-full">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">প্রতিষ্ঠান, রোল পারমিশন ও সিস্টেম সেটিংস</h2>
            <p className="text-xs text-slate-500">দাপ্তরিক যোগাযোগ তথ্য, ভূমিকা ভিত্তিক প্রবেশাধিকার ও নিরাপত্তা নীতিমালা</p>
          </div>
          {canManageBackups && userSession.token && (
            <a
              href={api.getBackupExportUrl(userSession.token)}
              download={`PottoyonBD_Backup_${new Date().toISOString().slice(0, 10)}.json`}
              className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>সিস্টেম ব্যাকআপ ডাউনলোড (JSON)</span>
            </a>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Institution Contact Settings */}
          <form
            onSubmit={handleSaveInstitution}
            className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
              {currentUnit.name_bn} — প্রাতিষ্ঠানিক প্রোফাইল
            </h3>
            <div>
              <label className="font-bold block mb-1">প্রধান কর্মকর্তা ({currentUnit.chairman_or_mayor_title_bn})</label>
              <input
                type="text"
                disabled={!canManageInstitution}
                value={instHead}
                onChange={(e) => setInstHead(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">{currentUnit.secretary_or_ceo_title_bn}</label>
              <input
                type="text"
                disabled={!canManageInstitution}
                value={instSec}
                onChange={(e) => setInstSec(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl disabled:bg-slate-50"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">ফোন নম্বর</label>
                <input
                  type="text"
                  disabled={!canManageInstitution}
                  value={instPhone}
                  onChange={(e) => setInstPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">ইমেইল</label>
                <input
                  type="email"
                  disabled={!canManageInstitution}
                  value={instEmail}
                  onChange={(e) => setInstEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl disabled:bg-slate-50"
                />
              </div>
            </div>
            <div>
              <label className="font-bold block mb-1">কার্যালয়ের ঠিকানা</label>
              <input
                type="text"
                disabled={!canManageInstitution}
                value={instAddress}
                onChange={(e) => setInstAddress(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl disabled:bg-slate-50"
              />
            </div>
            {canManageInstitution ? (
              <button
                type="submit"
                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 py-2 rounded-xl flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>প্রতিষ্ঠানের তথ্য সংরক্ষণ</span>
              </button>
            ) : (
              <div className="p-2.5 bg-slate-50 rounded-lg text-slate-500 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>পরিবর্তনের অধিকার কেবল অনুমোদিত প্রশাসকের।</span>
              </div>
            )}
          </form>

          {/* System Settings */}
          <form
            onSubmit={handleSaveSystemSettings}
            className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
              সিস্টেম ও নিরাপত্তা সেটিংস {canManageGlobalSettings ? '' : '(কেবল সুপার অ্যাডমিন সম্পাদনাযোগ্য)'}
            </h3>
            <div>
              <label className="font-bold block mb-1">প্ল্যাটফর্ম নাম</label>
              <input
                type="text"
                disabled={!canManageGlobalSettings}
                value={platName}
                onChange={(e) => setPlatName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl disabled:bg-slate-50"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold block mb-1">সাপোর্ট হটলাইন</label>
                <input
                  type="text"
                  disabled={!canManageGlobalSettings}
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">অফিসিয়াল ইমেইল</label>
                <input
                  type="email"
                  disabled={!canManageGlobalSettings}
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl disabled:bg-slate-50"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 font-semibold text-slate-800 pt-1">
              <input
                type="checkbox"
                disabled={!canManageGlobalSettings}
                checked={allowOnline}
                onChange={(e) => setAllowOnline(e.target.checked)}
              />
              <span>অনলাইন নাগরিক আবেদন গ্রহণ সচল রাখুন</span>
            </label>
            <label className="flex items-center gap-2 font-semibold text-slate-800">
              <input
                type="checkbox"
                disabled={!canManageGlobalSettings}
                checked={autoSms}
                onChange={(e) => setAutoSms(e.target.checked)}
              />
              <span>সনদ অনুমোদন ও ইস্যুতে স্বয়ংক্রিয় SMS নোটিফিকেশন</span>
            </label>
            {canManageGlobalSettings && (
              <button
                type="submit"
                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 py-2 rounded-xl flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>সিস্টেম সেটিংস সংরক্ষণ</span>
              </button>
            )}
          </form>
        </div>

        {/* Role & Permission Matrix */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">রোল ও অনুমতি ম্যাট্রিক্স (RBAC Permission Matrix)</h3>
          </div>
          <div className="horizontal-scroll-table">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 min-w-[160px]">ভূমিকা (Role)</th>
                  <th className="py-2.5 px-3 min-w-[130px]">পরিধি</th>
                  <th className="py-2.5 px-3 text-center">যাচাই</th>
                  <th className="py-2.5 px-3 text-center">ফরোয়ার্ড</th>
                  <th className="py-2.5 px-3 text-center">চূড়ান্ত অনুমোদন</th>
                  <th className="py-2.5 px-3 text-center">বাতিল/পুনঃইস্যু</th>
                  <th className="py-2.5 px-3 text-center">রাজস্ব</th>
                  <th className="py-2.5 px-3 text-center">কর্মকর্তা ব্যবস্থাপনা</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rolePermissions.map((rp) => (
                  <tr key={rp.role} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-bold text-slate-900">{rp.label_bn}</td>
                    <td className="py-2.5 px-3 text-slate-600">{rp.scope_bn}</td>
                    {(
                      [
                        'can_verify_applications',
                        'can_forward_applications',
                        'can_final_approve',
                        'can_revoke_certificate',
                        'can_manage_revenue',
                        'can_manage_staff',
                      ] as const
                    ).map((field) => (
                      <td key={field} className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          disabled={!canManageRoles && !isSuperAdmin}
                          onClick={() => handleTogglePermission(rp, field)}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            rp[field]
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {rp[field] ? '✓ অনুমোদিত' : '—'}
                        </button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // REPORTS & AUDIT MODE
  const eventCols: TableColumn<CertificateEvent>[] = [
    {
      key: 'event_type',
      header: 'ইভেন্ট',
      minWidth: '140px',
      stickyLeft: true,
      render: (ev) => <span className="font-mono font-bold text-emerald-800">{ev.event_type}</span>,
    },
    {
      key: 'actor',
      header: 'কর্মকর্তা ও পদবি',
      minWidth: '180px',
      render: (ev) => (
        <div>
          <span className="font-semibold text-slate-900">{ev.actor_name_bn}</span>{' '}
          <span className="text-slate-400 font-mono text-[10px]">({ev.actor_role})</span>
        </div>
      ),
    },
    {
      key: 'cert',
      header: 'সনদ আইডি',
      minWidth: '140px',
      render: (ev) => <span className="font-mono text-[11px] text-slate-600">{ev.certificate_id}</span>,
    },
    {
      key: 'time',
      header: 'সময়',
      minWidth: '150px',
      render: (ev) => (
        <span className="font-mono text-[11px] text-slate-500">
          {new Date(ev.created_at).toLocaleString('bn-BD')}
        </span>
      ),
    },
  ];

  const scanCols: TableColumn<CertificateVerificationLog>[] = [
    {
      key: 'status',
      header: 'ফলাফল',
      minWidth: '100px',
      render: (vl) => (
        <span
          className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
            vl.result_status === 'valid'
              ? 'bg-emerald-100 text-emerald-800'
              : vl.result_status === 'revoked'
              ? 'bg-red-100 text-red-800'
              : 'bg-amber-100 text-amber-800'
          }`}
        >
          {vl.result_status}
        </span>
      ),
    },
    {
      key: 'hash',
      header: 'টোকেন হ্যাশ (Prefix)',
      minWidth: '150px',
      render: (vl) => <span className="font-mono text-slate-700">{vl.token_hash_prefix}...</span>,
    },
    {
      key: 'ip',
      header: 'আইপি ঠিকানা',
      minWidth: '120px',
      render: (vl) => <span className="font-mono text-slate-600">{vl.ip_address}</span>,
    },
    {
      key: 'time',
      header: 'সময়',
      minWidth: '150px',
      render: (vl) => (
        <span className="font-mono text-slate-500">
          {new Date(vl.verified_at).toLocaleString('bn-BD')}
        </span>
      ),
    },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-6 min-w-0 max-w-full">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">রিপোর্ট, টেমপ্লেট ও অডিট লগ</h2>
          <p className="text-xs text-slate-500">
            সনদ ইস্যু, বাতিল, পুনঃইস্যু, অনুমোদন ও কিউআর যাচাইকরণের পূর্ণাঙ্গ অডিট ট্রেইল
          </p>
        </div>
        <button
          type="button"
          onClick={() => onRefreshAll()}
          className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-2xs"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>অডিট লগ রিফ্রেশ</span>
        </button>
      </div>

      {/* Active Templates */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">সক্রিয় A4 সনদ টেমপ্লেটসমূহ</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {templates.map((tpl) => (
            <div key={tpl.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-emerald-800">{tpl.id}</span>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold">
                  {tpl.version}
                </span>
              </div>
              <div className="font-bold text-slate-900">{tpl.name_bn}</div>
              <div className="text-[11px] text-slate-500">
                মেয়াদ: {tpl.default_validity_days ? `${tpl.default_validity_days} দিন` : 'স্থায়ী'}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Certificate Events Audit Trail */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">সনদ ও অনুমোদন অডিট লগ ({events.length})</h3>
        </div>
        <ResponsiveDataTable
          data={events.slice(0, 30)}
          columns={eventCols}
          rowKey={(ev) => ev.id}
          mobileCardTitle={(ev) => `${ev.event_type} — ${ev.actor_name_bn}`}
        />
      </div>

      {/* Verification Scan Logs */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">QR যাচাইকরণ লগ ({verificationLogs.length})</h3>
        </div>
        <ResponsiveDataTable
          data={verificationLogs.slice(0, 30)}
          columns={scanCols}
          rowKey={(vl) => vl.id}
          mobileCardTitle={(vl) => `${vl.result_status.toUpperCase()} (${vl.ip_address})`}
        />
      </div>

      {/* Contact Inquiries for Upazila / Super Admin */}
      {isCrossUnit && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">নাগরিক যোগাযোগ ও জিজ্ঞাসা ({inquiries.length})</h3>
          {inquiries.length === 0 ? (
            <p className="text-xs text-slate-400">কোনো নাগরিক বার্তা জমা পড়েনি।</p>
          ) : (
            <div className="space-y-2">
              {inquiries.map((inq) => (
                <div key={inq.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs space-y-1">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>
                      {inq.name} (<span className="font-mono">{inq.phone}</span>) — {inq.subject}
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono">
                      {new Date(inq.created_at).toLocaleString('bn-BD')}
                    </span>
                  </div>
                  <p className="text-slate-600">{inq.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
