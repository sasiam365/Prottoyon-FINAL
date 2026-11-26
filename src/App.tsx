import React, { useState, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { FileCheck2, ArrowRight, LogOut, CheckCircle2, AlertCircle, X } from 'lucide-react';
import { printElementById } from './utils/documentActions';
import { Header } from './components/common/Header';
import { Footer } from './components/common/Footer';
import { MobileBottomNav } from './components/common/MobileBottomNav';
import { HeroSection } from './components/home/HeroSection';
import { InstitutionSelector } from './components/home/InstitutionSelector';
import { PopularServices } from './components/home/PopularServices';
import { NoticeBoardCard } from './components/home/NoticeBoardCard';
import { QuickActionBanner } from './components/home/QuickActionBanner';
import { AllServicesView } from './components/services/AllServicesView';
import { InstitutionDirectoryView } from './components/institutions/InstitutionDirectoryView';
import { InstitutionDetailView } from './components/institutions/InstitutionDetailView';
import { ApplicationWizard } from './components/application/ApplicationWizard';
import { ApplicationTrackingView } from './components/tracking/ApplicationTrackingView';
import { CertificateVerificationView } from './components/verification/CertificateVerificationView';
import { WarishCertificateView } from './components/certificate/WarishCertificateView';
import { CertificatePrintPage } from './components/certificate/CertificatePrintPage';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { AdminLoginView } from './components/admin/AdminLoginView';
import { AuthModal, type AuthModalTab } from './components/auth/AuthModal';
import { AccountSettingsModal } from './components/auth/AccountSettingsModal';
import { CitizenDashboard } from './components/citizen/CitizenDashboard';
import { AboutView } from './components/pages/AboutView';
import { NoticesView } from './components/pages/NoticesView';
import { ContactView } from './components/pages/ContactView';
import { LegalView } from './components/pages/LegalView';
import { storage } from './services/storage';
import { api } from './services/api';
import {
  AdministrativeUnit,
  Service,
  Certificate,
  Application,
  Notice,
  UserSession,
} from './types';

export default function App() {
  const [lang, setLang] = useState<'bn' | 'en'>('bn');
  const [currentView, setCurrentView] = useState<string>('home');
  const [viewParam, setViewParam] = useState<string | undefined>(undefined);
  const [servicesInitialCategory, setServicesInitialCategory] = useState<string>('all');
  const [servicesSearchQuery, setServicesSearchQuery] = useState<string>('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('srv_warish');
  const [selectedUnitId, setSelectedUnitId] = useState<string>('unit_goyeshpur');
  const [activeCertificate, setActiveCertificate] = useState<Certificate | null>(null);
  const [activeCertificateTrackingNo, setActiveCertificateTrackingNo] = useState<string | undefined>(
    undefined
  );
  const [printCertificateId, setPrintCertificateId] = useState<string | undefined>(undefined);
  const [printAutoTrigger, setPrintAutoTrigger] = useState<boolean>(false);
  const [printReturnView, setPrintReturnView] = useState<string>('home');

  // Payment callback banner (from real bKash / EPS redirect callbacks)
  const [paymentBanner, setPaymentBanner] = useState<{
    status: 'success' | 'failed';
    tracking?: string;
    trx?: string;
  } | null>(null);

  // Unified Login / Register Popup Modal state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('citizen_login');

  // Self-service Account Settings (ID, Name, Password) Modal state
  const [accountSettingsOpen, setAccountSettingsOpen] = useState(false);

  // Logout Confirmation Popup Modal state
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);

  // User session state
  const [userSession, setUserSession] = useState<UserSession>({
    role: 'citizen',
    name: 'সাধারণ নাগরিক',
    title_bn: 'নাগরিক সেবা ব্যবহারকারী',
  });

  // Live data state (seeded immediately, synced with backend API)
  const [institutions, setInstitutions] = useState<AdministrativeUnit[]>(() => storage.getInstitutions());
  const [services, setServices] = useState<Service[]>(() => storage.getServices());
  const [notices, setNotices] = useState<Notice[]>(() => storage.getNotices());

  const refreshPlatformData = useCallback(async () => {
    try {
      const [instRes, srvList, noticeList] = await Promise.all([
        fetch('/api/institutions').then((r) => (r.ok ? r.json() : null)),
        api.listServices().catch(() => null),
        api.listNotices().catch(() => null),
      ]);
      if (Array.isArray(instRes) && instRes.length > 0) {
        setInstitutions(instRes.filter((u: AdministrativeUnit) => u.type === 'union_parishad'));
      }
      if (Array.isArray(srvList) && srvList.length > 0) setServices(srvList);
      if (Array.isArray(noticeList) && noticeList.length > 0) setNotices(noticeList);
    } catch {
      // keep initial seed fallback cleanly
    }
  }, []);

  useEffect(() => {
    refreshPlatformData();
  }, [refreshPlatformData]);

  // URL path detector for /verify/{token} and /certificates/{id}/print
  useEffect(() => {
    const syncFromPath = () => {
      const path = window.location.pathname;
      const certPrintMatch = path.match(/^\/certificates\/([^/]+)\/print\/?$/);
      if (certPrintMatch) {
        const certId = decodeURIComponent(certPrintMatch[1]);
        const qs = new URLSearchParams(window.location.search);
        const trackingParam = qs.get('tracking_no') || undefined;
        const autoPrintParam = qs.get('autoprint') !== '0';
        setPrintCertificateId(certId);
        if (trackingParam) setActiveCertificateTrackingNo(trackingParam);
        setPrintAutoTrigger(autoPrintParam);
        setCurrentView('certificate_print');
        return;
      }

      if (path.startsWith('/verify/')) {
        const token = decodeURIComponent(path.slice('/verify/'.length)).replace(/\/+$/, '');
        if (token) {
          setCurrentView('verify');
          setViewParam(token);
        }
      } else if (path === '/verify') {
        setCurrentView('verify');
      } else {
        const qs = new URLSearchParams(window.location.search);
        const payStatus = qs.get('payment_status');
        if (payStatus === 'success' || payStatus === 'failed') {
          const tracking = qs.get('tracking') || undefined;
          const trx = qs.get('trx') || undefined;
          setPaymentBanner({ status: payStatus, tracking, trx });
          if (tracking) {
            setCurrentView('tracking');
            setViewParam(tracking);
          }
          window.history.replaceState({}, '', '/');
          return;
        }
        setCurrentView((prev) => (prev === 'certificate_print' ? printReturnView : prev));
      }
    };
    syncFromPath();
    window.addEventListener('popstate', syncFromPath);
    return () => window.removeEventListener('popstate', syncFromPath);
  }, [printReturnView]);

  const handleOpenAuthModal = (tab: AuthModalTab = 'citizen_login') => {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  };

  const handleNavigate = (view: string, param?: string) => {
    if (view === 'admin_login') {
      handleOpenAuthModal('admin_login');
      return;
    }
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setCurrentView(view);
    setViewParam(param);
    if (view === 'services') {
      setServicesInitialCategory(param || 'all');
      if (!param) setServicesSearchQuery('');
    }
    if (view === 'institution_detail' && param) {
      setSelectedUnitId(param);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSearchServices = (query: string) => {
    setServicesInitialCategory('all');
    setServicesSearchQuery(query);
    setCurrentView('services');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleLang = () => {
    const next = lang === 'bn' ? 'en' : 'bn';
    setLang(next);
    document.documentElement.lang = next;
  };

  const handleRequestLogout = () => {
    setLogoutModalOpen(true);
  };

  const handleConfirmLogout = async () => {
    setLogoutBusy(true);
    try {
      await api.logout();
    } catch {
      // ignore
    } finally {
      setLogoutBusy(false);
      setLogoutModalOpen(false);
    }
    setUserSession({
      role: 'citizen',
      name: 'সাধারণ নাগরিক',
      title_bn: 'নাগরিক সেবা ব্যবহারকারী',
    });
    setCurrentView('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleApplyService = (serviceId: string, unitId?: string) => {
    setSelectedServiceId(serviceId);
    if (unitId) setSelectedUnitId(unitId);
    setCurrentView('apply');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleApplicationCompleted = (app: Application) => {
    storage.saveApplication(app);
  };

  const handleViewCertificate = (cert: Certificate, trackingNo?: string) => {
    setActiveCertificate(cert);
    setActiveCertificateTrackingNo(trackingNo);
    setCurrentView('certificate_view');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenCertificatePrintRoute = (
    cert: Certificate,
    trackingNo?: string,
    autoPrint = true
  ) => {
    const effectiveTracking = trackingNo || cert.application_tracking_no;
    const qs = new URLSearchParams();
    if (effectiveTracking) qs.set('tracking_no', effectiveTracking);
    qs.set('autoprint', autoPrint ? '1' : '0');
    const targetUrl = `/certificates/${encodeURIComponent(cert.id)}/print?${qs.toString()}`;
    window.history.pushState({ view: 'certificate_print', certId: cert.id }, '', targetUrl);

    flushSync(() => {
      setPrintReturnView(currentView === 'certificate_print' ? printReturnView : currentView);
      setActiveCertificate(cert);
      setActiveCertificateTrackingNo(effectiveTracking);
      setPrintCertificateId(cert.id);
      setPrintAutoTrigger(false);
      setCurrentView('certificate_print');
    });

    window.scrollTo({ top: 0 });
    if (autoPrint) {
      void printElementById('printable-certificate', {
        title: `${cert.certificate_title_bn || 'সনদপত্র'} - ${cert.certificate_number || cert.certificate_no}`,
        pageMargin: '8mm',
      });
    }
  };

  const handleExitCertificatePrintRoute = () => {
    if (window.location.pathname.startsWith('/certificates/')) {
      window.history.pushState({}, '', '/');
    }
    setCurrentView(printReturnView || 'home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectedInstitution =
    institutions.find((i) => i.id === selectedUnitId) || institutions[0];

  // Dedicated standalone certificate print route (/certificates/:id/print)
  // Renders ONLY the A4 certificate document without any site headers, sidebars, footers, or dashboard UI.
  if (currentView === 'certificate_print' && printCertificateId) {
    return (
      <CertificatePrintPage
        certificateId={printCertificateId}
        initialCertificate={activeCertificate}
        institutions={institutions}
        authToken={userSession.token}
        trackingNo={activeCertificateTrackingNo}
        autoPrint={printAutoTrigger}
        onBack={handleExitCertificatePrintRoute}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F6F4] text-slate-800">
      {/* Universal Top Header */}
      <div className="print-hide-when-modal no-print">
        <Header
          currentView={currentView}
          onNavigate={handleNavigate}
          onSearchServices={handleSearchServices}
          lang={lang}
          onToggleLang={handleToggleLang}
          institutions={institutions}
          userSession={userSession}
          onOpenAuthModal={handleOpenAuthModal}
          onOpenAccountSettings={() => setAccountSettingsOpen(true)}
          onLogout={handleRequestLogout}
        />
      </div>

      {/* Real Gateway Callback Status Banner */}
      {paymentBanner && (
        <div
          className={`no-print px-4 py-3 text-xs font-semibold border-b ${
            paymentBanner.status === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {paymentBanner.status === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
              )}
              <span>
                {paymentBanner.status === 'success'
                  ? `পেমেন্ট সফলভাবে যাচাই ও সম্পন্ন হয়েছে! ${paymentBanner.tracking ? `ট্র্যাকিং: ${paymentBanner.tracking}` : ''} ${paymentBanner.trx ? `· TrxID: ${paymentBanner.trx}` : ''}`
                  : `অনলাইন পেমেন্ট সম্পন্ন হয়নি বা বাতিল করা হয়েছে। ${paymentBanner.tracking ? `ট্র্যাকিং: ${paymentBanner.tracking}` : ''}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPaymentBanner(null)}
              className="p-1 rounded hover:bg-black/5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main View Router */}
      <div className="flex-1 min-w-0">
        {/* 1. HOMEPAGE */}
        {currentView === 'home' && (
          <main className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
              <div className="lg:col-span-8 space-y-6">
                <HeroSection
                  onApplyClick={() => handleApplyService('srv_warish')}
                  onTrackClick={() => handleNavigate('tracking')}
                  lang={lang}
                />

                <PopularServices
                  onSelectService={(serviceId) => handleApplyService(serviceId)}
                  onViewAllServices={() => handleNavigate('services', 'all')}
                  lang={lang}
                />
              </div>

              <div className="lg:col-span-4 space-y-5">
                <section className="hidden lg:flex bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs items-start gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-[#08783F] flex items-center justify-center shrink-0 border border-emerald-100">
                    <FileCheck2 className="w-7 h-7" />
                  </div>
                  <div className="space-y-2 flex-1">
                    <h2 className="text-lg font-bold text-slate-900 leading-tight">
                      {lang === 'bn' ? 'উত্তরাধিকার সনদ' : 'Inheritance Certificate'}
                    </h2>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {lang === 'bn'
                        ? 'অনলাইনে আবেদন করে সহজেই সংগ্রহ করুন।'
                        : 'Apply online and collect your verified certificate easily.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleApplyService('srv_inheritance')}
                      className="inline-flex items-center gap-1.5 bg-[#08783F] hover:bg-[#064E32] text-white text-xs font-bold px-4 py-2 rounded-lg transition-colors shadow-2xs cursor-pointer"
                    >
                      <span>{lang === 'bn' ? 'আবেদন করুন' : 'Apply Now'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </section>

                <InstitutionSelector
                  institutions={institutions}
                  onSelectInstitution={(unitId) => handleApplyService('srv_warish', unitId)}
                  onViewDetails={(unitId) => handleNavigate('institution_detail', unitId)}
                  lang={lang}
                />

                <NoticeBoardCard
                  notices={notices}
                  onViewAllNotices={() => handleNavigate('notices')}
                  onSelectNotice={() => handleNavigate('notices')}
                  lang={lang}
                />
              </div>
            </div>

            <QuickActionBanner
              onNavigateServices={(cat) => handleNavigate('services', cat)}
              onApplyHoldingTax={() => handleApplyService('srv_holding_tax')}
              lang={lang}
            />
          </main>
        )}

        {/* 2. ALL SERVICES (47 Services) */}
        {currentView === 'services' && (
          <AllServicesView
            services={services}
            onApplyService={(serviceId) => handleApplyService(serviceId)}
            lang={lang}
            initialCategory={servicesInitialCategory}
            initialSearchQuery={servicesSearchQuery}
          />
        )}

        {/* 3. UNION DIRECTORY */}
        {currentView === 'union_directory' && (
          <InstitutionDirectoryView
            institutions={institutions}
            onSelectInstitution={(unitId) => handleNavigate('institution_detail', unitId)}
            lang={lang}
          />
        )}

        {/* 4. INSTITUTION DETAIL */}
        {currentView === 'institution_detail' && (
          <InstitutionDetailView
            institution={selectedInstitution}
            services={services}
            onApplyService={(serviceId, unitId) => handleApplyService(serviceId, unitId)}
            onBack={() => handleNavigate('union_directory')}
            lang={lang}
          />
        )}

        {/* 5. ONLINE APPLICATION 4-STEP WIZARD */}
        {currentView === 'apply' && (
          <ApplicationWizard
            initialServiceId={selectedServiceId}
            initialUnitId={selectedUnitId}
            institutions={institutions}
            services={services}
            authToken={userSession.token}
            userSession={userSession}
            paymentCallbackResult={paymentBanner}
            onComplete={handleApplicationCompleted}
            onCancel={() => {
              setPaymentBanner(null);
              handleNavigate(userSession.role !== 'citizen' ? 'admin_dashboard' : 'home');
            }}
            lang={lang}
          />
        )}

        {/* 6. APPLICATION TRACKING */}
        {currentView === 'tracking' && (
          <ApplicationTrackingView
            initialTrackingNo={viewParam || ''}
            onViewCertificate={handleViewCertificate}
            onPrintCertificate={(cert, trackingNo) => handleOpenCertificatePrintRoute(cert, trackingNo, true)}
            lang={lang}
          />
        )}

        {/* 7. CERTIFICATE VERIFICATION (QR & Token) */}
        {currentView === 'verify' && (
          <CertificateVerificationView
            initialToken={viewParam || ''}
            onNavigateHome={() => handleNavigate('home')}
            lang={lang}
          />
        )}

        {/* 8. FULL WARISH CERTIFICATE PRINT/VIEW */}
        {currentView === 'certificate_view' && activeCertificate && (
          <WarishCertificateView
            certificate={activeCertificate}
            institution={institutions.find((i) => i.id === activeCertificate.administrative_unit_id)}
            authToken={userSession.token}
            trackingNo={activeCertificateTrackingNo}
            onOpenPrintRoute={(cert, trackingNo) => handleOpenCertificatePrintRoute(cert, trackingNo, true)}
            onBack={() =>
              handleNavigate(
                userSession.role === 'citizen' ? 'citizen_dashboard' : 'admin_dashboard'
              )
            }
            lang={lang}
          />
        )}

        {/* 9. CITIZEN SELF-SERVICE DASHBOARD */}
        {currentView === 'citizen_dashboard' && (
          <CitizenDashboard
            userSession={userSession}
            institutions={institutions}
            onApplyNew={() => handleApplyService('srv_warish')}
            onNavigateVerify={(token) => handleNavigate('verify', token)}
            onNavigateTracking={() => handleNavigate('tracking')}
            onNavigateAdminLogin={() => handleOpenAuthModal('admin_login')}
            onOpenAccountSettings={() => setAccountSettingsOpen(true)}
            onPrintCertificate={(cert, trackingNo) => handleOpenCertificatePrintRoute(cert, trackingNo, true)}
            onLogout={handleRequestLogout}
          />
        )}

        {/* 10. ADMINISTRATIVE DASHBOARD */}
        {currentView === 'admin_dashboard' && (
          <AdminDashboard
            userSession={userSession}
            institutions={institutions}
            services={services}
            onViewCertificate={(cert) => handleViewCertificate(cert)}
            onPrintCertificate={(cert, trackingNo) => handleOpenCertificatePrintRoute(cert, trackingNo, true)}
            onNavigateVerify={(token) => handleNavigate('verify', token)}
            onRefreshPlatformData={refreshPlatformData}
            onApplyNewService={(serviceId, unitId) => handleApplyService(serviceId || 'srv_warish', unitId)}
            onOpenAccountSettings={() => setAccountSettingsOpen(true)}
            onLogout={handleRequestLogout}
            lang={lang}
          />
        )}

        {/* 11. ADMINISTRATIVE LOGIN FALLBACK */}
        {currentView === 'admin_login' && (
          <AdminLoginView
            institutions={institutions}
            onLoginSuccess={(session) => {
              setUserSession(session);
              setCurrentView(session.role === 'citizen' ? 'citizen_dashboard' : 'admin_dashboard');
            }}
            onCancel={() => handleNavigate('home')}
            lang={lang}
          />
        )}

        {/* 12. ABOUT PAGE */}
        {currentView === 'about' && (
          <AboutView onApplyClick={() => handleApplyService('srv_warish')} lang={lang} />
        )}

        {/* 13. NOTICES */}
        {currentView === 'notices' && <NoticesView />}

        {/* 14. CONTACT */}
        {currentView === 'contact' && <ContactView />}

        {/* 15. LEGAL (Privacy & Terms) */}
        {currentView === 'privacy' && <LegalView type="privacy" />}
        {currentView === 'terms' && <LegalView type="terms" />}
      </div>

      {/* Universal Footer */}
      <div className="print-hide-when-modal no-print">
        <Footer onNavigate={handleNavigate} lang={lang} />
      </div>

      {/* Mobile Fixed 5-Item Bottom Navigation */}
      <div className="print-hide-when-modal no-print">
        <MobileBottomNav
          currentView={currentView}
          onNavigate={(view) => handleNavigate(view)}
          userSession={userSession}
          lang={lang}
        />
      </div>

      {/* Unified Login & Register Popup Modal */}
      <AuthModal
        isOpen={authModalOpen}
        initialTab={authModalTab}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={(session) => {
          setUserSession(session);
          setCurrentView(session.role === 'citizen' ? 'citizen_dashboard' : 'admin_dashboard');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        lang={lang}
      />

      {/* Self-service Account Settings Popup Modal (Name, User ID & Password) */}
      <AccountSettingsModal
        isOpen={accountSettingsOpen}
        userSession={userSession}
        onClose={() => setAccountSettingsOpen(false)}
        onSessionUpdated={(updated) => setUserSession(updated)}
        lang={lang}
      />

      {/* Logout Confirmation Popup Modal */}
      {logoutModalOpen && (
        <div
          className="no-print fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          onClick={() => !logoutBusy && setLogoutModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm logout"
        >
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-slate-200 text-xs animate-fadeIn"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {lang === 'bn' ? 'লগআউট নিশ্চিত করুন' : 'Confirm Logout'}
                </h3>
                <p className="text-slate-600 mt-1 leading-relaxed">
                  {lang === 'bn'
                    ? `আপনি কি নিশ্চিত যে "${userSession.name}" একাউন্ট থেকে লগআউট করতে চান?`
                    : `Are you sure you want to log out from "${userSession.name}"?`}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={logoutBusy}
                onClick={() => setLogoutModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold transition-colors cursor-pointer"
              >
                {lang === 'bn' ? 'না, থাকুন' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={logoutBusy}
                onClick={handleConfirmLogout}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  {logoutBusy
                    ? lang === 'bn'
                      ? 'লগআউট হচ্ছে...'
                      : 'Logging out...'
                    : lang === 'bn'
                    ? 'হ্যাঁ, লগআউট করুন'
                    : 'Yes, Logout'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
