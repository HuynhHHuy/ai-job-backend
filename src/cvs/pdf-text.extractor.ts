import { extractText } from 'unpdf';
import {
  EMAIL_REGEX,
  isLikelyPhoneNumber,
  PHONE_REGEX,
} from '../ai/pii-redactor.js';

/**
 * Minimum non-whitespace characters required to consider a PDF text-based.
 * Scanned/image-only PDFs yield 0 chars or tiny watermarks (AI-01 AC2).
 */
export const MIN_PDF_MEANINGFUL_CHARS = 50;

/** Cap extracted text length and pages to protect memory and LLM budgets. */
export const MAX_PDF_TEXT_CHARS = 50_000;
export const MAX_PDF_PAGES = 30;

export interface ExtractedContactInfo {
  email: string | null;
  phone: string | null;
}

export type PdfTextExtractionResult =
  | {
      ok: true;
      text: string;
      pageCount: number;
      contact: ExtractedContactInfo;
    }
  | {
      ok: false;
      code: 'AI_CV_NO_TEXT' | 'AI_FAILED';
      message: string;
    };

/**
 * Extracts email and phone via regex so PII never has to come from the LLM
 * (NFR-11, AI-01 AC1). Strips emails before scanning for phone numbers so
 * digit-heavy email local-parts (e.g. `user123456789@gmail.com`) don't match.
 */
export function extractContactInfo(text: string): ExtractedContactInfo {
  const email = text.match(EMAIL_REGEX)?.[0]?.toLowerCase() ?? null;
  const textWithoutEmails = text.replace(EMAIL_REGEX, ' ');

  let phone: string | null = null;
  for (const match of textWithoutEmails.matchAll(PHONE_REGEX)) {
    const candidate = match[0].trim();
    if (isLikelyPhoneNumber(candidate)) {
      phone = candidate;
      break;
    }
  }

  return { email, phone };
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_PDF_TEXT_CHARS);
}

/**
 * Extracts text from a PDF buffer, detects image-only / scanned PDFs
 * (`AI_CV_NO_TEXT`), and pulls email/phone via regex (S4-04, AI-01 AC1–AC2).
 */
export async function extractPdfText(
  buffer: Buffer,
): Promise<PdfTextExtractionResult> {
  if (buffer.length === 0) {
    return {
      ok: false,
      code: 'AI_FAILED',
      message: 'Không thể giải mã nội dung file PDF.',
    };
  }

  try {
    const { text: pages, totalPages } = await extractText(
      new Uint8Array(buffer),
      { mergePages: false },
    );
    const text = normalizeExtractedText(
      pages.slice(0, MAX_PDF_PAGES).join('\n'),
    );
    const nonWhitespaceCount = text.replaceAll(/\s+/g, '').length;

    if (nonWhitespaceCount < MIN_PDF_MEANINGFUL_CHARS) {
      return {
        ok: false,
        code: 'AI_CV_NO_TEXT',
        message:
          'Không thể đọc chữ từ file PDF (có thể là file ảnh scan). Vui lòng tải lên file PDF có thể chọn/sao chép chữ.',
      };
    }

    return {
      ok: true,
      text,
      pageCount: totalPages,
      contact: extractContactInfo(text),
    };
  } catch {
    return {
      ok: false,
      code: 'AI_FAILED',
      message: 'Không thể giải mã nội dung file PDF.',
    };
  }
}
