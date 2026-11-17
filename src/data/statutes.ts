import rawStatutes from './statutes.json';
import { StatuteEntry } from '../types';

export const VERIFIED_STATUTES: StatuteEntry[] = rawStatutes as StatuteEntry[];

export const CASE_DOMAINS = [
  'Criminal / BNS',
  'NI Act 138',
  'RERA Property',
  'Commercial',
  'Consumer & Civil',
] as const;

export const STUDENT_ALLOWED_SCOPES = [
  'Supervised Preliminary Research Memo (Statutes, Precedents & Timeline Summary)',
  'Supervised Bare-Act Mapping & Cause-of-Action Checklist (Academic Only)',
  'Supervised Case Timeline & Document Indexing Note (No Legal Advice/Drafting)',
] as const;

export const ADVOCATE_SCOPES = [
  'Full Consultation, Document Review & Legal Strategy Note',
  'Drafting of Statutory Legal Notice / Formal Written Reply',
  'Criminal Defence / BNSS Notice Appearance & Bail Petition Advisory',
  'RERA / Consumer / Civil Plaint Drafting & Representation Advisory',
] as const;

export const PLATFORM_FLAT_FEE_INR = 99;
export const PLATFORM_FEE_RATE = 0; // Deprecated: BCI Rule 36 prohibits percentage commissions

export function maskPiiText(text: string): string {
  if (!text) return '';
  return text
    // Mask 12-digit Aadhaar-like numbers (spaced or hyphenated)
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED-ID]')
    // Mask Indian phone numbers (+91, leading 0, or 10 digits starting 6-9)
    .replace(/(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[REDACTED-PHONE]')
    // Mask email addresses
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED-EMAIL]')
    // Mask PAN card format (case-insensitive)
    .replace(/\b[A-Za-z]{5}[0-9]{4}[A-Za-z]\b/g, '[REDACTED-PAN]');
}
