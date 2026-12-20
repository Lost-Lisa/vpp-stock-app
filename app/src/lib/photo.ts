import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

/** Lets the person pick or take a photo and returns a small (~256px, ~30–60 KB) JPEG data URL. */
export async function pickPhoto(camera = false, shape: { aspect?: [number, number]; width?: number; crop?: boolean; quality?: number } = {}): Promise<string | null> {
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: shape.crop !== false, aspect: shape.aspect ?? [1, 1], quality: 1 };
  if (camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
  }
  const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.[0]) return null;
  const out = await manipulateAsync(res.assets[0].uri, [{ resize: { width: shape.width ?? 256 } }], {
    compress: shape.quality ?? 0.6,
    format: SaveFormat.JPEG,
    base64: true,
  });
  return out.base64 ? `data:image/jpeg;base64,${out.base64}` : null;
}

/**
 * A payment proof / slip photo, compressed for storage (under ~300 KB as a data URL, the rules allow 400 000 chars).
 * Web: a plain file input; `camera` opens the phone camera directly. Native: the image picker.
 */
export async function pickProof(camera = false): Promise<string | null> {
  if (typeof document === 'undefined') return pickPhoto(camera, { crop: false, width: 900, quality: 0.55 });
  const file = await new Promise<File | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (camera) input.setAttribute('capture', 'environment');
    input.onchange = () => resolve(input.files?.[0] ?? null);
    // closing the chooser without a file: nothing happens (no event in every browser), so this just stays pending
    input.click();
  });
  if (!file) return null;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not open this image'));
      i.src = url;
    });
    // shrink until it fits: smaller side and lower quality step by step
    for (const [w, q] of [[900, 0.6], [800, 0.5], [700, 0.45], [600, 0.4], [500, 0.35]] as const) {
      const scale = Math.min(1, w / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const out = canvas.toDataURL('image/jpeg', q);
      if (out.length <= 300000) return out;
    }
    throw new Error('Photo too large, try a screenshot instead');
  } finally {
    URL.revokeObjectURL(url);
  }
}
