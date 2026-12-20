import crypto from 'crypto';

const CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME;
const API_KEY = process.env.CLOUDINARY_API_KEY;
const API_SECRET = process.env.CLOUDINARY_API_SECRET;

function getBasicAuthHeader(): string {
  if (!CLOUD_NAME || !API_KEY || !API_SECRET) {
    throw new Error('Cloudinary server credentials are not configured.');
  }
  return `Basic ${Buffer.from(`${API_KEY}:${API_SECRET}`).toString('base64')}`;
}

export async function readJsonStore<T>(
  key: string,
  fallback: T,
  options: { throwOnError?: boolean } = {}
): Promise<T> {
  try {
    const publicId = `alhadaf_db/${key}.json`;
    const listRes = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/resources/raw/upload?prefix=${encodeURIComponent(publicId)}&max_results=5`,
      {
        headers: { Authorization: getBasicAuthHeader() },
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!listRes.ok) {
      if (options.throwOnError) throw new Error(`Cloudinary resource lookup failed with status ${listRes.status}.`);
      return fallback;
    }
    const listData = await listRes.json();
    const resources = Array.isArray(listData?.resources) ? listData.resources : [];
    const match = resources.find((r: any) => r.public_id === publicId);
    if (!match?.secure_url) return fallback;

    const fileRes = await fetch(match.secure_url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!fileRes.ok) {
      if (options.throwOnError) throw new Error(`Cloudinary file read failed with status ${fileRes.status}.`);
      return fallback;
    }
    return (await fileRes.json()) as T;
  } catch (err) {
    console.warn(`Cloudinary readJsonStore(${key}) warning:`, err);
    if (options.throwOnError) throw err;
    return fallback;
  }
}

export async function writeJsonStore<T>(key: string, data: T): Promise<boolean> {
  try {
    if (!CLOUD_NAME || !API_KEY || !API_SECRET) {
      throw new Error('Cloudinary server credentials are not configured.');
    }
    const publicId = `alhadaf_db/${key}.json`;
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = `invalidate=true&overwrite=true&public_id=${publicId}&timestamp=${timestamp}${API_SECRET}`;
    const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

    const formData = new FormData();
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    formData.append('file', blob, `${key}.json`);
    formData.append('api_key', API_KEY);
    formData.append('timestamp', String(timestamp));
    formData.append('public_id', publicId);
    formData.append('overwrite', 'true');
    formData.append('invalidate', 'true');
    formData.append('signature', signature);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/raw/upload`, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error(`Cloudinary writeJsonStore(${key}) failed:`, errText);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`Cloudinary writeJsonStore(${key}) error:`, err);
    return false;
  }
}

export async function uploadRemoteFileToCloudinary(
  remoteUrl: string,
  folder: string = 'alhadaf_receipts',
  resourceType: 'image' | 'raw' = 'image'
): Promise<string | null> {
  try {
    if (!CLOUD_NAME || !API_KEY || !API_SECRET) {
      throw new Error('Cloudinary server credentials are not configured.');
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = `folder=${folder}&timestamp=${timestamp}${API_SECRET}`;
    const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

    const formData = new FormData();
    formData.append('file', remoteUrl);
    formData.append('api_key', API_KEY);
    formData.append('timestamp', String(timestamp));
    formData.append('folder', folder);
    formData.append('signature', signature);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${resourceType}/upload`, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.secure_url || data?.url || null;
  } catch {
    return null;
  }
}
