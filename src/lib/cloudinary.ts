export async function uploadToCloudinary(
  file: File,
  folder: string = 'alhadaf_lessons'
): Promise<{ url: string; publicId: string }> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('folder', folder);

  const response = await fetch('/api/cloudinary/upload', {
    method: 'POST',
    body: formData,
    signal: AbortSignal.timeout(30_000),
  });
  const data = await response.json();

  if (!response.ok || !data?.url) {
    throw new Error(data?.error || `تعذر رفع الملف (HTTP ${response.status}).`);
  }

  return {
    url: data.url,
    publicId: data.publicId || `cld_${Date.now()}`,
  };
}
