import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  INITIAL_INSTITUTIONS,
  INITIAL_SERVICES,
  INITIAL_NOTICES,
} from '../src/data/seedData.ts';
import { CERTIFICATE_SERVICE_TEMPLATES } from '../src/utils/certificateTemplates.ts';
import type {
  AdministrativeUnit,
  Application,
  ApplicationApproval,
  ApplicationAttachment,
  ApprovalAuthorityAssignment,
  Certificate,
  CertificateEvent,
  CertificateTemplate,
  CertificateVerificationLog,
  CitizenNotification,
  ContactInquiry,
  HoldingTaxRecord,
  MonitoringObservation,
  Notice,
  PermissionAuditLog,
  PermissionKey,
  PermissionScope,
  RbacPermission,
  RbacRole,
  RefundRequest,
  RolePermissionAssignment,
  RolePermissionEntry,
  Service,
  StaffMember,
  SystemSettings,
  TradeLicenseRecord,
  UserAccount,
  UserPermissionOverride,
  UserRole,
  UserRoleAssignment,
  WardOrDepartment,
} from '../src/types/index.ts';
import {
  DEFAULT_LEGACY_ROLE_SUMMARIES,
  DEFAULT_ROLE_PERMISSION_MAP,
  SYSTEM_PERMISSIONS,
  SYSTEM_ROLES,
} from './rbacCatalog.ts';
import { generateAndStoreCertificatePdf, getCertificateStorageRoot } from './pdfGenerator.ts';
import {
  decryptGatewaySecret,
  encryptGatewaySecret,
  OFFICIAL_EPS_SANDBOX_CREDENTIALS,
  type UnionPaymentGatewayRecord,
} from './paymentGatewayService.ts';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32, { N: 1024, r: 8, p: 1 }).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  const computed = crypto.scryptSync(password, salt, 32, { N: 1024, r: 8, p: 1 });
  const expected = Buffer.from(hexHash, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

const DEFAULT_DEMO_PASSWORD_HASH = hashPassword('Pottoyon@2026!');

export function hashVerificationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

export function getDbPath(): string {
  return process.env.POTTOYON_DB_PATH
    ? path.resolve(process.env.POTTOYON_DB_PATH)
    : path.resolve(process.cwd(), 'data', 'pottoyonbd.sqlite');
}

export function getAttachmentStorageRoot(): string {
  return process.env.POTTOYON_STORAGE_DIR
    ? path.join(path.resolve(process.env.POTTOYON_STORAGE_DIR), 'attachments')
    : path.resolve(process.cwd(), 'storage', 'attachments');
}

const DEFAULT_ROLE_PERMISSIONS: RolePermissionEntry[] = DEFAULT_LEGACY_ROLE_SUMMARIES;

class PottoyonDatabase {
  public db!: DatabaseSync;
  private initializedSeedCertPdf = false;

  constructor() {
    const dbPath = getDbPath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    try {
      this.db = new DatabaseSync(dbPath);
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA foreign_keys = ON;');
      this.createTables();
      this.runSafeMigrations();
      this.seedIfEmpty();
    } catch (err) {
      try {
        this.db?.close();
      } catch {
        // ignore close errors
      }
      for (const suffix of ['', '-wal', '-shm']) {
        try {
          if (fs.existsSync(`${dbPath}${suffix}`)) {
            fs.unlinkSync(`${dbPath}${suffix}`);
          }
        } catch {
          // ignore unlink errors
        }
      }
      this.db = new DatabaseSync(dbPath);
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA foreign_keys = ON;');
      this.createTables();
      this.runSafeMigrations();
      this.seedIfEmpty();
      void err;
    }
  }

  private createTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS institutions (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        code TEXT UNIQUE NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS services (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS applications (
        id TEXT PRIMARY KEY,
        tracking_no TEXT UNIQUE NOT NULL,
        administrative_unit_id TEXT NOT NULL,
        service_id TEXT NOT NULL,
        status TEXT NOT NULL,
        payment_status TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS certificate_templates (
        id TEXT PRIMARY KEY,
        administrative_unit_id TEXT NOT NULL,
        service_id TEXT NOT NULL,
        version TEXT NOT NULL,
        name_bn TEXT NOT NULL,
        header_text_bn TEXT NOT NULL,
        body_intro_bn TEXT NOT NULL,
        footer_disclaimer_bn TEXT NOT NULL,
        default_validity_days INTEGER,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS certificates (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL,
        administrative_unit_id TEXT NOT NULL,
        service_id TEXT NOT NULL,
        certificate_number TEXT UNIQUE NOT NULL,
        verification_token_hash TEXT UNIQUE NOT NULL,
        template_version_id TEXT NOT NULL,
        issued_by TEXT NOT NULL,
        approved_at TEXT NOT NULL,
        issued_at TEXT NOT NULL,
        expires_at TEXT,
        revoked_at TEXT,
        revocation_reason TEXT,
        reissued_from_cert_id TEXT,
        status TEXT NOT NULL,
        pdf_path TEXT NOT NULL,
        certificate_title_bn TEXT NOT NULL,
        issue_date_bn TEXT NOT NULL,
        issue_date_en TEXT NOT NULL,
        applicant_name_bn TEXT NOT NULL,
        father_name_bn TEXT NOT NULL,
        mother_name_bn TEXT NOT NULL,
        permanent_address_bn TEXT NOT NULL,
        present_address_bn TEXT NOT NULL,
        heirs_json TEXT,
        qr_data_url TEXT,
        officer_name_bn TEXT NOT NULL,
        officer_title_bn TEXT NOT NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_certificates_active_app
        ON certificates(application_id)
        WHERE status != 'revoked';

      CREATE TABLE IF NOT EXISTS application_approvals (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL,
        administrative_unit_id TEXT NOT NULL,
        officer_id TEXT NOT NULL,
        officer_role TEXT NOT NULL,
        officer_name_bn TEXT NOT NULL,
        officer_title_bn TEXT NOT NULL,
        decision TEXT NOT NULL,
        notes TEXT NOT NULL,
        approved_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS certificate_events (
        id TEXT PRIMARY KEY,
        certificate_id TEXT NOT NULL,
        application_id TEXT NOT NULL,
        administrative_unit_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        actor_name_bn TEXT NOT NULL,
        metadata_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS certificate_verification_logs (
        id TEXT PRIMARY KEY,
        certificate_id TEXT,
        token_hash_prefix TEXT NOT NULL,
        result_status TEXT NOT NULL,
        ip_address TEXT NOT NULL,
        user_agent TEXT NOT NULL,
        verified_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        recipient_mobile TEXT NOT NULL,
        application_id TEXT NOT NULL,
        certificate_id TEXT,
        administrative_unit_id TEXT NOT NULL,
        title_bn TEXT NOT NULL,
        message_bn TEXT NOT NULL,
        channel TEXT NOT NULL,
        status TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS holding_taxes (
        id TEXT PRIMARY KEY,
        administrative_unit_id TEXT NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS trade_licenses (
        id TEXT PRIMARY KEY,
        administrative_unit_id TEXT NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notices (
        id TEXT PRIMARY KEY,
        administrative_unit_id TEXT,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS staff_members (
        id TEXT PRIMARY KEY,
        administrative_unit_id TEXT NOT NULL,
        role TEXT NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS wards_departments (
        id TEXT PRIMARY KEY,
        administrative_unit_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS application_attachments (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL,
        doc_type TEXT NOT NULL,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        storage_path TEXT NOT NULL,
        uploaded_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS contact_inquiries (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS role_permissions (
        role TEXT PRIMARY KEY,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS system_settings (
        id TEXT PRIMARY KEY,
        data_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS roles (
        id TEXT PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        name_en TEXT NOT NULL,
        name_bn TEXT NOT NULL,
        category TEXT NOT NULL,
        institution_type TEXT,
        default_scope TEXT NOT NULL,
        is_system INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        is_optional INTEGER NOT NULL DEFAULT 0,
        description_bn TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS permissions (
        key TEXT PRIMARY KEY,
        module TEXT NOT NULL,
        name_en TEXT NOT NULL,
        name_bn TEXT NOT NULL,
        is_sensitive INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS role_permissions_v2 (
        role_slug TEXT NOT NULL,
        permission_key TEXT NOT NULL,
        scope TEXT NOT NULL,
        granted INTEGER NOT NULL DEFAULT 1,
        PRIMARY KEY (role_slug, permission_key)
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        name_bn TEXT NOT NULL,
        title_bn TEXT NOT NULL,
        mobile TEXT NOT NULL,
        email TEXT,
        primary_role TEXT NOT NULL,
        administrative_unit_id TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        mfa_enabled INTEGER NOT NULL DEFAULT 1,
        failed_login_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_roles (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        role_slug TEXT NOT NULL,
        administrative_unit_id TEXT,
        is_primary INTEGER NOT NULL DEFAULT 0,
        assigned_by TEXT NOT NULL,
        expires_at TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_permission_overrides (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        permission_key TEXT NOT NULL,
        scope TEXT NOT NULL,
        effect TEXT NOT NULL,
        reason_bn TEXT NOT NULL,
        assigned_by TEXT NOT NULL,
        expires_at TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_institution_assignments (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        administrative_unit_id TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        assigned_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_department_assignments (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        administrative_unit_id TEXT NOT NULL,
        department_code TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        assigned_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_ward_assignments (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        administrative_unit_id TEXT NOT NULL,
        ward_no INTEGER NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        assigned_by TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS approval_authority_assignments (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        role_slug TEXT NOT NULL,
        administrative_unit_id TEXT NOT NULL,
        service_id TEXT NOT NULL,
        max_fee_limit INTEGER,
        effective_from TEXT NOT NULL,
        expires_at TEXT,
        delegated_by TEXT NOT NULL,
        delegation_note_bn TEXT NOT NULL,
        allow_self_approval INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS permission_audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        actor_name_bn TEXT NOT NULL,
        action_type TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        administrative_unit_id TEXT,
        before_json TEXT,
        after_json TEXT,
        reason_bn TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS monitoring_observations (
        id TEXT PRIMARY KEY,
        administrative_unit_id TEXT NOT NULL,
        application_id TEXT,
        officer_id TEXT NOT NULL,
        officer_name_bn TEXT NOT NULL,
        observation_bn TEXT NOT NULL,
        severity TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS refund_requests (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL,
        administrative_unit_id TEXT NOT NULL,
        amount REAL NOT NULL,
        reason_bn TEXT NOT NULL,
        requested_by TEXT NOT NULL,
        requested_by_name_bn TEXT NOT NULL,
        status TEXT NOT NULL,
        reviewed_by TEXT,
        reviewed_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT UNIQUE NOT NULL,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS union_payment_gateways (
        administrative_unit_id TEXT PRIMARY KEY,
        bkash_enabled INTEGER NOT NULL DEFAULT 1,
        bkash_mode TEXT NOT NULL DEFAULT 'sandbox',
        bkash_merchant_number TEXT NOT NULL DEFAULT '',
        bkash_account_label TEXT NOT NULL DEFAULT '',
        bkash_username TEXT NOT NULL DEFAULT '',
        bkash_password_enc TEXT NOT NULL DEFAULT '',
        bkash_app_key TEXT NOT NULL DEFAULT '',
        bkash_app_secret_enc TEXT NOT NULL DEFAULT '',
        eps_enabled INTEGER NOT NULL DEFAULT 1,
        eps_mode TEXT NOT NULL DEFAULT 'sandbox',
        eps_merchant_number TEXT NOT NULL DEFAULT '',
        eps_account_label TEXT NOT NULL DEFAULT '',
        eps_merchant_id TEXT NOT NULL DEFAULT '',
        eps_store_id TEXT NOT NULL DEFAULT '',
        eps_username TEXT NOT NULL DEFAULT '',
        eps_password_enc TEXT NOT NULL DEFAULT '',
        eps_hash_key_enc TEXT NOT NULL DEFAULT '',
        updated_by TEXT NOT NULL DEFAULT 'system_seed',
        updated_at TEXT NOT NULL
      );
    `);
  }

  private runSafeMigrations(): void {
    const certCols = this.db
      .prepare('PRAGMA table_info(certificates)')
      .all() as Array<{ name: string }>;
    if (!certCols.some((c) => c.name === 'reissued_from_cert_id')) {
      this.db.exec('ALTER TABLE certificates ADD COLUMN reissued_from_cert_id TEXT;');
    }

    const masterRow = this.db
      .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='certificates'")
      .get() as { sql?: string } | undefined;
    if (masterRow?.sql && /application_id\s+TEXT\s+UNIQUE/i.test(masterRow.sql)) {
      this.db.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE certificates_migrated (
          id TEXT PRIMARY KEY,
          application_id TEXT NOT NULL,
          administrative_unit_id TEXT NOT NULL,
          service_id TEXT NOT NULL,
          certificate_number TEXT UNIQUE NOT NULL,
          verification_token_hash TEXT UNIQUE NOT NULL,
          template_version_id TEXT NOT NULL,
          issued_by TEXT NOT NULL,
          approved_at TEXT NOT NULL,
          issued_at TEXT NOT NULL,
          expires_at TEXT,
          revoked_at TEXT,
          revocation_reason TEXT,
          reissued_from_cert_id TEXT,
          status TEXT NOT NULL,
          pdf_path TEXT NOT NULL,
          certificate_title_bn TEXT NOT NULL,
          issue_date_bn TEXT NOT NULL,
          issue_date_en TEXT NOT NULL,
          applicant_name_bn TEXT NOT NULL,
          father_name_bn TEXT NOT NULL,
          mother_name_bn TEXT NOT NULL,
          permanent_address_bn TEXT NOT NULL,
          present_address_bn TEXT NOT NULL,
          heirs_json TEXT,
          qr_data_url TEXT,
          officer_name_bn TEXT NOT NULL,
          officer_title_bn TEXT NOT NULL
        );
        INSERT INTO certificates_migrated SELECT
          id, application_id, administrative_unit_id, service_id,
          certificate_number, verification_token_hash, template_version_id,
          issued_by, approved_at, issued_at, expires_at, revoked_at,
          revocation_reason, reissued_from_cert_id, status, pdf_path, certificate_title_bn,
          issue_date_bn, issue_date_en, applicant_name_bn, father_name_bn,
          mother_name_bn, permanent_address_bn, present_address_bn,
          heirs_json, qr_data_url, officer_name_bn, officer_title_bn
        FROM certificates;
        DROP TABLE certificates;
        ALTER TABLE certificates_migrated RENAME TO certificates;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_certificates_active_app
          ON certificates(application_id)
          WHERE status != 'revoked';
        COMMIT;
      `);
    }

    // Ensure supplementary metadata tables get seeded on existing DBs if empty
    const staffCount = (this.db.prepare('SELECT COUNT(*) AS cnt FROM staff_members').get() as { cnt: number }).cnt;
    if (staffCount === 0 && (this.db.prepare('SELECT COUNT(*) AS cnt FROM institutions').get() as { cnt: number }).cnt > 0) {
      this.seedOperationalMetadata();
    }

    if ((this.db.prepare('SELECT COUNT(*) AS cnt FROM institutions').get() as { cnt: number }).cnt > 0) {
      this.seedRbacCatalogAndUsers();
    }

    const gatewayCount = (
      this.db.prepare('SELECT COUNT(*) AS cnt FROM union_payment_gateways').get() as { cnt: number }
    ).cnt;
    if (
      gatewayCount === 0 &&
      (this.db.prepare('SELECT COUNT(*) AS cnt FROM institutions').get() as { cnt: number }).cnt > 0
    ) {
      this.seedUnionPaymentGateways();
    }

    // Production live migration: ensure untouched seeded gateways have EPS in Sandbox and bKash in Live without fake demo numbers
    this.db
      .prepare(
        `UPDATE union_payment_gateways
         SET bkash_mode = 'live',
             bkash_merchant_number = CASE WHEN bkash_merchant_number LIKE '01711-101%' THEN '' ELSE bkash_merchant_number END,
             eps_enabled = 1,
             eps_mode = 'sandbox',
             eps_merchant_number = CASE WHEN eps_merchant_number LIKE '01811-101%' THEN '' ELSE eps_merchant_number END
         WHERE updated_by = 'system_seed'`
      )
      .run();

    // Ensure all Union Parishad rows in EPS Sandbox mode have valid, decryptable EPS Sandbox credentials
    const gwRows = this.db
      .prepare(
        `SELECT administrative_unit_id, eps_mode, eps_merchant_id, eps_store_id, eps_username, eps_password_enc, eps_hash_key_enc
         FROM union_payment_gateways`
      )
      .all() as Array<{
      administrative_unit_id: string;
      eps_mode: string;
      eps_merchant_id: string;
      eps_store_id: string;
      eps_username: string;
      eps_password_enc: string;
      eps_hash_key_enc: string;
    }>;

    const repairEpsStmt = this.db.prepare(
      `UPDATE union_payment_gateways
       SET eps_merchant_id = ?,
           eps_store_id = ?,
           eps_username = ?,
           eps_password_enc = ?,
           eps_hash_key_enc = ?
       WHERE administrative_unit_id = ?`
    );

    for (const row of gwRows) {
      if (row.eps_mode === 'sandbox') {
        const passDecrypted = decryptGatewaySecret(row.eps_password_enc);
        const hashDecrypted = decryptGatewaySecret(row.eps_hash_key_enc);
        if (
          !row.eps_merchant_id.trim() ||
          !row.eps_store_id.trim() ||
          !row.eps_username.trim() ||
          !passDecrypted ||
          !hashDecrypted
        ) {
          repairEpsStmt.run(
            row.eps_merchant_id.trim() || OFFICIAL_EPS_SANDBOX_CREDENTIALS.merchant_id,
            row.eps_store_id.trim() || OFFICIAL_EPS_SANDBOX_CREDENTIALS.store_id,
            row.eps_username.trim() || OFFICIAL_EPS_SANDBOX_CREDENTIALS.username,
            passDecrypted ? row.eps_password_enc : encryptGatewaySecret(OFFICIAL_EPS_SANDBOX_CREDENTIALS.password),
            hashDecrypted ? row.eps_hash_key_enc : encryptGatewaySecret(OFFICIAL_EPS_SANDBOX_CREDENTIALS.hash_key),
            row.administrative_unit_id
          );
        }
      }
    }

    // Ensure default untouched system_settings does not lock officer login behind legacy demo 2FA
    const settingsRow = this.db
      .prepare("SELECT data_json FROM system_settings WHERE id = 'default'")
      .get() as { data_json: string } | undefined;
    if (settingsRow) {
      try {
        const parsed = JSON.parse(settingsRow.data_json) as SystemSettings;
        if (parsed.require_2fa_for_officers && parsed.updated_at === '2026-11-01T00:00:00.000Z') {
          parsed.require_2fa_for_officers = false;
          this.updateSystemSettings(parsed);
        }
      } catch {
        // ignore malformed json
      }
    }

    // Migrate any legacy non-bKash/EPS/Cash payment methods on existing DB rows to 'eps'
    const existingApps = this.db.prepare('SELECT id, data_json FROM applications').all() as Array<{
      id: string;
      data_json: string;
    }>;
    const updateAppJson = this.db.prepare('UPDATE applications SET data_json = ? WHERE id = ?');
    for (const row of existingApps) {
      try {
        const parsed = JSON.parse(row.data_json) as Record<string, unknown>;
        if (
          typeof parsed.payment_method === 'string' &&
          !['bkash', 'eps', 'cash'].includes(parsed.payment_method)
        ) {
          parsed.payment_method = 'eps';
          updateAppJson.run(JSON.stringify(parsed), row.id);
        }
      } catch {
        // ignore malformed json
      }
    }

    // Ensure all 47 services have an active template in certificate_templates
    this.seedAllCertificateTemplates();
  }

  public seedIfEmpty(): void {
    const countRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM institutions').get() as { cnt: number };
    if (countRow.cnt > 0) return;
    this.seedAll();
  }

  public resetDatabase(): void {
    this.db.exec(`
      DELETE FROM password_reset_tokens;
      DELETE FROM refund_requests;
      DELETE FROM monitoring_observations;
      DELETE FROM permission_audit_logs;
      DELETE FROM approval_authority_assignments;
      DELETE FROM user_ward_assignments;
      DELETE FROM user_department_assignments;
      DELETE FROM user_institution_assignments;
      DELETE FROM user_permission_overrides;
      DELETE FROM user_roles;
      DELETE FROM users;
      DELETE FROM role_permissions_v2;
      DELETE FROM permissions;
      DELETE FROM roles;
      DELETE FROM application_attachments;
      DELETE FROM certificate_verification_logs;
      DELETE FROM certificate_events;
      DELETE FROM application_approvals;
      DELETE FROM notifications;
      DELETE FROM certificates;
      DELETE FROM certificate_templates;
      DELETE FROM applications;
      DELETE FROM holding_taxes;
      DELETE FROM trade_licenses;
      DELETE FROM notices;
      DELETE FROM staff_members;
      DELETE FROM wards_departments;
      DELETE FROM contact_inquiries;
      DELETE FROM role_permissions;
      DELETE FROM system_settings;
      DELETE FROM union_payment_gateways;
      DELETE FROM services;
      DELETE FROM institutions;
    `);
    this.initializedSeedCertPdf = false;
    this.seedAll();
  }

  private seedOperationalMetadata(): void {
    const nowIso = '2026-11-01T00:00:00.000Z';
    const insertStaff = this.db.prepare(
      'INSERT OR IGNORE INTO staff_members (id, administrative_unit_id, role, data_json) VALUES (?, ?, ?, ?)'
    );
    const insertWard = this.db.prepare(
      'INSERT OR IGNORE INTO wards_departments (id, administrative_unit_id, kind, data_json) VALUES (?, ?, ?, ?)'
    );

    const institutions = this.getInstitutions().filter((i) => i.type === 'union_parishad');
    for (const inst of institutions) {
      const upStaff: StaffMember[] = [
        {
          id: `stf_${inst.code}_chairman`,
          administrative_unit_id: inst.id,
          name_bn: inst.chairman_or_mayor_name_bn,
          designation_bn: inst.chairman_or_mayor_title_bn,
          role: 'chairman',
          employee_code: `${inst.code}.chairman`,
          mobile: inst.contact_phone,
          ward_or_dept_bn: 'ইউনিয়ন পরিষদ কার্যালয়',
          status: 'active',
          created_at: nowIso,
        },
        {
          id: `stf_${inst.code}_sec`,
          administrative_unit_id: inst.id,
          name_bn: inst.secretary_or_ceo_name_bn,
          designation_bn: inst.secretary_or_ceo_title_bn,
          role: 'secretary',
          employee_code: `${inst.code}.secretary`,
          mobile: '01718-770011',
          ward_or_dept_bn: 'সচিব শাখা',
          status: 'active',
          created_at: nowIso,
        },
        {
          id: `stf_${inst.code}_op`,
          administrative_unit_id: inst.id,
          name_bn: 'মোঃ শাকিল আহমেদ',
          designation_bn: 'ইউনিয়ন সেবা অপারেটর (UDC)',
          role: 'union_service_operator',
          employee_code: `${inst.code}.operator`,
          mobile: '01718-770020',
          ward_or_dept_bn: 'ইউনিয়ন ডিজিটাল সেন্টার (UDC)',
          status: 'active',
          created_at: nowIso,
        },
      ];
      for (const s of upStaff) {
        insertStaff.run(s.id, s.administrative_unit_id, s.role, JSON.stringify(s));
      }

      for (let w = 1; w <= inst.wards_count; w++) {
        const ward: WardOrDepartment = {
          id: `wd_${inst.code}_w${w}`,
          administrative_unit_id: inst.id,
          kind: 'ward',
          code_or_no: `W-0${w}`,
          name_bn: `${w} নং ওয়ার্ড (${inst.name_bn})`,
          head_name_bn: `ইউপি সদস্য (ওয়ার্ড ${w})`,
          head_mobile: `01719-${String(200000 + w * 13)}`,
          households_or_staff_count: 680 + w * 25,
          status: 'active',
        };
        insertWard.run(ward.id, ward.administrative_unit_id, ward.kind, JSON.stringify(ward));
      }
    }

    const insertPerm = this.db.prepare('INSERT OR IGNORE INTO role_permissions (role, data_json) VALUES (?, ?)');
    for (const perm of DEFAULT_ROLE_PERMISSIONS) {
      insertPerm.run(perm.role, JSON.stringify(perm));
    }

    const defaultSettings: SystemSettings = {
      platform_name_bn: 'PottoyonBD — পাবনা সদর ডিজিটাল স্থানীয় সরকার সেবা',
      support_phone: '01700-000000',
      support_email: 'info@pottoyonbd.gov.bd',
      verification_base_url: 'https://pottoyonbd.gov.bd/verify',
      allow_online_applications: true,
      require_2fa_for_officers: false,
      auto_sms_notifications: true,
      updated_at: nowIso,
    };
    this.db
      .prepare('INSERT OR IGNORE INTO system_settings (id, data_json) VALUES (?, ?)')
      .run('default', JSON.stringify(defaultSettings));
  }

  private seedAll(): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const insertInst = this.db.prepare(
        'INSERT INTO institutions (id, type, code, data_json) VALUES (?, ?, ?, ?)'
      );
      for (const inst of INITIAL_INSTITUTIONS) {
        insertInst.run(inst.id, inst.type, inst.code, JSON.stringify(inst));
      }

      const insertSrv = this.db.prepare(
        'INSERT INTO services (id, category, data_json) VALUES (?, ?, ?)'
      );
      for (const srv of INITIAL_SERVICES) {
        insertSrv.run(srv.id, srv.category, JSON.stringify({ ...srv, is_active: true }));
      }

      this.seedAllCertificateTemplates();

      const insertNotice = this.db.prepare(
        'INSERT INTO notices (id, administrative_unit_id, data_json) VALUES (?, ?, ?)'
      );
      for (const n of INITIAL_NOTICES) {
        insertNotice.run(n.id, n.administrative_unit_id || null, JSON.stringify(n));
      }

      this.seedOperationalMetadata();
      this.seedRbacCatalogAndUsers();
      this.seedUnionPaymentGateways();

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private seedUnionPaymentGateways(): void {
    const nowIso = '2026-11-01T00:00:00.000Z';
    const institutions = this.getInstitutions().filter((i) => i.type === 'union_parishad');
    const encEpsPass = encryptGatewaySecret(OFFICIAL_EPS_SANDBOX_CREDENTIALS.password);
    const encEpsHash = encryptGatewaySecret(OFFICIAL_EPS_SANDBOX_CREDENTIALS.hash_key);
    const insertGw = this.db.prepare(`
      INSERT OR IGNORE INTO union_payment_gateways (
        administrative_unit_id,
        bkash_enabled, bkash_mode, bkash_merchant_number, bkash_account_label,
        bkash_username, bkash_password_enc, bkash_app_key, bkash_app_secret_enc,
        eps_enabled, eps_mode, eps_merchant_number, eps_account_label,
        eps_merchant_id, eps_store_id, eps_username, eps_password_enc, eps_hash_key_enc,
        updated_by, updated_at
      ) VALUES (?, 1, 'live', '', ?, '', '', '', '', 1, 'sandbox', '', ?, ?, ?, ?, ?, ?, 'system_seed', ?)
    `);

    institutions.forEach((inst) => {
      insertGw.run(
        inst.id,
        `${inst.name_bn} — চেয়ারম্যান bKash মার্চেন্ট`,
        `${inst.name_bn} — চেয়ারম্যান EPS গেটওয়ে`,
        OFFICIAL_EPS_SANDBOX_CREDENTIALS.merchant_id,
        OFFICIAL_EPS_SANDBOX_CREDENTIALS.store_id,
        OFFICIAL_EPS_SANDBOX_CREDENTIALS.username,
        encEpsPass,
        encEpsHash,
        nowIso
      );
    });
  }

  private seedRbacCatalogAndUsers(): void {
    const nowIso = '2026-11-01T00:00:00.000Z';

    const insertRole = this.db.prepare(`
      INSERT OR IGNORE INTO roles (
        id, slug, name_en, name_bn, category, institution_type,
        default_scope, is_system, is_active, is_optional, description_bn,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?)
    `);

    for (const r of SYSTEM_ROLES) {
      insertRole.run(
        r.id,
        r.slug,
        r.name_en,
        r.name_bn,
        r.category,
        r.institution_type,
        r.default_scope,
        r.is_optional ? 1 : 0,
        r.description_bn,
        nowIso,
        nowIso
      );
    }

    const insertPerm = this.db.prepare(`
      INSERT OR IGNORE INTO permissions (key, module, name_en, name_bn, is_sensitive)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const p of SYSTEM_PERMISSIONS) {
      insertPerm.run(p.key, p.module, p.name_en, p.name_bn, p.is_sensitive ? 1 : 0);
    }

    const insertRolePerm = this.db.prepare(`
      INSERT OR IGNORE INTO role_permissions_v2 (role_slug, permission_key, scope, granted)
      VALUES (?, ?, ?, 1)
    `);
    const allowedRoleSlugs = new Set<string>(SYSTEM_ROLES.map((r) => r.slug));
    for (const [roleSlug, grants] of Object.entries(DEFAULT_ROLE_PERMISSION_MAP)) {
      if (!allowedRoleSlugs.has(roleSlug)) continue;
      for (const [permKey, scope] of grants) {
        insertRolePerm.run(roleSlug, permKey, scope);
      }
    }

    const insertUser = this.db.prepare(`
      INSERT OR IGNORE INTO users (
        id, username, password_hash, name_bn, title_bn, mobile, email,
        primary_role, administrative_unit_id, is_active, mfa_enabled,
        failed_login_attempts, locked_until, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, NULL, ?)
    `);
    const insertUserRole = this.db.prepare(`
      INSERT OR IGNORE INTO user_roles (
        id, user_id, role_slug, administrative_unit_id, is_primary,
        assigned_by, expires_at, is_active, created_at
      ) VALUES (?, ?, ?, ?, 1, 'system_seed', NULL, 1, ?)
    `);
    const insertInstAssign = this.db.prepare(`
      INSERT OR IGNORE INTO user_institution_assignments (
        id, user_id, administrative_unit_id, is_active, assigned_by, created_at
      ) VALUES (?, ?, ?, 1, 'system_seed', ?)
    `);
    const insertDeptAssign = this.db.prepare(`
      INSERT OR IGNORE INTO user_department_assignments (
        id, user_id, administrative_unit_id, department_code, is_active, assigned_by, created_at
      ) VALUES (?, ?, ?, ?, 1, 'system_seed', ?)
    `);
    const insertWardAssign = this.db.prepare(`
      INSERT OR IGNORE INTO user_ward_assignments (
        id, user_id, administrative_unit_id, ward_no, is_active, assigned_by, created_at
      ) VALUES (?, ?, ?, ?, 1, 'system_seed', ?)
    `);
    const insertAuthority = this.db.prepare(`
      INSERT OR IGNORE INTO approval_authority_assignments (
        id, user_id, role_slug, administrative_unit_id, service_id,
        max_fee_limit, effective_from, expires_at, delegated_by,
        delegation_note_bn, allow_self_approval, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, NULL, ?, NULL, 'system_seed', ?, 1, 1, ?)
    `);
    this.db
      .prepare(
        `UPDATE approval_authority_assignments
         SET allow_self_approval = 1
         WHERE role_slug = 'chairman'`
      )
      .run();

    const addUser = (params: {
      id: string;
      username: string;
      name_bn: string;
      title_bn: string;
      mobile: string;
      email: string;
      role: UserRole;
      unitId?: string | null;
      mfa?: boolean;
    }) => {
      insertUser.run(
        params.id,
        params.username,
        DEFAULT_DEMO_PASSWORD_HASH,
        params.name_bn,
        params.title_bn,
        params.mobile,
        params.email,
        params.role,
        params.unitId || null,
        params.mfa === false ? 0 : 1,
        nowIso
      );
      insertUserRole.run(
        `ur_${params.id}_${params.role}`,
        params.id,
        params.role,
        params.unitId || null,
        nowIso
      );
      if (params.unitId) {
        insertInstAssign.run(`uia_${params.id}_${params.unitId}`, params.id, params.unitId, nowIso);
      }
    };

    // Global Super Admin
    addUser({
      id: 'off_super_admin',
      username: 'superadmin',
      name_bn: 'মোছাঃ নাজনীন জাহান',
      title_bn: 'সুপার অ্যাডমিন',
      mobile: '01700-000001',
      email: 'superadmin@pottoyonbd.gov.bd',
      role: 'super_admin',
      unitId: null,
    });

    // Citizens
    addUser({
      id: 'usr_citizen_portal',
      username: 'citizen',
      name_bn: 'মোঃ মনিরুল ইসলাম',
      title_bn: 'নাগরিক সেবা ব্যবহারকারী',
      mobile: '01712-345678',
      email: 'citizen1@pottoyonbd.gov.bd',
      role: 'citizen',
      unitId: null,
      mfa: false,
    });
    addUser({
      id: 'usr_citizen_2',
      username: 'citizen2',
      name_bn: 'মোছাঃ সালমা খাতুন',
      title_bn: 'নাগরিক সেবা ব্যবহারকারী',
      mobile: '01799-887766',
      email: 'citizen2@pottoyonbd.gov.bd',
      role: 'citizen',
      unitId: null,
      mfa: false,
    });

    const institutions = this.getInstitutions().filter((i) => i.type === 'union_parishad');
    for (const inst of institutions) {
      addUser({
        id: `off_${inst.code}_chairman`,
        username: `${inst.code}.chairman`,
        name_bn: inst.chairman_or_mayor_name_bn,
        title_bn: inst.chairman_or_mayor_title_bn,
        mobile: inst.contact_phone,
        email: `chairman.${inst.code}@pottoyonbd.gov.bd`,
        role: 'chairman',
        unitId: inst.id,
      });
      insertAuthority.run(
        `aa_${inst.code}_chairman_all`,
        `off_${inst.code}_chairman`,
        'chairman',
        inst.id,
        '*',
        nowIso,
        `ইউনিয়ন পরিষদ বিধি অনুযায়ী ${inst.name_bn} এর সকল সনদ অনুমোদন ক্ষমতা`,
        nowIso
      );

      addUser({
        id: `off_${inst.code}_secretary`,
        username: `${inst.code}.secretary`,
        name_bn: inst.secretary_or_ceo_name_bn,
        title_bn: inst.secretary_or_ceo_title_bn,
        mobile: '01718-770011',
        email: `secretary.${inst.code}@pottoyonbd.gov.bd`,
        role: 'secretary',
        unitId: inst.id,
      });

      addUser({
        id: `off_${inst.code}_op`,
        username: `${inst.code}.operator`,
        name_bn: `মোঃ শাকিল আহমেদ (${inst.name_bn})`,
        title_bn: 'ইউনিয়ন সেবা অপারেটর (UDC)',
        mobile: '01718-770020',
        email: `op.${inst.code}@pottoyonbd.gov.bd`,
        role: 'union_service_operator',
        unitId: inst.id,
      });
    }
  }

  private seedAllCertificateTemplates(): void {
    const insertTpl = this.db.prepare(`
      INSERT OR REPLACE INTO certificate_templates (
        id, administrative_unit_id, service_id, version, name_bn,
        header_text_bn, body_intro_bn, footer_disclaimer_bn,
        default_validity_days, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const nowIso = '2026-11-01T00:00:00.000Z';
    insertTpl.run(
      'tpl_up_general_v1',
      '*',
      '*',
      'v2.0-PROTTOYON-A4',
      'ইউনিয়ন পরিষদ আদর্শ প্রত্যয়ন সনদ টেমপ্লেট (A4)',
      'গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • ইউনিয়ন পরিষদ ডিজিটাল সনদ',
      'এই মর্মে প্রত্যয়ন করা যাইতেছে যে, আবেদনকারী অত্র এলাকার একজন স্থায়ী বাসিন্দা।',
      'কিউআর কোড স্ক্যান করে অনলাইনে সনদের সত্যতা যাচাই করুন।',
      null,
      1,
      nowIso
    );

    const dummyCtx = {
      applicantName: 'আবেদনকারী',
      fatherOrSpouseName: 'পিতা/স্বামী',
      motherName: 'মাতা',
      nidOrBirthCert: '১২৩৪৫৬৭৮৯০',
      village: 'গয়েশপুর',
      roadBlockSector: 'গয়েশপুর',
      postOffice: 'গয়েশপুর',
      postCode: '৬৬০০',
      wardNo: '১',
      shortUnionName: 'গয়েশপুর ইউনিয়ন',
      unionParishadName: 'গয়েশপুর ইউনিয়ন পরিষদ',
      upazilaName: 'পাবনা সদর',
      districtName: 'পাবনা',
      deceasedName: 'মরহুম',
      deceasedDeathDate: '',
      heirs: [],
      certificateNumber: '১৩২৭৫৫২৬২৫৫',
    };

    for (const srv of INITIAL_SERVICES) {
      const def = CERTIFICATE_SERVICE_TEMPLATES[srv.id];
      const titleBn = def?.title_bn || srv.name_bn;
      const bodyIntroBn = def ? def.buildAssertionBn(dummyCtx) : srv.description_bn;
      const footerDisclaimerBn = def?.buildDisclaimerBn
        ? def.buildDisclaimerBn(dummyCtx)
        : def
        ? def.buildClosingWishBn(dummyCtx)
        : 'আমি তাহার সার্বিক মঙ্গল কামনা করিতেছি।';

      const validityDays =
        srv.id === 'srv_trade_license' || srv.id === 'srv_premises_license' || srv.id === 'srv_signboard_license'
          ? 365
          : null;

      insertTpl.run(
        `tpl_${srv.id}_v1`,
        '*',
        srv.id,
        'v2.0-PROTTOYON-A4',
        `${titleBn} টেমপ্লেট (A4)`,
        'গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • ইউনিয়ন পরিষদ অফিসিয়াল সনদ',
        bodyIntroBn,
        footerDisclaimerBn,
        validityDays,
        1,
        nowIso
      );
    }
  }

  public async ensureSeedCertificateAsset(): Promise<void> {
    if (this.initializedSeedCertPdf) return;
    const allCerts = this.getCertificates();
    const updateCertStmt = this.db.prepare('UPDATE certificates SET qr_data_url = ?, pdf_path = ? WHERE id = ?');

    for (const cert of allCerts) {
      const unit = this.getInstitutionById(cert.administrative_unit_id);
      if (!unit) continue;
      const certNo = cert.certificate_number || cert.certificate_no || '10275626255';
      const verificationUrl =
        cert.verification_url || `https://pottoyonbd.gov.bd/verify?searchText=${encodeURIComponent(certNo)}`;
      try {
        const generated = await generateAndStoreCertificatePdf({
          certificateNumber: certNo,
          certificateTitleBn: cert.certificate_title_bn,
          serviceId: cert.service_id,
          issueDateBn: cert.issue_date_bn,
          issueDateEn: cert.issue_date_en,
          expiresAtIso: cert.expires_at,
          applicantNameBn: cert.applicant_name_bn,
          fatherNameBn: cert.father_name_bn,
          motherNameBn: cert.mother_name_bn,
          nidOrBirthReg: cert.nid_or_birth_reg,
          villageOrAreaBn: cert.village_or_area_bn,
          postOfficeBn: cert.post_office_bn,
          wardNo: cert.ward_no,
          permanentAddressBn: cert.permanent_address_bn,
          presentAddressBn: cert.present_address_bn,
          heirs: cert.heirs,
          unit,
          officerNameBn: cert.officer_name_bn,
          officerTitleBn: cert.officer_title_bn,
          verificationUrl,
          templateVersionId: cert.template_version_id || `tpl_${cert.service_id}_v1`,
          status: cert.status,
        });
        updateCertStmt.run(generated.qrDataUrl, generated.pdfPath, cert.id);
      } catch {
        // continue on individual PDF error
      }
    }
    this.initializedSeedCertPdf = true;
  }

  // --- Readers & Writers ---
  public getInstitutions(): AdministrativeUnit[] {
    const rows = this.db.prepare('SELECT data_json FROM institutions').all() as Array<{ data_json: string }>;
    return rows.map((r) => JSON.parse(r.data_json) as AdministrativeUnit);
  }

  public getInstitutionById(idOrCode: string): AdministrativeUnit | undefined {
    const row = this.db
      .prepare('SELECT data_json FROM institutions WHERE id = ? OR code = ?')
      .get(idOrCode, idOrCode) as { data_json: string } | undefined;
    return row ? (JSON.parse(row.data_json) as AdministrativeUnit) : undefined;
  }

  public updateInstitution(unit: AdministrativeUnit): void {
    this.db
      .prepare('UPDATE institutions SET data_json = ? WHERE id = ?')
      .run(JSON.stringify(unit), unit.id);
  }

  public getServices(): Service[] {
    const rows = this.db.prepare('SELECT data_json FROM services').all() as Array<{ data_json: string }>;
    return rows.map((r) => JSON.parse(r.data_json) as Service);
  }

  public getServiceById(id: string): Service | undefined {
    const row = this.db.prepare('SELECT data_json FROM services WHERE id = ?').get(id) as
      | { data_json: string }
      | undefined;
    return row ? (JSON.parse(row.data_json) as Service) : undefined;
  }

  public updateService(srv: Service): void {
    this.db
      .prepare('UPDATE services SET category = ?, data_json = ? WHERE id = ?')
      .run(srv.category, JSON.stringify(srv), srv.id);
  }

  public getApplications(unitId?: string): Application[] {
    const rows = unitId
      ? (this.db
          .prepare('SELECT data_json FROM applications WHERE administrative_unit_id = ? ORDER BY updated_at DESC')
          .all(unitId) as Array<{ data_json: string }>)
      : (this.db
          .prepare('SELECT data_json FROM applications ORDER BY updated_at DESC')
          .all() as Array<{ data_json: string }>);
    return rows.map((r) => {
      const app = JSON.parse(r.data_json) as Application;
      const attachments = this.getApplicationAttachments(app.id);
      if (attachments.length > 0) {
        app.attachments = attachments;
      }
      return app;
    });
  }

  public getApplicationByIdOrTracking(idOrTracking: string): Application | undefined {
    const clean = idOrTracking.trim();
    const row = this.db
      .prepare('SELECT data_json FROM applications WHERE id = ? OR UPPER(tracking_no) = UPPER(?)')
      .get(clean, clean) as { data_json: string } | undefined;
    if (!row) return undefined;
    const app = JSON.parse(row.data_json) as Application;
    const attachments = this.getApplicationAttachments(app.id);
    if (attachments.length > 0) {
      app.attachments = attachments;
    }
    return app;
  }

  public getApplicationByGatewayRef(paymentRef: string): Application | undefined {
    const clean = paymentRef.trim();
    if (!clean) return undefined;
    const rows = this.db
      .prepare("SELECT data_json FROM applications WHERE data_json LIKE ? ORDER BY updated_at DESC LIMIT 20")
      .all(`%${clean}%`) as Array<{ data_json: string }>;
    for (const r of rows) {
      try {
        const app = JSON.parse(r.data_json) as Application;
        if (app.gateway_payment_ref === clean) {
          const attachments = this.getApplicationAttachments(app.id);
          if (attachments.length > 0) app.attachments = attachments;
          return app;
        }
      } catch {
        // ignore
      }
    }
    return undefined;
  }

  public upsertApplication(app: Application): void {
    const { attachments: _att, ...serializable } = app;
    this.db
      .prepare(`
        INSERT INTO applications (
          id, tracking_no, administrative_unit_id, service_id,
          status, payment_status, updated_at, data_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          payment_status = excluded.payment_status,
          updated_at = excluded.updated_at,
          data_json = excluded.data_json
      `)
      .run(
        app.id,
        app.tracking_no,
        app.administrative_unit_id,
        app.service_id,
        app.status,
        app.payment_status,
        app.updated_at,
        JSON.stringify(serializable)
      );
  }

  public getApplicationAttachments(applicationId: string): ApplicationAttachment[] {
    const rows = this.db
      .prepare('SELECT id, application_id, doc_type, original_name, mime_type, size_bytes, uploaded_at FROM application_attachments WHERE application_id = ? ORDER BY uploaded_at DESC')
      .all(applicationId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      application_id: String(r.application_id),
      doc_type: String(r.doc_type) as ApplicationAttachment['doc_type'],
      original_name: String(r.original_name),
      mime_type: String(r.mime_type),
      size_bytes: Number(r.size_bytes),
      uploaded_at: String(r.uploaded_at),
    }));
  }

  public getAttachmentWithPath(attachmentId: string): (ApplicationAttachment & { storage_path: string }) | undefined {
    const row = this.db
      .prepare('SELECT * FROM application_attachments WHERE id = ?')
      .get(attachmentId) as Record<string, unknown> | undefined;
    if (!row) return undefined;
    return {
      id: String(row.id),
      application_id: String(row.application_id),
      doc_type: String(row.doc_type) as ApplicationAttachment['doc_type'],
      original_name: String(row.original_name),
      mime_type: String(row.mime_type),
      size_bytes: Number(row.size_bytes),
      storage_path: String(row.storage_path),
      uploaded_at: String(row.uploaded_at),
    };
  }

  public insertAttachment(att: ApplicationAttachment & { storage_path: string }): void {
    this.db
      .prepare(
        `INSERT INTO application_attachments (
          id, application_id, doc_type, original_name, mime_type, size_bytes, storage_path, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        att.id,
        att.application_id,
        att.doc_type,
        att.original_name,
        att.mime_type,
        att.size_bytes,
        att.storage_path,
        att.uploaded_at
      );
  }

  public getActiveTemplate(unitId: string, serviceId: string): CertificateTemplate {
    const row =
      (this.db
        .prepare(
          `SELECT * FROM certificate_templates
           WHERE is_active = 1 AND administrative_unit_id = ? AND service_id = ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(unitId, serviceId) as Record<string, unknown> | undefined) ||
      (this.db
        .prepare(
          `SELECT * FROM certificate_templates
           WHERE is_active = 1 AND administrative_unit_id = '*' AND service_id = ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get(serviceId) as Record<string, unknown> | undefined) ||
      (this.db
        .prepare(
          `SELECT * FROM certificate_templates
           WHERE is_active = 1 AND administrative_unit_id = '*' AND service_id = '*'
           ORDER BY created_at DESC LIMIT 1`
        )
        .get() as Record<string, unknown>);

    return {
      id: String(row.id),
      administrative_unit_id: String(row.administrative_unit_id),
      service_id: String(row.service_id),
      version: String(row.version),
      name_bn: String(row.name_bn),
      header_text_bn: String(row.header_text_bn),
      body_intro_bn: String(row.body_intro_bn),
      footer_disclaimer_bn: String(row.footer_disclaimer_bn),
      default_validity_days:
        row.default_validity_days === null || row.default_validity_days === undefined
          ? null
          : Number(row.default_validity_days),
      is_active: Boolean(row.is_active),
      created_at: String(row.created_at),
    };
  }

  public getCertificateTemplates(): CertificateTemplate[] {
    const rows = this.db
      .prepare('SELECT * FROM certificate_templates ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      administrative_unit_id: String(row.administrative_unit_id),
      service_id: String(row.service_id),
      version: String(row.version),
      name_bn: String(row.name_bn),
      header_text_bn: String(row.header_text_bn),
      body_intro_bn: String(row.body_intro_bn),
      footer_disclaimer_bn: String(row.footer_disclaimer_bn),
      default_validity_days:
        row.default_validity_days === null || row.default_validity_days === undefined
          ? null
          : Number(row.default_validity_days),
      is_active: Boolean(row.is_active),
      created_at: String(row.created_at),
    }));
  }

  private mapCertificateRow(row: Record<string, unknown>): Certificate {
    const expiresAt = row.expires_at ? String(row.expires_at) : null;
    const revokedAt = row.revoked_at ? String(row.revoked_at) : null;
    let computedStatus: 'valid' | 'revoked' | 'expired' =
      row.status === 'revoked' || revokedAt ? 'revoked' : 'valid';
    if (computedStatus === 'valid' && expiresAt && new Date(expiresAt).getTime() <= Date.now()) {
      computedStatus = 'expired';
    }

    const certNumber = String(row.certificate_number);
    const appRow = this.db
      .prepare('SELECT tracking_no, data_json FROM applications WHERE id = ?')
      .get(String(row.application_id)) as { tracking_no: string; data_json: string } | undefined;
    const parsedApp = appRow ? (JSON.parse(appRow.data_json) as Application) : undefined;
    const inst = this.getInstitutionById(String(row.administrative_unit_id));
    const srv = this.getServiceById(String(row.service_id));

    return {
      id: String(row.id),
      certificate_no: certNumber,
      certificate_number: certNumber,
      verification_token_hash: String(row.verification_token_hash),
      application_id: String(row.application_id),
      application_tracking_no: appRow?.tracking_no,
      application_created_at: parsedApp?.created_at,
      assigned_officer: parsedApp?.assigned_officer || String(row.officer_name_bn),
      administrative_unit_id: String(row.administrative_unit_id),
      issuing_unit_bn: inst?.name_bn,
      issuing_unit_code: inst?.code,
      service_id: String(row.service_id),
      service_name_bn: srv?.name_bn || String(row.certificate_title_bn),
      template_version_id: String(row.template_version_id),
      issued_by: String(row.issued_by),
      approved_at: String(row.approved_at),
      issued_at: String(row.issued_at),
      expires_at: expiresAt,
      revoked_at: revokedAt,
      revocation_reason: row.revocation_reason ? String(row.revocation_reason) : null,
      reissued_from_cert_id: row.reissued_from_cert_id ? String(row.reissued_from_cert_id) : null,
      pdf_path: String(row.pdf_path),
      pdf_available: Boolean(row.pdf_path && fs.existsSync(String(row.pdf_path))),
      certificate_title_bn: String(row.certificate_title_bn),
      issue_date_bn: String(row.issue_date_bn),
      issue_date_en: String(row.issue_date_en),
      applicant_name_bn: String(row.applicant_name_bn),
      father_name_bn: String(row.father_name_bn),
      mother_name_bn: String(row.mother_name_bn),
      spouse_name_bn: parsedApp?.spouse_name_bn,
      nid_or_birth_reg: parsedApp?.nid_or_birth_reg,
      ward_no: parsedApp?.ward_no,
      village_or_area_bn: parsedApp?.village_or_area_bn,
      post_office_bn: parsedApp?.post_office_bn,
      upazila_bn: parsedApp?.upazila_bn || inst?.upazila_bn,
      district_bn: parsedApp?.district_bn || inst?.district_bn,
      permanent_address_bn: String(row.permanent_address_bn),
      present_address_bn: String(row.present_address_bn),
      heirs: row.heirs_json ? (JSON.parse(String(row.heirs_json)) as Certificate['heirs']) : undefined,
      qr_data_url: row.qr_data_url ? String(row.qr_data_url) : undefined,
      verification_url: `https://pottoyonbd.gov.bd/verify/${certNumber === '10275626255' ? '10275626255' : '[protected-token]'}`,
      officer_name_bn: String(row.officer_name_bn),
      officer_title_bn: String(row.officer_title_bn),
      status: computedStatus,
    };
  }

  public getCertificates(unitId?: string): Certificate[] {
    const rows = unitId
      ? (this.db
          .prepare('SELECT * FROM certificates WHERE administrative_unit_id = ? ORDER BY issued_at DESC')
          .all(unitId) as Array<Record<string, unknown>>)
      : (this.db
          .prepare('SELECT * FROM certificates ORDER BY issued_at DESC')
          .all() as Array<Record<string, unknown>>);
    return rows.map((r) => this.mapCertificateRow(r));
  }

  public getCertificateById(id: string): Certificate | undefined {
    const row = this.db
      .prepare('SELECT * FROM certificates WHERE id = ? OR certificate_number = ?')
      .get(id, id) as Record<string, unknown> | undefined;
    return row ? this.mapCertificateRow(row) : undefined;
  }

  public getCertificateByApplicationId(applicationId: string): Certificate | undefined {
    const row = this.db
      .prepare('SELECT * FROM certificates WHERE application_id = ? ORDER BY issued_at DESC LIMIT 1')
      .get(applicationId) as Record<string, unknown> | undefined;
    return row ? this.mapCertificateRow(row) : undefined;
  }

  public getCertificateByTokenHash(tokenHash: string): Certificate | undefined {
    const row = this.db
      .prepare('SELECT * FROM certificates WHERE verification_token_hash = ?')
      .get(tokenHash) as Record<string, unknown> | undefined;
    return row ? this.mapCertificateRow(row) : undefined;
  }

  public getCertificateEvents(certificateId?: string, unitId?: string, applicationId?: string): CertificateEvent[] {
    let rows: Array<Record<string, unknown>>;
    if (certificateId) {
      rows = this.db
        .prepare('SELECT * FROM certificate_events WHERE certificate_id = ? ORDER BY created_at DESC')
        .all(certificateId) as Array<Record<string, unknown>>;
    } else if (applicationId) {
      rows = this.db
        .prepare('SELECT * FROM certificate_events WHERE application_id = ? ORDER BY created_at DESC')
        .all(applicationId) as Array<Record<string, unknown>>;
    } else if (unitId) {
      rows = this.db
        .prepare('SELECT * FROM certificate_events WHERE administrative_unit_id = ? ORDER BY created_at DESC LIMIT 100')
        .all(unitId) as Array<Record<string, unknown>>;
    } else {
      rows = this.db
        .prepare('SELECT * FROM certificate_events ORDER BY created_at DESC LIMIT 100')
        .all() as Array<Record<string, unknown>>;
    }
    return rows.map((r) => ({
      id: String(r.id),
      certificate_id: String(r.certificate_id),
      application_id: String(r.application_id),
      administrative_unit_id: String(r.administrative_unit_id),
      event_type: String(r.event_type) as CertificateEvent['event_type'],
      actor_id: String(r.actor_id),
      actor_role: String(r.actor_role) as CertificateEvent['actor_role'],
      actor_name_bn: String(r.actor_name_bn),
      metadata: r.metadata_json ? (JSON.parse(String(r.metadata_json)) as Record<string, unknown>) : undefined,
      created_at: String(r.created_at),
    }));
  }

  public getVerificationLogs(unitId?: string, certificateId?: string): CertificateVerificationLog[] {
    let rows: Array<Record<string, unknown>>;
    if (certificateId) {
      rows = this.db
        .prepare('SELECT * FROM certificate_verification_logs WHERE certificate_id = ? ORDER BY verified_at DESC LIMIT 100')
        .all(certificateId) as Array<Record<string, unknown>>;
    } else if (unitId) {
      rows = this.db
        .prepare(
          `SELECT l.* FROM certificate_verification_logs l
           LEFT JOIN certificates c ON l.certificate_id = c.id
           WHERE c.administrative_unit_id = ?
           ORDER BY l.verified_at DESC LIMIT 100`
        )
        .all(unitId) as Array<Record<string, unknown>>;
    } else {
      rows = this.db
        .prepare('SELECT * FROM certificate_verification_logs ORDER BY verified_at DESC LIMIT 100')
        .all() as Array<Record<string, unknown>>;
    }

    return rows.map((r) => ({
      id: String(r.id),
      certificate_id: r.certificate_id ? String(r.certificate_id) : null,
      token_hash_prefix: String(r.token_hash_prefix),
      result_status: String(r.result_status) as CertificateVerificationLog['result_status'],
      ip_address: String(r.ip_address),
      user_agent: String(r.user_agent),
      verified_at: String(r.verified_at),
    }));
  }

  public getApplicationApprovals(applicationId?: string): ApplicationApproval[] {
    const rows = applicationId
      ? (this.db
          .prepare('SELECT * FROM application_approvals WHERE application_id = ? ORDER BY approved_at DESC')
          .all(applicationId) as Array<Record<string, unknown>>)
      : (this.db
          .prepare('SELECT * FROM application_approvals ORDER BY approved_at DESC LIMIT 100')
          .all() as Array<Record<string, unknown>>);
    return rows.map((r) => ({
      id: String(r.id),
      application_id: String(r.application_id),
      administrative_unit_id: String(r.administrative_unit_id),
      officer_id: String(r.officer_id),
      officer_role: String(r.officer_role) as ApplicationApproval['officer_role'],
      officer_name_bn: String(r.officer_name_bn),
      officer_title_bn: String(r.officer_title_bn),
      decision: String(r.decision) as ApplicationApproval['decision'],
      notes: String(r.notes),
      approved_at: String(r.approved_at),
    }));
  }

  public recordApprovalAction(params: {
    applicationId: string;
    unitId: string;
    officerId: string;
    officerRole: ApplicationApproval['officer_role'];
    officerNameBn: string;
    officerTitleBn: string;
    decision: ApplicationApproval['decision'];
    notes: string;
    timestamp?: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO application_approvals (
          id, application_id, administrative_unit_id, officer_id,
          officer_role, officer_name_bn, officer_title_bn, decision, notes, approved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `apr_${crypto.randomUUID()}`,
        params.applicationId,
        params.unitId,
        params.officerId,
        params.officerRole,
        params.officerNameBn,
        params.officerTitleBn,
        params.decision,
        params.notes,
        params.timestamp || new Date().toISOString()
      );
  }

  public getNotifications(params?: {
    unitId?: string;
    applicationId?: string;
    mobile?: string;
  }): CitizenNotification[] {
    let rows: Array<Record<string, unknown>>;
    if (params?.applicationId) {
      rows = this.db
        .prepare('SELECT * FROM notifications WHERE application_id = ? ORDER BY created_at DESC')
        .all(params.applicationId) as Array<Record<string, unknown>>;
    } else if (params?.mobile) {
      rows = this.db
        .prepare('SELECT * FROM notifications WHERE recipient_mobile = ? ORDER BY created_at DESC')
        .all(params.mobile) as Array<Record<string, unknown>>;
    } else if (params?.unitId) {
      rows = this.db
        .prepare('SELECT * FROM notifications WHERE administrative_unit_id = ? ORDER BY created_at DESC LIMIT 100')
        .all(params.unitId) as Array<Record<string, unknown>>;
    } else {
      rows = this.db
        .prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100')
        .all() as Array<Record<string, unknown>>;
    }
    return rows.map((r) => ({
      id: String(r.id),
      recipient_mobile: String(r.recipient_mobile),
      application_id: String(r.application_id),
      certificate_id: r.certificate_id ? String(r.certificate_id) : undefined,
      administrative_unit_id: String(r.administrative_unit_id),
      title_bn: String(r.title_bn),
      message_bn: String(r.message_bn),
      channel: String(r.channel) as 'sms' | 'portal',
      status: String(r.status) as 'sent' | 'queued' | 'failed',
      is_read: Boolean(r.is_read),
      created_at: String(r.created_at),
    }));
  }

  public insertNotification(params: {
    mobile: string;
    applicationId: string;
    certificateId?: string;
    unitId: string;
    titleBn: string;
    messageBn: string;
    channel?: 'sms' | 'portal';
  }): void {
    this.db
      .prepare(
        `INSERT INTO notifications (
          id, recipient_mobile, application_id, certificate_id,
          administrative_unit_id, title_bn, message_bn, channel, status, is_read, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `notif_${crypto.randomUUID()}`,
        params.mobile,
        params.applicationId,
        params.certificateId || null,
        params.unitId,
        params.titleBn,
        params.messageBn,
        params.channel || 'sms',
        'sent',
        0,
        new Date().toISOString()
      );
  }

  public getHoldingTaxes(unitId?: string): HoldingTaxRecord[] {
    const rows = unitId
      ? (this.db
          .prepare('SELECT data_json FROM holding_taxes WHERE administrative_unit_id = ?')
          .all(unitId) as Array<{ data_json: string }>)
      : (this.db.prepare('SELECT data_json FROM holding_taxes').all() as Array<{ data_json: string }>);
    return rows.map((r) => JSON.parse(r.data_json) as HoldingTaxRecord);
  }

  public getHoldingTaxById(id: string): HoldingTaxRecord | undefined {
    const row = this.db.prepare('SELECT data_json FROM holding_taxes WHERE id = ?').get(id) as
      | { data_json: string }
      | undefined;
    return row ? (JSON.parse(row.data_json) as HoldingTaxRecord) : undefined;
  }

  public upsertHoldingTax(ht: HoldingTaxRecord): void {
    this.db
      .prepare(
        `INSERT INTO holding_taxes (id, administrative_unit_id, data_json)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET administrative_unit_id = excluded.administrative_unit_id, data_json = excluded.data_json`
      )
      .run(ht.id, ht.administrative_unit_id, JSON.stringify(ht));
  }

  public getTradeLicenses(unitId?: string): TradeLicenseRecord[] {
    const rows = unitId
      ? (this.db
          .prepare('SELECT data_json FROM trade_licenses WHERE administrative_unit_id = ?')
          .all(unitId) as Array<{ data_json: string }>)
      : (this.db.prepare('SELECT data_json FROM trade_licenses').all() as Array<{ data_json: string }>);
    return rows.map((r) => JSON.parse(r.data_json) as TradeLicenseRecord);
  }

  public getTradeLicenseById(id: string): TradeLicenseRecord | undefined {
    const row = this.db.prepare('SELECT data_json FROM trade_licenses WHERE id = ?').get(id) as
      | { data_json: string }
      | undefined;
    return row ? (JSON.parse(row.data_json) as TradeLicenseRecord) : undefined;
  }

  public upsertTradeLicense(tl: TradeLicenseRecord): void {
    this.db
      .prepare(
        `INSERT INTO trade_licenses (id, administrative_unit_id, data_json)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET administrative_unit_id = excluded.administrative_unit_id, data_json = excluded.data_json`
      )
      .run(tl.id, tl.administrative_unit_id, JSON.stringify(tl));
  }

  public getNotices(unitId?: string): Notice[] {
    const rows = unitId
      ? (this.db
          .prepare('SELECT data_json FROM notices WHERE administrative_unit_id IS NULL OR administrative_unit_id = ?')
          .all(unitId) as Array<{ data_json: string }>)
      : (this.db.prepare('SELECT data_json FROM notices').all() as Array<{ data_json: string }>);
    return rows.map((r) => JSON.parse(r.data_json) as Notice);
  }

  public upsertNotice(notice: Notice): void {
    this.db
      .prepare(
        `INSERT INTO notices (id, administrative_unit_id, data_json)
         VALUES (?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET administrative_unit_id = excluded.administrative_unit_id, data_json = excluded.data_json`
      )
      .run(notice.id, notice.administrative_unit_id || null, JSON.stringify(notice));
  }

  public deleteNotice(id: string): boolean {
    const info = this.db.prepare('DELETE FROM notices WHERE id = ?').run(id);
    return info.changes > 0;
  }

  public getStaffMembers(unitId?: string): StaffMember[] {
    const rows = unitId
      ? (this.db
          .prepare('SELECT data_json FROM staff_members WHERE administrative_unit_id = ?')
          .all(unitId) as Array<{ data_json: string }>)
      : (this.db.prepare('SELECT data_json FROM staff_members').all() as Array<{ data_json: string }>);
    return rows.map((r) => JSON.parse(r.data_json) as StaffMember);
  }

  public getStaffById(id: string): StaffMember | undefined {
    const row = this.db.prepare('SELECT data_json FROM staff_members WHERE id = ?').get(id) as
      | { data_json: string }
      | undefined;
    return row ? (JSON.parse(row.data_json) as StaffMember) : undefined;
  }

  public upsertStaffMember(staff: StaffMember): void {
    this.db
      .prepare(
        `INSERT INTO staff_members (id, administrative_unit_id, role, data_json)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           administrative_unit_id = excluded.administrative_unit_id,
           role = excluded.role,
           data_json = excluded.data_json`
      )
      .run(staff.id, staff.administrative_unit_id, staff.role, JSON.stringify(staff));
  }

  public deleteStaffMember(id: string): boolean {
    const info = this.db.prepare('DELETE FROM staff_members WHERE id = ?').run(id);
    return info.changes > 0;
  }

  public getWardsAndDepartments(unitId?: string, kind?: 'ward' | 'department'): WardOrDepartment[] {
    let rows: Array<{ data_json: string }>;
    if (unitId && kind) {
      rows = this.db
        .prepare('SELECT data_json FROM wards_departments WHERE administrative_unit_id = ? AND kind = ?')
        .all(unitId, kind) as Array<{ data_json: string }>;
    } else if (unitId) {
      rows = this.db
        .prepare('SELECT data_json FROM wards_departments WHERE administrative_unit_id = ?')
        .all(unitId) as Array<{ data_json: string }>;
    } else {
      rows = this.db
        .prepare('SELECT data_json FROM wards_departments')
        .all() as Array<{ data_json: string }>;
    }
    return rows.map((r) => JSON.parse(r.data_json) as WardOrDepartment);
  }

  public upsertWardOrDepartment(item: WardOrDepartment): void {
    this.db
      .prepare(
        `INSERT INTO wards_departments (id, administrative_unit_id, kind, data_json)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           administrative_unit_id = excluded.administrative_unit_id,
           kind = excluded.kind,
           data_json = excluded.data_json`
      )
      .run(item.id, item.administrative_unit_id, item.kind, JSON.stringify(item));
  }

  public getContactInquiries(): ContactInquiry[] {
    const rows = this.db
      .prepare('SELECT data_json FROM contact_inquiries ORDER BY created_at DESC LIMIT 100')
      .all() as Array<{ data_json: string }>;
    return rows.map((r) => JSON.parse(r.data_json) as ContactInquiry);
  }

  public insertContactInquiry(inquiry: ContactInquiry): void {
    this.db
      .prepare('INSERT INTO contact_inquiries (id, created_at, data_json) VALUES (?, ?, ?)')
      .run(inquiry.id, inquiry.created_at, JSON.stringify(inquiry));
  }

  public getRolePermissions(): RolePermissionEntry[] {
    const rows = this.db.prepare('SELECT data_json FROM role_permissions').all() as Array<{ data_json: string }>;
    return rows.map((r) => JSON.parse(r.data_json) as RolePermissionEntry);
  }

  public updateRolePermission(entry: RolePermissionEntry): void {
    this.db
      .prepare(
        `INSERT INTO role_permissions (role, data_json) VALUES (?, ?)
         ON CONFLICT(role) DO UPDATE SET data_json = excluded.data_json`
      )
      .run(entry.role, JSON.stringify(entry));
  }

  public getSystemSettings(): SystemSettings {
    const row = this.db.prepare("SELECT data_json FROM system_settings WHERE id = 'default'").get() as
      | { data_json: string }
      | undefined;
    if (row) return JSON.parse(row.data_json) as SystemSettings;
    return {
      platform_name_bn: 'PottoyonBD — পাবনা সদর ডিজিটাল স্থানীয় সরকার সেবা',
      support_phone: '01700-000000',
      support_email: 'info@pottoyonbd.gov.bd',
      verification_base_url: 'https://pottoyonbd.gov.bd/verify',
      allow_online_applications: true,
      require_2fa_for_officers: false,
      auto_sms_notifications: true,
      updated_at: new Date().toISOString(),
    };
  }

  public updateSystemSettings(settings: SystemSettings): void {
    this.db
      .prepare(
        `INSERT INTO system_settings (id, data_json) VALUES ('default', ?)
         ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json`
      )
      .run(JSON.stringify(settings));
  }

  public getUnionPaymentGateway(unitId: string): UnionPaymentGatewayRecord | undefined {
    const row = this.db
      .prepare('SELECT * FROM union_payment_gateways WHERE administrative_unit_id = ?')
      .get(unitId) as Record<string, unknown> | undefined;
    if (!row) return undefined;
    return {
      administrative_unit_id: String(row.administrative_unit_id),
      bkash_enabled: Number(row.bkash_enabled) === 1,
      bkash_mode: String(row.bkash_mode) === 'live' ? 'live' : 'sandbox',
      bkash_merchant_number: String(row.bkash_merchant_number || ''),
      bkash_account_label: String(row.bkash_account_label || ''),
      bkash_username: String(row.bkash_username || ''),
      bkash_password_enc: String(row.bkash_password_enc || ''),
      bkash_app_key: String(row.bkash_app_key || ''),
      bkash_app_secret_enc: String(row.bkash_app_secret_enc || ''),
      eps_enabled: Number(row.eps_enabled) === 1,
      eps_mode: String(row.eps_mode) === 'live' ? 'live' : 'sandbox',
      eps_merchant_number: String(row.eps_merchant_number || ''),
      eps_account_label: String(row.eps_account_label || ''),
      eps_merchant_id: String(row.eps_merchant_id || ''),
      eps_store_id: String(row.eps_store_id || ''),
      eps_username: String(row.eps_username || ''),
      eps_password_enc: String(row.eps_password_enc || ''),
      eps_hash_key_enc: String(row.eps_hash_key_enc || ''),
      updated_by: String(row.updated_by || ''),
      updated_at: String(row.updated_at || ''),
    };
  }

  public upsertUnionPaymentGateway(rec: UnionPaymentGatewayRecord): void {
    this.db
      .prepare(`
        INSERT INTO union_payment_gateways (
          administrative_unit_id,
          bkash_enabled, bkash_mode, bkash_merchant_number, bkash_account_label,
          bkash_username, bkash_password_enc, bkash_app_key, bkash_app_secret_enc,
          eps_enabled, eps_mode, eps_merchant_number, eps_account_label,
          eps_merchant_id, eps_store_id, eps_username, eps_password_enc, eps_hash_key_enc,
          updated_by, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(administrative_unit_id) DO UPDATE SET
          bkash_enabled = excluded.bkash_enabled,
          bkash_mode = excluded.bkash_mode,
          bkash_merchant_number = excluded.bkash_merchant_number,
          bkash_account_label = excluded.bkash_account_label,
          bkash_username = excluded.bkash_username,
          bkash_password_enc = excluded.bkash_password_enc,
          bkash_app_key = excluded.bkash_app_key,
          bkash_app_secret_enc = excluded.bkash_app_secret_enc,
          eps_enabled = excluded.eps_enabled,
          eps_mode = excluded.eps_mode,
          eps_merchant_number = excluded.eps_merchant_number,
          eps_account_label = excluded.eps_account_label,
          eps_merchant_id = excluded.eps_merchant_id,
          eps_store_id = excluded.eps_store_id,
          eps_username = excluded.eps_username,
          eps_password_enc = excluded.eps_password_enc,
          eps_hash_key_enc = excluded.eps_hash_key_enc,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at
      `)
      .run(
        rec.administrative_unit_id,
        rec.bkash_enabled ? 1 : 0,
        rec.bkash_mode,
        rec.bkash_merchant_number,
        rec.bkash_account_label,
        rec.bkash_username,
        rec.bkash_password_enc,
        rec.bkash_app_key,
        rec.bkash_app_secret_enc,
        rec.eps_enabled ? 1 : 0,
        rec.eps_mode,
        rec.eps_merchant_number,
        rec.eps_account_label,
        rec.eps_merchant_id,
        rec.eps_store_id,
        rec.eps_username,
        rec.eps_password_enc,
        rec.eps_hash_key_enc,
        rec.updated_by,
        rec.updated_at
      );
  }
}

let singletonDb: PottoyonDatabase | null = null;

export function getDb(): PottoyonDatabase {
  if (!singletonDb) {
    singletonDb = new PottoyonDatabase();
  }
  return singletonDb;
}

export function resetDbInstanceForTests(): void {
  if (singletonDb) {
    try {
      singletonDb.db.close();
    } catch {
      // ignore close errors
    }
    singletonDb = null;
  }
}
