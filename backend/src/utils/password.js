import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';

const SCRYPT_R = env.SCRYPT_R;
const SCRYPT_P = env.SCRYPT_P;
const SCRYPT_KEYLEN = env.SCRYPT_KEYLEN;
const SCRYPT_MAXMEM = env.SCRYPT_MAXMEM_MB * 1024 * 1024;

function scryptAsync(password, salt, keylen, options) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

// Precomputed scrypt hash for constant-time verification when an account email is unknown.
const DUMMY_SALT = Buffer.from('projectflow_dummy_salt_v1_00000000', 'utf8');
const DUMMY_KEY = crypto.scryptSync('ProjectFlowDummyPassword#2026', DUMMY_SALT, SCRYPT_KEYLEN, {
  N: 16384,
  r: SCRYPT_R,
  p: SCRYPT_P,
});
export const DUMMY_PASSWORD_HASH = `scrypt$N=16384,r=${SCRYPT_R},p=${SCRYPT_P}$${DUMMY_SALT.toString('base64')}$${DUMMY_KEY.toString('base64')}`;

export async function hashPassword(password) {
  const N = env.isTest ? 4096 : env.SCRYPT_N;
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return `scrypt$N=${N},r=${SCRYPT_R},p=${SCRYPT_P}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export async function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') {
    return false;
  }

  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const params = Object.fromEntries(
      parts[1].split(',').map((pair) => {
        const [k, v] = pair.split('=');
        return [k, Number(v)];
      })
    );
    const N = params.N;
    const r = params.r;
    const p = params.p;
    if (!N || !r || !p) return false;

    const salt = Buffer.from(parts[2], 'base64');
    const expected = Buffer.from(parts[3], 'base64');
    if (expected.length === 0) return false;

    const actual = await scryptAsync(password, salt, expected.length, {
      N,
      r,
      p,
      maxmem: SCRYPT_MAXMEM,
    });
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  }

  if (storedHash.startsWith('$2')) {
    return bcrypt.compare(password, storedHash);
  }

  return false;
}

export function needsRehash(storedHash) {
  if (!storedHash || !storedHash.startsWith('scrypt$')) {
    return true;
  }
  const match = storedHash.match(/^scrypt\$N=(\d+),/);
  if (!match) return true;
  const targetN = env.isTest ? 4096 : env.SCRYPT_N;
  return Number(match[1]) < targetN;
}
