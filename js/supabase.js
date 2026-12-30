// Único cliente de Supabase de toda la aplicación.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/** Devuelve data o lanza el error de Supabase. */
export async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm' };

/** Valida tipo/tamaño y sube a <carpeta>/<uuid>.<ext>. El bucket repite la validación en el servidor. */
export async function upload(bucket, folder, file, { video = false, maxMB = video ? 50 : bucket === 'profiles' ? 5 : 8 } = {}) {
  if (!EXT[file.type] || file.type.startsWith('video') !== video) throw new Error(video ? 'Usa un vídeo MP4 o WebM.' : 'Usa una imagen JPG, PNG o WebP.');
  if (file.size > maxMB * 1048576) throw new Error(`El archivo supera ${maxMB} MB.`);
  const path = `${folder}/${crypto.randomUUID()}.${EXT[file.type]}`;
  await q(supabase.storage.from(bucket).upload(path, file, { contentType: file.type }));
  return path;
}

export async function signedUrl(bucket, path) {
  if (!path) return null;
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

export const removeFile = (bucket, path) => path ? supabase.storage.from(bucket).remove([path]) : null;
