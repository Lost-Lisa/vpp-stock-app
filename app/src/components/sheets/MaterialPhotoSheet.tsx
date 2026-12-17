// Admin: a real photo for a raw material (choose one or take it at the plant). Stored like product
// photos (productPhotos/{id}, downloaded once per phone) and linked in meta/materials.photos.
import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { backend } from '../../lib/backend';
import { useBi } from '../../lib/lang';
import { pickPhoto } from '../../lib/photo';
import { savePhoto, usePhoto } from '../../lib/productPhoto';
import { useSubmit } from '../../lib/useSubmit';
import { bumpMaterials, Material } from '../../store/materials';
import { colors, radius, type } from '../../theme/tokens';
import { Text } from '../Text';
import { Button, ErrorNote } from '../ui';

export function MaterialPhotoSheet({ material: m, onDone }: { material: Material; onDone: () => void }) {
  const bi = useBi();
  const submit = useSubmit();
  const saved = usePhoto(m.photoId);
  // undefined = keep, null = remove, string = new photo (data URL)
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const shown = photo === undefined ? saved : photo;

  const choose = async (camera: boolean) => {
    try {
      const p = await pickPhoto(camera, { aspect: [4, 3], width: 320 });
      if (p) setPhoto(p);
    } catch {
      setErr('फ़ोटो नहीं मिली · Could not open the photo');
    }
  };
  const save = async () => {
    if (photo === undefined) return onDone();
    const ok = await submit.run(async () => {
      const id = photo ? await savePhoto(photo) : '';
      // merge: only this material's photo changes
      await backend.commit([{ kind: 'set', col: 'meta', id: 'materials', data: { photos: { [m.id]: id } }, merge: true }]);
    });
    if (ok) {
      bumpMaterials();
      onDone();
    }
  };

  return (
    <>
      <Text style={[type.bodyBold, styles.name]}>{bi(m.nameHi, m.nameEn)}</Text>
      <View style={styles.photo}>{shown ? <Image source={{ uri: shown }} style={styles.img} resizeMode="cover" /> : <Text style={type.small}>{bi('अभी फ़ोटो नहीं', 'No photo yet')}</Text>}</View>
      <View style={styles.btns}>
        <Button variant="secondary" hi="फ़ोटो चुनें" en="Choose photo" onPress={() => choose(false)} style={styles.flex} />
        <Button variant="secondary" hi="फ़ोटो खींचें" en="Take photo" onPress={() => choose(true)} style={styles.flex} />
      </View>
      {shown ? <Button variant="secondary" hi="फ़ोटो हटाएँ" en="Remove photo" onPress={() => setPhoto(null)} style={styles.gap} /> : null}
      <ErrorNote message={err || submit.error} />
      <Button hi="सेव करें" en="Save photo" onPress={save} disabled={submit.busy} style={styles.gap} />
    </>
  );
}

const styles = StyleSheet.create({
  name: { marginBottom: 10 },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.secondary, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  img: { width: '100%', height: '100%' },
  btns: { flexDirection: 'row', gap: 10, marginTop: 12 },
  flex: { flex: 1 },
  gap: { marginTop: 10 },
});
