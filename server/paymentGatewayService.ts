import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AdministrativeUnit,
  Application,
  GatewayMode,
  PublicUnionPaymentGatewayInfo,
  UnionPaymentGatewayConfig,
} from '../src/types';

/**
 * Stored database row for per-Union Chairman payment gateway credentials.
 * All secret fields are stored encrypted at rest with AES-256-GCM.
 */
export interface UnionPaymentGatewayRecord {
  administrative_unit_id: string;
  // bKash Tokenized Checkout PGW (https://github.com/bKash-developer/pgw-merchant-backend-php)
  bkash_enabled: boolean;
  bkash_mode: GatewayMode;
  bkash_merchant_number: string;
  bkash_account_label: string;
  bkash_username: string;
  bkash_password_enc: string;
  bkash_app_key: string;
  bkash_app_secret_enc: string;
  // EPS Payment Gateway (https://github.com/EPS-PG/EPS_Laravel)
  eps_enabled: boolean;
  eps_mode: GatewayMode;
  eps_merchant_number: string;
  eps_account_label: string;
  eps_merchant_id: string;
  eps_store_id: string;
  eps_username: string;
  eps_password_enc: string;
  eps_hash_key_enc: string;
  updated_by: string;
  updated_at: string;
}

// Strict allowlisted official gateway base URLs (never user-supplied)
const BKASH_BASE_URLS: Record<GatewayMode, string> = {
  sandbox: 'https://tokenized.sandbox.bka.sh/v1.2.0-beta/tokenized/checkout',
  live: 'https://tokenized.pay.bka.sh/v1.2.0-beta/tokenized/checkout',
};

// Official EPS Payment Gateway API endpoints (per github.com/EPS-PG)
const EPS_BASE_URLS: Record<GatewayMode, string> = {
  sandbox: 'https://sandboxpgapi.eps.com.bd',
  live: 'https://pgapi.eps.com.bd',
};

/**
 * Official EPS Sandbox Merchant Credentials from github.com/EPS-PG/EPS_PHP
 * Used as default/fallback when EPS is running in Sandbox mode.
 */
export const OFFICIAL_EPS_SANDBOX_CREDENTIALS = {
  merchant_id: '29e86e70-0ac6-45eb-ba04-9fcb0aaed12a',
  store_id: 'd44e705f-9e3a-41de-98b1-1674631637da',
  username: 'Epsdemo@gmail.com',
  password: 'Epsdemo258@',
  hash_key: 'FHZxyzeps56789gfhg678ygu876o=',
} as const;

// Maps merchantTransactionId -> EPS Payment UUID (`TransactionId` from InitializeEPS)
export const epsSessionUuidByMerchantTrx = new Map<string, string>();
export const epsSessionByUuid = new Map<string, { mode: GatewayMode; merchantTransactionId: string }>();

let cachedEncryptionKey: Buffer | null = null;

function deriveEncryptionKey(): Buffer {
  if (cachedEncryptionKey) return cachedEncryptionKey;

  const configured =
    process.env.GATEWAY_ENCRYPTION_KEY?.trim() || process.env.POTTOYON_SESSION_SECRET?.trim();
  if (configured && configured.length >= 12) {
    cachedEncryptionKey = crypto.createHash('sha256').update(configured).digest();
    return cachedEncryptionKey;
  }

  // Persist key in data/.gateway_encryption_key so restarts never invalidate stored credentials
  const keyFilePath = path.resolve(process.cwd(), 'data', '.gateway_encryption_key');
  try {
    const dataDir = path.dirname(keyFilePath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    if (fs.existsSync(keyFilePath)) {
      const existingHex = fs.readFileSync(keyFilePath, 'utf8').trim();
      if (existingHex.length === 64) {
        cachedEncryptionKey = Buffer.from(existingHex, 'hex');
        return cachedEncryptionKey;
      }
    }
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(keyFilePath, generated.toString('hex'), { encoding: 'utf8', mode: 0o600 });
    cachedEncryptionKey = generated;
    return cachedEncryptionKey;
  } catch {
    cachedEncryptionKey = crypto
      .createHash('sha256')
      .update('pottoyonbd-pabna-sadar-union-gateway-key-v1')
      .digest();
    return cachedEncryptionKey;
  }
}

export function encryptGatewaySecret(plain: string): string {
  const trimmed = plain.trim();
  if (!trimmed) return '';
  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptGatewaySecret(ciphertext: string | null | undefined): string {
  if (!ciphertext || !ciphertext.trim()) return '';
  if (!ciphertext.startsWith('v1:')) return '';
  try {
    const parts = ciphertext.split(':');
    if (parts.length !== 4) return '';
    const key = deriveEncryptionKey();
    const iv = Buffer.from(parts[1], 'base64');
    const authTag = Buffer.from(parts[2], 'base64');
    const encrypted = Buffer.from(parts[3], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function maskAccountNumber(num: string): string {
  const clean = (num || '').trim();
  if (!clean) return 'সেটআপ করা হয়নি';
  if (clean.length <= 6) return clean;
  return `${clean.slice(0, 5)}•••${clean.slice(-3)}`;
}

export function hasBkashApiCredentials(rec: UnionPaymentGatewayRecord): boolean {
  return Boolean(
    rec.bkash_username.trim() &&
      rec.bkash_app_key.trim() &&
      decryptGatewaySecret(rec.bkash_password_enc) &&
      decryptGatewaySecret(rec.bkash_app_secret_enc)
  );
}

export function hasCustomEpsApiCredentials(rec: UnionPaymentGatewayRecord): boolean {
  return Boolean(
    rec.eps_merchant_id.trim() &&
      rec.eps_store_id.trim() &&
      rec.eps_username.trim() &&
      decryptGatewaySecret(rec.eps_password_enc) &&
      decryptGatewaySecret(rec.eps_hash_key_enc)
  );
}

export function hasEpsApiCredentials(rec: UnionPaymentGatewayRecord): boolean {
  if (rec.eps_mode === 'sandbox') {
    return true;
  }
  return hasCustomEpsApiCredentials(rec);
}

/**
 * Strips all encrypted secrets before sending config to the Union Chairman's dashboard.
 */
export function toChairmanGatewayConfig(
  rec: UnionPaymentGatewayRecord,
  unit?: AdministrativeUnit
): UnionPaymentGatewayConfig {
  const hasValidBkashPass = Boolean(decryptGatewaySecret(rec.bkash_password_enc));
  const hasValidBkashSecret = Boolean(decryptGatewaySecret(rec.bkash_app_secret_enc));
  const hasValidEpsPass = Boolean(decryptGatewaySecret(rec.eps_password_enc));
  const hasValidEpsHash = Boolean(decryptGatewaySecret(rec.eps_hash_key_enc));

  return {
    administrative_unit_id: rec.administrative_unit_id,
    unit_name_bn: unit?.name_bn,
    chairman_name_bn: unit?.chairman_or_mayor_name_bn,
    bkash_enabled: rec.bkash_enabled,
    bkash_mode: rec.bkash_mode,
    bkash_merchant_number: rec.bkash_merchant_number,
    bkash_account_label: rec.bkash_account_label,
    bkash_username: rec.bkash_username,
    bkash_app_key: rec.bkash_app_key,
    has_bkash_password: hasValidBkashPass,
    has_bkash_app_secret: hasValidBkashSecret,
    eps_enabled: rec.eps_enabled,
    eps_mode: rec.eps_mode,
    eps_merchant_number: rec.eps_merchant_number,
    eps_account_label: rec.eps_account_label,
    eps_merchant_id:
      rec.eps_merchant_id || (rec.eps_mode === 'sandbox' ? OFFICIAL_EPS_SANDBOX_CREDENTIALS.merchant_id : ''),
    eps_store_id:
      rec.eps_store_id || (rec.eps_mode === 'sandbox' ? OFFICIAL_EPS_SANDBOX_CREDENTIALS.store_id : ''),
    eps_username:
      rec.eps_username || (rec.eps_mode === 'sandbox' ? OFFICIAL_EPS_SANDBOX_CREDENTIALS.username : ''),
    has_eps_password: hasValidEpsPass || rec.eps_mode === 'sandbox',
    has_eps_hash_key: hasValidEpsHash || rec.eps_mode === 'sandbox',
    updated_by: rec.updated_by,
    updated_at: rec.updated_at,
  };
}

/**
 * Returns ONLY public safe display metadata for citizen checkout (ZERO credentials or secrets).
 */
export function toPublicGatewayInfo(
  rec: UnionPaymentGatewayRecord,
  unit: AdministrativeUnit
): PublicUnionPaymentGatewayInfo {
  const effectiveEpsMerchantId =
    rec.eps_merchant_id.trim() ||
    (rec.eps_mode === 'sandbox' ? OFFICIAL_EPS_SANDBOX_CREDENTIALS.merchant_id : '');
  return {
    unit_id: unit.id,
    unit_name_bn: unit.name_bn,
    chairman_name_bn: unit.chairman_or_mayor_name_bn,
    bkash: {
      enabled: rec.bkash_enabled,
      mode: rec.bkash_mode,
      merchant_number_masked: maskAccountNumber(rec.bkash_merchant_number),
      account_label: rec.bkash_account_label || `${unit.name_bn} — bKash মার্চেন্ট`,
      api_configured: hasBkashApiCredentials(rec),
    },
    eps: {
      enabled: rec.eps_enabled,
      mode: rec.eps_mode,
      merchant_number_masked: maskAccountNumber(effectiveEpsMerchantId),
      account_label: rec.eps_account_label || `${unit.name_bn} — EPS পেমেন্ট গেটওয়ে`,
      api_configured: hasEpsApiCredentials(rec),
    },
  };
}

/**
 * Generates EPS HMAC-SHA512 Base64 signature (`x-hash` header) per github.com/EPS-PG/EPS_Laravel.
 */
export function generateEpsHash(payload: string, hashKey: string): string {
  return crypto.createHmac('sha512', Buffer.from(hashKey, 'utf8')).update(payload, 'utf8').digest('base64');
}

export function isSafeGatewayRedirectUrl(rawUrl: string | undefined, provider: 'bkash' | 'eps'): boolean {
  if (!rawUrl) return false;
  if (provider === 'eps' && /^\/PG\?data=[a-zA-Z0-9_-]+/.test(rawUrl)) {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (provider === 'bkash') {
      return host === 'bka.sh' || host.endsWith('.bka.sh') || host === 'bkash.com' || host.endsWith('.bkash.com');
    }
    return host === 'eps.com.bd' || host.endsWith('.eps.com.bd');
  } catch {
    return false;
  }
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 15000
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// Official bKash Tokenized Checkout PGW Client
// Reference: https://github.com/bKash-developer/pgw-merchant-backend-php
// ============================================================================

export async function grantBkashToken(rec: UnionPaymentGatewayRecord): Promise<{
  ok: boolean;
  idToken?: string;
  message_bn: string;
}> {
  const password = decryptGatewaySecret(rec.bkash_password_enc);
  const appSecret = decryptGatewaySecret(rec.bkash_app_secret_enc);
  if (!rec.bkash_username || !rec.bkash_app_key || !password || !appSecret) {
    return { ok: false, message_bn: 'bKash API ক্রেডেনশিয়াল (Username, Password, App Key, App Secret) সম্পূর্ণ নয়।' };
  }

  const baseUrl = BKASH_BASE_URLS[rec.bkash_mode];
  try {
    const { ok, data } = await fetchJsonWithTimeout(`${baseUrl}/token/grant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        username: rec.bkash_username,
        password,
      },
      body: JSON.stringify({
        app_key: rec.bkash_app_key,
        app_secret: appSecret,
      }),
    });

    if (ok && typeof data.id_token === 'string' && data.id_token) {
      return {
        ok: true,
        idToken: data.id_token,
        message_bn: `bKash ${rec.bkash_mode === 'live' ? 'Live' : 'Sandbox'} গেটওয়ে টোকেন যাচাই সফল হয়েছে।`,
      };
    }

    const statusMsg = typeof data.statusMessage === 'string' ? data.statusMessage : 'bKash টোকেন অনুমোদন ব্যর্থ';
    return { ok: false, message_bn: `bKash গেটওয়ে ত্রুটি: ${statusMsg}` };
  } catch {
    return {
      ok: false,
      message_bn: 'bKash গেটওয়ে সার্ভারে সংযোগ স্থাপন করা যায়নি। ক্রেডেনশিয়াল ও নেটওয়ার্ক যাচাই করুন।',
    };
  }
}

export async function createBkashPayment(params: {
  rec: UnionPaymentGatewayRecord;
  idToken: string;
  amount: number;
  invoiceNumber: string;
  payerReference: string;
  callbackUrl: string;
}): Promise<{ ok: boolean; paymentID?: string; bkashURL?: string; message_bn: string }> {
  const baseUrl = BKASH_BASE_URLS[params.rec.bkash_mode];
  try {
    const { ok, data } = await fetchJsonWithTimeout(`${baseUrl}/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        authorization: params.idToken,
        'x-app-key': params.rec.bkash_app_key,
      },
      body: JSON.stringify({
        mode: '0011',
        payerReference: params.payerReference,
        callbackURL: params.callbackUrl,
        amount: String(params.amount),
        currency: 'BDT',
        intent: 'sale',
        merchantInvoiceNumber: params.invoiceNumber,
      }),
    });

    if (ok && typeof data.paymentID === 'string' && typeof data.bkashURL === 'string') {
      return {
        ok: true,
        paymentID: data.paymentID,
        bkashURL: data.bkashURL,
        message_bn: 'bKash পেমেন্ট সেশন তৈরি হয়েছে।',
      };
    }

    const statusMsg = typeof data.statusMessage === 'string' ? data.statusMessage : 'bKash Create Payment ব্যর্থ';
    return { ok: false, message_bn: `bKash ত্রুটি: ${statusMsg}` };
  } catch {
    return { ok: false, message_bn: 'bKash Create Payment কল ব্যর্থ হয়েছে।' };
  }
}

export async function executeBkashPayment(params: {
  rec: UnionPaymentGatewayRecord;
  paymentID: string;
}): Promise<{ ok: boolean; trxID?: string; verifiedAmount?: number; message_bn: string }> {
  const grant = await grantBkashToken(params.rec);
  if (!grant.ok || !grant.idToken) {
    return { ok: false, message_bn: grant.message_bn };
  }
  const baseUrl = BKASH_BASE_URLS[params.rec.bkash_mode];
  try {
    const { ok, data } = await fetchJsonWithTimeout(`${baseUrl}/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        authorization: grant.idToken,
        'x-app-key': params.rec.bkash_app_key,
      },
      body: JSON.stringify({ paymentID: params.paymentID }),
    });

    if (ok && typeof data.trxID === 'string' && data.trxID && data.transactionStatus === 'Completed') {
      const parsedAmount = Number(data.amount);
      return {
        ok: true,
        trxID: data.trxID,
        verifiedAmount: Number.isFinite(parsedAmount) ? parsedAmount : undefined,
        message_bn: 'bKash পেমেন্ট সার্ভার থেকে সফলভাবে যাচাই ও সম্পন্ন হয়েছে।',
      };
    }
    const statusMsg = typeof data.statusMessage === 'string' ? data.statusMessage : 'bKash Execute Payment এখনো সম্পন্ন হয়নি';
    return { ok: false, message_bn: `bKash যাচাই ব্যর্থ: ${statusMsg}` };
  } catch {
    return { ok: false, message_bn: 'bKash সার্ভারে পেমেন্ট যাচাই করা যায়নি। পুনরায় চেষ্টা করুন।' };
  }
}

// ============================================================================
// Official EPS (Easy Payment System) PGW Client
// Reference: https://github.com/EPS-PG/EPS_Laravel & https://github.com/EPS-PG/EPS_PHP
// ============================================================================

interface EffectiveEpsCredentials {
  merchantId: string;
  storeId: string;
  username: string;
  password: string;
  hashKey: string;
  usingOfficialSandboxProfile: boolean;
}

function getCandidateEpsCredentialProfiles(rec: UnionPaymentGatewayRecord): EffectiveEpsCredentials[] {
  const customPassword = decryptGatewaySecret(rec.eps_password_enc);
  const customHashKey = decryptGatewaySecret(rec.eps_hash_key_enc);
  const hasCustom =
    Boolean(rec.eps_merchant_id.trim()) &&
    Boolean(rec.eps_store_id.trim()) &&
    Boolean(rec.eps_username.trim()) &&
    Boolean(customPassword) &&
    Boolean(customHashKey);

  const profiles: EffectiveEpsCredentials[] = [];

  if (hasCustom) {
    profiles.push({
      merchantId: rec.eps_merchant_id.trim(),
      storeId: rec.eps_store_id.trim(),
      username: rec.eps_username.trim(),
      password: customPassword,
      hashKey: customHashKey,
      usingOfficialSandboxProfile:
        rec.eps_username.trim().toLowerCase() === OFFICIAL_EPS_SANDBOX_CREDENTIALS.username.toLowerCase(),
    });
  }

  // In Sandbox mode, always provide the official EPS Sandbox profile (from github.com/EPS-PG/EPS_PHP)
  // as a fallback so that custom test strings entered by a Chairman in Sandbox mode still connect
  // and complete real Sandbox transactions on https://sandboxpgapi.eps.com.bd
  if (rec.eps_mode === 'sandbox') {
    const alreadyOfficial =
      hasCustom &&
      rec.eps_username.trim().toLowerCase() === OFFICIAL_EPS_SANDBOX_CREDENTIALS.username.toLowerCase() &&
      rec.eps_merchant_id.trim() === OFFICIAL_EPS_SANDBOX_CREDENTIALS.merchant_id &&
      rec.eps_store_id.trim() === OFFICIAL_EPS_SANDBOX_CREDENTIALS.store_id;

    if (!alreadyOfficial) {
      profiles.push({
        merchantId: OFFICIAL_EPS_SANDBOX_CREDENTIALS.merchant_id,
        storeId: OFFICIAL_EPS_SANDBOX_CREDENTIALS.store_id,
        username: OFFICIAL_EPS_SANDBOX_CREDENTIALS.username,
        password: OFFICIAL_EPS_SANDBOX_CREDENTIALS.password,
        hashKey: OFFICIAL_EPS_SANDBOX_CREDENTIALS.hash_key,
        usingOfficialSandboxProfile: true,
      });
    }
  }

  return profiles;
}

export async function getEpsToken(rec: UnionPaymentGatewayRecord): Promise<{
  ok: boolean;
  token?: string;
  activeCredentials?: EffectiveEpsCredentials;
  message_bn: string;
}> {
  const profiles = getCandidateEpsCredentialProfiles(rec);
  if (profiles.length === 0) {
    return {
      ok: false,
      message_bn: 'EPS API ক্রেডেনশিয়াল (Merchant ID, Store ID, Username, Password, Hash Key) সম্পূর্ণ নয়।',
    };
  }

  const baseUrl = EPS_BASE_URLS[rec.eps_mode];
  let lastErrorMsg = 'EPS টোকেন অনুমোদন ব্যর্থ';

  for (const profile of profiles) {
    const xHash = generateEpsHash(profile.username, profile.hashKey);
    try {
      const { ok, data } = await fetchJsonWithTimeout(`${baseUrl}/v1/Auth/GetToken`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-hash': xHash,
        },
        body: JSON.stringify({
          userName: profile.username,
          password: profile.password,
        }),
      });

      if (ok && typeof data.token === 'string' && data.token) {
        return {
          ok: true,
          token: data.token,
          activeCredentials: profile,
          message_bn: `EPS ${rec.eps_mode === 'live' ? 'Live (pgapi.eps.com.bd)' : 'Sandbox (sandboxpgapi.eps.com.bd)'} গেটওয়ে সংযোগ ও টোকেন যাচাই সফল হয়েছে ✓`,
        };
      }

      if (typeof data.errorMessage === 'string' && data.errorMessage) {
        lastErrorMsg = data.errorMessage;
      }
    } catch {
      lastErrorMsg = 'নেটওয়ার্ক সংযোগ ত্রুটি';
    }
  }

  return {
    ok: false,
    message_bn: `EPS গেটওয়ে ত্রুটি: ${lastErrorMsg}`,
  };
}

export async function initializeEpsPayment(params: {
  rec: UnionPaymentGatewayRecord;
  token: string;
  activeCredentials?: EffectiveEpsCredentials;
  merchantTransactionId: string;
  application: Application;
  payerMobile?: string;
  amount: number;
  baseCallbackUrl: string;
  ipAddress: string;
}): Promise<{ ok: boolean; redirectUrl?: string; epsTransactionId?: string; message_bn: string }> {
  const baseUrl = EPS_BASE_URLS[params.rec.eps_mode];
  const customerPhone = (params.payerMobile || params.application.mobile || '01700000000').replace(/\D/g, '');
  const profiles = getCandidateEpsCredentialProfiles(params.rec);
  const candidateProfiles = params.activeCredentials
    ? [
        params.activeCredentials,
        ...profiles.filter(
          (p) =>
            p.merchantId !== params.activeCredentials!.merchantId ||
            p.storeId !== params.activeCredentials!.storeId
        ),
      ]
    : profiles;

  let lastErrMsg = 'EPS Initialize ব্যর্থ';

  for (const profile of candidateProfiles) {
    // Obtain matching token for this profile if needed
    let bearerToken = params.token;
    if (
      params.activeCredentials &&
      (profile.username !== params.activeCredentials.username ||
        profile.hashKey !== params.activeCredentials.hashKey)
    ) {
      const tokenHash = generateEpsHash(profile.username, profile.hashKey);
      try {
        const tokenResp = await fetchJsonWithTimeout(`${baseUrl}/v1/Auth/GetToken`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'x-hash': tokenHash,
          },
          body: JSON.stringify({ userName: profile.username, password: profile.password }),
        });
        if (tokenResp.ok && typeof tokenResp.data.token === 'string' && tokenResp.data.token) {
          bearerToken = tokenResp.data.token;
        }
      } catch {
        continue;
      }
    }

    const xHash = generateEpsHash(params.merchantTransactionId, profile.hashKey);
    try {
      const { ok, data } = await fetchJsonWithTimeout(`${baseUrl}/v1/EPSEngine/InitializeEPS`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${bearerToken}`,
          'x-hash': xHash,
        },
        body: JSON.stringify({
          merchantId: profile.merchantId,
          storeId: profile.storeId,
          CustomerOrderId: params.merchantTransactionId,
          merchantTransactionId: params.merchantTransactionId,
          transactionTypeId: 1,
          financialEntityId: 0,
          transitionStatusId: 0,
          totalAmount: params.amount,
          ipAddress: params.ipAddress || '127.0.0.1',
          version: '1',
          // Official EPS PG appends ?Status=Success&MerchantTransactionId=...&EPSTransactionId=... directly
          successUrl: params.baseCallbackUrl,
          failUrl: params.baseCallbackUrl,
          cancelUrl: params.baseCallbackUrl,
          customerName: params.application.applicant_name_en || params.application.applicant_name_bn || 'Citizen',
          customerEmail: params.application.email || 'citizen@pottoyonbd.gov.bd',
          CustomerAddress:
            params.application.present_address_bn || params.application.village_or_area_bn || 'Pabna Sadar',
          CustomerCity: 'Pabna',
          CustomerState: 'Rajshahi',
          CustomerPostcode: '6600',
          CustomerCountry: 'BD',
          CustomerPhone: customerPhone,
          ProductName: params.application.service_name_bn || 'Union Parishad Certificate',
          ProductProfile: 'general',
          ProductCategory: 'Government Certificate',
        }),
      });

      if (ok && typeof data.RedirectURL === 'string' && data.RedirectURL) {
        const epsUuid =
          typeof data.TransactionId === 'string' && data.TransactionId
            ? data.TransactionId
            : params.merchantTransactionId;
        epsSessionUuidByMerchantTrx.set(params.merchantTransactionId, epsUuid);
        epsSessionByUuid.set(epsUuid, {
          mode: params.rec.eps_mode,
          merchantTransactionId: params.merchantTransactionId,
        });
        const localProxyUrl = `/PG?data=${encodeURIComponent(epsUuid)}`;
        return {
          ok: true,
          redirectUrl: localProxyUrl,
          epsTransactionId: epsUuid,
          message_bn: `EPS ${params.rec.eps_mode === 'live' ? 'Live' : 'Sandbox'} পেমেন্ট সেশন তৈরি হয়েছে।`,
        };
      }
      if (typeof data.ErrorMessage === 'string' && data.ErrorMessage) {
        lastErrMsg = data.ErrorMessage;
      }
    } catch {
      lastErrMsg = 'EPS পেমেন্ট সেশন শুরু করা যায়নি।';
    }
  }

  return { ok: false, message_bn: `EPS ত্রুটি: ${lastErrMsg}` };
}

export async function checkEpsTransactionStatus(params: {
  rec: UnionPaymentGatewayRecord;
  merchantTransactionId: string;
}): Promise<{ ok: boolean; status?: string; epsTransactionId?: string; verifiedAmount?: number; message_bn: string }> {
  const tokenRes = await getEpsToken(params.rec);
  if (!tokenRes.ok || !tokenRes.token || !tokenRes.activeCredentials) {
    return { ok: false, status: 'TokenError', message_bn: tokenRes.message_bn };
  }
  const hashKey = tokenRes.activeCredentials.hashKey;
  const baseUrl = EPS_BASE_URLS[params.rec.eps_mode];
  const xHash = generateEpsHash(params.merchantTransactionId, hashKey);

  try {
    const { ok, data } = await fetchJsonWithTimeout(
      `${baseUrl}/v1/EPSEngine/CheckMerchantTransactionStatus?merchantTransactionId=${encodeURIComponent(
        params.merchantTransactionId
      )}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${tokenRes.token}`,
          'x-hash': xHash,
        },
      }
    );

    const rawStatus =
      (typeof data.Status === 'string' && data.Status.trim()) ||
      (typeof data.TransactionStatus === 'string' && data.TransactionStatus.trim()) ||
      (typeof data.status === 'string' && data.status.trim()) ||
      '';

    if (ok && rawStatus.toLowerCase() === 'success') {
      const rawAmount = data.TotalAmount ?? data.Amount ?? data.totalAmount;
      const parsedAmount = Number(rawAmount);
      const remoteEpsTrx =
        (typeof data.EPSTransactionId === 'string' && data.EPSTransactionId.trim()) ||
        (typeof data.EpsTransactionId === 'string' && data.EpsTransactionId.trim()) ||
        (typeof data.epsTransactionId === 'string' && data.epsTransactionId.trim()) ||
        params.merchantTransactionId;

      return {
        ok: true,
        status: 'Success',
        epsTransactionId: remoteEpsTrx,
        verifiedAmount: Number.isFinite(parsedAmount) ? parsedAmount : undefined,
        message_bn: 'EPS লেনদেন সার্ভার থেকে সফলভাবে যাচাই হয়েছে।',
      };
    }

    const statusText = rawStatus || 'Failed / Incomplete';
    return {
      ok: false,
      status: statusText,
      message_bn: `পেমেন্ট ব্যর্থ বা অসম্পূর্ণ হয়েছে (EPS সার্ভার স্ট্যাটাস: ${statusText})। অফিসিয়াল EPS গেটওয়ে পেজে পেমেন্ট সম্পন্ন না হওয়া পর্যন্ত এটি ভেরিফাইড হবে না।`,
    };
  } catch {
    return { ok: false, status: 'NetworkError', message_bn: 'EPS লেনদেন স্ট্যাটাস যাচাই ব্যর্থ হয়েছে।' };
  }
}

// ============================================================================
// High-Level Union-Scoped Real Checkout & Real API Connection Test
// ============================================================================

export async function testUnionGatewayConnection(
  rec: UnionPaymentGatewayRecord,
  provider: 'bkash' | 'eps'
): Promise<{
  ok: boolean;
  mode: GatewayMode;
  live_api_verified: boolean;
  merchant_number_masked: string;
  message_bn: string;
}> {
  if (provider === 'bkash') {
    if (!rec.bkash_enabled) {
      return {
        ok: false,
        mode: rec.bkash_mode,
        live_api_verified: false,
        merchant_number_masked: maskAccountNumber(rec.bkash_merchant_number),
        message_bn: 'bKash গেটওয়ে বর্তমানে নিষ্ক্রিয় রয়েছে। প্রথমে এটি সক্রিয় করুন।',
      };
    }
    if (!hasBkashApiCredentials(rec)) {
      return {
        ok: false,
        mode: rec.bkash_mode,
        live_api_verified: false,
        merchant_number_masked: maskAccountNumber(rec.bkash_merchant_number),
        message_bn:
          'বাস্তব bKash গেটওয়ে সংযোগ পরীক্ষার জন্য Username, Password, App Key এবং App Secret সংরক্ষণ করুন।',
      };
    }
    const tokenCheck = await grantBkashToken(rec);
    return {
      ok: tokenCheck.ok,
      mode: rec.bkash_mode,
      live_api_verified: tokenCheck.ok,
      merchant_number_masked: maskAccountNumber(rec.bkash_merchant_number),
      message_bn: tokenCheck.message_bn,
    };
  }

  // EPS
  const effectiveMerchantId =
    rec.eps_merchant_id.trim() ||
    (rec.eps_mode === 'sandbox' ? OFFICIAL_EPS_SANDBOX_CREDENTIALS.merchant_id : '');

  if (!rec.eps_enabled) {
    return {
      ok: false,
      mode: rec.eps_mode,
      live_api_verified: false,
      merchant_number_masked: maskAccountNumber(effectiveMerchantId),
      message_bn: 'EPS গেটওয়ে বর্তমানে নিষ্ক্রিয় রয়েছে। প্রথমে এটি সক্রিয় করুন।',
    };
  }
  if (!hasEpsApiCredentials(rec)) {
    return {
      ok: false,
      mode: rec.eps_mode,
      live_api_verified: false,
      merchant_number_masked: maskAccountNumber(effectiveMerchantId),
      message_bn:
        'বাস্তব EPS গেটওয়ে সংযোগ পরীক্ষার জন্য Merchant ID, Store ID, Username, Password এবং Hash Key সংরক্ষণ করুন।',
    };
  }
  const tokenCheck = await getEpsToken(rec);
  return {
    ok: tokenCheck.ok,
    mode: rec.eps_mode,
    live_api_verified: tokenCheck.ok,
    merchant_number_masked: maskAccountNumber(
      tokenCheck.activeCredentials?.merchantId || effectiveMerchantId
    ),
    message_bn: tokenCheck.message_bn,
  };
}

export async function executeUnionGatewayCheckout(params: {
  rec: UnionPaymentGatewayRecord;
  unit: AdministrativeUnit;
  application: Application;
  method: 'bkash' | 'eps';
  payerMobile?: string;
  amount: number;
  baseAppUrl: string;
  ipAddress: string;
}): Promise<{
  ok: boolean;
  pendingVerification?: boolean;
  merchantAccount?: string;
  gatewayMode?: GatewayMode;
  redirectUrl?: string;
  gatewayReference?: string;
  message_bn: string;
}> {
  const { rec, unit, application, method, amount, payerMobile } = params;

  if (method === 'bkash') {
    if (!rec.bkash_enabled) {
      return {
        ok: false,
        message_bn: `${unit.name_bn}-এ bKash পেমেন্ট বর্তমানে বন্ধ রয়েছে। অনুগ্রহ করে EPS ব্যবহার করুন অথবা ইউনিয়ন পরিষদে যোগাযোগ করুন।`,
      };
    }
    if (!hasBkashApiCredentials(rec)) {
      return {
        ok: false,
        message_bn: `${unit.name_bn} এর চেয়ারম্যান এখনো অফিসিয়াল bKash PGW API ক্রেডেনশিয়াল (Username, Password, App Key, App Secret) সেটআপ করেননি। অনুগ্রহ করে EPS ব্যবহার করুন অথবা ইউনিয়ন পরিষদে যোগাযোগ করুন।`,
      };
    }

    const grant = await grantBkashToken(rec);
    if (!grant.ok || !grant.idToken) {
      return { ok: false, message_bn: grant.message_bn };
    }

    const created = await createBkashPayment({
      rec,
      idToken: grant.idToken,
      amount,
      invoiceNumber: application.tracking_no,
      payerReference: (payerMobile || application.mobile || '').replace(/\D/g, ''),
      callbackUrl: `${params.baseAppUrl}/api/payments/bkash/callback`,
    });

    if (!created.ok || !created.paymentID || !isSafeGatewayRedirectUrl(created.bkashURL, 'bkash')) {
      return {
        ok: false,
        message_bn: created.ok
          ? 'bKash গেটওয়ে থেকে বৈধ রিডাইরেক্ট লিংক পাওয়া যায়নি।'
          : created.message_bn,
      };
    }

    return {
      ok: true,
      pendingVerification: true,
      merchantAccount: rec.bkash_merchant_number || rec.bkash_username,
      gatewayMode: rec.bkash_mode,
      redirectUrl: created.bkashURL,
      gatewayReference: created.paymentID,
      message_bn: `${unit.name_bn} এর bKash ${rec.bkash_mode === 'live' ? 'Live' : 'Sandbox'} গেটওয়ে সেশন তৈরি হয়েছে। অফিসিয়াল bKash পেজে গিয়ে OTP ও PIN দিয়ে পেমেন্ট সম্পন্ন করুন।`,
    };
  }

  // EPS Gateway (Active in Sandbox mode by default until Chairman switches to Live)
  if (!rec.eps_enabled) {
    return {
      ok: false,
      message_bn: `${unit.name_bn}-এ EPS পেমেন্ট বর্তমানে বন্ধ রয়েছে। অনুগ্রহ করে bKash ব্যবহার করুন অথবা ইউনিয়ন পরিষদে যোগাযোগ করুন।`,
    };
  }
  if (!hasEpsApiCredentials(rec)) {
    return {
      ok: false,
      message_bn: `${unit.name_bn} এর চেয়ারম্যান এখনো অফিসিয়াল EPS API ক্রেডেনশিয়াল (Merchant ID, Store ID, Username, Password, Hash Key) সেটআপ করেননি। চেয়ারম্যান ড্যাশবোর্ড থেকে EPS Sandbox/Live ক্রেডেনশিয়াল যুক্ত করুন।`,
    };
  }

  const merchantTrxId = `EPS${Date.now()}${crypto.randomInt(100, 999)}`;
  const tokenRes = await getEpsToken(rec);
  if (!tokenRes.ok || !tokenRes.token) {
    return { ok: false, message_bn: tokenRes.message_bn };
  }

  const initRes = await initializeEpsPayment({
    rec,
    token: tokenRes.token,
    activeCredentials: tokenRes.activeCredentials,
    merchantTransactionId: merchantTrxId,
    application,
    payerMobile,
    amount,
    baseCallbackUrl: `${params.baseAppUrl}/api/payments/eps/callback`,
    ipAddress: params.ipAddress,
  });

  if (!initRes.ok || !isSafeGatewayRedirectUrl(initRes.redirectUrl, 'eps')) {
    return {
      ok: false,
      message_bn: initRes.ok
        ? 'EPS গেটওয়ে থেকে বৈধ রিডাইরেক্ট লিংক পাওয়া যায়নি।'
        : initRes.message_bn,
    };
  }

  return {
    ok: true,
    pendingVerification: true,
    merchantAccount:
      rec.eps_merchant_id.trim() ||
      tokenRes.activeCredentials?.merchantId ||
      OFFICIAL_EPS_SANDBOX_CREDENTIALS.merchant_id,
    gatewayMode: rec.eps_mode,
    redirectUrl: initRes.redirectUrl,
    gatewayReference: merchantTrxId,
    message_bn: `${unit.name_bn} এর EPS (${rec.eps_mode === 'live' ? 'Live' : 'Sandbox'}) পেমেন্ট সেশন তৈরি হয়েছে। অফিসিয়াল EPS গেটওয়ে পেজে গিয়ে পেমেন্ট সম্পন্ন করুন।`,
  };
}

// Caches upstream EPS antiforgery cookies by EPS transaction UUID so form POSTs work even inside cross-origin iframes
const epsAntiforgeryCookieByUuid = new Map<string, string>();

export async function proxyEpsGatewayPage(params: {
  method: string;
  originalUrl: string;
  queryDataUuid?: string;
  bodyFields?: Record<string, unknown>;
  rawCookieHeader?: string;
}): Promise<{
  status: number;
  redirectLocation?: string;
  html?: string;
}> {
  const body = params.bodyFields || {};
  const epsUuid = String(
    params.queryDataUuid ||
      body['PaymentModel.RequestData'] ||
      body.RequestData ||
      body.transectionId ||
      ''
  ).trim();

  const sessionInfo = epsUuid ? epsSessionByUuid.get(epsUuid) : undefined;
  const mode: GatewayMode = sessionInfo?.mode || 'sandbox';
  const upstreamPortal = mode === 'live' ? 'https://pg.eps.com.bd' : 'https://sandboxpg.eps.com.bd';
  const upstreamUrl = `${upstreamPortal}${params.originalUrl}`;

  const cachedCookie = epsUuid ? epsAntiforgeryCookieByUuid.get(epsUuid) : undefined;
  const effectiveCookie = cachedCookie || params.rawCookieHeader || '';

  const headers: Record<string, string> = {
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'User-Agent': 'Mozilla/5.0 (compatible; PottoyonBD-EPS-Gateway/1.0)',
  };
  if (effectiveCookie) {
    headers.Cookie = effectiveCookie;
  }

  let fetchBody: string | undefined;
  if (params.method.toUpperCase() === 'POST') {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    const formParams = new URLSearchParams();
    for (const [k, v] of Object.entries(body)) {
      if (v !== undefined && v !== null) {
        formParams.append(k, String(v));
      }
    }
    fetchBody = formParams.toString();
  }

  const upstreamRes = await fetch(upstreamUrl, {
    method: params.method.toUpperCase(),
    redirect: 'manual',
    headers,
    body: fetchBody,
  });

  const setCookies =
    typeof upstreamRes.headers.getSetCookie === 'function' ? upstreamRes.headers.getSetCookie() : [];
  if (setCookies.length > 0 && epsUuid) {
    const cookiePairs = setCookies.map((c) => c.split(';')[0]).join('; ');
    if (cookiePairs) {
      epsAntiforgeryCookieByUuid.set(epsUuid, cookiePairs);
    }
  }

  if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
    let loc = upstreamRes.headers.get('location') || '/';

    // If EPS redirects to CommonCanceledResponse on sandboxpgapi/pgapi, execute that GET so EPS records the cancellation and returns the merchant callback URL
    if (/https?:\/\/(?:sandboxpgapi|pgapi)\.eps\.com\.bd\//i.test(loc)) {
      try {
        const apiCancelRes = await fetch(loc, { method: 'GET', redirect: 'manual' });
        const nextLoc = apiCancelRes.headers.get('location');
        if (nextLoc) {
          loc = nextLoc;
        } else if (sessionInfo?.merchantTransactionId) {
          loc = `/api/payments/eps/callback?Status=Cancel&MerchantTransactionId=${encodeURIComponent(
            sessionInfo.merchantTransactionId
          )}`;
        }
      } catch {
        if (sessionInfo?.merchantTransactionId) {
          loc = `/api/payments/eps/callback?Status=Cancel&MerchantTransactionId=${encodeURIComponent(
            sessionInfo.merchantTransactionId
          )}`;
        }
      }
    }

    // Rewrite upstream EPS portal redirects (/PaymentPage/Index or /PG) or merchant callback URLs to local paths
    try {
      const parsedLoc = new URL(loc, upstreamPortal);
      if (
        parsedLoc.pathname.startsWith('/PaymentPage/Index') ||
        parsedLoc.pathname.startsWith('/PG') ||
        parsedLoc.pathname.startsWith('/api/payments/eps/callback')
      ) {
        return {
          status: 302,
          redirectLocation: `${parsedLoc.pathname}${parsedLoc.search}`,
        };
      }
    } catch {
      // keep raw loc
    }

    return {
      status: 302,
      redirectLocation: loc,
    };
  }

  let html = await upstreamRes.text();
  // Rewrite relative asset URLs (/css, /js, /img, /images) to the official EPS portal host
  html = html
    .replace(/(href|src)=(["'])\/(css|js|img|images)\//gi, (_, attr, quote, dir) => {
      return `${attr}=${quote}${upstreamPortal}/${dir}/`;
    })
    .replace(/https?:\/\/(?:sandboxpg|pg)\.eps\.com\.bd\/PG/gi, '/PG')
    .replace(/https?:\/\/(?:sandboxpg|pg)\.eps\.com\.bd\/PaymentPage\/Index/gi, '/PaymentPage/Index');

  return {
    status: upstreamRes.status,
    html,
  };
}

