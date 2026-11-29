import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Verify Indian PII Masking regex logic
function maskPiiText(text = '') {
  return String(text)
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED-ID]')
    .replace(/(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[REDACTED-PHONE]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED-EMAIL]')
    .replace(/\b[A-Za-z]{5}[0-9]{4}[A-Za-z]\b/g, '[REDACTED-PAN]');
}

test('PII masking redacts spaced and hyphenated Aadhaar, phone, email, and PAN', () => {
  const sample = 'Aadhaar 1234-5678-9012, call +91 98765 43210, email advocate@delhi.gov.in, PAN ABCDE1234F';
  const masked = maskPiiText(sample);
  assert.equal(masked, 'Aadhaar [REDACTED-ID], call [REDACTED-PHONE], email [REDACTED-EMAIL], PAN [REDACTED-PAN]');
});

test('PII masking redacts lowercase PAN and leading zero phone numbers', () => {
  const sample = 'Alternate PAN abcde1234f and mobile 09876543210 or 98765-43210';
  const masked = maskPiiText(sample);
  assert.equal(masked, 'Alternate PAN [REDACTED-PAN] and mobile [REDACTED-PHONE] or [REDACTED-PHONE]');
});

test('PII masking preserves non-sensitive legal citations and dates', () => {
  const legalText = 'Notice issued under Section 138 NI Act on 15-08-2024 for Rs 50,000.';
  assert.equal(maskPiiText(legalText), legalText);
  assert.equal(maskPiiText(''), '');
});

test('Statutes catalog loads verified BNS, BNSS, and civil bare acts', () => {
  const raw = fs.readFileSync('src/data/statutes.json', 'utf-8');
  const statutes = JSON.parse(raw);

  assert.ok(Array.isArray(statutes) && statutes.length >= 5);
  for (const s of statutes) {
    assert.ok(s.id && s.code && s.title && s.act, `Statute ${s.id} missing required schema fields`);
  }

  const bns316 = statutes.find((s) => s.id === 'BNS_316');
  assert.ok(bns316, 'BNS Section 316 must be present in statutes catalog');
  assert.equal(bns316.title, 'Criminal Breach of Trust');
});
