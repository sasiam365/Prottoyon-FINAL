import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Upload,
  CheckCircle,
  FileText,
  User,
  Plus,
  Trash2,
  CreditCard,
  Printer,
  ShieldCheck,
  AlertCircle,
  Banknote,
} from 'lucide-react';
import {
  AdministrativeUnit,
  Service,
  WarishMember,
  Application,
  UserSession,
  getServiceFeeForUnit,
} from '../../types';
import { PaymentModal } from '../payment/PaymentModal';
import { api } from '../../services/api';
import { BangladeshEmblem } from '../common/BangladeshEmblem';
import { openReceiptPrintPage } from '../../utils/documentActions';

interface ApplicationWizardProps {
  initialServiceId?: string;
  initialUnitId?: string;
  institutions: AdministrativeUnit[];
  services: Service[];
  authToken?: string;
  userSession?: UserSession;
  isModal?: boolean;
  paymentCallbackResult?: {
    status: 'success' | 'failed';
    tracking?: string;
    trx?: string;
    reason?: string;
  } | null;
  onComplete: (application: Application) => void;
  onCancel: () => void;
  lang?: 'bn' | 'en';
}

interface QueuedAttachment {
  doc_type: 'nid' | 'photo' | 'proof';
  original_name: string;
  mime_type: string;
  size_bytes: number;
  content_base64: string;
}

const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

const BN_TO_EN_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function normalizeDigits(str: string): string {
  return str.replace(/[০-৯]/g, (d) => BN_TO_EN_DIGITS[d] || d);
}

function calculateAgeFromDob(dobStr: string): number | null {
  const clean = normalizeDigits(dobStr || '').trim();
  if (!clean) return null;

  let year = 0;
  let month = 0;
  let day = 0;

  const isoMatch = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  const dmyMatch = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);

  if (isoMatch) {
    year = parseInt(isoMatch[1], 10);
    month = parseInt(isoMatch[2], 10);
    day = parseInt(isoMatch[3], 10);
  } else if (dmyMatch) {
    day = parseInt(dmyMatch[1], 10);
    month = parseInt(dmyMatch[2], 10);
    year = parseInt(dmyMatch[3], 10);
  } else {
    return null;
  }

  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const birthDate = new Date(year, month - 1, day);
  if (
    Number.isNaN(birthDate.getTime()) ||
    birthDate.getFullYear() !== year ||
    birthDate.getMonth() !== month - 1 ||
    birthDate.getDate() !== day
  ) {
    return null;
  }

  const today = new Date();
  if (birthDate > today) return 0;

  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age -= 1;
  }
  return Math.max(0, age);
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const ApplicationWizard: React.FC<ApplicationWizardProps> = ({
  initialServiceId = 'srv_warish',
  initialUnitId = 'unit_goyeshpur',
  institutions,
  services,
  authToken,
  userSession,
  isModal = false,
  paymentCallbackResult,
  onComplete,
  onCancel,
  lang = 'bn',
}) => {
  const effectiveToken = authToken || userSession?.token;
  const unionInstitutions = institutions.filter((i) => i.type === 'union_parishad');
  const lockedOfficerUnitId =
    userSession &&
    (userSession.role === 'chairman' ||
      userSession.role === 'secretary' ||
      userSession.role === 'union_service_operator') &&
    userSession.administrative_unit_id
      ? userSession.administrative_unit_id
      : undefined;

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedServiceId, setSelectedServiceId] = useState(initialServiceId);
  const [selectedUnitId, setSelectedUnitId] = useState(lockedOfficerUnitId || initialUnitId);
  const [formError, setFormError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [cashNote, setCashNote] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [onlineMethod, setOnlineMethod] = useState<'eps' | 'bkash'>('eps');

  // Form fields (clean production inputs — zero pre-filled demo values)
  const [applicantName, setApplicantName] = useState('');
  const [applicantNameEn, setApplicantNameEn] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [spouseName, setSpouseName] = useState('');
  const [nidNumber, setNidNumber] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [wardNo, setWardNo] = useState<number>(1);
  const [village, setVillage] = useState('');
  const [postOffice, setPostOffice] = useState('');
  const [presentAddress, setPresentAddress] = useState('');

  // Warish table heirs state (ISO YYYY-MM-DD DOB with auto-calculated ages + NID/Birth Registration No)
  const [heirs, setHeirs] = useState<WarishMember[]>(() => [
    {
      sl: 1,
      name: '',
      nid_or_birth_cert: '',
      dob: '',
      age: 0,
      relation: 'পুত্র',
    },
  ]);

  // Uploaded files state (real user-selected files only)
  const [uploadedDocs, setUploadedDocs] = useState<{ [key: string]: { name: string; sizeText?: string; isReal?: boolean } }>({});
  const [queuedAttachments, setQueuedAttachments] = useState<Partial<Record<'nid' | 'photo' | 'proof', QueuedAttachment>>>({});

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [generatedTrackingNo, setGeneratedTrackingNo] = useState('');
  const [createdDraftApp, setCreatedDraftApp] = useState<Application | null>(null);
  const [completedApp, setCompletedApp] = useState<Application | null>(null);

  const selectedService = services.find((s) => s.id === selectedServiceId) || services[0];
  const selectedUnit =
    unionInstitutions.find((i) => i.id === selectedUnitId) || unionInstitutions[0] || institutions[0];

  const canReceiveCash = Boolean(
    effectiveToken &&
      (userSession?.role === 'chairman' || userSession?.role === 'secretary') &&
      (!userSession.administrative_unit_id || userSession.administrative_unit_id === selectedUnit?.id)
  );

  useEffect(() => {
    if (lockedOfficerUnitId) {
      setSelectedUnitId(lockedOfficerUnitId);
    }
  }, [lockedOfficerUnitId]);

  useEffect(() => {
    const rand = Math.floor(10000 + Math.random() * 90000);
    setGeneratedTrackingNo(`UP-2026-${rand}`);
  }, [selectedUnit]);

  const addHeirRow = () => {
    setHeirs([
      ...heirs,
      {
        sl: heirs.length + 1,
        name: '',
        nid_or_birth_cert: '',
        dob: '',
        age: 0,
        relation: 'পুত্র',
      },
    ]);
  };

  const updateHeir = (index: number, field: keyof WarishMember, value: string | number) => {
    setHeirs((prev) => {
      const updated = [...prev];
      const nextRow: WarishMember = { ...updated[index], [field]: value };
      if (field === 'dob' && typeof value === 'string') {
        const computedAge = calculateAgeFromDob(value);
        if (computedAge !== null) {
          nextRow.age = computedAge;
        }
      }
      updated[index] = nextRow;
      return updated;
    });
  };

  const removeHeir = (index: number) => {
    if (heirs.length <= 1) return;
    const updated = heirs.filter((_, i) => i !== index).map((h, idx) => ({ ...h, sl: idx + 1 }));
    setHeirs(updated);
  };

  const handleFilePick = (docType: 'nid' | 'photo' | 'proof', file?: File) => {
    if (!file) return;
    setUploadError('');

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setUploadError('শুধুমাত্র PDF, JPG অথবা PNG ফরম্যাটের ফাইল গ্রহণযোগ্য।');
      return;
    }
    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      setUploadError('ফাইলের আকার সর্বোচ্চ ২ মেগাবাইটের (2 MB) মধ্যে হতে হবে।');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setUploadError('ফাইলটি পাঠ করা যায়নি। পুনরায় চেষ্টা করুন।');
        return;
      }
      setQueuedAttachments((prev) => ({
        ...prev,
        [docType]: {
          doc_type: docType,
          original_name: file.name,
          mime_type: file.type,
          size_bytes: file.size,
          content_base64: result,
        },
      }));
      setUploadedDocs((prev) => ({
        ...prev,
        [docType]: {
          name: file.name,
          sizeText: `${(file.size / 1024).toFixed(1)} KB`,
          isReal: true,
        },
      }));
    };
    reader.onerror = () => {
      setUploadError('ফাইল আপলোড প্রস্তুতিতে ত্রুটি হয়েছে।');
    };
    reader.readAsDataURL(file);
  };

  const handleStep1Submit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!applicantName.trim() || !fatherName.trim() || !motherName.trim() || !mobileNumber.trim() || !nidNumber.trim()) {
      setFormError('অনুগ্রহ করে তারকা (*) চিহ্নিত সকল আবশ্যক তথ্য সঠিকভাবে প্রদান করুন।');
      return;
    }
    if (selectedService.has_warish_table && heirs.some((h) => !h.name.trim())) {
      setFormError('ওয়ারিশ তালিকার সকল সদস্যের নাম প্রদান করুন।');
      return;
    }
    setStep(2);
    if (!isModal) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleStep2Submit = () => {
    setUploadError('');
    setStep(3);
    if (!isModal) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const ensureApplicationCreated = async (): Promise<Application> => {
    if (createdDraftApp) {
      return createdDraftApp;
    }

    const draftPayload: Application = {
      id: `app_${Date.now()}`,
      tracking_no: generatedTrackingNo,
      administrative_unit_id: selectedUnit.id,
      service_id: selectedService.id,
      service_name_bn: selectedService.name_bn,
      applicant_name_bn: applicantName.trim(),
      applicant_name_en: (applicantNameEn || applicantName).trim(),
      father_name_bn: fatherName.trim(),
      mother_name_bn: motherName.trim(),
      spouse_name_bn: spouseName.trim(),
      nid_or_birth_reg: nidNumber.trim(),
      mobile: mobileNumber.trim(),
      email: email.trim(),
      ward_no: wardNo,
      village_or_area_bn: village.trim(),
      post_office_bn: postOffice.trim(),
      upazila_bn: selectedUnit.upazila_bn,
      district_bn: selectedUnit.district_bn,
      present_address_bn: presentAddress.trim(),
      heirs: selectedService.has_warish_table ? heirs : undefined,
      status: 'pending_payment',
      fee_amount: getServiceFeeForUnit(selectedService, selectedUnit.id),
      payment_status: 'unpaid',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const created = await api.createApplication(draftPayload, effectiveToken);

    // Upload any real user-selected attachments to server private storage
    const filesToUpload = Object.values(queuedAttachments).filter(
      (item): item is QueuedAttachment => Boolean(item)
    );
    for (const att of filesToUpload) {
      await api.uploadAttachment(created.id, att);
    }

    setCreatedDraftApp(created);
    return created;
  };

  const handlePaymentVerified = (verifiedApp: Application) => {
    setPaymentModalOpen(false);
    setPaymentError('');
    setCompletedApp(verifiedApp);
    setStep(4);
    onComplete(verifiedApp);
    if (!isModal) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Automatically restore previous application state and show Verified or Failed when returning from payment gateway redirect
  useEffect(() => {
    if (!paymentCallbackResult?.tracking) return;
    let cancelled = false;
    api
      .getApplicationByTracking(paymentCallbackResult.tracking)
      .then((app) => {
        if (cancelled || !app) return;
        setSelectedServiceId(app.service_id);
        setSelectedUnitId(app.administrative_unit_id);
        setGeneratedTrackingNo(app.tracking_no);
        setApplicantName(app.applicant_name_bn || '');
        setApplicantNameEn(app.applicant_name_en || '');
        setFatherName(app.father_name_bn || '');
        setMotherName(app.mother_name_bn || '');
        setSpouseName(app.spouse_name_bn || '');
        setNidNumber(app.nid_or_birth_reg || '');
        setMobileNumber(app.mobile || '');
        setEmail(app.email || '');
        setWardNo(app.ward_no || 1);
        setVillage(app.village_or_area_bn || '');
        setPostOffice(app.post_office_bn || '');
        setPresentAddress(app.present_address_bn || '');
        if (Array.isArray(app.heirs) && app.heirs.length > 0) {
          setHeirs(app.heirs);
        }

        if (paymentCallbackResult.status === 'success' && app.payment_status === 'paid') {
          setPaymentError('');
          setCompletedApp(app);
          setStep(4);
          onComplete(app);
        } else {
          setCreatedDraftApp(app);
          setStep(3);
          setPaymentError(
            'পেমেন্ট ব্যর্থ বা বাতিল হয়েছে (Payment Failed)! পেমেন্ট গেটওয়ে থেকে আপনার পেমেন্ট সম্পন্ন না হওয়ায় এটি ভেরিফাইড হয়নি। পুনরায় পেমেন্ট করতে নিচের বাটনে ক্লিক করুন।'
          );
        }
      })
      .catch(() => {
        if (!cancelled && paymentCallbackResult.status === 'failed') {
          setStep(3);
          setPaymentError('পেমেন্ট ব্যর্থ বা বাতিল হয়েছে (Payment Failed)!');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [paymentCallbackResult]);

  const handleDirectOnlinePayment = async () => {
    setPaymentError('');
    setSubmittingPayment(true);
    try {
      const created = await ensureApplicationCreated();
      const rawDigits = normalizeDigits(created.mobile || mobileNumber || '').replace(/\D/g, '');
      const cleanMobile = rawDigits.length >= 11 && rawDigits.startsWith('01') ? rawDigits : '01700000000';
      const feeAmount = getServiceFeeForUnit(selectedService, selectedUnit.id);

      const checkout = await api.checkoutPayment(
        {
          applicationId: created.id,
          method: onlineMethod,
          amount: feeAmount,
          payerMobile: cleanMobile,
        },
        effectiveToken
      );

      if (!checkout.pending_verification || !checkout.redirect_url) {
        throw new Error(
          checkout.message_bn || 'অফিসিয়াল পেমেন্ট গেটওয়ে সেশন তৈরি করা যায়নি। পুনরায় চেষ্টা করুন।'
        );
      }

      try {
        sessionStorage.setItem(
          'pottoyon_payment_return_context',
          JSON.stringify({
            view: 'apply',
            trackingNo: created.tracking_no,
            applicationId: created.id,
            serviceId: selectedService.id,
            unitId: selectedUnit.id,
          })
        );
      } catch {
        // ignore storage errors
      }

      // Direct redirect to the official payment gateway page (zero extra clicks!)
      window.location.assign(checkout.redirect_url);
    } catch (err) {
      setPaymentError(
        err instanceof Error
          ? err.message
          : 'পেমেন্ট গেটওয়ে পেজ ওপেন করা যায়নি। অনুগ্রহ করে পুনরায় চেষ্টা করুন।'
      );
      setSubmittingPayment(false);
    }
  };

  const handleCashReceivedSubmit = async () => {
    if (!canReceiveCash) return;
    setPaymentError('');
    setSubmittingPayment(true);
    try {
      const created = await ensureApplicationCreated();
      const paidResult = await api.checkoutPayment(
        {
          applicationId: created.id,
          method: 'cash',
          amount: getServiceFeeForUnit(selectedService, selectedUnit.id),
          cashNote: cashNote.trim() || undefined,
        },
        effectiveToken
      );
      setCompletedApp(paidResult.application);
      setStep(4);
      onComplete(paidResult.application);
      if (!isModal) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setPaymentError(
        err instanceof Error
          ? err.message
          : 'নগদ অর্থ গ্রহণ প্রক্রিয়াকরণে ত্রুটি হয়েছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।'
      );
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleStartAnother = () => {
    setCompletedApp(null);
    setCreatedDraftApp(null);
    setApplicantName('');
    setApplicantNameEn('');
    setFatherName('');
    setMotherName('');
    setSpouseName('');
    setNidNumber('');
    setMobileNumber('');
    setEmail('');
    setVillage('');
    setPostOffice('');
    setPresentAddress('');
    setHeirs([{ sl: 1, name: '', dob: '', age: 0, relation: 'পুত্র' }]);
    setUploadedDocs({});
    setQueuedAttachments({});
    setCashNote('');
    setPaymentError('');
    setFormError('');
    const rand = Math.floor(10000 + Math.random() * 90000);
    setGeneratedTrackingNo(`UP-2026-${rand}`);
    setStep(1);
  };

  return (
    <div className={isModal ? 'py-4 sm:py-5 bg-slate-50' : 'py-8 bg-slate-50 min-h-screen'}>
      <div className={isModal ? 'px-4 sm:px-6' : 'max-w-4xl mx-auto px-4 sm:px-6'}>
        {/* Breadcrumb (hidden in popup modal mode) */}
        {!isModal && (
          <div className="no-print text-xs text-slate-500 flex flex-wrap items-center gap-2 mb-6">
            <button type="button" onClick={onCancel} className="hover:text-emerald-700">
              হোম
            </button>
            <span>/</span>
            <span>সেবাসমূহ</span>
            <span>/</span>
            <span className="font-semibold text-slate-700">{selectedService.name_bn}</span>
            <span>/</span>
            <span className="text-emerald-800 font-bold">আবেদন</span>
          </div>
        )}

        {/* Multi-step progress indicator */}
        <div className="no-print bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs mb-8">
          <div className="flex items-center justify-between max-w-2xl mx-auto relative">
            <div className="absolute top-1/2 left-8 right-8 -translate-y-1/2 h-0.5 bg-slate-200 -z-0"></div>

            {[
              { id: 1, bn: '১', label: 'তথ্য প্রদান' },
              { id: 2, bn: '২', label: 'নথি আপলোড' },
              { id: 3, bn: '৩', label: 'ফি পরিশোধ' },
              { id: 4, bn: '৪', label: 'আবেদন সম্পন্ন' },
            ].map((s) => (
              <div key={s.id} className="relative z-10 flex flex-col items-center gap-1.5">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm ${
                    step === s.id
                      ? 'bg-emerald-700 text-white ring-4 ring-emerald-100'
                      : step > s.id
                      ? 'bg-emerald-800 text-white'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {s.bn}
                </div>
                <span
                  className={`text-[11px] sm:text-xs font-semibold ${
                    step === s.id ? 'text-emerald-800 font-bold' : 'text-slate-600'
                  }`}
                >
                  {s.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* STEP 1: তথ্য প্রদান */}
        {step === 1 && (
          <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm animate-fadeIn">
            <div className="border-b border-slate-200 pb-4 mb-6">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                {selectedService.name_bn}ের জন্য আবেদন
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                সরকারি রেকর্ড ও সনদপত্র প্রস্তুতকরণের জন্য নির্ভুল তথ্য প্রদান করুন
              </p>
            </div>

            {formError && (
              <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleStep1Submit} className="space-y-6">
              {/* Service, Institution & Ward Selection */}
              <div className="p-4 bg-emerald-50/60 rounded-xl border border-emerald-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">
                    সেবার ধরন নির্বাচন করুন *
                  </label>
                  <select
                    value={selectedServiceId}
                    onChange={(e) => setSelectedServiceId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  >
                    {services.map((srv) => (
                      <option key={srv.id} value={srv.id}>
                        {srv.name_bn} (৳{getServiceFeeForUnit(srv, selectedUnit.id)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">
                    ইউনিয়ন পরিষদ নির্বাচন করুন *
                  </label>
                  <select
                    value={selectedUnitId}
                    disabled={Boolean(lockedOfficerUnitId)}
                    onChange={(e) => setSelectedUnitId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-700 text-xs sm:text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  >
                    {unionInstitutions.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name_bn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-1">
                    ওয়ার্ড নম্বর *
                  </label>
                  <select
                    value={wardNo}
                    onChange={(e) => setWardNo(parseInt(e.target.value, 10))}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  >
                    {Array.from({ length: selectedUnit.wards_count }, (_, i) => i + 1).map((w) => (
                      <option key={w} value={w}>
                        {w} নং ওয়ার্ড ({selectedUnit.name_bn})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Personal Details */}
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide border-b border-slate-100 pb-2">
                আবেদনকারীর তথ্য
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    আবেদনকারীর নাম (বাংলায়) *
                  </label>
                  <input
                    type="text"
                    required
                    value={applicantName}
                    onChange={(e) => setApplicantName(e.target.value)}
                    placeholder="মোঃ মনিরুল ইসলাম"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    আবেদনকারীর নাম (ইংরেজিতে)
                  </label>
                  <input
                    type="text"
                    value={applicantNameEn}
                    onChange={(e) => setApplicantNameEn(e.target.value)}
                    placeholder="Md. Monirul Islam"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    পিতার নাম *
                  </label>
                  <input
                    type="text"
                    required
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    placeholder="মোঃ আব্দুল মমিন মোল্লা"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    মাতার নাম *
                  </label>
                  <input
                    type="text"
                    required
                    value={motherName}
                    onChange={(e) => setMotherName(e.target.value)}
                    placeholder="মোছাঃ সাবিনা খাতুন"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    স্বামী / স্ত্রীর নাম (প্রযোজ্য ক্ষেত্রে)
                  </label>
                  <input
                    type="text"
                    value={spouseName}
                    onChange={(e) => setSpouseName(e.target.value)}
                    placeholder="স্বামী বা স্ত্রীর নাম"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    জাতীয় পরিচয়পত্র (NID) বা জন্ম নিবন্ধন নম্বর *
                  </label>
                  <input
                    type="text"
                    required
                    value={nidNumber}
                    onChange={(e) => setNidNumber(e.target.value)}
                    placeholder="1997XXXXXXXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 font-mono focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    মোবাইল নম্বর * (এসএমএস প্রাপ্তির জন্য)
                  </label>
                  <input
                    type="text"
                    required
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 font-mono focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    গ্রাম / মহল্লা / রোড নম্বর
                  </label>
                  <input
                    type="text"
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    placeholder="পূর্বপাড়া"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">ডাকঘর</label>
                  <input
                    type="text"
                    value={postOffice}
                    onChange={(e) => setPostOffice(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">ইমেইল (ঐচ্ছিক)</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  বর্তমান ঠিকানা *
                </label>
                <input
                  type="text"
                  required
                  value={presentAddress}
                  onChange={(e) => setPresentAddress(e.target.value)}
                  placeholder="গোয়েশপুর, পাবনা সদর, পাবনা"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                />
              </div>

              {/* Dynamic Warish / Family Heir Table */}
              {selectedService.has_warish_table && (
                <div className="pt-4 border-t border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        পরিবারের সদস্য / ওয়ারিশগণের বিবরণী *
                      </h4>
                      <p className="text-xs text-slate-500">
                        ওয়ারিশদের জন্ম তারিখ (DOB) লিখলে বা নির্বাচন করলে বয়স স্বয়ংক্রিয়ভাবে হিসাব হয়ে বসে যাবে
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addHeirRow}
                      className="flex items-center gap-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-xs font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>সদস্য যোগ করুন</span>
                    </button>
                  </div>

                  <div className="horizontal-scroll-table border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left tabular-nums">
                      <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 px-3 w-12 text-center">নং</th>
                          <th className="py-2.5 px-3 min-w-[165px]">সদস্যের নাম</th>
                          <th className="py-2.5 px-3 min-w-[165px]">এনআইডি / জন্ম নিবন্ধন নম্বর</th>
                          <th className="py-2.5 px-3 min-w-[140px]">জন্ম তারিখ (DOB)</th>
                          <th className="py-2.5 px-3 min-w-[90px]">বয়স (স্বয়ংক্রিয়)</th>
                          <th className="py-2.5 px-3 min-w-[105px]">সম্পর্ক</th>
                          <th className="py-2.5 px-2 w-10 text-center">মুছুন</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {heirs.map((heir, idx) => (
                          <tr key={idx} className="hover:bg-slate-50/50">
                            <td className="py-2 px-3 text-center font-mono font-bold text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                required
                                value={heir.name}
                                onChange={(e) => updateHeir(idx, 'name', e.target.value)}
                                placeholder="সদস্যের পুরো নাম"
                                className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs focus:ring-1 focus:ring-emerald-600 focus:outline-hidden"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                value={heir.nid_or_birth_cert || ''}
                                onChange={(e) => updateHeir(idx, 'nid_or_birth_cert', e.target.value)}
                                placeholder="NID বা জন্ম নিবন্ধন নং"
                                className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs font-mono focus:ring-1 focus:ring-emerald-600 focus:outline-hidden"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="date"
                                max={getTodayIsoDate()}
                                value={heir.dob}
                                onChange={(e) => updateHeir(idx, 'dob', e.target.value)}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs font-mono focus:ring-1 focus:ring-emerald-600 focus:outline-hidden bg-white"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="number"
                                min={0}
                                value={heir.age}
                                readOnly={Boolean(heir.dob)}
                                onChange={(e) => updateHeir(idx, 'age', parseInt(e.target.value, 10) || 0)}
                                title={heir.dob ? 'জন্ম তারিখ থেকে স্বয়ংক্রিয়ভাবে গণনাকৃত' : 'বয়স'}
                                className={`w-full px-2 py-1.5 border rounded text-xs font-mono font-bold focus:ring-1 focus:ring-emerald-600 focus:outline-hidden ${
                                  heir.dob
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                    : 'border-slate-300 bg-white text-slate-900'
                                }`}
                              />
                            </td>
                            <td className="py-2 px-3">
                              <select
                                value={heir.relation}
                                onChange={(e) => updateHeir(idx, 'relation', e.target.value)}
                                className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs focus:ring-1 focus:ring-emerald-600 focus:outline-hidden bg-white"
                              >
                                <option value="নিজ">নিজ</option>
                                <option value="পরিবার প্রধান">পরিবার প্রধান</option>
                                <option value="পিতা">পিতা</option>
                                <option value="মাতা">মাতা</option>
                                <option value="স্বামী">স্বামী</option>
                                <option value="স্ত্রী">স্ত্রী</option>
                                <option value="পুত্র">পুত্র</option>
                                <option value="কন্যা">কন্যা</option>
                                <option value="ভাই">ভাই</option>
                                <option value="বোন">বোন</option>
                              </select>
                            </td>
                            <td className="py-2 px-2 text-center">
                              {heirs.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeHeir(idx)}
                                  className="text-red-500 hover:text-red-700 p-1 rounded"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-6 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={onCancel}
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 transition-colors text-xs"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>পূর্ববর্তী</span>
                </button>

                <button
                  type="submit"
                  className="flex items-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-6 py-2.5 rounded-xl transition-colors shadow-sm text-sm"
                >
                  <span>পরবর্তী ধাপ (নথি আপলোড)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* STEP 2: নথি আপলোড */}
        {step === 2 && (
          <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm animate-fadeIn">
            <div className="border-b border-slate-200 pb-4 mb-6">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                প্রয়োজনীয় কাগজপত্র আপলোড করুন
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                আবেদন যাচাইয়ের জন্য সুস্পষ্ট স্ক্যান কপি সংযুক্ত করুন (PDF, JPG, PNG • সর্বোচ্চ ২ মেগাবাইট)
              </p>
            </div>

            {uploadError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
                <span>{uploadError}</span>
              </div>
            )}

            <div className="space-y-4">
              {[
                {
                  key: 'nid' as const,
                  title: 'জাতীয় পরিচয়পত্র / জন্ম নিবন্ধন সনদ *',
                  icon: FileText,
                },
                {
                  key: 'photo' as const,
                  title: 'আবেদনকারীর সাম্প্রতিক ছবি *',
                  icon: User,
                },
                {
                  key: 'proof' as const,
                  title: 'ইউনিয়ন পরিষদ প্রত্যয়ন / স্থানীয় সুপারিশ কপি',
                  icon: ShieldCheck,
                },
              ].map((docItem) => {
                const Icon = docItem.icon;
                const info = uploadedDocs[docItem.key];
                return (
                  <div
                    key={docItem.key}
                    className="p-4 border border-dashed border-slate-300 rounded-xl bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className="w-8 h-8 text-emerald-700 shrink-0" />
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-slate-900">{docItem.title}</h4>
                        <span className="text-xs text-slate-600 block truncate">
                          {info?.name} {info?.sizeText ? `(${info.sizeText})` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1 ${
                          info?.isReal
                            ? 'text-emerald-800 bg-emerald-100'
                            : 'text-slate-700 bg-slate-200/80'
                        }`}
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        <span>{info?.isReal ? 'নতুন ফাইল নির্বাচিত' : 'সংযুক্ত'}</span>
                      </span>

                      <label className="cursor-pointer bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>ফাইল পরিবর্তন</span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                          className="hidden"
                          onChange={(e) => handleFilePick(docItem.key, e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-6 mt-8 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 transition-colors text-xs"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>পূর্ববর্তী (তথ্য পরিবর্তন)</span>
              </button>

              <button
                type="button"
                onClick={handleStep2Submit}
                className="flex items-center gap-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-6 py-2.5 rounded-xl transition-colors shadow-sm text-sm"
              >
                <span>পরবর্তী ধাপ (ফি পরিশোধ)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: ফি পরিশোধ */}
        {step === 3 && (
          <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm animate-fadeIn">
            <div className="border-b border-slate-200 pb-4 mb-6">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                সরকারি ফি পরিশোধ
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                আবেদন প্রক্রিয়া শুরু করতে ডিজিটাল পেমেন্ট সম্পন্ন করুন
              </p>
            </div>

            <div className="bg-emerald-50/70 p-6 rounded-2xl border border-emerald-100 mb-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-bold text-emerald-800 uppercase tracking-wide">
                    আবেদনের সারাংশ
                  </span>
                  <h3 className="text-lg font-bold text-slate-900 mt-1">
                    {selectedService.name_bn}
                  </h3>
                  <p className="text-xs text-slate-600">
                    প্রতিষ্ঠান: {selectedUnit.name_bn} ({wardNo} নং ওয়ার্ড)
                  </p>
                  <p className="text-xs text-slate-600 font-mono mt-0.5">
                    আবেদন ট্র্যাকিং নম্বর: <strong className="text-slate-900">{generatedTrackingNo}</strong>
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-xs text-slate-500 block">মোট প্রদেয় ফি:</span>
                  <span className="text-3xl font-black text-emerald-800 font-mono tabular-nums">
                    ৳{getServiceFeeForUnit(selectedService, selectedUnit.id)}
                  </span>
                </div>
              </div>
            </div>

            {paymentError && (
              <div className="mb-5 p-4 rounded-xl bg-red-50 border-2 border-red-300 text-red-900 text-xs flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 text-red-700 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-extrabold text-sm text-red-900">
                    পেমেন্ট ব্যর্থ বা অসম্পূর্ণ (Payment Failed)!
                  </div>
                  <div className="font-medium text-red-800">{paymentError}</div>
                </div>
              </div>
            )}

            <div className="border border-slate-200 rounded-xl p-5 mb-6 space-y-4">
              <div>
                <h4 className="text-sm font-bold text-slate-800 mb-2">
                  অনলাইন পেমেন্ট গেটওয়ে নির্বাচন করুন (সরাসরি পেমেন্ট পেজে রিডাইরেক্ট হবে):
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setOnlineMethod('eps')}
                    className={`p-3.5 rounded-xl border-2 text-left transition-all flex items-center gap-3 cursor-pointer ${
                      onlineMethod === 'eps'
                        ? 'border-[#1D4ED8] bg-blue-50/80 shadow-xs'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-lg bg-[#1D4ED8] text-white font-black text-xs flex items-center justify-center shrink-0">
                      EPS
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold text-slate-900">ইপিএস (EPS Gateway)</div>
                      <div className="text-[11px] text-slate-600">বিকাশ, নগদ, রকেট ও সকল ব্যাংক কার্ড</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setOnlineMethod('bkash')}
                    className={`p-3.5 rounded-xl border-2 text-left transition-all flex items-center gap-3 cursor-pointer ${
                      onlineMethod === 'bkash'
                        ? 'border-[#E2136E] bg-pink-50/80 shadow-xs'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-lg bg-[#E2136E] text-white font-black text-xs flex items-center justify-center shrink-0">
                      bKash
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold text-slate-900">বিকাশ (bKash PGW)</div>
                      <div className="text-[11px] text-slate-600">সরাসরি বিকাশ মার্চেন্ট চেকআউট</div>
                    </div>
                  </button>
                </div>
              </div>

              <ul className="text-xs text-slate-600 space-y-1.5 list-disc list-inside pt-2 border-t border-slate-100">
                <li>
                  নিচের বাটনে ক্লিক করলে সরাসরি অফিসিয়াল <strong>{onlineMethod === 'eps' ? 'EPS' : 'bKash'}</strong> পেমেন্ট পেজ ওপেন হবে এবং পেমেন্ট শেষে স্বয়ংক্রিয়ভাবে এই পেজে ফিরে এসে <strong>Verified / Failed</strong> দেখাবে।
                </li>
                <li>
                  আপনার পরিশোধিত ফি সরাসরি নির্বাচিত <strong>{selectedUnit.name_bn}</strong>-এর চেয়ারম্যানের পেমেন্ট গেটওয়েতে জমা হবে।
                </li>
              </ul>
            </div>

            {/* Exclusive Chairman / Secretary Cash Payment Section */}
            {canReceiveCash && (
              <div className="mb-6 p-5 rounded-2xl border-2 border-emerald-600 bg-emerald-50/70 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                      <Banknote className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm sm:text-base font-extrabold text-emerald-950">
                        নগদ অর্থ গ্রহণ (Payment Received by Cash)
                      </h4>
                      <p className="text-xs text-emerald-800 mt-0.5">
                        আদায়কারী: <strong>{userSession?.name}</strong> ({userSession?.title_bn}) · {selectedUnit.name_bn}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold bg-emerald-800 text-white px-2.5 py-1 rounded-full">
                    চেয়ারম্যান / সচিব অনুমোদিত
                  </span>
                </div>

                <div>
                  <label className="text-xs font-bold text-emerald-950 block mb-1">
                    নগদ রসিদ / মন্তব্য (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={cashNote}
                    onChange={(e) => setCashNote(e.target.value)}
                    placeholder="যেমন: ইউপি কাউন্টার রসিদ নং ১০৪ — নগদ প্রাপ্তি"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-300 bg-white text-xs sm:text-sm text-slate-900 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                  />
                </div>

                <button
                  type="button"
                  disabled={submittingPayment}
                  onClick={handleCashReceivedSubmit}
                  className="w-full flex items-center justify-center gap-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold px-6 py-3 rounded-xl transition-all shadow-sm text-xs sm:text-sm cursor-pointer"
                >
                  <Banknote className="w-4 h-4" />
                  <span>
                    {submittingPayment
                      ? 'নগদ অর্থ গ্রহণ সংরক্ষণ হচ্ছে...'
                      : `নগদ অর্থ গ্রহণ নিশ্চিত করুন — Cash Received (৳${getServiceFeeForUnit(
                          selectedService,
                          selectedUnit.id
                        )})`}
                  </span>
                </button>
              </div>
            )}

            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 transition-colors text-xs cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>পূর্ববর্তী</span>
              </button>

              <button
                type="button"
                disabled={submittingPayment}
                onClick={handleDirectOnlinePayment}
                className={`flex items-center gap-2 disabled:opacity-50 font-bold px-6 sm:px-8 py-3 rounded-xl transition-all shadow-md text-xs sm:text-sm cursor-pointer ${
                  onlineMethod === 'bkash'
                    ? 'bg-[#E2136E] hover:bg-[#c81061] text-white'
                    : 'bg-[#1D4ED8] hover:bg-[#1e40af] text-white'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>
                  {submittingPayment
                    ? `${onlineMethod === 'bkash' ? 'bKash' : 'EPS'} পেমেন্ট পেজে রিডাইরেক্ট হচ্ছে...`
                    : `${onlineMethod === 'bkash' ? 'bKash' : 'EPS'} গেটওয়েতে ফি পরিশোধ করুন (৳${getServiceFeeForUnit(
                        selectedService,
                        selectedUnit.id
                      )})`}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: আবেদন সম্পন্ন */}
        {step === 4 && completedApp && (
          <div className="bg-white p-6 sm:p-10 rounded-2xl border border-slate-200 shadow-lg text-center animate-fadeIn space-y-6">
            <div className="no-print w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-sm">
              <CheckCircle className="w-10 h-10" />
            </div>

            <div className="no-print space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 font-extrabold text-xs">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>পেমেন্ট ভেরিফাইড ও সম্পন্ন (Payment Verified & Completed)</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
                আবেদন ও পেমেন্ট সফলভাবে সম্পন্ন হয়েছে!
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                আপনার আবেদনটি <strong className="text-slate-900">{selectedUnit.name_bn}</strong> এর যাচাই তালিকায় অন্তর্ভুক্ত করা হয়েছে।
              </p>
            </div>

            {/* Clean Printable Official Receipt */}
            <div
              id="printable-receipt"
              className="max-w-lg mx-auto bg-white border-2 border-emerald-800/30 rounded-xl p-5 sm:p-6 text-left text-xs space-y-3"
            >
              <div className="flex items-center justify-between gap-3 border-b-2 border-emerald-900 pb-3">
                <div className="flex items-center gap-2.5">
                  <BangladeshEmblem size={40} />
                  <div>
                    <div className="text-[10px] font-semibold text-slate-600">
                      গণপ্রজাতন্ত্রী বাংলাদেশ সরকার · PottoyonBD
                    </div>
                    <div className="text-sm font-black text-emerald-950">{selectedUnit.name_bn}</div>
                    <div className="text-[11px] text-slate-600">
                      {selectedUnit.upazila_bn}, {selectedUnit.district_bn}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-extrabold text-emerald-900">আবেদন ও পেমেন্ট রসিদ</div>
                  <div className="text-[10px] text-slate-500">
                    তারিখ: {new Date(completedApp.paid_at || completedApp.created_at).toLocaleDateString('bn-BD')}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500">ট্র্যাকিং নম্বর:</span>
                  <span className="font-mono font-bold text-emerald-800 text-sm">
                    {completedApp.tracking_no}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">আবেদনকারীর নাম:</span>
                  <span className="font-semibold text-slate-800">{completedApp.applicant_name_bn}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">পিতার নাম:</span>
                  <span className="font-semibold text-slate-800">{completedApp.father_name_bn}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">সেবার নাম:</span>
                  <span className="font-semibold text-slate-800">{completedApp.service_name_bn}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">ওয়ার্ড নম্বর:</span>
                  <span className="font-semibold text-slate-800">{completedApp.ward_no} নং ওয়ার্ড</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">পরিশোধিত ফি:</span>
                  <span className="font-bold text-emerald-700 font-mono">৳{completedApp.fee_amount}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">পেমেন্ট মাধ্যম:</span>
                  <span className="font-bold text-slate-800">
                    {completedApp.payment_method === 'cash'
                      ? 'নগদ অর্থ গ্রহণ (Cash Received)'
                      : completedApp.payment_method === 'bkash'
                      ? 'বিকাশ (bKash PGW)'
                      : completedApp.payment_method === 'eps'
                      ? 'ইপিএস (EPS Gateway)'
                      : 'ONLINE'}
                  </span>
                </div>
                {completedApp.gateway_merchant_account && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">প্রাপক মার্চেন্ট অ্যাকাউন্ট:</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {completedApp.gateway_merchant_account}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">ট্রানজেকশন / রসিদ আইডি:</span>
                  <span className="font-mono text-slate-800">{completedApp.transaction_id}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200">
                  <span className="text-slate-500">বর্তমান অবস্থা:</span>
                  <span className="font-bold text-emerald-800">ফি পরিশোধিত (যাচাই প্রক্রিয়াধীন)</span>
                </div>
              </div>

              <div className="pt-2 border-t border-dashed border-slate-300 text-[10px] text-slate-500 text-center">
                ট্র্যাকিং নম্বর ব্যবহার করে অনলাইনে আবেদনের অগ্রগতি ও সনদ যাচাই করা যাবে।
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => openReceiptPrintPage(completedApp, selectedUnit, true)}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-emerald-700 bg-emerald-50 text-emerald-900 font-bold hover:bg-emerald-100 transition-colors text-xs cursor-pointer shadow-2xs"
              >
                <Printer className="w-4 h-4 text-emerald-800" />
                <span>রসিদ প্রিন্ট করুন</span>
              </button>

              {isModal && (
                <button
                  type="button"
                  onClick={handleStartAnother}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 py-2.5 rounded-xl transition-colors text-xs shadow-sm cursor-pointer"
                >
                  আরেকটি নতুন আবেদন
                </button>
              )}

              <button
                type="button"
                onClick={onCancel}
                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-6 py-2.5 rounded-xl transition-colors text-xs shadow-sm cursor-pointer"
              >
                {isModal
                  ? 'বন্ধ করুন'
                  : userSession && userSession.role !== 'citizen'
                  ? 'ড্যাশবোর্ডে ফিরে যান'
                  : 'হোম পেজে ফিরে যান'}
              </button>
            </div>
          </div>
        )}

        {/* Real Server-Verified Payment Modal */}
        <PaymentModal
          isOpen={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
          amount={getServiceFeeForUnit(selectedService, selectedUnit.id)}
          serviceTitle={selectedService.name_bn}
          trackingNo={createdDraftApp?.tracking_no || generatedTrackingNo}
          unitId={selectedUnit.id}
          unitNameBn={selectedUnit.name_bn}
          chairmanNameBn={selectedUnit.chairman_or_mayor_name_bn}
          authToken={effectiveToken}
          onEnsureApplicationCreated={ensureApplicationCreated}
          onPaymentVerified={handlePaymentVerified}
          lang={lang}
        />
      </div>
    </div>
  );
};
