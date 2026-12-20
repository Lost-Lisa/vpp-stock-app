import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { newId } from '../../lib/format';
import { pickPhoto } from '../../lib/photo';
import { usePhoto } from '../../lib/productPhoto';
import { useSubmit } from '../../lib/useSubmit';
import { baseName, batchOf, categoryOf, colourById, COLOURS, groupOf, PRODUCT_CATEGORIES, PRODUCT_GROUPS, PRODUCT_ICONS, standardOf } from '../../store/catalog';
import { useStore } from '../../store/store';
import { Product, ProductCategory, RateUnit } from '../../store/types';
import { PhIconName } from '../../theme/phIcons';
import { colors, radius, type } from '../../theme/tokens';
import { ChoiceRow, FieldLabel, TextField } from '../Fields';
import { Icon } from '../Icon';
import { ProductPhoto } from '../ProductPhoto';
import { ColourArt, tint } from '../ProductArt';
import { SelectField } from '../Fields';
import { Text } from '../Text';
import { Button, ErrorNote } from '../ui';
import { useSheets } from './SheetHost';
import { VIVID } from '../../theme/design';

const UNITS = [
  { id: 'pcs', label: 'pcs · नग' },
  { id: 'nos.', label: 'nos.' },
  { id: 'ft', label: 'ft · फुट' },
  { id: 'bag', label: 'bag · बोरी' },
];

/**
 * Admin: add a product or change one (names, colour, details, unit, low-stock level, rate, icon or
 * photo). `copyOf` starts a new colour of an existing product (same type, unit, rate, low level).
 */
export function ProductSheet({ product, copyOf, batchId: startBatch, onDone }: { product?: Product; copyOf?: Product; batchId?: string; onDone: () => void }) {
  const { saveProduct, env } = useStore();
  const sheets = useSheets();
  const isNew = !product;
  const from = product ?? copyOf;
  const baseHi = copyOf ? groupOf(copyOf).nameHi || baseName(copyOf.nameHi, copyOf.colour) : '';
  const baseEn = copyOf ? groupOf(copyOf).nameEn || baseName(copyOf.nameEn, copyOf.colour) : '';
  const [nameHi, setNameHi] = useState(product?.nameHi ?? baseHi);
  const [nameEn, setNameEn] = useState(product?.nameEn ?? baseEn);
  const [colour, setColour] = useState<string | undefined>(product?.colour);
  const [note, setNote] = useState(product?.note ?? '');
  const [unit, setUnit] = useState(from?.unit ?? 'pcs');
  const [category, setCategory] = useState<ProductCategory>(from ? categoryOf(from) : 'other');
  const [low, setLow] = useState(String(from?.lowStockAt ?? 100));
  const [rateUnit, setRateUnit] = useState<RateUnit>(from?.rateUnit ?? 'perPiece');
  const [rate, setRate] = useState(from?.defaultRate ? String(from.defaultRate) : '');
  const [icon, setIcon] = useState<string | undefined>(product?.icon);
  // group (Mug 1L …) and quality batch; '' = a new group named after this product
  const [groupId, setGroupId] = useState<string>(from ? groupOf(from).id : '');
  const group = PRODUCT_GROUPS.find((g) => g.id === groupId);
  const [batchId, setBatchId] = useState<string>(startBatch ?? (from ? batchOf(from).id : ''));
  const batches = group?.batches ?? [];
  const batch = batches.find((b) => b.id === batchId) ?? (group ? standardOf(group) : undefined);
  const pickColour = (id: string) => {
    const next = colour === id ? undefined : id;
    setColour(next);
    setError('');
    const c = colourById(next);
    // a new colour of an existing product: name it "<base> <colour>"
    if (copyOf && c) {
      setNameHi(`${baseHi} ${c.hi}`);
      setNameEn(`${baseEn} ${c.en}`);
      setNote(`${baseName(copyOf.note, copyOf.colour).replace(/[·\s]+$/, '')} · ${c.en.toLowerCase()}`);
    }
  };
  const [hidden, setHidden] = useState(!!product?.hidden);
  // undefined = keep, null = remove, string = new photo (data URL)
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const saved = usePhoto(photo === undefined ? product?.photoId : undefined);
  const shownPhoto = photo === undefined ? saved : photo;
  const [error, setError] = useState('');
  const submit = useSubmit();

  const choose = async (camera: boolean) => {
    try {
      const p = await pickPhoto(camera, { aspect: [4, 3], width: 320 });
      if (p) setPhoto(p);
    } catch {
      setError('फ़ोटो नहीं मिली · Could not open the photo');
    }
  };

  const save = async () => {
    if (!nameHi.trim() && !nameEn.trim()) return setError('नाम लिखें · Enter a name');
    if (copyOf && !colour) return setError('रंग चुनें · Pick the colour');
    const lowN = Number(low);
    const rateN = rate.trim() ? Number(rate) : 0;
    if (!Number.isFinite(lowN) || lowN < 0) return setError('कम स्टॉक की संख्या सही लिखें · Enter a valid low-stock level');
    if (!Number.isFinite(rateN) || rateN < 0) return setError('रेट सही लिखें · Enter a valid rate');
    const p: Product = {
      ...(product ?? { courses: 3 }),
      id: product?.id ?? `p-${newId().slice(0, 8)}`,
      nameHi: nameHi.trim() || nameEn.trim(),
      nameEn: nameEn.trim() || nameHi.trim(),
      note: note.trim(),
      unit,
      category,
      colour,
      lowStockAt: Math.round(lowN),
      rateUnit,
      defaultRate: rateN,
      icon,
      hidden: hidden || undefined,
      groupId: VIVID ? product?.groupId : group?.id,
      batchId: VIVID ? product?.batchId : group ? batch?.id : undefined,
    };
    if (await submit.run(() => saveProduct(p, photo))) onDone();
  };

  return (
    <>
      {env === 'test' ? <Text style={[type.small, styles.test]}>टेस्ट डेटा: यह बदलाव सिर्फ़ टेस्ट में होगा · Test data: this change stays in test</Text> : null}

      <View style={styles.preview}>
        {shownPhoto ? (
          <Image source={{ uri: shownPhoto }} style={styles.photo} resizeMode="cover" />
        ) : !VIVID && !icon && (photo === null || !product?.photoId) ? (
          <View style={[styles.photo, styles.iconBox, { backgroundColor: tint(colourById(colour)?.hex) }]}>
            <ColourArt key={colour ?? 'none'} category={category} colour={colour} size={84} />
          </View>
        ) : product && !icon && photo !== null ? (
          <ProductPhoto productId={product.id} width={120} height={90} />
        ) : (
          <View style={[styles.photo, styles.iconBox]}>
            <Icon name={(icon as PhIconName) ?? 'cube'} size={40} color={colors.mutedForeground} />
          </View>
        )}
        <View style={styles.photoBtns}>
          <Button variant="secondary" hi="फ़ोटो चुनें" en="Choose photo" onPress={() => choose(false)} />
          <Button variant="secondary" hi="फ़ोटो खींचें" en="Take photo" onPress={() => choose(true)} />
          {shownPhoto ? <Button variant="secondary" hi="फ़ोटो हटाएँ" en="Remove photo" onPress={() => setPhoto(null)} /> : null}
        </View>
      </View>

      <View style={styles.field}>
        <FieldLabel>आइकन (फ़ोटो न हो तो) · Icon (when there is no photo)</FieldLabel>
        <View style={styles.icons}>
          {PRODUCT_ICONS.map((n) => (
            <Pressable
              key={n}
              onPress={() => setIcon(icon === n ? undefined : n)}
              accessibilityRole="button"
              accessibilityLabel={n}
              accessibilityState={{ selected: icon === n }}
              style={[styles.iconPick, icon === n && styles.iconOn]}
            >
              <Icon name={n as PhIconName} size={22} color={icon === n ? colors.primary : colors.mutedForeground} />
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.field}>
        <FieldLabel>रंग · Colour</FieldLabel>
        <View style={styles.icons}>
          {COLOURS.map((c) => (
            <Pressable
              key={c.id}
              onPress={() => pickColour(c.id)}
              accessibilityRole="button"
              accessibilityLabel={c.en}
              accessibilityState={{ selected: colour === c.id }}
              style={[styles.swatchBox, colour === c.id && styles.iconOn]}
            >
              <View style={[styles.swatch, { backgroundColor: c.hex }]} />
              <Text style={type.small} numberOfLines={1}>{c.hi}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <TextField label="नाम हिंदी में · Name in Hindi" value={nameHi} onChangeText={(t) => { setNameHi(t); setError(''); }} maxLength={40} />
      <TextField label="नाम अंग्रेज़ी में · Name in English" value={nameEn} onChangeText={(t) => { setNameEn(t); setError(''); }} maxLength={40} />
      <TextField label="विवरण · Details (size, colour…)" value={note} onChangeText={setNote} maxLength={60} multiline hint="जैसे 1 लीटर · 96 mm" />
      <ChoiceRow label="किस तरह का · Type" value={category} options={PRODUCT_CATEGORIES.map((c) => ({ id: c.id, label: `${c.hi} · ${c.en}` }))} onChange={setCategory} />
      {VIVID ? null : (
      <SelectField
        label="समूह · Group (same item, other colours)"
        value={groupId}
        options={[
          { value: '', label: 'नया समूह (इसी नाम से) · New group (this name)' },
          ...PRODUCT_GROUPS.filter((g) => g.category === category || g.id === groupId).map((g) => ({ value: g.id, label: `${g.nameHi} · ${g.nameEn}` })),
        ]}
        onChange={(v) => {
          setGroupId(v);
          const g = PRODUCT_GROUPS.find((x) => x.id === v);
          setBatchId(g ? standardOf(g).id : '');
        }}
      />
      )}
      {!VIVID && batches.length > 1 ? (
        <ChoiceRow label="बैच (क्वालिटी) · Batch (quality)" value={batch?.id ?? ''} options={batches.map((b) => ({ id: b.id, label: b.nameHi ? `${b.nameHi} · ${b.name}` : b.name }))} onChange={setBatchId} />
      ) : null}
      <ChoiceRow label="इकाई · Unit" value={unit} options={UNITS.some((u) => u.id === unit) ? UNITS : [...UNITS, { id: unit, label: unit }]} onChange={setUnit} />
      <TextField label="कम स्टॉक कब मानें · Low stock below" value={low} onChangeText={setLow} numeric />
      <ChoiceRow
        label="रेट किस पर · Rate per"
        value={rateUnit}
        options={[
          { id: 'perPiece', label: 'एक नग · per piece' },
          { id: 'per1000', label: '1000 नग · per 1000' },
        ]}
        onChange={setRateUnit}
      />
      <TextField label="सुझाया रेट ₹ · Suggested rate" value={rate} onChangeText={setRate} numeric hint={!VIVID && group ? 'नए रंग को उसके बैच का रेट मिलेगा · a new colour gets its batch rate' : isNew ? 'रेट सूची में भी जुड़ेगा · also added to the price list' : 'रेट सूची अलग से बदलें · change the price list separately'} />
      {!VIVID && group && !isNew ? (
        <Button
          variant="secondary"
          hi="समूह और बैच बदलें"
          en="Edit group & batches"
          onPress={() => {
            onDone();
            setTimeout(() => sheets.open({ kind: 'group', group }), 250);
          }}
        />
      ) : null}

      {!isNew ? (
        <Pressable onPress={() => setHidden(!hidden)} accessibilityRole="switch" accessibilityState={{ checked: hidden }} style={styles.hideRow}>
          <View style={styles.flex}>
            <Text style={type.bodySemi}>छुपाएँ · Hide this product</Text>
            <Text style={type.small}>सूचियों से हटेगा, पुराना हिसाब रहेगा · Leaves lists; its history stays</Text>
          </View>
          <View style={[styles.track, hidden && styles.trackOn]}>
            <View style={[styles.knob, hidden && styles.knobOn]} />
          </View>
        </Pressable>
      ) : null}

      <ErrorNote message={error || submit.error} />
      <Button hi={isNew ? 'उत्पाद जोड़ें' : 'सेव करें'} en={isNew ? 'Add product' : 'Save'} onPress={save} disabled={submit.busy} />
      {product ? (
        <Button
          variant="secondary"
          hi="इसी का दूसरा रंग जोड़ें"
          en="Add another colour of this"
          style={styles.gapTop}
          onPress={() => {
            onDone();
            setTimeout(() => sheets.open({ kind: 'product', copyOf: product }), 250);
          }}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  test: { color: colors.warning },
  preview: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  photo: { width: 120, height: 90, borderRadius: radius.md, backgroundColor: colors.secondary },
  iconBox: { alignItems: 'center', justifyContent: 'center' },
  photoBtns: { flex: 1, gap: 8 },
  field: { gap: 6 },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconPick: { width: 44, height: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  iconOn: { borderColor: colors.primary, backgroundColor: colors.sage },
  swatchBox: { width: 58, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', gap: 4 },
  swatch: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.15)' },
  gapTop: { marginTop: 10 },
  hideRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  track: { width: 46, height: 28, borderRadius: 14, backgroundColor: colors.muted, padding: 3, borderWidth: 1, borderColor: colors.border },
  trackOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.card },
  knobOn: { transform: [{ translateX: 18 }] },
});
