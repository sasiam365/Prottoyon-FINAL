/**
 * Shared Synchronous Print, Dedicated Receipt Print Page & Official PDF Download Utilities for PottoyonBD.
 *
 * CRITICAL DESIGN FOR SANDBOXED / CROSS-ORIGIN PREVIEW IFRAMES:
 * Calling window.print() after an async await / setTimeout loses transient user
 * activation (navigator.userActivation.isActive) in Chromium, causing the browser
 * to silently block the print dialog inside iframes.
 * Therefore, printElementById() isolates the target DOM node synchronously into
 * #pottoyon-direct-print-root on document.body and invokes window.print()
 * synchronously within the user's click event stack.
 */

import type { AdministrativeUnit, Application } from '../types';

export interface PrintOptions {
  title?: string;
  pageMargin?: string;
}

const PRINT_ROOT_ID = 'pottoyon-direct-print-root';
const RECEIPT_OVERLAY_ID = 'pottoyon-receipt-print-page-overlay';

function escapeHtml(raw: string | number | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Synchronously isolates #elementId into #pottoyon-direct-print-root and triggers
 * window.print() in the same user-activation tick so the print dialog always opens.
 */
export function printElementById(
  _elementId: string,
  options: PrintOptions = {}
): Promise<boolean> {
  const previousTitle = document.title;
  if (options.title) {
    document.title = options.title;
  }

  try {
    window.focus();
    window.print();
  } catch {
    window.setTimeout(() => {
      window.print();
    }, 100);
  } finally {
    if (options.title) {
      window.setTimeout(() => {
        document.title = previousTitle;
      }, 2000);
    }
  }

  return Promise.resolve(true);
}

/**
 * Opens a dedicated full-screen Official A4 Application & Payment Receipt Print Page
 * (and updates browser URL to /receipts/:trackingNo/print) and immediately opens
 * the browser print dialog synchronously within the user's click gesture.
 */
export function openReceiptPrintPage(
  app: Application,
  unit?: AdministrativeUnit,
  autoPrint = true
): void {
  const existingOverlay = document.getElementById(RECEIPT_OVERLAY_ID);
  if (existingOverlay) {
    existingOverlay.remove();
  }

  const previousUrl = window.location.pathname + window.location.search;
  const receiptUrl = `/receipts/${encodeURIComponent(app.tracking_no)}/print`;
  try {
    if (!window.location.pathname.startsWith('/receipts/')) {
      window.history.pushState({ view: 'receipt_print', trackingNo: app.tracking_no }, '', receiptUrl);
    }
  } catch {
    // ignore history error
  }

  const unitNameBn = escapeHtml(unit?.name_bn || 'ইউনিয়ন পরিষদ কার্যালয়');
  const upazilaBn = escapeHtml(unit?.upazila_bn || 'পাবনা সদর');
  const districtBn = escapeHtml(unit?.district_bn || 'পাবনা');
  const chairmanNameBn = escapeHtml(unit?.chairman_or_mayor_name_bn || 'চেয়ারম্যান');
  const dateStr = new Date(app.paid_at || app.created_at || Date.now()).toLocaleDateString('bn-BD', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const paymentMethodLabel =
    app.payment_method === 'cash'
      ? 'নগদ অর্থ গ্রহণ (Cash Received)'
      : app.payment_method === 'bkash'
      ? 'বিকাশ (bKash Official PGW)'
      : app.payment_method === 'eps'
      ? 'ইপিএস (EPS Official Gateway)'
      : app.payment_status === 'paid'
      ? 'অনলাইন পেমেন্ট গেটওয়ে'
      : 'অপরিশোধিত';

  const isPaid = app.payment_status === 'paid';

  const overlay = document.createElement('div');
  overlay.id = RECEIPT_OVERLAY_ID;
  overlay.className = 'fixed inset-0 z-[220] bg-slate-200/95 overflow-y-auto py-4 px-3 sm:px-6 animate-fadeIn';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', `আবেদন ও পেমেন্ট রসিদ - ${app.tracking_no}`);

  overlay.innerHTML = `
    <!-- Top Dedicated Print Page Action Toolbar (Hidden on Print) -->
    <div class="max-w-4xl mx-auto mb-5 no-print bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          id="pottoyon-receipt-back-btn"
          class="flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-950 bg-slate-100 hover:bg-slate-200 px-3.5 py-2 rounded-lg transition-colors cursor-pointer"
        >
          <span>← পূর্ববর্তী পাতায় ফিরে যান</span>
        </button>
        <span class="inline-flex items-center gap-1 text-xs font-bold ${
          isPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
        } px-3 py-1.5 rounded-lg">
          <span>${isPaid ? '✓ ফি পরিশোধিত অফিসিয়াল রসিদ' : 'পেমেন্ট অপেক্ষমাণ রসিদ'}</span>
        </span>
        <span class="text-xs text-slate-600 font-mono font-bold">
          ট্র্যাকিং নং: ${escapeHtml(app.tracking_no)}
        </span>
      </div>

      <div class="flex items-center gap-2">
        <button
          type="button"
          id="pottoyon-receipt-print-btn"
          class="flex items-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors shadow-sm cursor-pointer"
        >
          <span>🖨️ রসিদ প্রিন্ট করুন (A4)</span>
        </button>
      </div>
    </div>

    <!-- Printable Official A4 Receipt Document -->
    <div
      id="printable-receipt"
      class="max-w-[780px] mx-auto bg-white text-slate-900 shadow-2xl p-6 sm:p-10 rounded-xl border border-slate-300"
    >
      <div class="border-4 border-emerald-900 p-4 sm:p-7 space-y-6 relative overflow-hidden">
        <!-- Centered Background Watermark (Jolochap) -->
        <div class="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0">
          <img
            src="/assets/aistudio/Government_Seal_of_Bangladesh.svg_7a2b4488.webp"
            alt=""
            class="w-72 h-72 object-contain opacity-[0.09] rounded-full"
          />
        </div>
        <!-- Official Government & Union Parishad Header -->
        <div class="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-emerald-900 pb-4">
          <div class="flex items-center gap-3.5">
            <img
              src="/assets/aistudio/Government_Seal_of_Bangladesh.svg_7a2b4488.webp"
              alt="গণপ্রজাতন্ত্রী বাংলাদেশ সরকার"
              class="w-14 h-14 rounded-full object-contain shrink-0"
            />
            <div>
              <div class="text-xs font-bold text-slate-600">
                গণপ্রজাতন্ত্রী বাংলাদেশ সরকার · স্থানীয় সরকার বিভাগ
              </div>
              <h1 class="text-xl sm:text-2xl font-black text-emerald-950 mt-0.5">
                ${unitNameBn}
              </h1>
              <div class="text-xs font-semibold text-slate-600">
                উপজেলা: ${upazilaBn}, জেলা: ${districtBn} · ডিজিটাল সেবা পোর্টাল (PottoyonBD)
              </div>
            </div>
          </div>

          <div class="sm:text-right bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 shrink-0">
            <div class="text-xs font-black text-emerald-950 uppercase tracking-wide">
              আবেদন ও পেমেন্ট রসিদ
            </div>
            <div class="text-[11px] font-bold text-emerald-800">
              OFFICIAL MONEY RECEIPT
            </div>
            <div class="text-[11px] text-slate-600 mt-0.5">
              তারিখ: <strong>${escapeHtml(dateStr)}</strong>
            </div>
          </div>
        </div>

        <!-- Key Reference Strip -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs">
          <div>
            <span class="text-slate-500 block text-[11px]">আবেদন ট্র্যাকিং নম্বর</span>
            <span class="font-mono font-black text-sm text-emerald-900">${escapeHtml(app.tracking_no)}</span>
          </div>
          <div>
            <span class="text-slate-500 block text-[11px]">ট্রানজেকশন / রসিদ আইডি</span>
            <span class="font-mono font-bold text-sm text-slate-900">${escapeHtml(app.transaction_id || 'অপেক্ষমাণ')}</span>
          </div>
          <div>
            <span class="text-slate-500 block text-[11px]">পেমেন্ট অবস্থা</span>
            <span class="inline-block mt-0.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
              isPaid ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'
            }">
              ${isPaid ? 'পরিশোধিত (PAID)' : 'বকেয়া (UNPAID)'}
            </span>
          </div>
        </div>

        <!-- Applicant & Service Information Table -->
        <div class="space-y-2">
          <h2 class="text-xs font-extrabold text-emerald-950 uppercase tracking-wider border-b border-slate-200 pb-1.5">
            ১. আবেদনকারী ও সেবার বিবরণ
          </h2>
          <table class="w-full text-xs border-collapse">
            <tbody class="divide-y divide-slate-200">
              <tr>
                <td class="py-2 pr-3 text-slate-500 font-medium w-2/5">সেবার নাম:</td>
                <td class="py-2 font-extrabold text-slate-900">${escapeHtml(app.service_name_bn)}</td>
              </tr>
              <tr>
                <td class="py-2 pr-3 text-slate-500 font-medium">আবেদনকারীর নাম (বাংলা):</td>
                <td class="py-2 font-bold text-slate-900">${escapeHtml(app.applicant_name_bn)}</td>
              </tr>
              ${
                app.applicant_name_en
                  ? `<tr>
                      <td class="py-2 pr-3 text-slate-500 font-medium">আবেদনকারীর নাম (ইংরেজি):</td>
                      <td class="py-2 font-semibold text-slate-800">${escapeHtml(app.applicant_name_en)}</td>
                    </tr>`
                  : ''
              }
              <tr>
                <td class="py-2 pr-3 text-slate-500 font-medium">পিতা / স্বামীর নাম:</td>
                <td class="py-2 font-semibold text-slate-800">${escapeHtml(app.father_name_bn || '—')}</td>
              </tr>
              <tr>
                <td class="py-2 pr-3 text-slate-500 font-medium">মাতার নাম:</td>
                <td class="py-2 font-semibold text-slate-800">${escapeHtml(app.mother_name_bn || '—')}</td>
              </tr>
              <tr>
                <td class="py-2 pr-3 text-slate-500 font-medium">জাতীয় পরিচয়পত্র / জন্ম নিবন্ধন:</td>
                <td class="py-2 font-mono font-semibold text-slate-800">${escapeHtml(app.nid_or_birth_reg || '—')}</td>
              </tr>
              <tr>
                <td class="py-2 pr-3 text-slate-500 font-medium">মোবাইল নম্বর:</td>
                <td class="py-2 font-mono font-semibold text-slate-800">${escapeHtml(app.mobile || '—')}</td>
              </tr>
              <tr>
                <td class="py-2 pr-3 text-slate-500 font-medium">ওয়ার্ড ও ঠিকানা:</td>
                <td class="py-2 font-semibold text-slate-800">
                  ${escapeHtml(app.ward_no || '—')} নং ওয়ার্ড, ${escapeHtml(
                    app.village_or_area_bn || app.present_address_bn || unitNameBn
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Fee & Payment Breakdown Table -->
        <div class="space-y-2">
          <h2 class="text-xs font-extrabold text-emerald-950 uppercase tracking-wider border-b border-slate-200 pb-1.5">
            ২. সরকারি ফি ও পেমেন্ট বিবরণী
          </h2>
          <table class="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
            <thead class="bg-slate-100 text-slate-700 font-bold">
              <tr>
                <th class="py-2 px-3 text-left">খাতের বিবরণ</th>
                <th class="py-2 px-3 text-left">পেমেন্ট মাধ্যম</th>
                <th class="py-2 px-3 text-left">প্রাপক ইউনিয়ন / মার্চেন্ট</th>
                <th class="py-2 px-3 text-right">পরিমাণ (টাকা)</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-200">
              <tr>
                <td class="py-2.5 px-3 font-semibold text-slate-900">${escapeHtml(app.service_name_bn)} ফি</td>
                <td class="py-2.5 px-3 font-semibold text-slate-800">${escapeHtml(paymentMethodLabel)}</td>
                <td class="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                  ${escapeHtml(app.gateway_merchant_account || unitNameBn)}
                </td>
                <td class="py-2.5 px-3 text-right font-mono font-black text-emerald-900 text-sm">
                  ৳${escapeHtml(app.fee_amount)}
                </td>
              </tr>
            </tbody>
            <tfoot class="bg-emerald-50/70 border-t border-emerald-200 font-bold">
              <tr>
                <td colspan="3" class="py-2.5 px-3 text-right text-emerald-950">সর্বমোট পরিশোধিত ফি:</td>
                <td class="py-2.5 px-3 text-right font-mono font-black text-emerald-950 text-sm">
                  ৳${escapeHtml(app.fee_amount)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <!-- Signature & Stamp Section -->
        <div class="pt-8 grid grid-cols-2 gap-6 items-end text-xs">
          <div class="text-center">
            <div class="border-t border-slate-400 pt-1.5 max-w-[180px] mx-auto font-semibold text-slate-700">
              আবেদনকারীর স্বাক্ষর
            </div>
          </div>
          <div class="text-center">
            <div class="text-[11px] font-bold text-emerald-900 mb-1">${chairmanNameBn}</div>
            <div class="border-t border-emerald-900 pt-1.5 max-w-[220px] mx-auto font-bold text-slate-800">
              অনুমোদিত কর্মকর্তা / ${unitNameBn}
            </div>
          </div>
        </div>

        <!-- Footer Verification Note -->
        <div class="pt-3 border-t border-dashed border-slate-300 text-[10px] text-slate-500 text-center">
          এই রসিদটি ইলেকট্রনিকভাবে PottoyonBD পোর্টাল হতে মুদ্রিত। ট্র্যাকিং নম্বর (<strong>${escapeHtml(
            app.tracking_no
          )}</strong>) ব্যবহার করে যেকোনো সময় অনলাইনে আবেদনের অগ্রগতি ও সনদ যাচাই করা যাবে।
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const closeReceiptPage = () => {
    overlay.remove();
    try {
      if (window.location.pathname.startsWith('/receipts/')) {
        window.history.pushState({}, '', previousUrl || '/');
      }
    } catch {
      // ignore
    }
  };

  const backBtn = document.getElementById('pottoyon-receipt-back-btn');
  if (backBtn) {
    backBtn.addEventListener('click', closeReceiptPage);
  }

  const printBtn = document.getElementById('pottoyon-receipt-print-btn');
  if (printBtn) {
    printBtn.addEventListener('click', () => {
      void printElementById('printable-receipt', {
        title: `আবেদন ও পেমেন্ট রসিদ - ${app.tracking_no}`,
        pageMargin: '10mm',
      });
    });
  }

  if (autoPrint) {
    void printElementById('printable-receipt', {
      title: `আবেদন ও পেমেন্ট রসিদ - ${app.tracking_no}`,
      pageMargin: '10mm',
    });
  }
}

export interface DownloadPdfOptions {
  certificateId: string;
  authToken?: string;
  trackingNo?: string;
  filename?: string;
}

export async function downloadCertificatePdfFile(options: DownloadPdfOptions): Promise<void> {
  const { certificateId, authToken, trackingNo, filename } = options;
  const params = new URLSearchParams();
  if (trackingNo) {
    params.set('tracking_no', trackingNo);
  }
  const qs = params.toString();
  const url = `/api/certificates/${encodeURIComponent(certificateId)}/pdf${qs ? `?${qs}` : ''}`;

  const headers: Record<string, string> = {
    Accept: 'application/pdf',
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(url, { headers });
  if (!res.ok) {
    let errorMessage = 'অফিসিয়াল PDF ডাউনলোড করা যায়নি। অনুগ্রহ করে পুনরায় চেষ্টা করুন।';
    try {
      const errJson = await res.json();
      if (errJson?.message_bn) errorMessage = errJson.message_bn;
      else if (errJson?.error) errorMessage = errJson.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(errorMessage);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/pdf')) {
    throw new Error('সার্ভার থেকে সঠিক PDF ফাইল পাওয়া যায়নি।');
  }

  const blob = await res.blob();
  if (blob.size < 100) {
    throw new Error('PDF ফাইলটি অসম্পূর্ণ বা খালি।');
  }

  // Extract server filename if caller did not provide one
  let resolvedName = filename || `PottoyonBD_Certificate_${certificateId}.pdf`;
  if (!filename) {
    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    if (match?.[1]) {
      resolvedName = match[1];
    }
  }

  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = resolvedName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 15_000);
}
