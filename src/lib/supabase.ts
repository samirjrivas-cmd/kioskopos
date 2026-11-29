import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const SUPER_ADMIN_EMAIL = (
  (import.meta.env.VITE_SUPER_ADMIN_EMAIL as string | undefined)?.trim() ||
  'samirjrivas@gmail.com'
).toLowerCase();

export function isSuperAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().toLowerCase() === SUPER_ADMIN_EMAIL);
}

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('http')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

const STORAGE_BUCKET = 'kioskopos-assets';

function fileToCompressedDataUrl(file: File, maxSize = 600): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadImageAsset(
  file: File,
  folder: 'logos' | 'products',
  userId: string,
  useDemoMode: boolean
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Por favor selecciona un archivo de imagen válido (PNG, JPG, WebP).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('La imagen supera el límite de 5 MB.');
  }

  if (useDemoMode || !supabase) {
    return fileToCompressedDataUrl(file, folder === 'logos' ? 400 : 640);
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
  const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const filePath = `${userId}/${folder}/${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: true,
    });

  if (uploadError) {
    // Graceful fallback if storage bucket hasn't been created yet
    console.warn('Supabase Storage upload warning, falling back to compressed image:', uploadError.message);
    return fileToCompressedDataUrl(file, folder === 'logos' ? 400 : 640);
  }

  const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(filePath);
  return data.publicUrl;
}

const RECEIPTS_BUCKET = 'payment-receipts';

export async function uploadPaymentReceipt(
  file: File,
  userId: string,
  useDemoMode: boolean
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Por favor selecciona una imagen válida del comprobante (PNG, JPG, WebP).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('El comprobante supera el tamaño máximo de 5 MB.');
  }

  if (useDemoMode || !supabase) {
    return fileToCompressedDataUrl(file, 900);
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const filePath = `${userId}/receipts/${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: true,
    });

  if (uploadError) {
    console.warn('Supabase payment-receipts upload warning, falling back to compressed image:', uploadError.message);
    return fileToCompressedDataUrl(file, 900);
  }

  const { data } = supabase.storage.from(RECEIPTS_BUCKET).getPublicUrl(filePath);
  return data.publicUrl;
}
