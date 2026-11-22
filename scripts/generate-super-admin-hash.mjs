#!/usr/bin/env node
/**
 * SITEPOINT 2.0 — Local Super Admin Credential Hash Generator & Verifier
 *
 * Run locally (never commit output to Git):
 *   Generate PBKDF2-SHA256 (recommended for Cloudflare Pages/Workers):
 *     node scripts/generate-super-admin-hash.mjs
 *
 *   Generate bcrypt (cost 10):
 *     node scripts/generate-super-admin-hash.mjs --algo=bcrypt --cost=10
 *
 *   Verify an existing hash against a password locally (to debug mismatches):
 *     node scripts/generate-super-admin-hash.mjs --verify
 */

import crypto from 'node:crypto';
import readline from 'node:readline';
import bcrypt from 'bcryptjs';

function parseArgs(argv) {
  let algo = 'pbkdf2';
  let cost = 10;
  let iterations = 100000;
  let verifyMode = false;

  for (const arg of argv) {
    if (arg === '--verify') {
      verifyMode = true;
    } else if (arg.startsWith('--algo=')) {
      algo = arg.slice('--algo='.length).toLowerCase();
    } else if (arg.startsWith('--cost=')) {
      cost = Number.parseInt(arg.slice('--cost='.length), 10);
    } else if (arg.startsWith('--iterations=')) {
      iterations = Number.parseInt(arg.slice('--iterations='.length), 10);
    }
  }
  return { algo, cost, iterations, verifyMode };
}

function bytesToBase64Url(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlToBuffer(input) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/g, '');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

function askLine(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(question, (answer) => {
      rl.close();
      // Strip trailing carriage return on Windows terminals only
      resolve(answer.replace(/\r$/, ''));
    });
  });
}

function verifyLocalHash(password, hash) {
  const trimmed = hash.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  if (trimmed.startsWith('$2')) {
    return bcrypt.compareSync(password, trimmed);
  }
  if (trimmed.startsWith('pbkdf2_sha256$')) {
    const parts = trimmed.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number.parseInt(parts[1], 10);
    const salt = base64UrlToBuffer(parts[2]);
    const expected = base64UrlToBuffer(parts[3]);
    const derived = crypto.pbkdf2Sync(password, salt, iterations, expected.length, 'sha256');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  }
  return false;
}

async function main() {
  const { algo, cost, iterations, verifyMode } = parseArgs(process.argv.slice(2));

  if (verifyMode) {
    const hash = await askLine('Paste your SUPER_ADMIN_PASSWORD_HASH: ');
    const password = await askLine('Enter the password to test against it: ');
    const ok = verifyLocalHash(password, hash);
    console.log(`\nPassword length tested: ${password.length} characters`);
    console.log(`Verification result: ${ok ? 'MATCH (hash and password match)' : 'MISMATCH (hash does NOT match this password)'}\n`);
    process.exit(ok ? 0 : 1);
  }

  const password = await askLine('Enter your new Super Admin password (min 10 chars; 14+ recommended): ');

  if (!password || password.length < 10) {
    console.error('\nError: Password must be at least 10 characters long.');
    process.exit(1);
  }

  if (password !== password.trim()) {
    console.warn('\nWarning: Your password has leading or trailing spaces. Make sure that is intentional.');
  }

  let passwordHash;
  if (algo === 'bcrypt') {
    const boundedCost = Math.min(14, Math.max(10, Number.isFinite(cost) ? cost : 10));
    const salt = bcrypt.genSaltSync(boundedCost);
    passwordHash = bcrypt.hashSync(password, salt);
    console.warn('\nNote: On Cloudflare Pages Free plan, pbkdf2_sha256$100000 is strongly recommended over bcrypt to stay within the 10ms Worker CPU limit.');
  } else if (algo === 'pbkdf2') {
    // Cloudflare Workers Web Crypto caps PBKDF2 at 100,000 iterations
    const boundedIterations = 100000;
    if (Number.isFinite(iterations) && iterations > 100000) {
      console.warn('\nNote: Capping PBKDF2 iterations to 100000 because Cloudflare Workers Web Crypto rejects > 100,000 iterations.');
    }
    const salt = crypto.randomBytes(16);
    const derived = crypto.pbkdf2Sync(password, salt, boundedIterations, 32, 'sha256');
    passwordHash = `pbkdf2_sha256$${boundedIterations}$${bytesToBase64Url(salt)}$${bytesToBase64Url(derived)}`;
  } else {
    console.error('\nError: Unsupported --algo value. Use --algo=pbkdf2 or --algo=bcrypt.');
    process.exit(1);
  }

  if (!verifyLocalHash(password, passwordHash)) {
    console.error('\nSelf-check failed! Generated hash did not verify against input password.');
    process.exit(1);
  }

  const sessionSecret = crypto.randomBytes(32).toString('hex');

  console.log(`\nSelf-check passed (password length: ${password.length} chars).`);
  console.log(`Session secret generated: 32 cryptographically random bytes (64 hexadecimal characters).`);
  console.log('\n================================================================================');
  console.log('   CLOUDFLARE PAGES PRODUCTION SECRETS (DO NOT COMMIT TO GIT)');
  console.log('================================================================================');
  console.log('\nIn Cloudflare Dashboard:');
  console.log('  Workers & Pages -> sitepoint -> Settings -> Environment Variables -> Production\n');
  console.log('1. Variable Name: SUPER_ADMIN_PASSWORD_HASH');
  console.log(`   Value:         ${passwordHash}`);
  console.log('\n2. Variable Name: SUPER_ADMIN_SESSION_SECRET');
  console.log(`   Value:         ${sessionSecret}`);
  console.log('\n3. Variable Name: SUPER_ADMIN_LOGIN_ID');
  console.log('   Value:         <your-chosen-private-super-admin-username>');
  console.log('\nNOTE for Windows PowerShell users:');
  console.log('  If copying/pasting via CLI or terminal scripts, always use single quotes (\'...\')');
  console.log('  around the hash value to prevent PowerShell from expanding $100000 into an empty string.');
  console.log('================================================================================\n');
}

main().catch((err) => {
  console.error('Failed to generate hash:', err.message);
  process.exit(1);
});
