import React, { useState } from 'react';
import {
  MapPin,
  ChevronDown,
  User,
  Home,
  FileText,
  Search,
  Bell,
  Building2,
  Shield,
  Menu,
  X,
  LogIn,
  LogOut,
  UserPlus,
  UserCog,
  LayoutDashboard,
  LayoutGrid,
  QrCode,
  Phone,
  Briefcase
} from 'lucide-react';
import { BangladeshEmblem } from './BangladeshEmblem';
import { AdministrativeUnit, UserSession } from '../../types';
import { type AuthModalTab } from '../auth/AuthModal';

interface HeaderProps {
  currentView: string;
  onNavigate: (view: string, param?: string) => void;
  onSearchServices: (query: string) => void;
  lang: 'bn' | 'en';
  onToggleLang: () => void;
  institutions: AdministrativeUnit[];
  userSession: UserSession;
  onOpenAuthModal: (tab: AuthModalTab) => void;
  onOpenAccountSettings?: () => void;
  onLogout?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentView,
  onNavigate,
  onSearchServices,
  lang,
  onToggleLang,
  institutions,
  userSession,
  onOpenAuthModal,
  onOpenAccountSettings,
  onLogout,
}) => {
  const [unionDropdownOpen, setUnionDropdownOpen] = useState(false);
  const [servicesDropdownOpen, setServicesDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [locationMenuOpen, setLocationMenuOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');

  const unions = institutions.filter((i) => i.type === 'union_parishad');

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchServices(searchInput);
  };

  const getRoleDisplayName = (session: UserSession) => {
    if (session.role === 'citizen') return lang === 'bn' ? 'নাগরিক' : 'Citizen';
    if (session.role === 'super_admin') return 'সুপার অ্যাডমিন';
    if (session.role === 'chairman') return 'চেয়ারম্যান';
    if (session.role === 'secretary') return 'ইউপি সচিব';
    if (session.role === 'union_service_operator') return 'ইউপি অপারেটর (UDC)';
    return session.title_bn || 'ইউপি কর্মকর্তা';
  };

  return (
    <header className="no-print sticky top-0 z-50 bg-white border-b border-slate-200 select-none">
      {/* Top Dark Green Utility Bar (#064E32) matching mobile & desktop references */}
      <div className="bg-[#064E32] text-white text-[11px] sm:text-xs px-3 sm:px-6 py-1.5 border-b border-[#053D27]">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          {/* Left: System Title + Compact Role Switcher */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <span className="font-semibold text-emerald-50 whitespace-nowrap truncate">
              {lang === 'bn' ? 'অনলাইন সার্টিফিকেট সিস্টেম' : 'Online Certificate System'}
            </span>

            {/* Clean Live Session / Portal Badge */}
            <div className="inline-flex items-center gap-1.5 bg-white/10 text-emerald-100 px-2.5 py-0.5 rounded text-[11px] whitespace-nowrap border border-white/10">
              <Shield className="w-3 h-3 text-emerald-300" />
              <span>
                {userSession.token
                  ? `${getRoleDisplayName(userSession)} · ${userSession.name}`
                  : lang === 'bn'
                  ? 'পাবনা সদর · ১০টি ইউনিয়ন পরিষদ'
                  : 'Pabna Sadar · 10 Union Parishads'}
              </span>
            </div>
          </div>

          {/* Right: Distinctly Styled Dashboard, Login, Register, Logout & Language Toggle */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Language switcher */}
            <button
              onClick={onToggleLang}
              className="bg-white/10 hover:bg-white/20 text-emerald-50 px-2 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap border border-white/15 cursor-pointer"
            >
              {lang === 'bn' ? 'EN' : 'বাংলা'}
            </button>

            {/* Distinct Dashboard Button (Vibrant Sky-Blue Gradient) */}
            <button
              onClick={() =>
                onNavigate(userSession.role === 'citizen' ? 'citizen_dashboard' : 'admin_dashboard')
              }
              className="flex items-center gap-1.5 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white px-2.5 sm:px-3.5 py-1 rounded-lg font-bold transition-all shadow-sm ring-1 ring-white/25 whitespace-nowrap cursor-pointer"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>
                {userSession.role === 'citizen'
                  ? lang === 'bn'
                    ? 'ড্যাশবোর্ড'
                    : 'Dashboard'
                  : lang === 'bn'
                  ? 'প্রশাসনিক ড্যাশবোর্ড'
                  : 'Admin Panel'}
              </span>
            </button>

            {/* Login / Register (when guest) OR Profile Settings + Logout (when signed in) */}
            {!userSession.token ? (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => onOpenAuthModal('register')}
                  className="hidden sm:flex items-center gap-1 bg-white/15 hover:bg-white/25 text-white px-2.5 sm:px-3 py-1 rounded-lg font-bold border border-white/30 transition-all whitespace-nowrap cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'রেজিস্টার' : 'Register'}</span>
                </button>
                <button
                  onClick={() => onOpenAuthModal('citizen_login')}
                  className="flex items-center gap-1.5 bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 px-3 sm:px-3.5 py-1 rounded-lg font-extrabold transition-all shadow-sm ring-1 ring-amber-200/60 whitespace-nowrap cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'লগইন' : 'Login'}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                {onOpenAccountSettings && (
                  <button
                    onClick={onOpenAccountSettings}
                    title={lang === 'bn' ? 'নাম, আইডি ও পাসওয়ার্ড পরিবর্তন' : 'Edit Name, ID & Password'}
                    className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white px-2.5 sm:px-3 py-1 rounded-lg font-bold transition-all shadow-sm ring-1 ring-white/20 whitespace-nowrap cursor-pointer"
                  >
                    <UserCog className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{lang === 'bn' ? 'একাউন্ট' : 'Account'}</span>
                  </button>
                )}
                {onLogout && (
                  <button
                    onClick={onLogout}
                    className="flex items-center gap-1 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white px-2.5 sm:px-3 py-1 rounded-lg font-bold transition-all shadow-sm ring-1 ring-white/20 whitespace-nowrap cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'লগআউট' : 'Logout'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main White Brand + Location + Search Header */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-4">
        {/* Brand Lockup */}
        <div
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2.5 sm:gap-3 cursor-pointer shrink-0 group"
        >
          <BangladeshEmblem size={42} />
          <div>
            <div className="text-xl sm:text-2xl font-black tracking-tight leading-none">
              <span className="text-[#064E32] group-hover:text-[#08783F] transition-colors">Pottoyon</span>
              <span className="text-[#DC2626]">BD</span>
            </div>
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-tight mt-0.5">
              {lang === 'bn' ? 'স্থানীয় সরকার ডিজিটাল সেবা' : 'Digital Local Government Services'}
            </p>
          </div>
        </div>

        {/* Desktop Center Location Marker */}
        <div className="hidden lg:flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-[#F3F6F4] px-3.5 py-2 rounded-lg border border-slate-200/80 whitespace-nowrap">
          <MapPin className="w-4 h-4 text-[#08783F] shrink-0" />
          <span>{lang === 'bn' ? 'পাবনা সদর উপজেলা, পাবনা' : 'Pabna Sadar Upazila, Pabna'}</span>
        </div>

        {/* Desktop Right Search Bar & Notification Bell */}
        <div className="hidden lg:flex items-center gap-3 flex-1 max-w-md justify-end">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 flex items-center">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={lang === 'bn' ? 'সেবা, ফরম বা তথ্য খুঁজুন...' : 'Search services, forms or info...'}
              className="w-full pl-4 pr-12 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#08783F]"
            />
            <button
              type="submit"
              aria-label="Search"
              className="absolute right-1 top-1 bottom-1 px-3 rounded-md bg-[#08783F] hover:bg-[#064E32] text-white transition-colors flex items-center justify-center"
            >
              <Search className="w-4 h-4" />
            </button>
          </form>

          <button
            onClick={() => onNavigate('notices')}
            aria-label="Notifications"
            className="relative p-2 rounded-lg border border-slate-200 bg-[#F3F6F4] hover:bg-emerald-50 text-slate-700 hover:text-[#08783F] transition-colors"
            title={lang === 'bn' ? 'নোটিশ ও বিজ্ঞপ্তি' : 'Notices'}
          >
            <Bell className="w-4 h-4" />
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#DC2626] border-2 border-white"></span>
          </button>
        </div>

        {/* Mobile Right Controls: Bell + Hamburger */}
        <div className="flex items-center gap-1.5 lg:hidden shrink-0">
          <button
            onClick={() => onNavigate('notices')}
            aria-label="Notifications"
            className="relative p-2.5 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <Bell className="w-5 h-5" />
            <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#DC2626]"></span>
          </button>
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2.5 rounded-lg text-slate-800 hover:bg-slate-100 transition-colors"
            aria-label="Open navigation menu"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Location & Search Strip (matches mobile reference screenshot!) */}
      <div className="lg:hidden bg-white border-t border-slate-100 px-3 pb-2.5 pt-1.5 space-y-2">
        <div className="relative">
          <button
            onClick={() => setLocationMenuOpen(!locationMenuOpen)}
            className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 py-1 px-1"
          >
            <span className="flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#08783F]" />
              <span>{lang === 'bn' ? 'পাবনা সদর উপজেলা, পাবনা' : 'Pabna Sadar Upazila, Pabna'}</span>
            </span>
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </button>

          {locationMenuOpen && (
            <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-40 py-1.5 max-h-60 overflow-y-auto">
              {unions.map((u) => (
                <button
                  key={u.id}
                  onClick={() => {
                    onNavigate('institution_detail', u.id);
                    setLocationMenuOpen(false);
                  }}
                  className="w-full text-left px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-emerald-50 flex items-center justify-between"
                >
                  <span>{u.name_bn}</span>
                  <span className="text-[10px] text-slate-400">৯টি ওয়ার্ড</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleSearchSubmit} className="relative flex items-center">
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={lang === 'bn' ? 'সেবা, ফরম বা তথ্য খুঁজুন...' : 'Search services, forms...'}
            className="w-full pl-3.5 pr-11 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#08783F]"
          />
          <button
            type="submit"
            aria-label="Search"
            className="absolute right-0.5 top-0.5 bottom-0.5 px-3 rounded-md bg-[#064E32] hover:bg-[#08783F] text-white transition-colors flex items-center justify-center"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Desktop Navigation Row matching reference */}
      <nav className="hidden lg:block bg-white border-t border-slate-200/80">
        <div className="max-w-7xl mx-auto px-6 py-1.5 flex items-center justify-between text-sm font-semibold text-slate-700">
          <div className="flex items-center gap-2">
            {/* Home Button (Active green pill matching screenshot) */}
            <button
              onClick={() => onNavigate('home')}
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                currentView === 'home'
                  ? 'bg-[#08783F] text-white font-bold shadow-xs'
                  : 'text-slate-700 hover:text-[#08783F] hover:bg-[#F3F6F4]'
              }`}
            >
              <Home className="w-4 h-4" />
              <span>{lang === 'bn' ? 'প্রথম পাতা' : 'Home'}</span>
            </button>

            {/* Services Dropdown */}
            <div className="relative">
              <button
                onClick={() => onNavigate('services')}
                onMouseEnter={() => setServicesDropdownOpen(true)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  currentView === 'services'
                    ? 'bg-[#08783F] text-white font-bold'
                    : 'text-slate-700 hover:text-[#08783F] hover:bg-[#F3F6F4]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
                <span>{lang === 'bn' ? 'সেবাসমূহ' : 'Services'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>

              {servicesDropdownOpen && (
                <div
                  onMouseLeave={() => setServicesDropdownOpen(false)}
                  className="absolute left-0 top-full mt-1 w-64 bg-white border border-slate-200 rounded-xl shadow-xl py-2 z-50 text-xs"
                >
                  <button
                    onClick={() => {
                      onNavigate('services', 'citizen_personal');
                      setServicesDropdownOpen(false);
                    }}
                    className="w-full text-left px-4 py-2 hover:bg-emerald-50 font-semibold text-slate-800"
                  >
                    নাগরিক ও ব্যক্তিগত সনদ (১৮টি)
                  </button>
                  <button
                    onClick={() => {
                      onNavigate('services', 'financial_social');
                      setServicesDropdownOpen(false);
                    }}
                    className="w-full text-left px-4 py-2 hover:bg-emerald-50 font-semibold text-slate-800"
                  >
                    আর্থিক ও সামাজিক সনদ (১৩টি)
                  </button>
                  <button
                    onClick={() => {
                      onNavigate('services', 'nid_voter');
                      setServicesDropdownOpen(false);
                    }}
                    className="w-full text-left px-4 py-2 hover:bg-emerald-50 font-semibold text-slate-800"
                  >
                    জাতীয় পরিচয় ও ভোটার (৫টি)
                  </button>
                  <button
                    onClick={() => {
                      onNavigate('services', 'licensing');
                      setServicesDropdownOpen(false);
                    }}
                    className="w-full text-left px-4 py-2 hover:bg-emerald-50 font-semibold text-slate-800"
                  >
                    ট্রেড ও অন্যান্য লাইসেন্স (৩টি)
                  </button>
                  <div className="border-t border-slate-100 mt-1 pt-1">
                    <button
                      onClick={() => {
                        onNavigate('services', 'all');
                        setServicesDropdownOpen(false);
                      }}
                      className="w-full text-left px-4 py-2 text-[#08783F] font-bold hover:bg-emerald-50"
                    >
                      সকল ৪৭টি সেবা দেখুন →
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Union Parishad Dropdown */}
            <div className="relative">
              <button
                onClick={() => setUnionDropdownOpen(!unionDropdownOpen)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  unionDropdownOpen || currentView === 'union_directory'
                    ? 'bg-[#08783F] text-white font-bold'
                    : 'text-slate-700 hover:text-[#08783F] hover:bg-[#F3F6F4]'
                }`}
              >
                <Building2 className="w-4 h-4" />
                <span>{lang === 'bn' ? 'ইউনিয়ন পরিষদ' : 'Union Parishad'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>

              {unionDropdownOpen && (
                <div
                  onMouseLeave={() => setUnionDropdownOpen(false)}
                  className="absolute left-0 top-full mt-1 w-72 bg-white border border-slate-200 rounded-xl shadow-xl py-2 z-50 divide-y divide-slate-100"
                >
                  <div className="px-3.5 py-1.5 text-xs font-bold text-slate-500 bg-[#F3F6F4]">
                    {lang === 'bn' ? 'পাবনা সদর উপজেলার ১০টি ইউনিয়ন' : '10 Unions of Pabna Sadar'}
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    {unions.map((u) => (
                      <button
                        key={u.id}
                        onClick={() => {
                          onNavigate('institution_detail', u.id);
                          setUnionDropdownOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs hover:bg-emerald-50 hover:text-[#08783F] flex items-center justify-between transition-colors"
                      >
                        <span className="font-semibold text-slate-800">{u.name_bn}</span>
                        <span className="text-[11px] text-slate-400">৯টি ওয়ার্ড</span>
                      </button>
                    ))}
                  </div>
                  <div className="p-2 bg-[#F3F6F4] text-center">
                    <button
                      onClick={() => {
                        onNavigate('union_directory');
                        setUnionDropdownOpen(false);
                      }}
                      className="text-xs text-[#08783F] hover:underline font-bold"
                    >
                      {lang === 'bn' ? 'সব ইউনিয়নের বিবরণী দেখুন →' : 'View All Unions →'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Application Tracking */}
            <button
              onClick={() => onNavigate('tracking')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                currentView === 'tracking'
                  ? 'bg-[#08783F] text-white font-bold'
                  : 'text-slate-700 hover:text-[#08783F] hover:bg-[#F3F6F4]'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>{lang === 'bn' ? 'আবেদনের অবস্থা' : 'Application Tracking'}</span>
            </button>

            {/* Certificate Verification */}
            <button
              onClick={() => onNavigate('verify')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                currentView === 'verify'
                  ? 'bg-[#08783F] text-white font-bold'
                  : 'text-slate-700 hover:text-[#08783F] hover:bg-[#F3F6F4]'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>{lang === 'bn' ? 'সনদ যাচাইকরণ' : 'Verify Certificate'}</span>
            </button>

            {/* Contact */}
            <button
              onClick={() => onNavigate('contact')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                currentView === 'contact'
                  ? 'bg-[#08783F] text-white font-bold'
                  : 'text-slate-700 hover:text-[#08783F] hover:bg-[#F3F6F4]'
              }`}
            >
              <Phone className="w-4 h-4" />
              <span>{lang === 'bn' ? 'যোগাযোগ' : 'Contact'}</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-t border-slate-200 px-4 py-4 space-y-3 shadow-lg">
          <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
            <button
              onClick={() => {
                onNavigate('home');
                setMobileMenuOpen(false);
              }}
              className="p-3 rounded-xl bg-[#F3F6F4] text-left hover:bg-emerald-50 text-slate-800"
            >
              প্রথম পাতা
            </button>
            <button
              onClick={() => {
                onNavigate('services');
                setMobileMenuOpen(false);
              }}
              className="p-3 rounded-xl bg-[#F3F6F4] text-left hover:bg-emerald-50 text-slate-800"
            >
              সেবাসমূহ (৪৭টি)
            </button>
            <button
              onClick={() => {
                onNavigate('union_directory');
                setMobileMenuOpen(false);
              }}
              className="p-3 rounded-xl bg-[#F3F6F4] text-left hover:bg-emerald-50 text-slate-800"
            >
              ১০টি ইউনিয়ন পরিষদ
            </button>
            <button
              onClick={() => {
                onNavigate('tracking');
                setMobileMenuOpen(false);
              }}
              className="p-3 rounded-xl bg-[#F3F6F4] text-left hover:bg-emerald-50 text-slate-800"
            >
              আবেদনের অবস্থা
            </button>
            <button
              onClick={() => {
                onNavigate('verify');
                setMobileMenuOpen(false);
              }}
              className="p-3 rounded-xl bg-[#F3F6F4] text-left hover:bg-emerald-50 text-slate-800"
            >
              সনদ যাচাই (QR)
            </button>
            <button
              onClick={() => {
                onNavigate('notices');
                setMobileMenuOpen(false);
              }}
              className="p-3 rounded-xl bg-[#F3F6F4] text-left hover:bg-emerald-50 text-slate-800"
            >
              নোটিশ বোর্ড
            </button>
            <button
              onClick={() => {
                onNavigate('contact');
                setMobileMenuOpen(false);
              }}
              className="p-3 rounded-xl bg-[#F3F6F4] text-left hover:bg-emerald-50 text-slate-800"
            >
              যোগাযোগ
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-xs font-bold">
            <button
              onClick={() => {
                onNavigate(userSession.role === 'citizen' ? 'citizen_dashboard' : 'admin_dashboard');
                setMobileMenuOpen(false);
              }}
              className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white flex items-center justify-center gap-1.5 shadow-sm"
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>{lang === 'bn' ? 'ড্যাশবোর্ড' : 'Dashboard'}</span>
            </button>
            {!userSession.token ? (
              <>
                <button
                  onClick={() => {
                    onOpenAuthModal('citizen_login');
                    setMobileMenuOpen(false);
                  }}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-extrabold flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{lang === 'bn' ? 'লগইন' : 'Login'}</span>
                </button>
                <button
                  onClick={() => {
                    onOpenAuthModal('register');
                    setMobileMenuOpen(false);
                  }}
                  className="py-2.5 px-3 rounded-xl border border-emerald-600 text-emerald-800 bg-emerald-50 flex items-center justify-center gap-1"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{lang === 'bn' ? 'রেজিস্টার' : 'Register'}</span>
                </button>
              </>
            ) : (
              <>
                {onOpenAccountSettings && (
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenAccountSettings();
                    }}
                    className="py-2.5 px-3 rounded-xl bg-indigo-600 text-white flex items-center justify-center gap-1 shadow-sm"
                  >
                    <UserCog className="w-4 h-4" />
                    <span>{lang === 'bn' ? 'একাউন্ট' : 'Account'}</span>
                  </button>
                )}
                {onLogout && (
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onLogout();
                    }}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 text-white flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{lang === 'bn' ? 'লগআউট' : 'Logout'}</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
