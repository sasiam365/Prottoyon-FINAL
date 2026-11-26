import React from 'react';
import { Phone, ArrowRight } from 'lucide-react';
import { AdministrativeUnit } from '../../types';

interface InstitutionDirectoryViewProps {
  institutions: AdministrativeUnit[];
  onSelectInstitution: (unitId: string) => void;
  lang?: 'bn' | 'en';
}

export const InstitutionDirectoryView: React.FC<InstitutionDirectoryViewProps> = ({
  institutions,
  onSelectInstitution,
}) => {
  const unions = institutions.filter((i) => i.type === 'union_parishad');

  return (
    <div className="py-12 bg-slate-50 min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <h1 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
            ১০টি ইউনিয়ন পরিষদ ডিরেক্টরি
          </h1>
          <p className="text-sm text-slate-600 mt-2">
            পাবনা সদর উপজেলার ১০টি ইউনিয়ন পরিষদের প্রাতিষ্ঠানিক পরিচিতি ও অনলাইন ডিজিটাল সেবা পোর্টাল
          </p>
        </div>

        {/* Union Parishad Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {unions.map((unit, index) => (
              <div
                key={unit.id}
                className="bg-white rounded-2xl border border-slate-200 p-6 hover:border-emerald-500 hover:shadow-md transition-all flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                    <span className="font-mono font-bold">ইউপি #{(index + 1).toString().padStart(2, '0')}</span>
                    <span className="bg-emerald-50 text-emerald-800 font-bold px-2.5 py-0.5 rounded">
                      ৯টি ওয়ার্ড
                    </span>
                  </div>

                  <h3 className="text-lg font-bold text-slate-900 group-hover:text-emerald-700 transition-colors">
                    {unit.name_bn}
                  </h3>
                  <p className="text-xs text-slate-400 font-medium mb-3">{unit.name_en}</p>

                  <p className="text-xs text-slate-600 line-clamp-2 mb-4 leading-relaxed">
                    {unit.description_bn}
                  </p>

                  <div className="space-y-1.5 text-xs text-slate-600 border-t border-slate-100 pt-3">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 w-24">চেয়ারম্যান/প্রশাসক:</span>
                      <span className="font-semibold text-slate-800">{unit.chairman_or_mayor_name_bn}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 w-24">ইউপি সচিব:</span>
                      <span className="font-semibold text-slate-800">{unit.secretary_or_ceo_name_bn}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{unit.contact_phone}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">অনলাইন সেবা সক্রিয়</span>
                  <button
                    onClick={() => onSelectInstitution(unit.id)}
                    className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 py-1.5 rounded-lg text-xs transition-colors flex items-center gap-1 shadow-2xs"
                  >
                    <span>পোর্টাল দেখুন</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
};
