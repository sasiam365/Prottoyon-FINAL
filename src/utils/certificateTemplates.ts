import { Certificate, AdministrativeUnit, WarishMember } from '../types';

export function toBnDigits(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '';
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(val).replace(/\d/g, (d) => bn[parseInt(d, 10)] ?? d);
}

const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

export function getBengaliOrdinalDay(day: number): string {
  const bnDay = toBnDigits(day);
  if (day === 1) return `${bnDay}লা`;
  if (day === 2 || day === 3) return `${bnDay}রা`;
  if (day === 4) return `${bnDay}ঠা`;
  if (day >= 5 && day <= 18) return `${bnDay}ই`;
  return `${bnDay}শে`;
}

/**
 * Formats an ISO/YYYY-MM-DD or DD-MM-YYYY date into the exact Prottoyon Bengali date format:
 * e.g. "১২ই নভেম্বর ২০২৬"
 */
export function formatProttoyonIssueDateBn(raw?: string): string {
  if (!raw) {
    const now = new Date();
    return `${getBengaliOrdinalDay(now.getDate())} ${BN_MONTHS[now.getMonth()]} ${toBnDigits(now.getFullYear())}`;
  }
  const clean = raw.trim().split('T')[0];

  // If already contains Bengali month name, return as-is
  if (BN_MONTHS.some((m) => clean.includes(m))) {
    return toBnDigits(clean);
  }

  // Try YYYY-MM-DD
  const ymd = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    const year = parseInt(ymd[1], 10);
    const monthIdx = parseInt(ymd[2], 10) - 1;
    const day = parseInt(ymd[3], 10);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${getBengaliOrdinalDay(day)} ${BN_MONTHS[monthIdx]} ${toBnDigits(year)}`;
    }
  }

  // Try DD-MM-YYYY
  const dmy = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const day = parseInt(dmy[1], 10);
    const monthIdx = parseInt(dmy[2], 10) - 1;
    const year = parseInt(dmy[3], 10);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${getBengaliOrdinalDay(day)} ${BN_MONTHS[monthIdx]} ${toBnDigits(year)}`;
    }
  }

  return toBnDigits(clean);
}

/**
 * Formats a member DOB (e.g. "1980-08-19" -> "১৯-০৮-১৯৮০")
 */
export function formatMemberDobBn(raw?: string): string {
  if (!raw) return '—';
  const clean = raw.trim().split('T')[0];
  const ymd = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    return toBnDigits(`${ymd[3].padStart(2, '0')}-${ymd[2].padStart(2, '0')}-${ymd[1]}`);
  }
  return toBnDigits(clean);
}

/**
 * Formats age in Bengali with " বছর" suffix (e.g. 45 -> "৪৫ বছর")
 */
export function formatAgeYearsBn(age?: number | string): string {
  if (age === undefined || age === null || age === '') return '—';
  const str = String(age).trim();
  if (str.includes('বছর')) return toBnDigits(str);
  return `${toBnDigits(str)} বছর`;
}

/**
 * Strips leading "১ নং " / "৩ নং " prefix if needed to produce "গয়েশপুর ইউনিয়ন পরিষদ"
 */
export function getCleanUnionParishadNameBn(rawName?: string): string {
  if (!rawName) return 'গয়েশপুর ইউনিয়ন পরিষদ';
  const stripped = rawName.replace(/^[০-৯0-9]+\s*নং\s*/u, '').trim();
  return stripped || rawName;
}

/**
 * Returns short union name with "ইউনিয়ন" e.g. "গয়েশপুর ইউনিয়ন"
 */
export function getShortUnionNameWithSuffixBn(rawName?: string): string {
  const clean = getCleanUnionParishadNameBn(rawName)
    .replace(/\s*পরিষদ$/u, '')
    .trim();
  if (!clean) return 'গয়েশপুর ইউনিয়ন';
  return clean.endsWith('ইউনিয়ন') ? clean : `${clean} ইউনিয়ন`;
}

export interface CertificateServiceTemplateDef {
  service_id: string;
  title_bn: string;
  title_en: string;
  has_table: boolean;
  table_mode?: 'family' | 'warish';
  /** Generates the middle certification assertion sentence(s) after the permanent & present address block */
  buildAssertionBn: (ctx: CertificateTemplateContext) => string;
  /** Optional disclaimer shown below the table or body */
  buildDisclaimerBn?: (ctx: CertificateTemplateContext) => string;
  /** Closing blessing sentence at the end of the body */
  buildClosingWishBn: (ctx: CertificateTemplateContext) => string;
}

export interface CertificateTemplateContext {
  applicantName: string;
  fatherOrSpouseName: string;
  motherName: string;
  nidOrBirthCert: string;
  village: string;
  roadBlockSector: string;
  postOffice: string;
  postCode: string;
  wardNo: string;
  shortUnionName: string;
  unionParishadName: string;
  upazilaName: string;
  districtName: string;
  deceasedName: string;
  deceasedDeathDate: string;
  heirs: WarishMember[];
  certificateNumber: string;
}

export const CERTIFICATE_SERVICE_TEMPLATES: Record<string, CertificateServiceTemplateDef> = {
  // 1. পারিবারিক সনদ
  srv_family: {
    service_id: 'srv_family',
    title_bn: 'পারিবারিক সনদ',
    title_en: 'Family Certificate',
    has_table: true,
    table_mode: 'family',
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়ন পরিষদের একজন স্থায়ী বাসিন্দা। আমার জানামতে তাহার পরিবারের সদস্যগণের বিবরণ নিম্নরূপঃ',
    buildDisclaimerBn: () =>
      'উল্লিখিত সদস্য/সদস্যগণ ছাড়া আর কোনো সদস্য নাই। আবেদনকারী যদি ইচ্ছাকৃতভাবে কোন সদস্য বাদ দিয়ে থাকেন তাহলে অনুমোদনকারী কোন ভাবেই দায়ী থাকিবেন না এবং উক্ত সনদ বাতিল বলিয়া গণ্য করা হইবে।',
    buildClosingWishBn: () => 'আমি সকল সদস্যগণের মঙ্গল কামনা করিতেছি।',
  },

  // 2. ওয়ারিশ সনদ
  srv_warish: {
    service_id: 'srv_warish',
    title_bn: 'ওয়ারিশ সনদ',
    title_en: 'Warish (Legal Heir) Certificate',
    has_table: true,
    table_mode: 'warish',
    buildAssertionBn: (ctx) =>
      ctx.deceasedName && ctx.deceasedName !== ctx.applicantName
        ? `তাহার পরিবারের মরহুম/মরহুমা ${ctx.deceasedName}${ctx.deceasedDeathDate ? ` (মৃত্যু তারিখঃ ${ctx.deceasedDeathDate})` : ''} মৃত্যুবরণ করিলে নিম্নবর্ণিত ব্যক্তিগণকে বৈধ ওয়ারিশ হিসেবে রাখিয়া যান। আমার জানামতে তাহার ওয়ারিশগণের বিবরণ নিম্নরূপঃ`
        : 'তিনি মৃত্যুবরণ করিলে নিম্নবর্ণিত ব্যক্তিগণকে বৈধ ওয়ারিশ হিসেবে রাখিয়া যান। আমার জানামতে তাহার ওয়ারিশগণের বিবরণ নিম্নরূপঃ',
    buildDisclaimerBn: () =>
      'উল্লিখিত ওয়ারিশ/ওয়ারিশগণ ছাড়া আর কোনো ওয়ারিশ নাই। আবেদনকারী যদি ইচ্ছাকৃতভাবে কোন ওয়ারিশ বাদ দিয়ে থাকেন তাহলে অনুমোদনকারী কোন ভাবেই দায়ী থাকিবেন না এবং উক্ত সনদ বাতিল বলিয়া গণ্য করা হইবে।',
    buildClosingWishBn: () => 'আমি সকল ওয়ারিশগণের মঙ্গল কামনা করিতেছি।',
  },

  // 3. উত্তরাধিকার সনদ
  srv_inheritance: {
    service_id: 'srv_inheritance',
    title_bn: 'উত্তরাধিকার সনদ',
    title_en: 'Inheritance / Succession Certificate',
    has_table: true,
    table_mode: 'warish',
    buildAssertionBn: (ctx) =>
      ctx.deceasedName && ctx.deceasedName !== ctx.applicantName
        ? `মরহুম/মরহুমা ${ctx.deceasedName}${ctx.deceasedDeathDate ? ` (মৃত্যু তারিখঃ ${ctx.deceasedDeathDate})` : ''}-এর ইন্তেকালের পর তাহার পরিত্যক্ত স্থাবর ও অস্থাবর সম্পত্তির আইনানুগ উত্তরাধিকারীগণের বিবরণ নিম্নরূপঃ`
        : 'তাহার ইন্তেকালের পর পরিত্যক্ত স্থাবর ও অস্থাবর সম্পত্তির আইনানুগ উত্তরাধিকারীগণের বিবরণ নিম্নরূপঃ',
    buildDisclaimerBn: () =>
      'উল্লিখিত উত্তরাধিকারীগণ ছাড়া আর কোনো উত্তরাধিকারী নাই। আবেদনকারী যদি ইচ্ছাকৃতভাবে কোন উত্তরাধিকারী বাদ দিয়ে থাকেন তাহলে অনুমোদনকারী কোন ভাবেই দায়ী থাকিবেন না এবং উক্ত সনদ বাতিল বলিয়া গণ্য করা হইবে।',
    buildClosingWishBn: () => 'আমি সকল উত্তরাধিকারীগণের মঙ্গল কামনা করিতেছি।',
  },

  // 4. নাগরিকত্ব সনদ
  srv_citizenship: {
    service_id: 'srv_citizenship',
    title_bn: 'নাগরিকত্ব সনদ',
    title_en: 'Citizenship Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি জন্মসূত্রে বাংলাদেশের একজন স্থায়ী নাগরিক এবং অত্র ইউনিয়নের স্থায়ী বাসিন্দা। আমার জানামতে তিনি কোনো প্রকার রাষ্ট্রবিরোধী বা সমাজবিরোধী কার্যকলাপের সহিত জড়িত নহেন। তাহার স্বভাব ও নৈতিক চরিত্র ভালো।',
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল ও উন্নতি কামনা করিতেছি।',
  },

  // 5. জাতীয়তা সনদ
  srv_nationality: {
    service_id: 'srv_nationality',
    title_bn: 'জাতীয়তা সনদ',
    title_en: 'Nationality Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি জন্মসূত্রে গণপ্রজাতন্ত্রী বাংলাদেশের একজন বৈধ নাগরিক এবং অত্র ইউনিয়নের স্থায়ী বাসিন্দা। তাহার জাতীয়তা বাংলাদেশী। আমার জানামতে তিনি রাষ্ট্র বা আইন পরিপন্থী কোনো কাজের সহিত জড়িত নহেন।',
    buildClosingWishBn: () => 'আমি তাহার উজ্জ্বল ভবিষ্যৎ ও সর্বাঙ্গীন মঙ্গল কামনা করিতেছি।',
  },

  // 6. চারিত্রিক সনদ
  srv_character: {
    service_id: 'srv_character',
    title_bn: 'চারিত্রিক সনদ',
    title_en: 'Character Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি আমার পূর্বপরিচিত এবং অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। আমার জানামতে তাহার স্বভাব ও নৈতিক চরিত্র অত্যন্ত উত্তম এবং তিনি কোনো প্রকার সমাজবিরোধী বা রাষ্ট্রবিরোধী কার্যকলাপের সহিত জড়িত নহেন।',
    buildClosingWishBn: () => 'আমি তাহার জীবনের সর্বাঙ্গীন উন্নতি ও মঙ্গল কামনা করিতেছি।',
  },

  // 7. মৃত্যু প্রত্যয়ন
  srv_death: {
    service_id: 'srv_death',
    title_bn: 'মৃত্যু প্রত্যয়ন সনদ',
    title_en: 'Death Attestation Certificate',
    has_table: false,
    buildAssertionBn: (ctx) =>
      `তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা ছিলেন। তিনি গত ${ctx.deceasedDeathDate || 'স্বাভাবিক নিয়মে'} তারিখে মৃত্যুবরণ করিয়াছেন। তাহার মৃত্যুর বিষয়টি স্থানীয় ওয়ার্ড সদস্য ও গ্রাম পুলিশের মাধ্যমে যাচাইপূর্বক সত্য পাওয়া গিয়াছে।`,
    buildClosingWishBn: () => 'আমি মরহুম/মরহুমার বিদেহী আত্মার মাগফিরাত ও শান্তি কামনা করিতেছি।',
  },

  // 8. অবিবাহিত সনদ
  srv_unmarried: {
    service_id: 'srv_unmarried',
    title_bn: 'অবিবাহিত সনদ',
    title_en: 'Unmarried Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি আমার ব্যক্তিগতভাবে পরিচিত এবং অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। আমার জানামতে তিনি অদ্যাবধি বিবাহ বন্ধনে আবদ্ধ হন নাই এবং বর্তমানে তিনি সম্পূর্ণ অবিবাহিত। তাহার স্বভাব ও নৈতিক চরিত্র ভালো।',
    buildClosingWishBn: () => 'আমি তাহার উজ্জ্বল ভবিষ্যৎ ও সার্বিক মঙ্গল কামনা করিতেছি।',
  },

  // 9. বিবাহিত সনদ
  srv_married: {
    service_id: 'srv_married',
    title_bn: 'বিবাহিত সনদ',
    title_en: 'Married Status Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। আমার জানামতে তিনি শরীয়ত ও প্রচলিত আইন মোতাবেক বৈধভাবে বিবাহ বন্ধনে আবদ্ধ রহিয়াছেন এবং দাম্পত্য জীবনযাপন করিতেছেন।',
    buildClosingWishBn: () => 'আমি তাহাদের সুখী ও সুন্দর দাম্পত্য জীবন কামনা করিতেছি।',
  },

  // 10. পুনর্বিবাহ না হওয়ার সনদ
  srv_non_remarriage: {
    service_id: 'srv_non_remarriage',
    title_bn: 'পুনর্বিবাহ না হওয়ার সনদ',
    title_en: 'Non-Remarriage Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। আমার জানামতে তাহার স্বামী/স্ত্রীর মৃত্যুর পর হইতে তিনি অদ্যাবধি দ্বিতীয়বার বা পুনর্বিবাহ বন্ধনে আবদ্ধ হন নাই। এই তথ্য স্থানীয়ভাবে যাচাইকৃত ও সত্য।',
    buildClosingWishBn: () => 'আমি তাহার সুস্বাস্থ্য ও সার্বিক মঙ্গল কামনা করিতেছি।',
  },

  // 11. স্থায়ী ঠিকানা সনদ
  srv_address: {
    service_id: 'srv_address',
    title_bn: 'স্থায়ী ঠিকানা সনদ',
    title_en: 'Permanent Address Certificate',
    has_table: false,
    buildAssertionBn: (ctx) =>
      `উপরোক্ত স্থায়ী ঠিকানায় তিনি দীর্ঘদিন যাবৎ বসবাস করিয়া আসিতেছেন এবং তিনি অত্র ${ctx.shortUnionName}-এর একজন স্থায়ী বাসিন্দা। তাহার প্রদত্ত ঠিকানার তথ্যসমূহ সম্পূর্ণ সঠিক ও যাচাইকৃত।`,
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল ও সাফল্য কামনা করিতেছি।',
  },

  // 12. একই ব্যক্তির প্রত্যয়ন
  srv_same_person: {
    service_id: 'srv_same_person',
    title_bn: 'একই ব্যক্তির প্রত্যয়ন সনদ',
    title_en: 'Same Person Attestation Certificate',
    has_table: false,
    buildAssertionBn: (ctx) =>
      `জাতীয় পরিচয়পত্র, জন্ম নিবন্ধন সনদ, শিক্ষাগত সনদ অথবা ভূমি সংক্রান্ত দলিলাদিতে নামের আংশিক বানান বা ডাকনামের ভিন্নতা থাকিলেও প্রকৃতপক্ষে ${ctx.applicantName} একই ব্যক্তি। স্থানীয় তদন্তে উক্ত বিষয়টি সম্পূর্ণ সত্য বলিয়া প্রমাণিত হইয়াছে।`,
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল ও সর্বাঙ্গীন সাফল্য কামনা করিতেছি।',
  },

  // 13. ক্ষমতা অর্পণ প্রত্যয়ন
  srv_power_of_attorney: {
    service_id: 'srv_power_of_attorney',
    title_bn: 'ক্ষমতা অর্পণ প্রত্যয়ন সনদ',
    title_en: 'Power of Attorney Attestation',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি শারীরিক অসুস্থতা বা বিশেষ কারণে সশরীরে উপস্থিত হইতে অপারগ হওয়ায় তাহার মনোনীত বৈধ প্রতিনিধিকে দাফতরিক কার্য সম্পাদনের ক্ষমতা অর্পণ করিয়াছেন। উক্ত ক্ষমতা অর্পণের বিষয়টি অত্র ইউনিয়ন পরিষদ কর্তৃক প্রত্যয়ন করা হইল।',
    buildClosingWishBn: () => 'আমি তাহার সুস্বাস্থ্য ও সার্বিক মঙ্গল কামনা করিতেছি।',
  },

  // 14. এতিম সনদ
  srv_orphan: {
    service_id: 'srv_orphan',
    title_bn: 'এতিম সনদ',
    title_en: 'Orphan Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। আমার জানামতে তাহার পিতা ইন্তেকাল করিয়াছেন এবং তিনি একজন পিতৃহীন এতিম সন্তান। তাহার ভরণপোষণ ও শিক্ষার জন্য সরকারি/বেসরকারি সহায়তা ও বৃত্তি পাওয়ায় তিনি উপযুক্ত।',
    buildClosingWishBn: () => 'আমি তাহার উজ্জ্বল ভবিষ্যৎ ও মঙ্গল কামনা করিতেছি।',
  },

  // 15. বিধবা সনদ
  srv_widow: {
    service_id: 'srv_widow',
    title_bn: 'বিধবা সনদ',
    title_en: 'Widow Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। আমার জানামতে তাহার স্বামীর ইন্তেকালের পর তিনি অদ্যাবধি বিধবা অবস্থায় জীবনযাপন করিতেছেন এবং পুনর্বিবাহ করেন নাই। তিনি সামাজিক নিরাপত্তা ও বিধবা ভাতার উপযুক্ত।',
    buildClosingWishBn: () => 'আমি তাহার সুস্বাস্থ্য ও সার্বিক মঙ্গল কামনা করিতেছি।',
  },

  // 16. মুক্তিযোদ্ধা পোষ্য প্রত্যয়ন
  srv_freedom_fighter: {
    service_id: 'srv_freedom_fighter',
    title_bn: 'মুক্তিযোদ্ধা পোষ্য প্রত্যয়ন সনদ',
    title_en: 'Freedom Fighter Dependent Certificate',
    has_table: false,
    buildAssertionBn: (ctx) =>
      `তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা এবং ১৯৭১ সালের মহান মুক্তিযুদ্ধের একজন বীর মুক্তিযোদ্ধা পরিবারের বৈধ সন্তান/পোষ্য (${ctx.fatherOrSpouseName}-এর পরিবারভুক্ত)। তাহার প্রদত্ত তথ্য স্থানীয়ভাবে যাচাইকৃত ও সত্য।`,
    buildClosingWishBn: () => 'আমি তাহার উজ্জ্বল ভবিষ্যৎ ও সার্বিক মঙ্গল কামনা করিতেছি।',
  },

  // 17. ক্ষুদ্র নৃ-গোষ্ঠী প্রত্যয়ন
  srv_tribal_minority: {
    service_id: 'srv_tribal_minority',
    title_bn: 'ক্ষুদ্র নৃ-গোষ্ঠী প্রত্যয়ন সনদ',
    title_en: 'Ethnic Minority Attestation Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি জন্মসূত্রে বাংলাদেশের একজন নাগরিক এবং অত্র ইউনিয়নের ক্ষুদ্র নৃ-গোষ্ঠী সম্প্রদায়ের একজন স্থায়ী সদস্য। তাহার সম্প্রদায়গত পরিচয় স্থানীয়ভাবে যাচাইকৃত ও সত্য।',
    buildClosingWishBn: () => 'আমি তাহার জীবনের সর্বাঙ্গীন উন্নতি ও মঙ্গল কামনা করিতেছি।',
  },

  // 18. প্রতিবন্ধী প্রত্যয়ন
  srv_disability_ref: {
    service_id: 'srv_disability_ref',
    title_bn: 'প্রতিবন্ধী প্রত্যয়ন সনদ',
    title_en: 'Disability Attestation Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা এবং শারীরিক/মানসিক প্রতিবন্ধকতা সম্পন্ন একজন ব্যক্তি। সমাজসেবা অধিদপ্তরের সুবর্ণ নাগরিক নিবন্ধন ও প্রতিবন্ধী ভাতা প্রাপ্তির জন্য তাহাকে বিশেষভাবে সুপারিশ ও প্রত্যয়ন করা হইল।',
    buildClosingWishBn: () => 'আমি তাহার সুস্বাস্থ্য ও সার্বিক কল্যাণ কামনা করিতেছি।',
  },

  // 19. হোল্ডিং ট্যাক্স পরিশোধ ও প্রত্যয়ন
  srv_holding_tax: {
    service_id: 'srv_holding_tax',
    title_bn: 'হোল্ডিং ট্যাক্স পরিশোধ প্রত্যয়ন সনদ',
    title_en: 'Holding Tax Clearance Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন নিয়মিত করদাতা ও স্থায়ী বাসিন্দা। ইউনিয়ন পরিষদের কর আদায় রেজিস্টার অনুযায়ী চলতি অর্থবছর পর্যন্ত তাহার বসতবাড়ীর সকল হোল্ডিং ট্যাক্স (চৌকিদারি কর) সম্পূর্ণ পরিশোধ রহিয়াছে। তাহার নিকট অত্র পরিষদের কোনো বকেয়া কর নাই।',
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল ও সমৃদ্ধি কামনা করিতেছি।',
  },

  // 20. বার্ষিক আয়ের সনদ
  srv_annual_income: {
    service_id: 'srv_annual_income',
    title_bn: 'বার্ষিক আয়ের সনদ',
    title_en: 'Annual Income Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। আমার জানামতে কৃষি, ব্যবসা ও অন্যান্য বৈধ উৎস হইতে তাহার/তাহার অভিভাবকের বার্ষিক গড় আয় আনুমানিক ৪৮,০০০/- (আটচল্লিশ হাজার) টাকা এবং মাসিক গড় আয় ৪,০০০/- (চার হাজার) টাকা।',
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল ও আর্থিক সমৃদ্ধি কামনা করিতেছি।',
  },

  // 21. বেকারত্ব সনদ
  srv_unemployment: {
    service_id: 'srv_unemployment',
    title_bn: 'বেকারত্ব সনদ',
    title_en: 'Unemployment Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা ও শিক্ষিত নাগরিক। আমার জানামতে তিনি বর্তমানে কোনো সরকারি, আধা-সরকারি বা বেসরকারি প্রতিষ্ঠানে কর্মরত নহেন এবং সম্পূর্ণ বেকার অবস্থায় আত্মকর্মসংস্থান বা চাকুরির সন্ধান করিতেছেন।',
    buildClosingWishBn: () => 'আমি তাহার দ্রুত কর্মসংস্থান ও উজ্জ্বল ভবিষ্যৎ কামনা করিতেছি।',
  },

  // 22. পেশাগত সনদ
  srv_professional: {
    service_id: 'srv_professional',
    title_bn: 'পেশাগত প্রত্যয়ন সনদ',
    title_en: 'Professional Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। আমার জানামতে তিনি দীর্ঘদিন যাবৎ সুনামের সহিত নিজস্ব বৈধ পেশা ও জীবিকা নির্বাহ করিয়া আসিতেছেন। তাহার পেশাগত সততা ও আচরণ সন্তোষজনক।',
    buildClosingWishBn: () => 'আমি তাহার পেশাগত সাফল্য ও মঙ্গল কামনা করিতেছি।',
  },

  // 23. সম্পত্তি মূল্যায়ন প্রত্যয়ন
  srv_property_valuation: {
    service_id: 'srv_property_valuation',
    title_bn: 'সম্পত্তি মূল্যায়ন প্রত্যয়ন সনদ',
    title_en: 'Property Valuation Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা ও ভূমি মালিক। স্থানীয় বাজারদর ও ইউনিয়ন পরিষদের মূল্যায়ন অনুসারে অত্র ইউনিয়নে অবস্থিত তাহার মালিকানাধীন স্থাবর বসতভিটা ও কৃষি জমির তথ্য ও আনুমানিক আর্থিক মূল্যমান সঠিক ও সত্য।',
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল ও সমৃদ্ধি কামনা করিতেছি।',
  },

  // 24. কর পরিশোধ ছাড়পত্র
  srv_tax_clearance: {
    service_id: 'srv_tax_clearance',
    title_bn: 'কর পরিশোধ ছাড়পত্র সনদ',
    title_en: 'Tax Clearance Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। ইউনিয়ন পরিষদের রাজস্ব ও কর রেজিস্টার মোতাবেক অদ্যাবধি তাহার নামে কোনো প্রকার স্থানীয় কর, রেইট বা ফি বকেয়া নাই। তাহাকে কর পরিশোধের চূড়ান্ত ছাড়পত্র প্রদান করা হইল।',
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল ও উন্নতি কামনা করিতেছি।',
  },

  // 25. আর্থিক অসচ্ছলতা সনদ
  srv_financial_insolvency: {
    service_id: 'srv_financial_insolvency',
    title_bn: 'আর্থিক অসচ্ছলতা সনদ',
    title_en: 'Financial Insolvency Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। আমার জানামতে তিনি অত্যন্ত দরিদ্র ও আর্থিকভাবে অসচ্ছল পরিবারের সদস্য। তাহার পরিবারের সীমিত আয়ে জীবনযাত্রা, চিকিৎসা বা শিক্ষা ব্যয় নির্বাহ করা কষ্টসাধ্য। তিনি সরকারি/বেসরকারি আর্থিক অনুদান ও সহায়তার উপযুক্ত।',
    buildClosingWishBn: () => 'আমি তাহার পরিবারের আর্থিক সচ্ছলতা ও মঙ্গল কামনা করিতেছি।',
  },

  // 26. ভূমিহীন সনদ
  srv_landless: {
    service_id: 'srv_landless',
    title_bn: 'ভূমিহীন সনদ',
    title_en: 'Landless Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। স্থানীয় ভূমি ও ওয়ার্ড জরিপ অনুযায়ী তাহার কিংবা তাহার পরিবারের নামে কোনো আবাদি কৃষি জমি বা নিজস্ব স্থায়ী বসতভিটা নাই এবং তিনি প্রকৃতপক্ষে একজন ভূমিহীন নাগরিক।',
    buildClosingWishBn: () => 'আমি তাহার পরিবারের সার্বিক কল্যাণ ও মঙ্গল কামনা করিতেছি।',
  },

  // 27. কৃষক প্রত্যয়ন
  srv_farmer_cert: {
    service_id: 'srv_farmer_cert',
    title_bn: 'কৃষক প্রত্যয়ন সনদ',
    title_en: 'Farmer Attestation Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা এবং পেশায় একজন প্রকৃত কৃষক। তিনি প্রত্যক্ষভাবে কৃষি উৎপাদন ও চাষাবাদের সহিত জড়িত। কৃষি ভর্তুকি, সার-বীজ সহায়তা ও কৃষি ঋণ প্রাপ্তির জন্য তাহাকে প্রত্যয়ন করা হইল।',
    buildClosingWishBn: () => 'আমি তাহার কৃষি উন্নতি ও সার্বিক মঙ্গল কামনা করিতেছি।',
  },

  // 28. বয়স্ক ভাতা সুপারিশ প্রত্যয়ন
  srv_old_age_ref: {
    service_id: 'srv_old_age_ref',
    title_bn: 'বয়স্ক ভাতা সুপারিশ প্রত্যয়ন',
    title_en: 'Old Age Allowance Recommendation',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন প্রবীণ, বয়োজ্যেষ্ঠ ও আর্থিকভাবে অসচ্ছল স্থায়ী বাসিন্দা। বয়স্ক ভাতা নীতিমালা অনুযায়ী তিনি সরকারি বয়স্ক ভাতা পাওয়ায় সম্পূর্ণ উপযুক্ত বিধায় তাহাকে অগ্রাধিকার ভিত্তিতে সুপারিশ ও প্রত্যয়ন করা হইল।',
    buildClosingWishBn: () => 'আমি তাহার দীর্ঘায়ু ও সুস্বাস্থ্য কামনা করিতেছি।',
  },

  // 29. মাতৃত্বকালীন ভাতা প্রত্যয়ন
  srv_maternity_ref: {
    service_id: 'srv_maternity_ref',
    title_bn: 'মাতৃত্বকালীন ভাতা প্রত্যয়ন সনদ',
    title_en: 'Maternity Allowance Attestation',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা এবং নিম্নআয়ের পরিবারের সদস্য। মহিলা বিষয়ক অধিদপ্তরের মা ও শিশু সহায়তা কর্মসূচির আওতায় মাতৃত্বকালীন ভাতা প্রাপ্তির জন্য তিনি সকল শর্ত পূরণ করিয়াছেন।',
    buildClosingWishBn: () => 'আমি মা ও শিশুর সুস্বাস্থ্য এবং মঙ্গল কামনা করিতেছি।',
  },

  // 30. শিক্ষাবৃত্তি ও উপবৃত্তি প্রত্যয়ন
  srv_stipend_ref: {
    service_id: 'srv_stipend_ref',
    title_bn: 'শিক্ষাবৃত্তি ও উপবৃত্তি প্রত্যয়ন সনদ',
    title_en: 'Scholarship & Stipend Attestation',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা ও মেধাবী শিক্ষার্থী/অভিভাবক। তাহার পরিবারের আর্থিক অবস্থা বিবেচনায় উচ্চশিক্ষা ও লেখাপড়া অব্যাহত রাখার লক্ষ্যে শিক্ষাবৃত্তি বা উপবৃত্তি মঞ্জুরের জন্য বিশেষভাবে সুপারিশ ও প্রত্যয়ন করা হইল।',
    buildClosingWishBn: () => 'আমি তাহার শিক্ষাজীবনের উজ্জ্বল সাফল্য ও মঙ্গল কামনা করিতেছি।',
  },

  // 31. ভিজিডি / খাদ্যবান্ধব কর্মসূচি প্রত্যয়ন
  srv_vgd_vgb_ref: {
    service_id: 'srv_vgd_vgb_ref',
    title_bn: 'ভিজিডি / খাদ্যবান্ধব কর্মসূচি প্রত্যয়ন',
    title_en: 'VGD / Food Assistance Attestation',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন দুস্থ ও নিম্নআয়ের স্থায়ী বাসিন্দা। সরকারি ভিজিডি / ভিডব্লিউবি / খাদ্যবান্ধব কর্মসূচির উপকারভোগী তালিকাভুক্তির সকল শর্তে তিনি উপযুক্ত বলিয়া প্রত্যয়ন করা হইল।',
    buildClosingWishBn: () => 'আমি তাহার পরিবারের সার্বিক কল্যাণ কামনা করিতেছি।',
  },

  // 32. জন্ম নিবন্ধন সংশোধন প্রত্যয়ন
  srv_birth_corr: {
    service_id: 'srv_birth_corr',
    title_bn: 'জন্ম নিবন্ধন সংশোধন প্রত্যয়ন সনদ',
    title_en: 'Birth Registration Correction Attestation',
    has_table: false,
    buildAssertionBn: (ctx) =>
      `তাহার জন্ম নিবন্ধন সনদে করণিক ভুলবশত নাম, পিতা-মাতার নাম বা জন্ম তারিখের তথ্যে ত্রুটি পরিলক্ষিত হইয়াছে। প্রকৃতপক্ষে তাহার সঠিক নাম ${ctx.applicantName}, পিতা/স্বামীঃ ${ctx.fatherOrSpouseName}, মাতাঃ ${ctx.motherName}। উক্ত তথ্য অনুসারে জন্ম নিবন্ধন সংশোধনের জন্য প্রত্যয়ন করা হইল।`,
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল ও উন্নতি কামনা করিতেছি।',
  },

  // 33. ভোটার এলাকা স্থানান্তর প্রত্যয়ন
  srv_voter_transfer: {
    service_id: 'srv_voter_transfer',
    title_bn: 'ভোটার এলাকা স্থানান্তর প্রত্যয়ন সনদ',
    title_en: 'Voter Area Transfer Attestation',
    has_table: false,
    buildAssertionBn: (ctx) =>
      `তিনি বর্তমানে অত্র ${ctx.shortUnionName}-এর উল্লিখিত ঠিকানায় স্থায়ীভাবে বসবাস করিতেছেন। নির্বাচন কমিশনের বিধি মোতাবেক তাহার ভোটার এলাকা অত্র ইউনিয়নের সংশ্লিষ্ট ওয়ার্ডে স্থানান্তরের ক্ষেত্রে কোনো আপত্তি নাই।`,
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল ও সুস্বাস্থ্য কামনা করিতেছি।',
  },

  // 34. নতুন ভোটার নিবন্ধন প্রত্যয়ন
  srv_new_voter: {
    service_id: 'srv_new_voter',
    title_bn: 'নতুন ভোটার নিবন্ধন প্রত্যয়ন সনদ',
    title_en: 'New Voter Registration Attestation',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি জন্মসূত্রে বাংলাদেশের একজন প্রাপ্তবয়স্ক নাগরিক এবং অত্র ইউনিয়নের স্থায়ী বাসিন্দা। ইতিপূর্বে তিনি বাংলাদেশের কোথাও ভোটার তালিকাভুক্ত হন নাই। নতুন ভোটার হিসেবে নিবন্ধনের জন্য তাহাকে প্রত্যয়ন করা হইল।',
    buildClosingWishBn: () => 'আমি তাহার উজ্জ্বল ভবিষ্যৎ ও মঙ্গল কামনা করিতেছি।',
  },

  // 35. এনআইডি তথ্য সংশোধন প্রত্যয়ন
  srv_nid_corr: {
    service_id: 'srv_nid_corr',
    title_bn: 'জাতীয় পরিচয়পত্র সংশোধন প্রত্যয়ন সনদ',
    title_en: 'NID Correction Attestation Certificate',
    has_table: false,
    buildAssertionBn: (ctx) =>
      `তাহার জাতীয় পরিচয়পত্রে (নং: ${ctx.nidOrBirthCert}) অসাবধানতাবশত নামের বানান বা ব্যক্তিগত তথ্যে করণিক ত্রুটি রহিয়াছে। দাফতরিক ও পারিবারিক রেকর্ড অনুযায়ী তাহার সঠিক নাম ${ctx.applicantName}, পিতা/স্বামীঃ ${ctx.fatherOrSpouseName}, মাতাঃ ${ctx.motherName}। জাতীয় পরিচয়পত্র সংশোধনের জন্য এই প্রত্যয়ন প্রদান করা হইল।`,
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল ও সাফল্য কামনা করিতেছি।',
  },

  // 36. অন্যত্র ভোটার না হওয়ার প্রত্যয়ন
  srv_dual_voter_noc: {
    service_id: 'srv_dual_voter_noc',
    title_bn: 'অন্যত্র ভোটার না হওয়ার প্রত্যয়ন সনদ',
    title_en: 'Non-Dual Voter NOC Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি অত্র ইউনিয়নের একজন স্থায়ী বাসিন্দা। আমার জানামতে ও স্থানীয় যাচাই মোতাবেক তিনি বাংলাদেশের অন্য কোনো ইউনিয়ন, পৌরসভা বা সিটি কর্পোরেশনের ভোটার তালিকায় অন্তর্ভুক্ত হন নাই এবং তাহার কোনো দ্বৈত ভোটার নিবন্ধন নাই।',
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল কামনা করিতেছি।',
  },

  // 37. ট্রেড লাইসেন্স (নতুন ও নবায়ন)
  srv_trade_license: {
    service_id: 'srv_trade_license',
    title_bn: 'ট্রেড লাইসেন্স সনদ',
    title_en: 'Trade License Certificate',
    has_table: false,
    buildAssertionBn: (ctx) =>
      `স্থানীয় সরকার (ইউনিয়ন পরিষদ) আইন, ২০০৯-এর ৬৬ ধারার ক্ষমতাবলে এবং আদর্শ কর তফসিল মোতাবেক নির্ধারিত ফি ও কর পরিশোধ সাপেক্ষে তাহাকে অত্র ${ctx.shortUnionName} এলাকায় বৈধভাবে ব্যবসা পরিচালনার জন্য চলতি অর্থবছরের (৩০শে জুন পর্যন্ত) ট্রেড লাইসেন্স মঞ্জুর ও প্রদান করা হইল।`,
    buildClosingWishBn: () => 'আমি তাহার ব্যবসায়িক উত্তরোত্তর সমৃদ্ধি ও মঙ্গল কামনা করিতেছি।',
  },

  // 38. ব্যবসায়িক প্রাঙ্গণ লাইসেন্স
  srv_premises_license: {
    service_id: 'srv_premises_license',
    title_bn: 'ব্যবসায়িক প্রাঙ্গণ ও গোডাউন লাইসেন্স',
    title_en: 'Commercial Premises License',
    has_table: false,
    buildAssertionBn: (ctx) =>
      `অত্র ${ctx.shortUnionName}-এর আওতাধীন এলাকায় স্বাস্থ্যবিধি ও জননিরাপত্তা বজায় রাখিয়া ব্যবসায়িক প্রাঙ্গণ, কারখানা বা গোডাউন পরিচালনার জন্য নির্ধারিত ফি আদায়পূর্বক চলতি অর্থবছরের প্রাঙ্গণ লাইসেন্স প্রদান করা হইল।`,
    buildClosingWishBn: () => 'আমি তাহার ব্যবসায়িক সাফল্য ও মঙ্গল কামনা করিতেছি।',
  },

  // 39. সাইনবোর্ড ও বিজ্ঞাপন লাইসেন্স
  srv_signboard_license: {
    service_id: 'srv_signboard_license',
    title_bn: 'সাইনবোর্ড ও বিজ্ঞাপন লাইসেন্স সনদ',
    title_en: 'Signboard & Advertisement License',
    has_table: false,
    buildAssertionBn: (ctx) =>
      `ইউনিয়ন পরিষদের নির্ধারিত বিজ্ঞাপন কর পরিশোধ সাপেক্ষে অত্র ${ctx.shortUnionName} এলাকায় জনচলাচলে বিঘ্ন না ঘটাইয়া ব্যবসায়িক সাইনবোর্ড/বিলবোর্ড স্থাপন ও প্রদর্শনের অনুমতি প্রদান করা হইল।`,
    buildClosingWishBn: () => 'আমি তাহার প্রতিষ্ঠানের সার্বিক উন্নতি ও মঙ্গল কামনা করিতেছি।',
  },

  // 40. নতুন বিদ্যুৎ সংযোগ অনাপত্তি
  srv_electricity_noc: {
    service_id: 'srv_electricity_noc',
    title_bn: 'বিদ্যুৎ সংযোগের অনাপত্তি সনদ (NOC)',
    title_en: 'Electricity Connection NOC',
    has_table: false,
    buildAssertionBn: () =>
      'উপরোক্ত ঠিকানায় তাহার নিজস্ব বসতবাড়ী/প্রতিষ্ঠানে পল্লী বিদ্যুৎ সমিতি বা বিদ্যুৎ বিতরণ কর্তৃপক্ষ কর্তৃক নতুন বৈদ্যুতিক মিটার ও বিদ্যুৎ সংযোগ প্রদান করা হইলে অত্র ইউনিয়ন পরিষদের কোনো আপত্তি নাই।',
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল ও সুস্বাস্থ্য কামনা করিতেছি।',
  },

  // 41. পানি সংযোগ অনাপত্তি সনদ
  srv_water_connection_noc: {
    service_id: 'srv_water_connection_noc',
    title_bn: 'পানি সংযোগের অনাপত্তি সনদ (NOC)',
    title_en: 'Water Connection NOC',
    has_table: false,
    buildAssertionBn: () =>
      'উপরোক্ত ঠিকানায় তাহার বসতবাড়ী/প্রতিষ্ঠানে সুপেয় পানির লাইন বা গভীর/অগভীর নলকূপ ও পাইপলাইন সংযোগ স্থাপনের ক্ষেত্রে অত্র ইউনিয়ন পরিষদের কোনো আপত্তি নাই।',
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল কামনা করিতেছি।',
  },

  // 42. ভবন নির্মাণ অনাপত্তি প্রত্যয়ন
  srv_building_plan_noc: {
    service_id: 'srv_building_plan_noc',
    title_bn: 'ভবন নির্মাণ অনাপত্তি সনদ (NOC)',
    title_en: 'Building Construction NOC',
    has_table: false,
    buildAssertionBn: () =>
      'তাহার মালিকানাধীন ভোগদখলীয় বসতভিটায় সরকারি রাস্তা ও পার্শ্ববর্তী সীমানার জন্য বিধি মোতাবেক পর্যাপ্ত জায়গা ছাড়িয়া আবাসিক/বাণিজ্যিক ভবন নির্মাণ কার্যে অত্র ইউনিয়ন পরিষদের কোনো আপত্তি নাই।',
    buildClosingWishBn: () => 'আমি তাহার নিরাপদ আবাসন ও সার্বিক মঙ্গল কামনা করিতেছি।',
  },

  // 43. রাস্তা খনন অনুমতিপত্র
  srv_road_cutting_noc: {
    service_id: 'srv_road_cutting_noc',
    title_bn: 'রাস্তা খনন অনুমতিপত্র সনদ',
    title_en: 'Road Cutting Permission Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'জনস্বার্থে পানি, পয়োনিষ্কাশন বা ইউটিলিটি লাইন সংযোগের নিমিত্তে নিজ খরচে রাস্তা পূর্বাবস্থায় মেরামত করার শর্তে এবং মেরামত ফি জমা সাপেক্ষে সাময়িক রাস্তা খননের অনুমতি প্রদান করা হইল।',
    buildClosingWishBn: () => 'আমি তাহার সার্বিক মঙ্গল কামনা করিতেছি।',
  },

  // 44. পরিবেশগত স্থানীয় অনাপত্তি
  srv_environment_noc: {
    service_id: 'srv_environment_noc',
    title_bn: 'পরিবেশগত স্থানীয় অনাপত্তি সনদ (NOC)',
    title_en: 'Local Environmental Clearance NOC',
    has_table: false,
    buildAssertionBn: () =>
      'পরিবেশ সংরক্ষণ বিধিমালা মেনে এবং জনস্বাস্থ্য ও প্রতিবেশীদের কোনো ক্ষতি না করার শর্তে অত্র ইউনিয়নে ক্ষুদ্র শিল্প/খামার/প্রকল্প স্থাপনের জন্য স্থানীয় অনাপত্তি সনদ (NOC) প্রদান করা হইল।',
    buildClosingWishBn: () => 'আমি তাহার প্রকল্পের সাফল্য ও সার্বিক মঙ্গল কামনা করিতেছি।',
  },

  // 45. দাফন / সৎকার অনুমতি সনদ
  srv_burial_cremation: {
    service_id: 'srv_burial_cremation',
    title_bn: 'দাফন / সৎকার প্রত্যয়ন ও অনুমতি সনদ',
    title_en: 'Burial / Cremation Permission Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'স্বাভাবিক মৃত্যুর প্রেক্ষিতে স্থানীয় কবরস্থান বা শ্মশানে ধর্মীয় রীতি অনুযায়ী দাফন/সৎকার কার্য সম্পাদনের জন্য অত্র ইউনিয়ন পরিষদ কর্তৃক অনুমতি ও প্রত্যয়ন প্রদান করা হইল।',
    buildClosingWishBn: () => 'আমি বিদেহী আত্মার শান্তি ও শোকসন্তপ্ত পরিবারের মঙ্গল কামনা করিতেছি।',
  },

  // 46. প্রাকৃতিক দুর্যোগ ক্ষয়ক্ষতি প্রত্যয়ন
  srv_disaster_loss: {
    service_id: 'srv_disaster_loss',
    title_bn: 'প্রাকৃতিক দুর্যোগ ক্ষয়ক্ষতি প্রত্যয়ন সনদ',
    title_en: 'Natural Disaster Damage Attestation',
    has_table: false,
    buildAssertionBn: () =>
      'সম্প্রতি সংঘটিত ঝড়, বন্যা, নদীভাঙন বা অগ্নিকাণ্ডের ফলে তাহার বসতঘর ও ফসলের ব্যাপক ক্ষয়ক্ষতি সাধিত হইয়াছে। স্থানীয় ওয়ার্ড সদস্যের সরেজমিন তদন্তে উক্ত ক্ষয়ক্ষতির বিষয়টি সত্য প্রমাণিত হওয়ায় সরকারি ত্রাণ ও পুনর্বাসন সহায়তার জন্য সুপারিশ করা হইল।',
    buildClosingWishBn: () => 'আমি তাহার দ্রুত ঘুরে দাঁড়ানো ও পরিবারের মঙ্গল কামনা করিতেছি।',
  },

  // 47. সাধারণ প্রত্যয়নপত্র
  srv_general_attestation: {
    service_id: 'srv_general_attestation',
    title_bn: 'প্রত্যয়নপত্র',
    title_en: 'General Attestation Certificate',
    has_table: false,
    buildAssertionBn: () =>
      'তিনি জন্মসূত্রে বাংলাদেশের একজন স্থায়ী নাগরিক এবং আমার ব্যক্তিগতভাবে পরিচিত। আমার জানামতে তিনি কোনো প্রকার সমাজবিরোধী বা রাষ্ট্রবিরোধী কার্যকলাপের সহিত জড়িত নহেন এবং তাহার নৈতিক চরিত্র ভালো।',
    buildClosingWishBn: () => 'আমি তাহার জীবনের সর্বাঙ্গীন উন্নতি ও মঙ্গল কামনা করিতেছি।',
  },
};

export function resolveCertificateTemplateDef(
  serviceId?: string,
  certificateTypeBn?: string
): CertificateServiceTemplateDef {
  if (serviceId && CERTIFICATE_SERVICE_TEMPLATES[serviceId]) {
    return CERTIFICATE_SERVICE_TEMPLATES[serviceId];
  }
  const title = (certificateTypeBn || '').trim();
  if (title.includes('পারিবারিক')) return CERTIFICATE_SERVICE_TEMPLATES.srv_family;
  if (title.includes('ওয়ারিশ')) return CERTIFICATE_SERVICE_TEMPLATES.srv_warish;
  if (title.includes('উত্তরাধিকার')) return CERTIFICATE_SERVICE_TEMPLATES.srv_inheritance;
  if (title.includes('নাগরিকত্ব')) return CERTIFICATE_SERVICE_TEMPLATES.srv_citizenship;
  if (title.includes('জাতীয়তা')) return CERTIFICATE_SERVICE_TEMPLATES.srv_nationality;
  if (title.includes('চারিত্রিক')) return CERTIFICATE_SERVICE_TEMPLATES.srv_character;
  if (title.includes('মৃত্যু')) return CERTIFICATE_SERVICE_TEMPLATES.srv_death;
  if (title.includes('অবিবাহিত')) return CERTIFICATE_SERVICE_TEMPLATES.srv_unmarried;
  if (title.includes('পুনর্বিবাহ')) return CERTIFICATE_SERVICE_TEMPLATES.srv_non_remarriage;
  if (title.includes('বিবাহিত')) return CERTIFICATE_SERVICE_TEMPLATES.srv_married;
  if (title.includes('একই ব্যক্তি')) return CERTIFICATE_SERVICE_TEMPLATES.srv_same_person;
  if (title.includes('ট্রেড লাইসেন্স')) return CERTIFICATE_SERVICE_TEMPLATES.srv_trade_license;
  if (title.includes('হোল্ডিং')) return CERTIFICATE_SERVICE_TEMPLATES.srv_holding_tax;
  if (title.includes('বার্ষিক আয়')) return CERTIFICATE_SERVICE_TEMPLATES.srv_annual_income;
  if (title.includes('ভূমিহীন')) return CERTIFICATE_SERVICE_TEMPLATES.srv_landless;
  if (title.includes('বিধবা')) return CERTIFICATE_SERVICE_TEMPLATES.srv_widow;
  if (title.includes('এতিম')) return CERTIFICATE_SERVICE_TEMPLATES.srv_orphan;
  if (title.includes('প্রতিবন্ধী')) return CERTIFICATE_SERVICE_TEMPLATES.srv_disability_ref;

  // Fallback generic template using the certificate's own title
  return {
    ...CERTIFICATE_SERVICE_TEMPLATES.srv_general_attestation,
    title_bn: title || 'প্রত্যয়নপত্র',
  };
}

export function buildCertificateTemplateContext(
  certificate: Certificate,
  unit?: AdministrativeUnit
): CertificateTemplateContext {
  const rawUnitName = unit?.name_bn || certificate.issuing_unit_bn || 'গয়েশপুর ইউনিয়ন পরিষদ';
  const unionParishadName = getCleanUnionParishadNameBn(rawUnitName);
  const shortUnionName = getShortUnionNameWithSuffixBn(rawUnitName);
  const upazilaName = unit?.upazila_bn || certificate.upazila_bn || 'পাবনা সদর';
  const districtName = unit?.district_bn || certificate.district_bn || 'পাবনা';

  const village =
    certificate.village_or_area_bn ||
    (certificate.permanent_address_bn
      ? certificate.permanent_address_bn.split(',')[0].replace(/^গ্রাম:\s*/u, '').trim()
      : '') ||
    'গয়েশপুর';
  const roadBlockSector = village;
  const postOffice =
    certificate.post_office_bn ||
    unionParishadName.replace(/\s*ইউনিয়ন\s*পরিষদ$/u, '').trim() ||
    'গয়েশপুর';
  const postCode = '৬৬০০';
  const wardNo = toBnDigits(String(certificate.ward_no || '১').replace(/^0+/, '') || '১');

  const fatherOrSpouse =
    certificate.father_name_bn && certificate.spouse_name_bn
      ? `${certificate.father_name_bn} / ${certificate.spouse_name_bn}`
      : certificate.father_name_bn || certificate.spouse_name_bn || 'অপ্রযোজ্য';

  return {
    applicantName: certificate.applicant_name_bn || 'আবেদনকারী',
    fatherOrSpouseName: fatherOrSpouse,
    motherName: certificate.mother_name_bn || 'অপ্রযোজ্য',
    nidOrBirthCert: toBnDigits(certificate.nid_or_birth_reg || 'প্রযোজ্য নয়'),
    village,
    roadBlockSector,
    postOffice,
    postCode,
    wardNo,
    shortUnionName,
    unionParishadName,
    upazilaName,
    districtName,
    deceasedName: certificate.applicant_name_bn || '',
    deceasedDeathDate: '',
    heirs: certificate.heirs || [],
    certificateNumber: certificate.certificate_number || certificate.certificate_no || '',
  };
}

