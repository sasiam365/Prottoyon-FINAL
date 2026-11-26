import React, { useEffect, useState } from 'react';
import {
  Printer,
  Download,
  CheckCircle2,
  QrCode,
  ArrowLeft,
  ShieldCheck,
  ExternalLink,
  AlertTriangle,
  XOctagon,
  Clock,
  FileDown,
} from 'lucide-react';
import QRCode from 'qrcode';
import { Certificate, AdministrativeUnit } from '../../types';
import { printElementById, downloadCertificatePdfFile } from '../../utils/documentActions';
import {
  toBnDigits,
  formatProttoyonIssueDateBn,
  formatMemberDobBn,
  formatAgeYearsBn,
  resolveCertificateTemplateDef,
  buildCertificateTemplateContext,
} from '../../utils/certificateTemplates';

export interface WarishCertificateViewProps {
  certificate: Certificate;
  unit?: AdministrativeUnit;
  institution?: AdministrativeUnit;
  authToken?: string;
  trackingNo?: string;
  isModalContext?: boolean;
  isDedicatedPrintRoute?: boolean;
  autoPrint?: boolean;
  onOpenPrintRoute?: (cert: Certificate, trackingNo?: string) => void;
  onBack?: () => void;
  onVerifyClick?: (tokenOrNumber: string) => void;
  lang?: 'bn' | 'en';
}

const OFFICIAL_BD_GOV_SEAL_URL =
  '/assets/aistudio/Government_Seal_of_Bangladesh.svg_7a2b4488.webp';

const OfficialBangladeshEmblem: React.FC<{ size?: number }> = ({ size = 76 }) => (
  <img
    src={OFFICIAL_BD_GOV_SEAL_URL}
    alt="গণপ্রজাতন্ত্রী বাংলাদেশ সরকার"
    width={size}
    height={size}
    style={{ width: size, height: size }}
    className="object-contain rounded-full select-none"
    draggable={false}
  />
);

export const WarishCertificateView: React.FC<WarishCertificateViewProps> = ({
  certificate,
  unit,
  institution,
  authToken,
  trackingNo,
  autoPrint = false,
  isDedicatedPrintRoute = false,
  onOpenPrintRoute,
  onBack,
  onVerifyClick,
}) => {
  const resolvedUnit = unit || institution;
  const [qrDataUrl, setQrDataUrl] = useState<string>(certificate.qr_data_url || '');
  const [showEmbeddedPdf, setShowEmbeddedPdf] = useState<boolean>(false);
  const [downloadingPdf, setDownloadingPdf] = useState<boolean>(false);

  const certNo = certificate.certificate_number || certificate.certificate_no;
  const token = certificate.verification_token || '';
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://pottoyon.gov.bd';
  const verifyUrl =
    certificate.verification_url ||
    (token
      ? `${origin}/verify?token=${encodeURIComponent(token)}`
      : `${origin}/verify?searchText=${encodeURIComponent(certNo)}`);

  const verifyDisplayUrl = `${origin}/verify?searchText=${toBnDigits(certNo)}`;

  useEffect(() => {
    let active = true;
    if (certificate.qr_data_url) {
      setQrDataUrl(certificate.qr_data_url);
      return;
    }
    QRCode.toDataURL(verifyUrl, {
      errorCorrectionLevel: 'H',
      margin: 1,
      width: 240,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // Fallback SVG icon
      });

    return () => {
      active = false;
    };
  }, [verifyUrl, certificate.qr_data_url]);

  useEffect(() => {
    if (!autoPrint) return;
    const timer = window.setTimeout(() => {
      void printElementById('printable-certificate-area', {
        title: `${certificate.certificate_title_bn} - ${certNo}`,
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [autoPrint, certificate.certificate_title_bn, certNo]);

  const handlePrint = () => {
    setShowEmbeddedPdf(false);
    if (onOpenPrintRoute && !isDedicatedPrintRoute) {
      onOpenPrintRoute(certificate, trackingNo || certificate.application_tracking_no);
      return;
    }
    void printElementById('printable-certificate-area', {
      title: `${certificate.certificate_title_bn || 'সনদপত্র'} - ${certNo}`,
      pageMargin: '8mm',
    });
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      await downloadCertificatePdfFile({
        certificateId: certificate.id,
        authToken,
        trackingNo: trackingNo || certificate.application_tracking_no,
        filename: `Certificate-${certNo}.pdf`,
      });
    } catch {
      // Fallback direct link
      const link = document.createElement('a');
      link.href = `${pdfDownloadUrl}${pdfDownloadUrl.includes('?') ? '&' : '?'}download=1`;
      link.download = `Certificate-${certNo}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const pdfParams = new URLSearchParams();
  if (token) pdfParams.set('token', token);
  if (trackingNo || certificate.application_tracking_no) {
    pdfParams.set('tracking_no', (trackingNo || certificate.application_tracking_no) as string);
  }
  const pdfDownloadUrl = `/api/certificates/${encodeURIComponent(certificate.id)}/pdf${
    pdfParams.toString() ? `?${pdfParams.toString()}` : ''
  }`;

  const templateDef = resolveCertificateTemplateDef(
    certificate.service_id,
    certificate.certificate_title_bn || certificate.service_name_bn
  );
  const ctx = buildCertificateTemplateContext(certificate, resolvedUnit);

  const displayTitleBn =
    templateDef.title_bn || certificate.certificate_title_bn || certificate.service_name_bn || 'প্রত্যয়নপত্র';
  const formattedIssueDateBn = formatProttoyonIssueDateBn(
    certificate.issue_date_en || certificate.issued_at || certificate.issue_date_bn
  );

  const heirsList = certificate.heirs || [];
  const hasHeirsTable = templateDef.has_table || heirsList.length > 0;
  const isWarishOrInheritance =
    certificate.service_id === 'srv_warish' ||
    certificate.service_id === 'srv_inheritance' ||
    displayTitleBn.includes('ওয়ারিশ') ||
    displayTitleBn.includes('উত্তরাধিকার');

  const anyMemberHasNidOrBc = heirsList.some((h) => Boolean(h.nid_or_birth_cert && h.nid_or_birth_cert.trim()));
  const showNidBcColumnInTable = isWarishOrInheritance || anyMemberHasNidOrBc;

  const assertionTextBn = templateDef.buildAssertionBn(ctx);
  const disclaimerTextBn = templateDef.buildDisclaimerBn ? templateDef.buildDisclaimerBn(ctx) : '';
  const closingWishTextBn = templateDef.buildClosingWishBn(ctx);

  return (
    <div className="max-w-5xl mx-auto py-8 px-4">
      {/* Top Action Bar (Hidden in Print) */}
      <div className="no-print mb-6 bg-white rounded-2xl p-4 shadow-sm border border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:text-emerald-800 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>ফিরে যান</span>
            </button>
          )}
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${
              certificate.status === 'revoked'
                ? 'bg-red-50 text-red-800 border-red-200'
                : certificate.status === 'expired'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
            }`}
          >
            {certificate.status === 'revoked' ? (
              <XOctagon className="w-4 h-4 text-red-600" />
            ) : certificate.status === 'expired' ? (
              <Clock className="w-4 h-4 text-amber-600" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            )}
            <span className="text-xs font-bold">
              {certificate.status === 'revoked'
                ? 'বাতিলকৃত সনদ (Revoked)'
                : certificate.status === 'expired'
                ? 'মেয়াদোত্তীর্ণ সনদ (Expired)'
                : 'অনুমোদিত ডিজিটাল সনদ (Verified Official Document)'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onVerifyClick && (
            <button
              onClick={() => onVerifyClick(token || certNo)}
              className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>জনসমক্ষে যাচাই করুন</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowEmbeddedPdf((prev) => !prev)}
            className="flex items-center gap-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer"
          >
            <FileDown className="w-4 h-4 text-emerald-700" />
            <span>{showEmbeddedPdf ? 'এইচটিএমএল প্রিভিউ দেখুন' : 'অফিসিয়াল PDF ভিউ'}</span>
          </button>

          <button
            type="button"
            disabled={downloadingPdf}
            onClick={handleDownloadPdf}
            className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-sm transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{downloadingPdf ? 'ডাউনলোড হচ্ছে...' : 'PDF ডাউনলোড'}</span>
          </button>

          <button
            onClick={handlePrint}
            className="flex items-center gap-2 bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-sm transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>সনদ প্রিন্ট করুন</span>
          </button>
        </div>
      </div>

      {/* Revocation Banner if Revoked */}
      {certificate.status === 'revoked' && (
        <div className="no-print mb-6 bg-red-50 border-2 border-red-300 rounded-2xl p-4 flex items-start gap-3 text-red-900">
          <AlertTriangle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-bold text-sm">এই সনদটি আনুষ্ঠানিকভাবে বাতিল (Revoked) করা হয়েছে</p>
            {certificate.revocation_reason && <p>বাতিলের কারণ: {certificate.revocation_reason}</p>}
            {certificate.revoked_at && (
              <p className="font-mono text-red-700">
                বাতিলের সময়: {new Date(certificate.revoked_at).toLocaleString('bn-BD')}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Optional Embedded Server-Generated PDF Viewer */}
      {showEmbeddedPdf && (
        <div className="no-print mb-6 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between text-xs">
            <span className="font-semibold">সার্ভার জেনারেটেড A4 PDF ডকুমেন্ট ({certNo}.pdf)</span>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="text-amber-300 hover:underline font-bold cursor-pointer"
            >
              সরাসরি ডাউনলোড করুন
            </button>
          </div>
          <iframe title={`Certificate PDF ${certNo}`} src={pdfDownloadUrl} className="w-full h-[840px] border-0" />
        </div>
      )}

      {/* Official Prottoyon Black Double-Border A4 Certificate Paper (Matches 13275526255_family_certificate.pdf) */}
      <div
        id="printable-certificate-area"
        className="certificate-paper mx-auto relative shadow-2xl print:shadow-none select-text bg-white text-black"
        style={{
          width: '210mm',
          minHeight: '297mm',
          padding: '9mm',
          boxSizing: 'border-box',
          backgroundColor: '#ffffff',
          color: '#000000',
          fontFamily: "'Hind Siliguri', 'Noto Serif Bengali', serif",
        }}
      >
        <div id="printable-certificate" className="hidden print:block"></div>
        {/* Outer Thick Black Border */}
        <div className="w-full min-h-[279mm] border-[2.5px] border-black p-[4px] flex flex-col">
          {/* Inner Thin Black Border */}
          <div className="w-full flex-1 border border-black px-9 pt-7 pb-4 flex flex-col justify-between relative overflow-hidden bg-white">
            {/* Large Faint Centered Government Emblem Watermark */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0">
              <div className="opacity-[0.11]">
                <OfficialBangladeshEmblem size={370} />
              </div>
            </div>

            {/* Revoked Watermark Overlay */}
            {certificate.status === 'revoked' && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-20">
                <div className="-rotate-12 border-4 border-red-600/50 text-red-600/50 font-black text-5xl px-8 py-3 rounded-2xl uppercase tracking-widest">
                  বাতিলকৃত সনদ (REVOKED)
                </div>
              </div>
            )}

            {/* Top & Body Content */}
            <div className="relative z-10">
              {/* Top Official Header */}
              <div className="text-center flex flex-col items-center">
                <div className="mb-2">
                  <OfficialBangladeshEmblem size={76} />
                </div>

                <h1 className="text-[22px] font-bold text-black tracking-tight leading-snug">
                  {ctx.unionParishadName}
                </h1>
                <p className="text-[14.5px] font-medium text-black mt-0.5">
                  {ctx.upazilaName}, {ctx.districtName}, বাংলাদেশ
                </p>

                <h2 className="text-[23px] font-bold text-black mt-3.5 tracking-tight">
                  {displayTitleBn}
                </h2>
              </div>

              {/* Certificate Number & Issue Date Row */}
              <div className="flex items-center justify-between text-[15px] text-black mt-5 mb-4">
                <div>
                  <span className="font-bold">সনদ নং:- </span>
                  <span className="font-bold">{toBnDigits(certNo)}</span>
                </div>
                <div>
                  <span className="font-bold">ইস্যুর তারিখ:- </span>
                  <span>{formattedIssueDateBn}</span>
                </div>
              </div>

              {/* Main Certification Narrative Paragraph */}
              <div className="text-[15px] leading-[1.85] text-black text-justify">
                <p>
                  এই মর্মে প্রত্যয়ন করা যাইতেছে যে,{' '}
                  <strong className="font-bold">{ctx.applicantName}</strong>
                  {ctx.nidOrBirthCert && ctx.nidOrBirthCert !== 'প্রযোজ্য নয়' ? (
                    <span> (জাতীয় পরিচয়পত্র / জন্ম নিবন্ধন নং: {ctx.nidOrBirthCert})</span>
                  ) : null}
                  , পিতা/স্বামীঃ <strong className="font-bold">{ctx.fatherOrSpouseName}</strong>, মাতাঃ{' '}
                  <strong className="font-bold">{ctx.motherName}</strong> অত্র এলাকার একজন স্থায়ী বাসিন্দা। তাহার{' '}
                  <strong className="font-bold">স্থায়ী ঠিকানাঃ-</strong> গ্রাম/বাড়ীঃ {ctx.village}, রোড/ব্লক/সেক্টরঃ{' '}
                  {ctx.roadBlockSector}, ডাকঘরঃ {ctx.postOffice} - {ctx.postCode}, ওয়ার্ড নম্বরঃ {ctx.wardNo},{' '}
                  {ctx.shortUnionName}, থানাঃ {ctx.upazilaName}, উপজেলাঃ {ctx.upazilaName}, জেলাঃ {ctx.districtName}।{' '}
                  <strong className="font-bold">বর্তমান ঠিকানাঃ-</strong> গ্রাম/বাড়ীঃ {ctx.village}, রোড/ব্লক/সেক্টরঃ{' '}
                  {ctx.roadBlockSector}, ডাকঘরঃ {ctx.postOffice} - {ctx.postCode}, ওয়ার্ড নম্বরঃ {ctx.wardNo},{' '}
                  {ctx.shortUnionName}, থানাঃ {ctx.upazilaName}, উপজেলাঃ {ctx.upazilaName}, জেলাঃ {ctx.districtName}।{' '}
                  {assertionTextBn}
                </p>
              </div>

              {/* Table for Family / Warish / Inheritance Certificates */}
              {hasHeirsTable && (
                <div className="mt-4 mb-4">
                  <table className="w-full border-collapse border border-black text-[13.5px] text-black">
                    <thead>
                      <tr className="font-bold text-center">
                        <th className="border border-black py-1.5 px-2 w-[11%]">ক্রমিক নং</th>
                        <th className="border border-black py-1.5 px-2.5 text-center">নাম</th>
                        {showNidBcColumnInTable && (
                          <th className="border border-black py-1.5 px-2 w-[23%]">
                            এনআইডি / জন্ম নিবন্ধন নং
                          </th>
                        )}
                        <th className="border border-black py-1.5 px-2 w-[16%]">জন্ম তারিখ</th>
                        <th className="border border-black py-1.5 px-2 w-[13%]">বয়স</th>
                        <th className="border border-black py-1.5 px-2 w-[14%]">সম্পর্ক</th>
                      </tr>
                    </thead>
                    <tbody>
                      {heirsList.length > 0 ? (
                        heirsList.map((member, index) => (
                          <tr key={index}>
                            <td className="border border-black py-1.5 px-2 text-center">
                              {toBnDigits(member.sl || index + 1)}
                            </td>
                            <td className="border border-black py-1.5 px-2.5 text-left">
                              {member.name}
                            </td>
                            {showNidBcColumnInTable && (
                              <td className="border border-black py-1.5 px-2 text-center">
                                {member.nid_or_birth_cert
                                  ? toBnDigits(member.nid_or_birth_cert)
                                  : '—'}
                              </td>
                            )}
                            <td className="border border-black py-1.5 px-2 text-center">
                              {formatMemberDobBn(member.dob)}
                            </td>
                            <td className="border border-black py-1.5 px-2 text-center">
                              {formatAgeYearsBn(member.age)}
                            </td>
                            <td className="border border-black py-1.5 px-2 text-center">
                              {member.relation}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td className="border border-black py-1.5 px-2 text-center">১</td>
                          <td className="border border-black py-1.5 px-2.5 text-left">
                            {ctx.applicantName}
                          </td>
                          {showNidBcColumnInTable && (
                            <td className="border border-black py-1.5 px-2 text-center">
                              {ctx.nidOrBirthCert}
                            </td>
                          )}
                          <td className="border border-black py-1.5 px-2 text-center">—</td>
                          <td className="border border-black py-1.5 px-2 text-center">—</td>
                          <td className="border border-black py-1.5 px-2 text-center">নিজ</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Disclaimer Paragraph (for Family / Warish / Inheritance or custom) */}
              {disclaimerTextBn && (
                <p className="text-[14.5px] leading-[1.75] text-black text-justify mt-3">
                  {disclaimerTextBn}
                </p>
              )}

              {/* Closing Wish Paragraph */}
              <p className="text-[15px] leading-[1.75] text-black mt-3.5">
                {closingWishTextBn}
              </p>
            </div>

            {/* Bottom Signature, QR Code & Verification Footer */}
            <div className="relative z-10 mt-10">
              <div className="flex items-end justify-between pb-6">
                {/* Bottom-Left QR Code with Small Centered Emblem */}
                <div className="flex flex-col items-start">
                  <div className="relative w-[108px] h-[108px] bg-white p-1 border border-black/20 flex items-center justify-center">
                    {qrDataUrl ? (
                      <>
                        <img
                          src={qrDataUrl}
                          alt="Verification QR Code"
                          className="w-full h-full object-contain"
                        />
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <div className="bg-white p-0.5 rounded-full shadow-xs">
                            <OfficialBangladeshEmblem size={22} />
                          </div>
                        </div>
                      </>
                    ) : (
                      <QrCode className="w-20 h-20 text-black" strokeWidth={1.5} />
                    )}
                  </div>
                </div>

                {/* Bottom-Right Chairman / Approving Officer Signature Block */}
                <div className="text-right text-black min-w-[230px]">
                  <div className="text-[15px] tracking-wider text-black mb-1 select-none">
                    ...................................................
                  </div>
                  <p className="text-[16px] font-bold text-black leading-snug">
                    {certificate.officer_name_bn}
                  </p>
                  <p className="text-[14.5px] text-black leading-snug">
                    {certificate.officer_title_bn}
                  </p>
                  <p className="text-[14.5px] text-black leading-snug">
                    {ctx.unionParishadName}
                  </p>
                  <p className="text-[14px] text-black leading-snug">
                    {ctx.upazilaName}, {ctx.districtName}, বাংলাদেশ
                  </p>
                </div>
              </div>

              {/* Bottom Verification Line */}
              <div className="border-t border-black/40 pt-1.5 text-center">
                <p className="text-[12.5px] text-black">
                  <span className="font-bold">যাচাইকরণ: </span>
                  <span>{verifyDisplayUrl}</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
