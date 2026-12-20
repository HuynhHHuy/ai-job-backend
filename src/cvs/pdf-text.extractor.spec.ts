import { describe, expect, it } from 'vitest';
import {
  extractContactInfo,
  extractPdfText,
} from './pdf-text.extractor.js';

/** Builds a minimal valid single-page PDF with multi-line ASCII text inside 612pt width. */
function makeMinimalPdf(lines: readonly string[] = []): Buffer {
  const ops = lines.map((line, i) => {
    const escaped = line
      .replaceAll('\\', '\\\\')
      .replaceAll('(', '\\(')
      .replaceAll(')', '\\)');
    return i === 0 ? `(${escaped}) Tj` : `T* (${escaped}) Tj`;
  });
  const stream =
    ops.length > 0 ? `BT /F1 12 Tf 16 TL 72 720 Td ${ops.join(' ')} ET` : '';
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `5 0 obj << /Length ${Buffer.byteLength(stream, 'ascii')} >> stream\n${stream}\nendstream endobj`,
  ];

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'ascii'));
    body += `${obj}\n`;
  }
  const xrefPos = Buffer.byteLength(body, 'ascii');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(body, 'ascii');
}

describe('pdf-text.extractor (S4-04)', () => {
  it('extracts text and contact info from a text-based PDF', async () => {
    const pdf = makeMinimalPdf([
      'Nguyen Van An - Senior Backend Engineer',
      'Email: An.Nguyen@Example.VN',
      'Phone: +84 912 345 678',
      'Skills: NodeJS, PostgreSQL, TypeScript, Docker',
    ]);
    const result = await extractPdfText(pdf);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.pageCount).toBe(1);
      expect(result.text).toContain('Senior Backend Engineer');
      expect(result.contact).toEqual({
        email: 'an.nguyen@example.vn',
        phone: '+84 912 345 678',
      });
    }
  });

  it('detects image-only / empty or tiny-watermark PDFs as AI_CV_NO_TEXT', async () => {
    expect(await extractPdfText(makeMinimalPdf())).toMatchObject({
      ok: false,
      code: 'AI_CV_NO_TEXT',
    });
    expect(await extractPdfText(makeMinimalPdf(['Page 1']))).toMatchObject({
      ok: false,
      code: 'AI_CV_NO_TEXT',
    });
  });

  it('returns AI_FAILED for empty or corrupted PDF bytes', async () => {
    expect(await extractPdfText(Buffer.alloc(0))).toMatchObject({
      ok: false,
      code: 'AI_FAILED',
    });
    expect(await extractPdfText(Buffer.from('not a pdf at all'))).toMatchObject(
      {
        ok: false,
        code: 'AI_FAILED',
      },
    );
  });

  it('extracts email and VN phone while ignoring digit-heavy emails, dates, and VND amounts', () => {
    expect(
      extractContactInfo(
        'Kinh nghiem 2020.01-2024.06 · Luong 100.000.000 VND · user123456789@company.vn · 0987.654.321',
      ),
    ).toEqual({
      email: 'user123456789@company.vn',
      phone: '0987.654.321',
    });

    expect(
      extractContactInfo('2020\n2021\n2022\nNo contact info here'),
    ).toEqual({
      email: null,
      phone: null,
    });
  });
});
