import React, { useEffect, useState } from 'react';
import {
  X,
  UserCog,
  User,
  KeyRound,
  Lock,
  CheckCircle2,
  Eye,
  EyeOff,
  Save,
  AtSign,
} from 'lucide-react';
import { UserSession } from '../../types';
import { api } from '../../services/api';

interface AccountSettingsModalProps {
  isOpen: boolean;
  userSession: UserSession;
  onClose: () => void;
  onSessionUpdated: (session: UserSession) => void;
  lang?: 'bn' | 'en';
}

export const AccountSettingsModal: React.FC<AccountSettingsModalProps> = ({
  isOpen,
  userSession,
  onClose,
  onSessionUpdated,
  lang = 'bn',
}) => {
  const [activeTab, setActiveTab] = useState<'identity' | 'password'>('identity');

  // Name & ID state
  const [nameBn, setNameBn] = useState(userSession.name || '');
  const [username, setUsername] = useState(userSession.employee_id || '');
  const [identityCurrentPassword, setIdentityCurrentPassword] = useState('');

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (isOpen) {
      setNameBn(userSession.name || '');
      setUsername(userSession.employee_id || '');
      setIdentityCurrentPassword('');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
      setSuccess('');
    }
  }, [isOpen, userSession.name, userSession.employee_id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, saving, onClose]);

  if (!isOpen || !userSession.token) return null;

  const isUsernameChanged =
    username.trim().toLowerCase() !== (userSession.employee_id || '').trim().toLowerCase();

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!nameBn.trim() || !username.trim()) {
      setError(
        lang === 'bn'
          ? 'নাম এবং ইউজার আইডি উভয়ই প্রদান করুন।'
          : 'Both name and user ID are required.'
      );
      return;
    }

    if (isUsernameChanged && !identityCurrentPassword) {
      setError(
        lang === 'bn'
          ? 'ইউজার আইডি পরিবর্তনের জন্য নিরাপত্তার স্বার্থে আপনার বর্তমান পাসওয়ার্ড দিন।'
          : 'Please enter your current password to change your user ID.'
      );
      return;
    }

    setSaving(true);
    try {
      const res = await api.updateOwnProfile(userSession.token!, {
        name_bn: nameBn.trim(),
        username: username.trim().toLowerCase(),
        current_password: isUsernameChanged ? identityCurrentPassword : undefined,
      });
      onSessionUpdated(res.session);
      setIdentityCurrentPassword('');
      setSuccess(res.message_bn);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'তথ্য হালনাগাদ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError(
        lang === 'bn'
          ? 'বর্তমান পাসওয়ার্ড এবং নতুন পাসওয়ার্ড পূরণ করুন।'
          : 'Please fill in current and new passwords.'
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(
        lang === 'bn'
          ? 'নতুন পাসওয়ার্ড ও নিশ্চিত পাসওয়ার্ড মেলেনি।'
          : 'New password and confirmation do not match.'
      );
      return;
    }

    setSaving(true);
    try {
      const res = await api.updateOwnProfile(userSession.token!, {
        current_password: currentPassword,
        new_password: newPassword,
      });
      onSessionUpdated(res.session);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess(
        lang === 'bn'
          ? 'আপনার পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে।'
          : 'Your password has been updated successfully.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      onClick={() => !saving && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Account Settings"
    >
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden my-auto animate-fadeIn"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative bg-gradient-to-br from-slate-900 via-sky-950 to-slate-900 text-white px-5 pt-5 pb-4">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close modal"
            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3 pr-8">
            <div className="w-11 h-11 rounded-xl bg-sky-500/25 border border-sky-300/30 flex items-center justify-center shrink-0">
              <UserCog className="w-5 h-5 text-sky-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight leading-snug">
                {lang === 'bn' ? 'একাউন্ট ও নিরাপত্তা সেটিংস' : 'Account & Security Settings'}
              </h2>
              <p className="text-[11px] text-sky-100/90 truncate mt-0.5">
                {userSession.name} ({userSession.employee_id}) • {userSession.title_bn}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-1.5 bg-black/25 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setActiveTab('identity');
                setError('');
                setSuccess('');
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'identity'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-sky-100 hover:text-white hover:bg-white/10'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'নাম ও আইডি' : 'Name & ID'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('password');
                setError('');
                setSuccess('');
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'password'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-sky-100 hover:text-white hover:bg-white/10'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'পাসওয়ার্ড পরিবর্তন' : 'Password'}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 text-xs space-y-4">
          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-medium">
              {error}
            </div>
          )}

          {activeTab === 'identity' ? (
            <form onSubmit={handleSaveIdentity} className="space-y-4">
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">
                  {lang === 'bn' ? 'আপনার পূর্ণ নাম *' : 'Full Name *'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={nameBn}
                    onChange={(e) => setNameBn(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-slate-900 font-semibold focus:ring-2 focus:ring-sky-600 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">
                  {lang === 'bn' ? 'ইউজার আইডি / ইউজারনেম *' : 'User ID / Username *'}
                </label>
                <div className="relative">
                  <AtSign className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-slate-900 font-mono focus:ring-2 focus:ring-sky-600 focus:outline-hidden"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  {lang === 'bn'
                    ? 'ইংরেজি ছোট হাতের অক্ষর, সংখ্যা, ডট (.) বা আন্ডারস্কোর (_) ব্যবহার করুন।'
                    : 'Use lowercase letters, numbers, dots (.), or underscores (_).'}
                </p>
              </div>

              {isUsernameChanged && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2 animate-fadeIn">
                  <label className="font-bold text-amber-900 block">
                    {lang === 'bn'
                      ? 'ইউজার আইডি পরিবর্তনের জন্য বর্তমান পাসওয়ার্ড দিন *'
                      : 'Enter current password to confirm ID change *'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-amber-600 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={identityCurrentPassword}
                      onChange={(e) => setIdentityCurrentPassword(e.target.value)}
                      placeholder="বর্তমান পাসওয়ার্ড"
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-amber-300 bg-white text-slate-900 font-mono focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-blue-700 hover:from-sky-500 hover:to-blue-600 disabled:opacity-60 text-white font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'সংরক্ষণ হচ্ছে...' : lang === 'bn' ? 'পরিবর্তন সংরক্ষণ করুন' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSavePassword} className="space-y-3.5">
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">
                  {lang === 'bn' ? 'বর্তমান পাসওয়ার্ড *' : 'Current Password *'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 text-slate-900 font-mono focus:ring-2 focus:ring-sky-600 focus:outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords(!showPasswords)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">
                  {lang === 'bn' ? 'নতুন পাসওয়ার্ড *' : 'New Password *'}
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="কমপক্ষে ৮ অক্ষর (বর্ণ + সংখ্যা)"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-slate-900 font-mono focus:ring-2 focus:ring-sky-600 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">
                  {lang === 'bn' ? 'নতুন পাসওয়ার্ড নিশ্চিত করুন *' : 'Confirm New Password *'}
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="নতুন পাসওয়ার্ড পুনরায় লিখুন"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-slate-900 font-mono focus:ring-2 focus:ring-sky-600 focus:outline-hidden"
                />
              </div>

              <p className="text-[11px] text-slate-500">
                {lang === 'bn'
                  ? 'নিরাপদ পাসওয়ার্ডের জন্য কমপক্ষে ৮ অক্ষর এবং ইংরেজি অক্ষর ও সংখ্যার সমন্বয় আবশ্যক।'
                  : 'Password must be at least 8 characters with both letters and numbers.'}
              </p>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#08783F] to-emerald-700 hover:from-[#064E32] hover:to-[#08783F] disabled:opacity-60 text-white font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{saving ? 'হালনাগাদ হচ্ছে...' : lang === 'bn' ? 'পাসওয়ার্ড পরিবর্তন করুন' : 'Update Password'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
