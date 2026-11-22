#!/usr/bin/env node
/**
 * SITEPOINT 2.0 — Safe Super Admin Configuration Validator
 *
 * Validates SUPER_ADMIN_PASSWORD_HASH and SUPER_ADMIN_SESSION_SECRET against
 * the exact production validator rules WITHOUT leaking or printing the password,
 * hash, or session secret to stdout or logs.
 *
 * Usage:
 *   Interactive prompt:
 *     node scripts/validate-super-admin-config.mjs
 *
 *   From environment variables (e.g. in .env or shell):
 *     node scripts/validate-super-admin-config.mjs --from-env
 *
 *   Command line flags (safe for testing):
 *     node scripts/validate-super-admin-config.mjs --hash="..." --secret="..."
 */

import crypto from 'node:crypto';
import readline from 'node:readline';
import bcrypt from 'bcryptjs';

const MIN_SECRET_LENGTH = 32;
const MIN_BCRYPT_COST = 10;
const MAX_BCRYPT_COST = 14;
const MIN_PBKDF2_ITERATIONS = 100_000;
const MAX_PBKDF2_ITERATIONS = 600_000;

export function base64UrlToBytes(input) {
  if (!input || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(input)) return null;
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/g, '');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function normalizeSecretValue(raw, key) {
  if (typeof raw !== 'string') return '';
  let trimmed = raw.trim();

  if (key) {
    if (trimmed.startsWith(`${key}=`)) {
      trimmed = trimmed.slice(key.length + 1).trim();
    } else if (trimmed.startsWith(`${key}:`)) {
      trimmed = trimmed.slice(key.length + 1).trim();
    }
  }

  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
      (trimmed.startsWith('`') && trimmed.endsWith('`')))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  if (trimmed.length >= 4 && trimmed.startsWith('\\"') && trimmed.endsWith('\\"')) {
    trimmed = trimmed.slice(2, -2).trim();
  }

  return trimmed;
}

export function analyzeSessionSecret(rawSecret) {
  const normalized = normalizeSecretValue(rawSecret, 'SUPER_ADMIN_SESSION_SECRET');
  const configured = normalized.length > 0;
  const length = normalized.length;
  const meetsMinLength = length >= MIN_SECRET_LENGTH;

  const isHex64 = /^[0-9a-fA-F]{64}$/.test(normalized);
  const isBase64Url = /^[A-Za-z0-9_-]{43,64}$/.test(normalized);

  let recommendation = null;
  if (!configured) {
    recommendation = 'SUPER_ADMIN_SESSION_SECRET is empty. Generate 32 random bytes encoded as 64 hex characters.';
  } else if (!meetsMinLength) {
    recommendation = `SUPER_ADMIN_SESSION_SECRET is only ${length} characters. It must be at least 32 characters (prefer 64 hex characters).`;
  }

  return {
    configured,
    length,
    meetsMinLength,
    isHex64,
    isBase64Url,
    recommendation,
  };
}

export function analyzePasswordHash(rawHash) {
  const normalized = normalizeSecretValue(rawHash, 'SUPER_ADMIN_PASSWORD_HASH');
  const configured = normalized.length > 0;

  if (!configured) {
    return {
      configured: false,
      valid: false,
      algorithm: 'none',
      details: {},
      rejectionReason: 'SUPER_ADMIN_PASSWORD_HASH is empty or not configured.',
    };
  }

  // Check 1: Detect PowerShell variable expansion corruption (e.g. $100000 expanded to empty string)
  if (normalized.startsWith('pbkdf2_sha256$$')) {
    return {
      configured: true,
      valid: false,
      algorithm: 'corrupted_pbkdf2',
      details: {},
      rejectionReason: 'Hash has empty iterations: "pbkdf2_sha256$$...". This happens when PowerShell expands $100000 as a variable. Use single quotes in PowerShell or set it in the Cloudflare Dashboard UI.',
    };
  }

  // Check 2: Bcrypt ($2a$, $2b$, $2y$)
  const bcryptMatch = normalized.match(/^\$2[aby]\$(\d{2})\$[./A-Za-z0-9]{53}$/);
  if (bcryptMatch) {
    const cost = Number.parseInt(bcryptMatch[1], 10);
    const valid = cost >= MIN_BCRYPT_COST && cost <= MAX_BCRYPT_COST;
    return {
      configured: true,
      valid,
      algorithm: 'bcrypt',
      details: {
        cost,
        costValid: valid,
        variant: normalized.slice(0, 4),
      },
      rejectionReason: valid ? null : `Bcrypt cost ${cost} is out of bounds (must be between 10 and 14).`,
    };
  }

  // Check 3: PBKDF2-SHA256 (pbkdf2_sha256$<iterations>$<salt>$<derived>)
  if (normalized.startsWith('pbkdf2_sha256$')) {
    const parts = normalized.split('$');
    if (parts.length !== 4) {
      return {
        configured: true,
        valid: false,
        algorithm: 'malformed_pbkdf2',
        details: { partsCount: parts.length },
        rejectionReason: `Malformed PBKDF2 format: expected 4 dollar-separated parts, found ${parts.length}.`,
      };
    }

    const iterations = Number.parseInt(parts[1], 10);
    const iterationsValid =
      Number.isFinite(iterations) &&
      String(iterations) === parts[1] &&
      iterations >= MIN_PBKDF2_ITERATIONS &&
      iterations <= MAX_PBKDF2_ITERATIONS;

    const salt = base64UrlToBytes(parts[2]);
    const derived = base64UrlToBytes(parts[3]);

    const saltValid = Boolean(salt && salt.length >= 16);
    const derivedValid = Boolean(derived && derived.length === 32);
    const valid = iterationsValid && saltValid && derivedValid;

    let rejectionReason = null;
    if (!iterationsValid) {
      if (!Number.isFinite(iterations)) {
        rejectionReason = `Invalid PBKDF2 iterations parameter "${parts[1]}". Must be an integer.`;
      } else if (iterations < MIN_PBKDF2_ITERATIONS) {
        rejectionReason = `PBKDF2 iterations ${iterations} is below the minimum required (${MIN_PBKDF2_ITERATIONS}).`;
      } else if (iterations > MAX_PBKDF2_ITERATIONS) {
        rejectionReason = `PBKDF2 iterations ${iterations} exceeds the maximum allowed (${MAX_PBKDF2_ITERATIONS}).`;
      }
    } else if (!saltValid) {
      rejectionReason = `Invalid PBKDF2 salt: decoded length is ${salt ? salt.length : 0} bytes (minimum 16 bytes required, base64url-encoded).`;
    } else if (!derivedValid) {
      rejectionReason = `Invalid PBKDF2 derived hash: decoded length is ${derived ? derived.length : 0} bytes (exactly 32 bytes required, base64url-encoded). If you used hex encoding, decode hex to bytes and re-encode as base64url.`;
    }

    return {
      configured: true,
      valid,
      algorithm: 'pbkdf2_sha256',
      details: {
        iterations,
        iterationsValid,
        cloudflareWorkersSupported: iterations === 100_000,
        saltByteLength: salt ? salt.length : 0,
        saltValid,
        derivedByteLength: derived ? derived.length : 0,
        derivedValid,
      },
      rejectionReason,
    };
  }

  // Detect plain text or common raw hash formats for helpful diagnostics
  let detectedType = 'unsupported';
  if (/^[0-9a-fA-F]{64}$/.test(normalized)) {
    detectedType = 'raw_sha256_hex (unsupported: raw hex hashes are not accepted; must be pbkdf2_sha256 or bcrypt)';
  } else if (/^[0-9a-fA-F]{32}$/.test(normalized)) {
    detectedType = 'raw_md5_hex (unsupported: insecure MD5)';
  } else if (normalized.startsWith('$argon2')) {
    detectedType = 'argon2 (unsupported: Cloudflare Workers Web Crypto native runs PBKDF2-SHA256)';
  } else if (normalized.length < 30) {
    detectedType = 'plaintext_password (unsupported: plaintext passwords cannot be used as SUPER_ADMIN_PASSWORD_HASH)';
  }

  return {
    configured: true,
    valid: false,
    algorithm: detectedType,
    details: {},
    rejectionReason: `Unsupported password hash format: "${detectedType}". Generate a pbkdf2_sha256$100000$... hash.`,
  };
}

export function verifyPasswordAgainstConfiguredHash(password, storedHash) {
  if (typeof password !== 'string' || password.length === 0) return false;
  const analysis = analyzePasswordHash(storedHash);
  if (!analysis.valid) return false;

  const normalized = normalizeSecretValue(storedHash, 'SUPER_ADMIN_PASSWORD_HASH');

  if (analysis.algorithm === 'bcrypt') {
    return bcrypt.compareSync(password, normalized);
  }

  if (analysis.algorithm === 'pbkdf2_sha256') {
    const parts = normalized.split('$');
    const iterations = Number.parseInt(parts[1], 10);
    const salt = base64UrlToBytes(parts[2]);
    const expected = base64UrlToBytes(parts[3]);
    if (!salt || !expected) return false;

    const derived = crypto.pbkdf2Sync(password, Buffer.from(salt), iterations, expected.length, 'sha256');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, Buffer.from(expected));
  }

  return false;
}

function askLine(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.replace(/\r$/, ''));
    });
  });
}

function parseCliArgs(argv) {
  let hash = null;
  let secret = null;
  let password = null;
  let fromEnv = false;

  for (const arg of argv) {
    if (arg === '--from-env') {
      fromEnv = true;
    } else if (arg.startsWith('--hash=')) {
      hash = arg.slice('--hash='.length);
    } else if (arg.startsWith('--secret=')) {
      secret = arg.slice('--secret='.length);
    } else if (arg.startsWith('--password=')) {
      password = arg.slice('--password='.length);
    }
  }

  return { hash, secret, password, fromEnv };
}

async function main() {
  const { hash: cliHash, secret: cliSecret, password: cliPassword, fromEnv } = parseCliArgs(process.argv.slice(2));

  let rawHash = cliHash;
  let rawSecret = cliSecret;
  let testPassword = cliPassword;

  if (fromEnv) {
    rawHash = process.env.SUPER_ADMIN_PASSWORD_HASH || '';
    rawSecret = process.env.SUPER_ADMIN_SESSION_SECRET || '';
  } else if (!rawHash && !rawSecret) {
    console.log('======================================================================');
    console.log('SITEPOINT Super Admin Configuration Validator (Safe Mode)');
    console.log('Tests secret length and hash format WITHOUT printing secrets or hashes.');
    console.log('======================================================================\n');

    rawSecret = await askLine('Enter SUPER_ADMIN_SESSION_SECRET to validate: ');
    rawHash = await askLine('Enter SUPER_ADMIN_PASSWORD_HASH to validate: ');
    const testPwdInput = await askLine('Enter intended Super Admin password to verify match (optional, press Enter to skip): ');
    if (testPwdInput.trim()) {
      testPassword = testPwdInput;
    }
  }

  const secretAnalysis = analyzeSessionSecret(rawSecret || '');
  const hashAnalysis = analyzePasswordHash(rawHash || '');

  console.log('\n--- Configuration Validation Results ---');
  console.log(`1. SUPER_ADMIN_SESSION_SECRET:`);
  console.log(`   - Configured: ${secretAnalysis.configured}`);
  console.log(`   - Character length: ${secretAnalysis.length}`);
  console.log(`   - Meets minimum length (>= 32 chars): ${secretAnalysis.meetsMinLength ? 'PASS' : 'FAIL'}`);
  console.log(`   - 64-character hex format (recommended): ${secretAnalysis.isHex64 ? 'YES' : 'NO'}`);
  if (secretAnalysis.recommendation) {
    console.log(`   - Recommendation: ${secretAnalysis.recommendation}`);
  }

  console.log(`\n2. SUPER_ADMIN_PASSWORD_HASH:`);
  console.log(`   - Configured: ${hashAnalysis.configured}`);
  console.log(`   - Algorithm: ${hashAnalysis.algorithm}`);
  console.log(`   - Format valid according to production validator: ${hashAnalysis.valid ? 'PASS' : 'FAIL'}`);
  if (hashAnalysis.details && Object.keys(hashAnalysis.details).length > 0) {
    for (const [k, v] of Object.entries(hashAnalysis.details)) {
      console.log(`     * ${k}: ${v}`);
    }
  }
  if (hashAnalysis.rejectionReason) {
    console.log(`   - Rejection reason: ${hashAnalysis.rejectionReason}`);
  }

  if (testPassword) {
    console.log(`\n3. Password Credential Verification:`);
    console.log(`   - Password tested length: ${testPassword.length} characters`);
    const match = verifyPasswordAgainstConfiguredHash(testPassword, rawHash || '');
    console.log(`   - Matches configured hash: ${match ? 'PASS (Password matches hash)' : 'FAIL (Password does NOT match hash)'}`);
  }

  const overallPass = secretAnalysis.meetsMinLength && hashAnalysis.valid;
  console.log(`\n======================================================================`);
  console.log(`OVERALL STATUS: ${overallPass ? 'READY FOR PRODUCTION (Both secrets pass)' : 'NOT READY FOR PRODUCTION (One or more validation failures)'}`);
  console.log(`======================================================================\n`);

  process.exit(overallPass ? 0 : 1);
}

if (process.argv[1] && process.argv[1].endsWith('validate-super-admin-config.mjs')) {
  main().catch((err) => {
    console.error('Validation error:', err.message);
    process.exit(1);
  });
}
