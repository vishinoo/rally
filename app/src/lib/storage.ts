import * as ImagePicker from 'expo-image-picker';

import { supabase } from './supabase';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;

/** Public URL for an avatar path in the `avatars` bucket. */
export function avatarUrl(path?: string | null): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  if (!url) return null;
  return `${url}/storage/v1/object/public/avatars/${path}`;
}

export async function pickImage(): Promise<ImagePicker.ImagePickerAsset | null> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 0.7,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  return res.assets[0];
}

async function upload(bucket: 'avatars' | 'proofs', path: string, asset: ImagePicker.ImagePickerAsset) {
  const body = await fetch(asset.uri).then((r) => r.arrayBuffer());
  const contentType = asset.mimeType ?? 'image/jpeg';
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType, upsert: true });
  if (error) throw new Error(error.message);
  return path;
}

function ext(asset: ImagePicker.ImagePickerAsset) {
  const m = (asset.mimeType ?? 'image/jpeg').split('/')[1];
  return m === 'jpeg' ? 'jpg' : m;
}

export function uploadAvatar(userId: string, asset: ImagePicker.ImagePickerAsset) {
  return upload('avatars', `${userId}/${Date.now()}.${ext(asset)}`, asset);
}

/** Proof images live at proofs/<challenge>/<user>/<file>, matching the storage RLS policy. */
export function uploadProof(challengeId: string, userId: string, asset: ImagePicker.ImagePickerAsset) {
  return upload('proofs', `${challengeId}/${userId}/${Date.now()}.${ext(asset)}`, asset);
}

export async function proofSignedUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('proofs').createSignedUrl(path, 60 * 10);
  return data?.signedUrl ?? null;
}
