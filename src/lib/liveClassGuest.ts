import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function createGuestInviteToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashGuestInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function matchesGuestInviteToken(storedHash: string | undefined, token: string): boolean {
  if (!storedHash || !/^[a-f0-9]{64}$/i.test(storedHash) || !/^[A-Za-z0-9_-]{43}$/.test(token)) return false;

  const expectedHash = Buffer.from(storedHash, 'hex');
  const providedHash = Buffer.from(hashGuestInviteToken(token), 'hex');
  return expectedHash.length === providedHash.length && timingSafeEqual(expectedHash, providedHash);
}
