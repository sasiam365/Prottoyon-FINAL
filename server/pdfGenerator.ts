import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import type { AdministrativeUnit, WarishMember } from '../src/types/index.ts';
import {
  toBnDigits,
  formatProttoyonIssueDateBn,
  formatMemberDobBn,
  formatAgeYearsBn,
  getCleanUnionParishadNameBn,
  getShortUnionNameWithSuffixBn,
  resolveCertificateTemplateDef,
  type CertificateTemplateContext,
} from '../src/utils/certificateTemplates.ts';

const FONT_BN_REG = fs.existsSync('/usr/share/fonts/truetype/noto/NotoSerifBengali-Regular.ttf')
  ? '/usr/share/fonts/truetype/noto/NotoSerifBengali-Regular.ttf'
  : '/usr/share/fonts/truetype/noto/NotoSansBengali-Regular.ttf';
const FONT_BN_BOLD = fs.existsSync('/usr/share/fonts/truetype/noto/NotoSerifBengali-Bold.ttf')
  ? '/usr/share/fonts/truetype/noto/NotoSerifBengali-Bold.ttf'
  : '/usr/share/fonts/truetype/noto/NotoSansBengali-Bold.ttf';
const FONT_LATIN_REG = '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf';
const FONT_LATIN_BOLD = '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf';

function extractAddressPart(address: string, label: string, fallback: string): string {
  const regex = new RegExp(`${label}\\s*:\\s*([^,।]+)`, 'i');
  const match = (address || '').match(regex);
  if (match?.[1]) return match[1].trim();
  return fallback;
}

export function getCertificateStorageRoot(): string {
  return process.env.POTTOYON_STORAGE_DIR
    ? path.resolve(process.env.POTTOYON_STORAGE_DIR)
    : path.resolve(process.cwd(), 'storage', 'certificates');
}

export interface CertificatePdfPayload {
  certificateNumber: string;
  certificateTitleBn: string;
  serviceId?: string;
  issueDateBn: string;
  issueDateEn: string;
  expiresAtIso?: string | null;
  applicantNameBn: string;
  fatherNameBn: string;
  motherNameBn: string;
  nidOrBirthReg?: string;
  villageOrAreaBn?: string;
  postOfficeBn?: string;
  wardNo?: number;
  permanentAddressBn: string;
  presentAddressBn: string;
  heirs?: WarishMember[];
  unit: AdministrativeUnit;
  officerNameBn: string;
  officerTitleBn: string;
  verificationUrl: string;
  templateVersionId: string;
  status?: 'valid' | 'revoked' | 'expired';
}

export async function generateQrDataUrl(verificationUrl: string): Promise<string> {
  return QRCode.toDataURL(verificationUrl, {
    errorCorrectionLevel: 'H',
    margin: 1,
    width: 240,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

const SEAL_PNG_PATH = path.resolve(
  process.cwd(),
  'public',
  'assets',
  'aistudio',
  'Government_Seal_of_Bangladesh.png'
);
const SEAL_WATERMARK_PNG_PATH = path.resolve(
  process.cwd(),
  'public',
  'assets',
  'aistudio',
  'Government_Seal_of_Bangladesh_watermark.png'
);

function drawGovernmentSeal(
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number,
  radius: number,
  _bnBold: string,
  opacity = 1
) {
  const imgPath = opacity < 0.5 ? SEAL_WATERMARK_PNG_PATH : SEAL_PNG_PATH;
  if (fs.existsSync(imgPath)) {
    doc.save();
    doc.circle(cx, cy, radius).clip();
    doc.image(imgPath, cx - radius, cy - radius, {
      width: radius * 2,
      height: radius * 2,
    });
    doc.restore();
    return;
  }

  // Fallback vector seal if PNG asset is unavailable
  doc.save();
  doc.fillOpacity(opacity).strokeOpacity(opacity);
  doc.circle(cx, cy, radius).fillAndStroke('#ffffff', '#115e34');
  doc.circle(cx, cy, radius * 0.58).fillAndStroke('#dc2626', '#115e34');
  doc.restore();
}

export async function generateAndStoreCertificatePdf(
  payload: CertificatePdfPayload
): Promise<{ pdfPath: string; qrDataUrl: string; byteLength: number }> {
  const storageRoot = getCertificateStorageRoot();
  const unitDir = path.join(storageRoot, payload.unit.id);
  fs.mkdirSync(unitDir, { recursive: true });

  const safeCertNo = payload.certificateNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
  const pdfPath = path.join(unitDir, `${safeCertNo}.pdf`);

  const qrDataUrl = await generateQrDataUrl(payload.verificationUrl);
  const qrBase64 = qrDataUrl.replace(/^data:image\/png;base64,/, '');
  const qrBuffer = Buffer.from(qrBase64, 'base64');

  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    info: {
      Title: `${payload.certificateTitleBn} - ${payload.certificateNumber}`,
      Author: `${payload.unit.name_bn} (${payload.unit.name_en})`,
      Subject: `Official Local Government Certificate - ${payload.certificateNumber}`,
      Keywords: 'Pottoyon, Pabna, Union Parishad, Official Certificate',
      Creator: 'Pottoyon Digital Certificate Authority',
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));

  const pdfDone = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  if (fs.existsSync(FONT_BN_REG)) doc.registerFont('BnReg', FONT_BN_REG);
  if (fs.existsSync(FONT_BN_BOLD)) doc.registerFont('BnBold', FONT_BN_BOLD);
  if (fs.existsSync(FONT_LATIN_REG)) doc.registerFont('LatinReg', FONT_LATIN_REG);
  if (fs.existsSync(FONT_LATIN_BOLD)) doc.registerFont('LatinBold', FONT_LATIN_BOLD);

  const bnReg = fs.existsSync(FONT_BN_REG) ? 'BnReg' : 'Helvetica';
  const bnBold = fs.existsSync(FONT_BN_BOLD) ? 'BnBold' : 'Helvetica-Bold';
  const latinReg = fs.existsSync(FONT_LATIN_REG) ? 'LatinReg' : 'Helvetica';

  const pageWidth = 595.28;
  const pageHeight = 841.89;

  // 1. Crisp White Paper Background
  doc.rect(0, 0, pageWidth, pageHeight).fill('#ffffff');

  // 2. Outer Thick Black Rectangular Border + Inner Thin Black Rectangular Border (Matches 13275526255_family_certificate.pdf)
  doc.rect(24, 24, pageWidth - 48, pageHeight - 48).lineWidth(2.2).strokeColor('#000000').stroke();
  doc.rect(28.5, 28.5, pageWidth - 57, pageHeight - 57).lineWidth(0.9).strokeColor('#000000').stroke();

  // 3. Large Faint Centered Government Emblem Watermark
  drawGovernmentSeal(doc, pageWidth / 2, 435, 130, bnBold, 0.10);

  // If revoked, draw diagonal REVOKED watermark
  if (payload.status === 'revoked') {
    doc.save();
    doc.rotate(-30, { origin: [pageWidth / 2, pageHeight / 2] });
    doc
      .font(bnBold)
      .fontSize(42)
      .fillColor('#dc2626')
      .fillOpacity(0.18)
      .text('বাতিলকৃত সনদ (REVOKED)', 80, pageHeight / 2 - 25, {
        width: pageWidth - 160,
        align: 'center',
      });
    doc.restore();
  }

  // 4. Resolve Template & Context for any of the 47 services
  const templateDef = resolveCertificateTemplateDef(payload.serviceId, payload.certificateTitleBn);
  const unionParishadName = getCleanUnionParishadNameBn(payload.unit.name_bn);
  const shortUnionName = getShortUnionNameWithSuffixBn(payload.unit.name_bn);

  const villageBn =
    payload.villageOrAreaBn ||
    extractAddressPart(payload.permanentAddressBn, 'গ্রাম', '') ||
    unionParishadName.replace('ইউনিয়ন পরিষদ', '').trim();
  const postOfficeBn =
    payload.postOfficeBn ||
    extractAddressPart(payload.permanentAddressBn, 'ডাকঘর', '') ||
    `${villageBn}`;
  const wardNoBn = toBnDigits(String(payload.wardNo || '১').replace(/^0+/, '') || '১');
  const nidOrBirthCertBn = toBnDigits(payload.nidOrBirthReg || 'প্রযোজ্য নয়');

  const ctx: CertificateTemplateContext = {
    applicantName: payload.applicantNameBn || 'আবেদনকারী',
    fatherOrSpouseName: payload.fatherNameBn || 'অপ্রযোজ্য',
    motherName: payload.motherNameBn || 'অপ্রযোজ্য',
    nidOrBirthCert: nidOrBirthCertBn,
    village: villageBn,
    roadBlockSector: villageBn,
    postOffice: postOfficeBn.replace(/-\s*৬৬০০$/u, '').trim(),
    postCode: '৬৬০০',
    wardNo: wardNoBn,
    shortUnionName,
    unionParishadName,
    upazilaName: payload.unit.upazila_bn || 'পাবনা সদর',
    districtName: payload.unit.district_bn || 'পাবনা',
    deceasedName: payload.applicantNameBn || '',
    deceasedDeathDate: '',
    heirs: payload.heirs || [],
    certificateNumber: payload.certificateNumber,
  };

  const displayTitleBn = templateDef.title_bn || payload.certificateTitleBn || 'প্রত্যয়নপত্র';
  const formattedIssueDateBn = formatProttoyonIssueDateBn(payload.issueDateEn || payload.issueDateBn);

  // 5. Top Header: Centered Government Emblem, Union Name, Upazila/District, Certificate Title
  drawGovernmentSeal(doc, pageWidth / 2, 74, 28, bnBold, 1);

  doc
    .font(bnBold)
    .fontSize(17)
    .fillColor('#000000')
    .text(unionParishadName, 50, 112, {
      width: pageWidth - 100,
      align: 'center',
    });

  doc
    .font(bnReg)
    .fontSize(11.5)
    .fillColor('#000000')
    .text(`${ctx.upazilaName}, ${ctx.districtName}, বাংলাদেশ`, 50, 134, {
      width: pageWidth - 100,
      align: 'center',
    });

  doc
    .font(bnBold)
    .fontSize(18)
    .fillColor('#000000')
    .text(displayTitleBn, 50, 160, {
      width: pageWidth - 100,
      align: 'center',
    });

  // 6. Meta Row: সনদ নং:- ... (Left) | ইস্যুর তারিখ:- ... (Right)
  const contentX = 52;
  const contentW = pageWidth - 104;
  const metaY = 196;

  doc
    .font(bnBold)
    .fontSize(11.5)
    .fillColor('#000000')
    .text(`সনদ নং:- ${toBnDigits(payload.certificateNumber)}`, contentX, metaY, {
      width: contentW / 2,
      align: 'left',
    });

  doc
    .font(bnBold)
    .fontSize(11.5)
    .fillColor('#000000')
    .text(`ইস্যুর তারিখ:- `, contentX + contentW / 2, metaY, {
      width: contentW / 2,
      align: 'right',
      continued: true,
    })
    .font(bnReg)
    .text(formattedIssueDateBn);

  // 7. Main Body Paragraph
  let curY = 224;
  const assertionTextBn = templateDef.buildAssertionBn(ctx);
  const nidInline =
    ctx.nidOrBirthCert && ctx.nidOrBirthCert !== 'প্রযোজ্য নয়'
      ? ` (জাতীয় পরিচয়পত্র / জন্ম নিবন্ধন নং: ${ctx.nidOrBirthCert})`
      : '';

  const fullParagraphBn =
    `এই মর্মে প্রত্যয়ন করা যাইতেছে যে, ${ctx.applicantName}${nidInline}, পিতা/স্বামীঃ ${ctx.fatherOrSpouseName}, মাতাঃ ${ctx.motherName} অত্র এলাকার একজন স্থায়ী বাসিন্দা। ` +
    `তাহার স্থায়ী ঠিকানাঃ- গ্রাম/বাড়ীঃ ${ctx.village}, রোড/ব্লক/সেক্টরঃ ${ctx.roadBlockSector}, ডাকঘরঃ ${ctx.postOffice} - ${ctx.postCode}, ওয়ার্ড নম্বরঃ ${ctx.wardNo}, ${ctx.shortUnionName}, থানাঃ ${ctx.upazilaName}, উপজেলাঃ ${ctx.upazilaName}, জেলাঃ ${ctx.districtName}। ` +
    `বর্তমান ঠিকানাঃ- গ্রাম/বাড়ীঃ ${ctx.village}, রোড/ব্লক/সেক্টরঃ ${ctx.roadBlockSector}, ডাকঘরঃ ${ctx.postOffice} - ${ctx.postCode}, ওয়ার্ড নম্বরঃ ${ctx.wardNo}, ${ctx.shortUnionName}, থানাঃ ${ctx.upazilaName}, উপজেলাঃ ${ctx.upazilaName}, জেলাঃ ${ctx.districtName}। ` +
    assertionTextBn;

  doc
    .font(bnReg)
    .fontSize(11)
    .fillColor('#000000')
    .text(fullParagraphBn, contentX, curY, {
      width: contentW,
      align: 'justify',
      lineGap: 3.5,
    });

  curY = doc.y + 12;

  // 8. Table for Warish / Family / Inheritance Certificates
  const heirsList = payload.heirs || [];
  const hasHeirsTable = templateDef.has_table || heirsList.length > 0;
  const isWarishOrInheritance =
    payload.serviceId === 'srv_warish' ||
    payload.serviceId === 'srv_inheritance' ||
    displayTitleBn.includes('ওয়ারিশ') ||
    displayTitleBn.includes('উত্তরাধিকার');
  const anyMemberHasNidOrBc = heirsList.some((h) => Boolean(h.nid_or_birth_cert && h.nid_or_birth_cert.trim()));
  const showNidBcColumnInTable = isWarishOrInheritance || anyMemberHasNidOrBc;

  if (hasHeirsTable) {
    const rowsToRender: WarishMember[] =
      heirsList.length > 0
        ? heirsList.slice(0, 12)
        : [
            {
              sl: 1,
              name: ctx.applicantName,
              nid_or_birth_cert: ctx.nidOrBirthCert,
              dob: '—',
              age: 0,
              relation: 'নিজ',
            },
          ];

    const colWidths = showNidBcColumnInTable
      ? [48, contentW - 48 - 115 - 76 - 58 - 64, 115, 76, 58, 64]
      : [55, contentW - 55 - 92 - 72 - 80, 92, 72, 80];

    const headers = showNidBcColumnInTable
      ? ['ক্রমিক নং', 'নাম', 'এনআইডি / জন্ম নিবন্ধন নং', 'জন্ম তারিখ', 'বয়স', 'সম্পর্ক']
      : ['ক্রমিক নং', 'নাম', 'জন্ম তারিখ', 'বয়স', 'সম্পর্ক'];

    const headerH = 24;
    const rowH = 21;

    // Header Row
    let colX = contentX;
    headers.forEach((hText, cIdx) => {
      const w = colWidths[cIdx];
      doc.rect(colX, curY, w, headerH).lineWidth(0.8).strokeColor('#000000').stroke();
      doc
        .font(bnBold)
        .fontSize(9.8)
        .fillColor('#000000')
        .text(hText, colX + 3, curY + 6, {
          width: w - 6,
          align: 'center',
          lineBreak: false,
        });
      colX += w;
    });
    curY += headerH;

    // Data Rows
    rowsToRender.forEach((member, idx) => {
      const cells = showNidBcColumnInTable
        ? [
            toBnDigits(member.sl || idx + 1),
            member.name || '—',
            member.nid_or_birth_cert ? toBnDigits(member.nid_or_birth_cert) : '—',
            formatMemberDobBn(member.dob),
            formatAgeYearsBn(member.age),
            member.relation || '—',
          ]
        : [
            toBnDigits(member.sl || idx + 1),
            member.name || '—',
            formatMemberDobBn(member.dob),
            formatAgeYearsBn(member.age),
            member.relation || '—',
          ];

      let cellX = contentX;
      cells.forEach((cVal, cIdx) => {
        const w = colWidths[cIdx];
        doc.rect(cellX, curY, w, rowH).lineWidth(0.7).strokeColor('#000000').stroke();
        doc
          .font(bnReg)
          .fontSize(9.6)
          .fillColor('#000000')
          .text(cVal, cellX + 5, curY + 5, {
            width: w - 10,
            align: cIdx === 1 ? 'left' : 'center',
            lineBreak: false,
          });
        cellX += w;
      });
      curY += rowH;
    });

    curY += 10;
  }

  // 9. Disclaimer & Closing Wish Paragraphs
  const disclaimerTextBn = templateDef.buildDisclaimerBn ? templateDef.buildDisclaimerBn(ctx) : '';
  if (disclaimerTextBn) {
    doc
      .font(bnReg)
      .fontSize(10.5)
      .fillColor('#000000')
      .text(disclaimerTextBn, contentX, curY, {
        width: contentW,
        align: 'justify',
        lineGap: 3,
      });
    curY = doc.y + 10;
  }

  const closingWishBn = templateDef.buildClosingWishBn(ctx);
  doc
    .font(bnReg)
    .fontSize(11)
    .fillColor('#000000')
    .text(closingWishBn, contentX, curY, {
      width: contentW,
      align: 'left',
    });

  // 10. Bottom Footer: Left QR Code (with mini emblem inside) | Right Dotted Signature Block | Bottom Verification Line
  const footerY = pageHeight - 165;

  // Left: QR Code with centered mini Government Seal
  const qrSize = 84;
  const qrX = contentX;
  const qrY = footerY + 6;
  doc.image(qrBuffer, qrX, qrY, { width: qrSize, height: qrSize });
  drawGovernmentSeal(doc, qrX + qrSize / 2, qrY + qrSize / 2, 9, bnBold, 1);

  // Right: Dotted Line + Approving Officer Name, Title, Union, Location (Right-Aligned)
  const sigBoxW = 220;
  const sigBoxX = contentX + contentW - sigBoxW;
  const sigTopY = footerY + 12;

  doc
    .font(latinReg)
    .fontSize(11)
    .fillColor('#000000')
    .text('...................................................', sigBoxX, sigTopY, {
      width: sigBoxW,
      align: 'right',
    });

  doc
    .font(bnBold)
    .fontSize(11.5)
    .fillColor('#000000')
    .text(payload.officerNameBn || payload.unit.chairman_or_mayor_name_bn, sigBoxX, sigTopY + 16, {
      width: sigBoxW,
      align: 'right',
    });

  doc
    .font(bnReg)
    .fontSize(10.5)
    .fillColor('#000000')
    .text(payload.officerTitleBn || 'চেয়ারম্যান', sigBoxX, sigTopY + 32, {
      width: sigBoxW,
      align: 'right',
    });

  doc
    .font(bnReg)
    .fontSize(10.5)
    .fillColor('#000000')
    .text(unionParishadName, sigBoxX, sigTopY + 47, {
      width: sigBoxW,
      align: 'right',
    });

  doc
    .font(bnReg)
    .fontSize(10)
    .fillColor('#000000')
    .text(`${ctx.upazilaName}, ${ctx.districtName}, বাংলাদেশ`, sigBoxX, sigTopY + 62, {
      width: sigBoxW,
      align: 'right',
    });

  // Bottom Verification Bar
  const verifyBarY = pageHeight - 52;
  doc
    .moveTo(contentX, verifyBarY)
    .lineTo(contentX + contentW, verifyBarY)
    .lineWidth(0.5)
    .strokeColor('#666666')
    .stroke();

  const originMatch = (payload.verificationUrl || '').match(/^(https?:\/\/[^/]+)/i);
  const baseOrigin = originMatch ? originMatch[1] : 'https://pottoyon.gov.bd';
  const displayVerifyUrl = `${baseOrigin}/verify?searchText=${toBnDigits(payload.certificateNumber)}`;

  doc
    .font(bnBold)
    .fontSize(9)
    .fillColor('#000000')
    .text('যাচাইকরণ: ', contentX, verifyBarY + 5, {
      width: contentW,
      align: 'center',
      continued: true,
    })
    .font(bnReg)
    .text(displayVerifyUrl);

  doc.end();

  const pdfBuffer = await pdfDone;
  if (!pdfBuffer || pdfBuffer.byteLength < 1000) {
    throw new Error('Generated PDF buffer is invalid or empty');
  }

  fs.writeFileSync(pdfPath, pdfBuffer);

  return {
    pdfPath,
    qrDataUrl,
    byteLength: pdfBuffer.byteLength,
  };
}
