// Picks the bags a quantity leaves in: suggested automatically (reserved bags first, full bags, then the
// nearest bag for the rest, topping up the last bag from loose pieces if bags run short). The person can
// drop a bag or add one by number / scanner.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { groupIN } from '../lib/format';
import { useBi } from '../lib/lang';
import { Bag, bagId, bagTagNo, BagPick, isContainer, parseBagNo, suggestBags } from '../store/bags';
import { ProductId } from '../store/types';
import { colors, radius, type } from '../theme/tokens';
import { TextField } from './Fields';
import { Icon } from './Icon';
import { Text } from './Text';
import { Chip } from './ui';

export interface BagChoice {
  picks: BagPick[];
  /** loose pieces (B2C only) */
  loose: number;
}

const sum = (c: BagChoice) => c.picks.reduce((s, p) => s + p.take, 0) + c.loose;

export function BagPicker({
  bags,
  productId,
  qty,
  owner,
  loose,
  allowLoose,
  exclude,
  value,
  onChange,
  mode = 'out',
}: {
  bags: Bag[];
  productId: ProductId;
  /** pieces wanted */
  qty: number;
  owner?: { kind: string; id: string };
  /** loose pieces of this product available (stock − in bags) */
  loose: number;
  /** B2C: loose pieces may go without a bag */
  allowLoose: boolean;
  /** bags already used by other lines */
  exclude?: string[];
  value: BagChoice;
  onChange: (c: BagChoice) => void;
  /** out = pieces leave now (partial takes allowed); reserve = whole bags are locked */
  mode?: 'out' | 'reserve';
}) {
  const bi = useBi();
  const [manual, setManual] = useState(false);
  const [topUp, setTopUp] = useState(true);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const key = `${productId}|${qty}|${topUp}|${allowLoose}|${(exclude ?? []).join(',')}|${bags.length}`;
  const last = useRef('');

  // automatic suggestion until the person changes the list
  const auto = useMemo(() => {
    const s = suggestBags(bags, productId, qty, { owner, loose: topUp && !allowLoose ? loose : 0, exclude });
    let picks = s.picks;
    if (mode === 'reserve') picks = picks.map((p) => ({ ...p, take: p.bag.qty + (p.topUp ?? 0), whole: true }));
    const looseOut = allowLoose ? Math.min(loose, Math.max(0, qty - picks.reduce((x, p) => x + p.take, 0))) : 0;
    return { picks, loose: looseOut };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, mode]);
  useEffect(() => {
    if (manual || last.current === key + mode) return;
    last.current = key + mode;
    onChange(auto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, manual]);

  const total = sum(value);
  const short = qty - total;
  const remove = (id: string) => {
    setManual(true);
    onChange({ ...value, picks: value.picks.filter((p) => p.bag.id !== id) });
  };
  const add = () => {
    const no = parseBagNo(code);
    const b = no ? bags.find((x) => x.no === no) : undefined;
    if (!b) return setErr(bi('बैग नहीं मिला', 'Bag not found'));
    if (isContainer(b)) return setErr(bi('कंटेनर नहीं, उसके बैग चुनें', 'Pick the bags inside the container'));
    if (b.status !== 'filled' || b.productId !== productId) return setErr(bi('इस बैग में यह माल नहीं', 'This bag does not hold this item'));
    if (b.lockedFor && !(owner && b.lockedFor.kind === owner.kind && b.lockedFor.id === owner.id)) return setErr(bi(`यह बैग ${b.lockedFor.customer} के लिए रखा है`, `Reserved for ${b.lockedFor.customer}`));
    if (value.picks.some((p) => p.bag.id === b.id) || exclude?.includes(b.id)) return setErr(bi('यह बैग पहले से चुना है', 'Already picked'));
    setErr('');
    setCode('');
    setManual(true);
    const need = Math.max(0, qty - total);
    const take = mode === 'reserve' ? b.qty : Math.min(b.qty, need || b.qty);
    onChange({ ...value, picks: [...value.picks, { bag: b, take, whole: take >= b.qty }] });
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.picks}>
        {value.picks.map((p) => (
          <View key={p.bag.id} style={[styles.pick, p.bag.lockedFor && styles.pickLocked]}>
            <Text style={styles.no}>{bagTagNo(p.bag)}</Text>
            <Text style={type.small}>
              {p.whole
                ? bi(`पूरा ${groupIN(p.take)}`, `whole ${groupIN(p.take)}`)
                : bi(`${groupIN(p.take)} / ${groupIN(p.bag.qty)} निकालें`, `take ${groupIN(p.take)} of ${groupIN(p.bag.qty)}`)}
              {p.topUp ? bi(` (+${p.topUp} खुले से)`, ` (+${p.topUp} from loose)`) : ''}
            </Text>
            <Pressable onPress={() => remove(p.bag.id)} accessibilityRole="button" accessibilityLabel={`Remove bag ${bagId(p.bag.no)}`} hitSlop={8}>
              <Icon name="x" size={14} color={colors.mutedForeground} />
            </Pressable>
          </View>
        ))}
        {value.loose ? (
          <View style={[styles.pick, styles.pickLoose]}>
            <Text style={type.small}>{bi(`खुले ${groupIN(value.loose)}`, `loose ${groupIN(value.loose)}`)}</Text>
          </View>
        ) : null}
        {!value.picks.length && !value.loose ? <Text style={type.small}>{bi('कोई बैग नहीं', 'No bags')}</Text> : null}
      </View>
      <Text style={[type.small, { color: short > 0 ? colors.warning : colors.success }]}>
        {short > 0
          ? bi(`${groupIN(total)} / ${groupIN(qty)} · ${groupIN(short)} कम`, `${groupIN(total)} of ${groupIN(qty)} · ${groupIN(short)} short`)
          : mode === 'reserve' && total > qty
            ? bi(`${groupIN(total)} रखे · ${groupIN(total - qty)} ज़्यादा (भेजते समय बचेंगे)`, `${groupIN(total)} reserved · ${groupIN(total - qty)} extra stay behind at dispatch`)
            : bi(`${groupIN(total)} पूरे ✓`, `${groupIN(total)} complete ✓`)}
      </Text>
      {!allowLoose && short > 0 && loose > 0 ? (
        <Chip tone={topUp ? 'ok' : 'neutral'} selected={topUp} label={bi(`आख़िरी बैग में खुले पीस डालें (${groupIN(loose)} खुले)`, `Top up the last bag from loose (${groupIN(loose)} loose)`)} onPress={() => { last.current = ''; setTopUp(!topUp); setManual(false); }} />
      ) : null}
      {!allowLoose && short > 0 && !value.picks.some((p) => p.whole) ? (
        <Text style={[type.small, { color: colors.warning }]}>{bi('B2B माल बैग में ही जाता है: पहले "बैग और टैग" में भरें', 'B2B goes only in bags: pack it first in Bags & tags')}</Text>
      ) : null}
      <View style={styles.addRow}>
        <View style={styles.flex}>
          <TextField label="बैग जोड़ें (स्कैन / नंबर) · Add bag (scan / no.)" value={code} onChangeText={setCode} onSubmit={add} placeholder="012" maxLength={20} error={err || undefined} />
        </View>
        <Chip tone="neutral" label={bi('जोड़ें', 'Add')} onPress={add} />
        {manual ? <Chip tone="neutral" label={bi('अपने आप', 'Auto')} onPress={() => { last.current = ''; setManual(false); }} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  picks: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  pickLocked: { borderColor: colors.primary, backgroundColor: colors.sage },
  pickLoose: { borderStyle: 'dashed' },
  no: { fontFamily: type.num.fontFamily, fontSize: 15, fontWeight: '800', color: colors.foreground },
  addRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
});
