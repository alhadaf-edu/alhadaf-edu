import crypto from 'crypto';
import { cert } from 'firebase-admin/app';

// Singleton pattern for Firebase Admin app initialization
let adminApp: any = null;

export const ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL ||
  process.env.NEXT_PUBLIC_ADMIN_EMAIL ||
  'alhadaafpro@gmail.com'
).toLowerCase();

export const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'alhadaf-edu';

export interface ServiceAccountCredentials {
  clientEmail: string;
  privateKey: string;
  projectId: string;
}

export function getServiceAccountCredentials(): ServiceAccountCredentials | null {
  const jsonStr = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed.client_email && parsed.private_key) {
        return {
          clientEmail: parsed.client_email,
          privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
          projectId: parsed.project_id || FIREBASE_PROJECT_ID,
        };
      }
    } catch {}
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (clientEmail && privateKey) {
    return {
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
      projectId: FIREBASE_PROJECT_ID,
    };
  }

  return null;
}

const DEFAULT_SCOPES = [
  'https://www.googleapis.com/auth/identitytoolkit',
  'https://www.googleapis.com/auth/firebase',
  'https://www.googleapis.com/auth/datastore',
].join(' ');

// Singleton: Return existing admin app or initialize once
export function getAdminApp(): any {
  if (!adminApp) {
    const creds = getServiceAccountCredentials();
    if (creds) {
      adminApp = initializeApp({
        credential: cert(creds),
      }, 'admin');
    }
  }
  return adminApp;
}

export async function getGoogleAccessToken(
  clientEmail: string,
  privateKey: string,
  scope: string = DEFAULT_SCOPES
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(
    JSON.stringify({
      iss: clientEmail,
      scope,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  ).toString('base64url');

  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = signer.sign(privateKey, 'base64url');
  const jwt = `${signingInput}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
    signal: AbortSignal.timeout(5000),
  });

  const tokenData = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData?.error_description || 'فشل الحصول على رمز صلاحيات Firebase Admin');
  }
  return tokenData.access_token;
}
