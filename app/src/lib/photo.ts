import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

/** Lets the person pick or take a photo and returns a small (~256px, ~30–60 KB) JPEG data URL. */
export async function pickPhoto(camera = false, shape: { aspect?: [number, number]; width?: number } = {}): Promise<string | null> {
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: shape.aspect ?? [1, 1], quality: 1 };
  if (camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
  }
  const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.[0]) return null;
  const out = await manipulateAsync(res.assets[0].uri, [{ resize: { width: shape.width ?? 256 } }], {
    compress: 0.6,
    format: SaveFormat.JPEG,
    base64: true,
  });
  return out.base64 ? `data:image/jpeg;base64,${out.base64}` : null;
}
