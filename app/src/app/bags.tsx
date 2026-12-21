// Bags: pack finished pieces into numbered, tagged bags; scan or type a number to open a bag and
// take pieces out (for a sale, back to loose, into another bag, or rejected), top it up, or send the
// whole bag with a sale (its number is then retired). Loose = product stock − pieces in bags.
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { QuickSale } from '../components/QuickSale';
import { Barcode } from '../components/Barcode';
import { CameraScan, cameraScanAvailable } from '../components/CameraScan';
import { ChoiceRow, SelectField, TextField } from '../components/Fields';
import { Icon } from '../components/Icon';
import { ProductIcon } from '../components/ProductIcon';
import { useBrand } from '../store/brand';
import { Area, BIN, useAreas, useMoveBags } from '../store/storage';
import { ColourArt } from '../components/ProductArt';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, ErrorNote, FadeIn, Label, SkeletonCard } from '../components/ui';
import { dataAttr } from '../components/WebPolish';
import { backend } from '../lib/backend';
import { bumpMaterials } from '../store/materials';
import { printDoc } from '../lib/printDoc';
import { groupIN, parseAmount } from '../lib/format';
import { useBi } from '../lib/lang';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { Bag, bagCode, baggedBy, bagId, bagTagNo, BagLogKind, historyOp, isContainer, ownerKey, parseBagNo, splitIntoBags, useBagActions, useBagHistory, useBags, useLockRepair } from '../store/bags';
import { colourById, groupOf, productById, visibleGroups } from '../store/catalog';
import { useOpenOrders, useOpenSales } from '../store/orders';
import { stockOf } from '../store/selectors';
import { deliveredOf, useStore } from '../store/store';
import { ProductId, RejectReason, Vehicle } from '../store/types';
import { colors, radius, type } from '../theme/tokens';
import { usePendingProduction } from '../store/approvals';

const hexOf = (pid: ProductId | null | undefined) => (pid ? colourById(productById(pid).colour)?.hex : undefined) ?? colors.faint;
/** [50, 50, 50, 30] → "3 × 50 + 30" */
const splitText = (split: number[]) => {
  const full = split.filter((x) => x === split[0]).length;
  const rest = split.slice(full);
  return [full > 1 ? `${full} × ${groupIN(split[0])}` : groupIN(split[0]), ...rest.map(groupIN)].join(' + ');
};
const bagNos = (bags: Bag[]) => bags.map((b) => bagTagNo(b)).join(' ');

export default function BagsScreen() {
  const bi = useBi();
  const { data } = useStore();
  const { can } = useAuth();
  const params = useLocalSearchParams<{ product?: string; bag?: string }>();
  const { bags, err } = useBags();
  const [open, setOpen] = useState<number | undefined>(params.bag ? parseBagNo(params.bag) : undefined);
  const [print, setPrint] = useState<number[] | undefined>(undefined);
  const [tab, setTab] = useState<'bags' | 'rooms' | 'reserved' | 'history'>('bags');
  const write = can('bags');
  const list = useMemo(() => bags ?? [], [bags]);
  const bagged = useMemo(() => baggedBy(list), [list]);
  const waiting = usePendingProduction();
  // production still waiting for approval cannot be packed
  const looseOf = (pid: ProductId) => Math.max(0, stockOf(data, pid) - (bagged[pid] ?? 0) - (waiting[pid] ?? 0));
  const empties = list.filter((b) => b.status === 'empty');
  const reserved = list.filter((b) => b.status === 'filled' && b.lockedFor);
  const openBag = open !== undefined ? list.find((b) => b.no === open) : undefined;
  // fix reservations broken before locks were enforced (once per load, by someone allowed to change locks)
  useLockRepair(bags);

  return (
    <Screen header={<ScreenHeader back eyebrow="बैग · Bags" title={bi('बैग और टैग', 'Bags & tags')} subtitle={bi('माल बैग में भरें, टैग छापें, स्कैन करके निकालें', 'Pack into bags, print tags, scan to take out')} />}>
      <ScanBar onBag={(no) => { setOpen(no); setPrint(undefined); }} known={list} />
      {open === undefined && !print ? (
        <View style={[styles.wrap, styles.gap]}>
          <Chip tone={tab === 'bags' ? 'ok' : 'neutral'} selected={tab === 'bags'} label={bi('बैग', 'Bags')} onPress={() => setTab('bags')} />
          <Chip tone={tab === 'rooms' ? 'ok' : 'neutral'} selected={tab === 'rooms'} label={bi('जगह / कमरे', 'Storage & rooms')} onPress={() => setTab('rooms')} />
          <Chip tone={tab === 'reserved' ? 'ok' : 'neutral'} selected={tab === 'reserved'} label={bi(`🔒 डिलीवरी बाकी (${reserved.filter((b) => !isContainer(b)).length})`, `🔒 Pending delivery (${reserved.filter((b) => !isContainer(b)).length})`)} onPress={() => setTab('reserved')} />
          <Chip tone={tab === 'history' ? 'ok' : 'neutral'} selected={tab === 'history'} label={bi('टैग इतिहास', 'Tag history')} onPress={() => setTab('history')} />
        </View>
      ) : null}
      {err ? <ErrorNote message={err} /> : null}
      {!bags ? (
        <SkeletonCard lines={4} style={styles.gap} />
      ) : print ? (
        <TagSheet nos={print} bags={list} onClose={() => setPrint(undefined)} />
      ) : open !== undefined ? (
        openBag ? (
          <BagDetail key={openBag.id} bag={openBag} bags={list} loose={openBag.productId ? looseOf(openBag.productId) : 0} write={write} onClose={() => setOpen(undefined)} onPrint={() => setPrint([openBag.no])} onOpen={setOpen} />
        ) : (
          <Card style={styles.gap}>
            <GoneNote no={open} />
            <Button variant="secondary" hi="वापस" en="Back to all bags" onPress={() => setOpen(undefined)} style={styles.gapS} />
          </Card>
        )
      ) : tab === 'rooms' ? (
        <Storage bags={list} write={write} onOpen={setOpen} />
      ) : tab === 'reserved' ? (
        <Reserved bags={list} onOpen={setOpen} onPrint={setPrint} />
      ) : tab === 'history' ? (
        <TagHistory onOpen={setOpen} />
      ) : (
        <>
          {write ? <PackCard bags={list} looseOf={looseOf} initial={params.product} onPacked={(nos) => setPrint(nos)} /> : null}
          <Overview bags={list} looseOf={looseOf} onOpen={setOpen} onPrint={setPrint} />
          <Card style={styles.gap}>
            <View style={styles.headRow}>
              <Label>{bi(`खाली बैग (${empties.length})`, `Empty bags (${empties.length})`)}</Label>
            </View>
            {empties.length ? (
              <View style={styles.tiles}>
                {empties.map((b) => (
                  <BagTile key={b.id} bag={b} onPress={() => setOpen(b.no)} />
                ))}
              </View>
            ) : (
              <Text style={type.small}>{bi('कोई खाली बैग नहीं। खाली हुए बैग यहाँ आते हैं और अगली बार पहले इन्हीं में भरा जाता है।', 'No empty bags. Bags that get emptied show here and are filled first next time.')}</Text>
            )}
            {write ? <AddEmpty bags={list} onAdded={setPrint} /> : null}
          </Card>
        </>
      )}
    </Screen>
  );
}

/** A number that is not in use: either never made, or a bag sent away with a sale. */
function GoneNote({ no }: { no: number }) {
  const bi = useBi();
  const [bag, setBag] = useState<Bag | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    backend
      .getDoc('bags', bagId(no))
      .then((d) => alive && setBag(d as unknown as Bag | null))
      .catch(() => alive && setBag(null));
    return () => {
      alive = false;
    };
  }, [no]);
  if (bag === undefined) return <SkeletonCard lines={1} />;
  if (!bag) return <EmptyNote hi={`बैग ${bagId(no)} नहीं मिला`} en={`There is no bag ${bagId(no)}`} />;
  const last = bag.log?.[bag.log.length - 1];
  return (
    <View style={styles.row}>
      <Icon name="truck" size={22} color={colors.primary} />
      <View style={styles.flex}>
        <Text style={type.bodySemi}>{bi(`बैग ${bagId(no)} ग्राहक के पास गया`, `Bag ${bagId(no)} went out with a sale`)}</Text>
        <Text style={type.small}>
          {`${bag.customer ?? ''}${last ? ` · ${new Date(last.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · ${last.qty} pcs` : ''}`}
        </Text>
        <Text style={type.small}>{bi('यह नंबर बंद है, दोबारा इस्तेमाल नहीं होगा', 'This number is retired and will not be reused')}</Text>
      </View>
    </View>
  );
}

// ───────────── scan / type a number ─────────────

function ScanBar({ onBag, known }: { onBag: (no: number) => void; known: Bag[] }) {
  const bi = useBi();
  const [code, setCode] = useState('');
  const [cam, setCam] = useState(false);
  const [err, setErr] = useState('');
  const go = (raw: string) => {
    const no = parseBagNo(raw);
    if (!no) return setErr(bi('बैग नंबर समझ नहीं आया', 'Could not read a bag number'));
    setErr('');
    setCode('');
    setCam(false);
    onBag(no);
  };
  return (
    <Card style={styles.gap}>
      <View style={styles.scanRow}>
        <View style={styles.flex}>
          <TextField label="बैग स्कैन करें या नंबर लिखें · Scan or type bag no." value={code} onChangeText={setCode} onSubmit={() => go(code)} placeholder="007" maxLength={20} error={err || undefined} />
        </View>
        <Button hi="खोलें" en="Open" onPress={() => go(code)} style={styles.scanBtn} />
      </View>
      {cameraScanAvailable() ? (cam ? <CameraScan onCode={go} onClose={() => setCam(false)} /> : <Button variant="secondary" hi="कैमरे से स्कैन" en="Scan with camera" onPress={() => setCam(true)} style={styles.gapS} />) : null}
      <Text style={[type.small, styles.gapS]}>
        {bi(`USB / ब्लूटूथ स्कैनर से सीधे इस खाने में स्कैन करें · ${known.length} बैग चालू`, `A USB / Bluetooth scanner can scan straight into this box · ${known.length} bags in use`)}
      </Text>
    </Card>
  );
}

// ───────────── pack ─────────────

function PackCard({ bags, looseOf, initial, onPacked }: { bags: Bag[]; looseOf: (p: ProductId) => number; initial?: string; onPacked: (nos: number[]) => void }) {
  const bi = useBi();
  const groups = visibleGroups();
  const actions = useBagActions();
  const submit = useSubmit();
  const first = (initial && productById(initial) ? initial : undefined) ?? groups[0]?.products[0]?.id ?? '';
  const [pid, setPid] = useState<string>(first);
  const g = groupOf(pid);
  const products = groups.find((x) => x.group.id === g.id)?.products ?? [];
  const loose = pid ? looseOf(pid) : 0;
  const [size, setSize] = useState(String(g.bagSize ?? ''));
  const [total, setTotal] = useState('');
  const choose = (id: string) => {
    setPid(id);
    setSize(String(groupOf(id).bagSize ?? ''));
    setTotal('');
  };
  const sizeN = Math.round(parseAmount(size));
  const totalN = total ? Math.round(parseAmount(total)) : loose;
  const split = splitIntoBags(Math.min(totalN, loose), sizeN);
  const empties = bags.filter((b) => b.status === 'empty').length;
  return (
    <Card style={styles.gap}>
      <Text style={type.h2}>{bi('बैग में भरें', 'Pack into bags')}</Text>
      <View style={styles.form}>
        {groups.length > 1 ? (
          <ChoiceRow value={g.id} options={groups.map((x) => ({ id: x.group.id, label: bi(x.group.nameHi, x.group.nameEn) }))} onChange={(v) => choose(groups.find((x) => x.group.id === v)?.products[0]?.id ?? '')} />
        ) : null}
        <View style={styles.wrap}>
          {products.map((x) => {
            const on = x.id === pid;
            const c = colourById(x.colour);
            return (
              <Pressable key={x.id} onPress={() => choose(x.id)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={x.nameEn} style={[styles.sw, on && { borderColor: c?.hex ?? colors.primary }]}>
                <View style={[styles.dot, { backgroundColor: c?.hex ?? colors.faint }]} />
                <Text style={type.chip}>{c ? bi(c.hi, c.en) : bi(x.nameHi, x.nameEn)}</Text>
                <Text style={[type.chip, { color: colors.mutedForeground }]}>{groupIN(looseOf(x.id))}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={type.bodySemi}>{bi(`खुले में: ${groupIN(loose)} पीस`, `Loose: ${groupIN(loose)} pcs`)}</Text>
        <View style={styles.two}>
          <View style={styles.flex}>
            <TextField label="एक बैग में पीस · Pieces per bag" value={size} onChangeText={setSize} numeric hint={g.bagSize ? undefined : bi('"समूह बदलें" में तय करें', 'set a default in Edit group')} />
          </View>
          <View style={styles.flex}>
            <TextField label="कितने पीस भरें · Pieces to pack" value={total} onChangeText={setTotal} numeric placeholder={String(loose)} />
          </View>
        </View>
        {split.length ? (
          <Text style={type.small}>
            {bi(
              `${split.length} बैग: ${splitText(split)}${empties ? ` · पहले ${Math.min(empties, split.length)} खाली बैग इस्तेमाल होंगे` : ''}`,
              `${split.length} bag(s): ${splitText(split)}${empties ? ` · ${Math.min(empties, split.length)} empty bag(s) reused first` : ''}`,
            )}
          </Text>
        ) : (
          <Text style={type.small}>{bi('खुले में कोई पीस नहीं', 'Nothing loose to pack')}</Text>
        )}
        <ErrorNote message={submit.error} />
        <Button
          hi="भरें और टैग बनाएँ"
          en="Pack & make tags"
          disabled={submit.busy || !split.length || !sizeN}
          onPress={() => submit.run(async () => onPacked(await actions.pack(pid, split, bags, loose)))}
        />
      </View>
    </Card>
  );
}

function AddEmpty({ bags, onAdded }: { bags: Bag[]; onAdded: (nos: number[]) => void }) {
  const actions = useBagActions();
  const submit = useSubmit();
  const [n, setN] = useState('');
  return (
    <View style={[styles.scanRow, styles.gapS]}>
      <View style={styles.flex}>
        <TextField label="नए खाली बैग जोड़ें · Add new empty bags" value={n} onChangeText={setN} numeric placeholder="5" error={submit.error || undefined} />
      </View>
      <Button variant="secondary" hi="जोड़ें" en="Add" disabled={submit.busy || !parseAmount(n)} onPress={() => submit.run(async () => onAdded(await actions.addEmpty(Math.round(parseAmount(n)), bags)))} style={styles.scanBtn} />
    </View>
  );
}

// ───────────── overview ─────────────

function BagTile({ bag, onPress, area, picked }: { bag: Bag; onPress: () => void; area?: string; picked?: boolean }) {
  const hex = hexOf(bag.productId);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={picked !== undefined ? { selected: picked } : undefined} accessibilityLabel={`Bag ${bagId(bag.no)}`} style={[styles.tile, bag.status === 'empty' && styles.tileEmpty, picked && styles.tilePicked]} {...dataAttr({ lift: '' })}>
      <View style={[styles.tileBand, { backgroundColor: bag.status === 'empty' ? colors.border : hex }]} />
      <Text style={styles.tileNo}>{bagTagNo(bag)}</Text>
      <Text style={type.small}>{isContainer(bag) ? '▣' : bag.status === 'empty' ? '—' : groupIN(bag.qty)}</Text>
      {bag.lockedFor ? (
        <Text style={styles.tileLock} numberOfLines={1}>
          {`🔒 ${bag.lockedFor.customer}`}
        </Text>
      ) : null}
      {area ? (
        <Text style={styles.tileLock} numberOfLines={1}>
          {bag.area === 'bin' ? '🗑 Bin' : `📍 ${area}`}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Where bags are kept: firm-named rooms/racks plus the Dustbin / Recycle area. Pick bags, move them. */
function Storage({ bags, write, onOpen }: { bags: Bag[]; write: boolean; onOpen: (no: number) => void }) {
  const bi = useBi();
  const { areas, active, nameOf, save } = useAreas();
  const move = useMoveBags();
  const submit = useSubmit();
  const [where, setWhere] = useState<string>('all');
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [to, setTo] = useState('');
  const [newName, setNewName] = useState('');
  const [manage, setManage] = useState(false);
  if (!areas) return <SkeletonCard lines={4} style={styles.gap} />;
  const live = bags.filter((b) => b.status !== 'gone' && !b.inside);
  const known = new Set([...active.map((a) => a.id), BIN.id]);
  const inArea = (id: string) => live.filter((b) => (id === 'none' ? !b.area || !known.has(b.area) : b.area === id));
  const order = (l: Bag[]) =>
    l.slice().sort((a, b) => (groupOf(a.productId ?? '').id ?? '').localeCompare(groupOf(b.productId ?? '').id ?? '') || (a.productId ?? '').localeCompare(b.productId ?? '') || a.no - b.no);
  const shown = order(where === 'all' ? live : inArea(where));
  const spots: { id: string; label: string }[] = [
    { id: 'all', label: bi(`सब (${live.length})`, `All (${live.length})`) },
    { id: 'none', label: bi(`बिना जगह (${inArea('none').length})`, `Not placed (${inArea('none').length})`) },
    ...active.map((a) => ({ id: a.id, label: `${a.name} (${inArea(a.id).length})` })),
    { id: BIN.id, label: bi(`🗑 कूड़ा / रीसायकल (${inArea(BIN.id).length})`, `🗑 Dustbin / Recycle (${inArea(BIN.id).length})`) },
  ];
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const doMove = () =>
    submit.run(async () => {
      const target = to === 'none' ? null : to;
      await move(bags.filter((b) => picked.includes(b.id)), target, target ? nameOf(target) : '', bags);
      setPicked([]);
      setPicking(false);
    });
  const addArea = () =>
    submit.run(async () => {
      const name = newName.trim().slice(0, 40);
      if (!name) return;
      const id = `a${Date.now().toString(36)}`;
      await save([...(areas ?? []), { id, name, active: true }]);
      setNewName('');
    });
  const dropArea = (a: Area) =>
    submit.run(async () => {
      if (inArea(a.id).length) throw new Error(bi('पहले इस जगह के बैग कहीं और रखें', 'Move the bags out of this place first'));
      await save((areas ?? []).map((x) => (x.id === a.id ? { ...x, active: false } : x)));
      if (where === a.id) setWhere('all');
    });

  return (
    <>
      <Card style={styles.gap}>
        <View style={styles.headRow}>
          <Text style={[type.h2, styles.flex]}>{bi('बैग कहाँ रखे हैं', 'Where the bags are')}</Text>
          {write ? <Chip label={bi('जगहें', 'Places')} tone={manage ? 'ok' : 'neutral'} selected={manage} onPress={() => setManage(!manage)} /> : null}
        </View>
        {manage ? (
          <View style={styles.gapS}>
            {active.map((a) => (
              <View key={a.id} style={styles.row}>
                <Text style={[type.bodySemi, styles.flex]}>{`📍 ${a.name}`}</Text>
                <Chip tone="neutral" label={bi('हटाएँ', 'Remove')} onPress={() => dropArea(a)} />
              </View>
            ))}
            <Text style={type.small}>{bi('🗑 कूड़ा / रीसायकल हमेशा रहता है: यहाँ के बैग बिक्री में अपने-आप नहीं चुने जाते।', '🗑 Dustbin / Recycle is always there: bags in it are never auto-picked for a sale.')}</Text>
            <View style={styles.row}>
              <View style={styles.flex}>
                <TextField label="नई जगह · New place (e.g. Storage 1, Godown, Rack A)" value={newName} onChangeText={setNewName} maxLength={40} />
              </View>
              <Button hi="जोड़ें" en="Add" onPress={addArea} disabled={submit.busy || !newName.trim()} />
            </View>
          </View>
        ) : null}
        <View style={[styles.wrap, styles.gapS]}>
          {spots.map((x) => (
            <Chip key={x.id} label={x.label} tone={where === x.id ? 'ok' : 'neutral'} selected={where === x.id} onPress={() => { setWhere(x.id); setPicked([]); }} />
          ))}
        </View>
        {write ? (
          <View style={[styles.wrap, styles.gapS]}>
            <Chip label={picking ? bi('चुनना बंद', 'Stop picking') : bi('बैग चुनें और रखें', 'Pick bags to move')} tone={picking ? 'ok' : 'neutral'} selected={picking} onPress={() => { setPicking(!picking); setPicked([]); }} />
            {picking ? <Chip label={bi('सब चुनें', 'Pick all shown')} onPress={() => setPicked(shown.map((b) => b.id))} /> : null}
          </View>
        ) : null}
        {picking && picked.length ? (
          <View style={styles.gapS}>
            <SelectField
              label={bi(`${picked.length} बैग यहाँ रखें`, `Put ${picked.length} bag(s) in`)}
              value={to}
              onChange={setTo}
              options={[{ value: '', label: '— चुनें · choose' }, ...active.map((a) => ({ value: a.id, label: `📍 ${a.name}` })), { value: BIN.id, label: '🗑 Dustbin / Recycle' }, { value: 'none', label: bi('बिना जगह', 'No place') }]}
            />
            <Button hi="रखें" en="Move bags" onPress={doMove} disabled={submit.busy || !to} style={styles.gapS} />
          </View>
        ) : null}
        <ErrorNote message={submit.error} />
      </Card>
      <Card style={styles.gap}>
        {shown.length ? (
          <View style={styles.tiles}>
            {shown.map((b) => (
              <BagTile key={b.id} bag={b} area={where === 'all' ? nameOf(b.area) : undefined} picked={picking ? picked.includes(b.id) : undefined} onPress={() => (picking ? toggle(b.id) : onOpen(b.no))} />
            ))}
          </View>
        ) : (
          <EmptyNote hi="यहाँ कोई बैग नहीं" en="No bags here" />
        )}
      </Card>
    </>
  );
}

/** Where one bag is kept, with a quick move. */
function PlaceRow({ bag, write }: { bag: Bag; write: boolean }) {
  const bi = useBi();
  const { active, nameOf } = useAreas();
  const move = useMoveBags();
  const submit = useSubmit();
  const here = bag.area ?? '';
  return (
    <View style={styles.gapS}>
      <Text style={[type.bodySemi, bag.area === 'bin' ? { color: colors.destructive } : null]}>
        {bag.area === 'bin' ? bi('🗑 कूड़ा / रीसायकल में', '🗑 In Dustbin / Recycle') : bag.area ? `📍 ${nameOf(bag.area)}` : bi('📍 जगह तय नहीं', '📍 No place set')}
      </Text>
      {write ? (
        <SelectField
          label={bi('जगह बदलें', 'Move to')}
          value={here}
          onChange={(v) => submit.run(() => move([bag], v || null, v ? nameOf(v) : ''))}
          options={[{ value: '', label: bi('बिना जगह', 'No place') }, ...active.map((a) => ({ value: a.id, label: `📍 ${a.name}` })), { value: BIN.id, label: '🗑 Dustbin / Recycle' }]}
        />
      ) : null}
      <ErrorNote message={submit.error} />
    </View>
  );
}

/** Bags reserved per customer (order or sale), with their container. */
function Reserved({ bags, onOpen, onPrint }: { bags: Bag[]; onOpen: (no: number) => void; onPrint: (nos: number[]) => void }) {
  const bi = useBi();
  const { can } = useAuth();
  const seeSales = can('sales') || can('seeMoney') || can('payments') || can('deliver');
  // packed bags stay locked to the customer until delivered; show whether the order / bill is still under approval
  const sales = useOpenSales(seeSales);
  const orders = useOpenOrders(seeSales);
  const stateOf = (lock: { kind: string; id: string }) => {
    const ap = lock.kind === 'sale' ? sales?.find((x) => x.id === lock.id)?.approval : orders?.find((x) => x.id === lock.id)?.approval;
    if (ap === 'pending') return bi('⏳ मंज़ूरी बाकी · बैग लॉक, अभी नहीं भेज सकते', '⏳ Under approval · bags locked, cannot leave yet');
    return lock.kind === 'sale' ? bi('🚚 मंज़ूर · भेजने को तैयार', '🚚 Approved · ready to deliver') : bi('ऑर्डर मंज़ूर · बिल बनना बाकी', 'Order approved · bill not made yet');
  };
  const owners = new Map<string, Bag[]>();
  for (const b of bags) if (b.status === 'filled' && b.lockedFor) owners.set(ownerKey(b.lockedFor), [...(owners.get(ownerKey(b.lockedFor)) ?? []), b]);
  if (!owners.size)
    return (
      <Card style={styles.gap}>
        <EmptyNote hi="कोई बैग किसी ग्राहक के लिए नहीं रखा" en="No bags are reserved for a customer" />
        <Text style={[type.small, styles.gapS]}>{bi('ऑर्डर पेज पर "बैग पैक करें" से बैग रखें', 'Reserve bags with "Pack bags" on an open order')}</Text>
      </Card>
    );
  return (
    <>
      {[...owners.values()].map((list) => {
        const lock = list[0].lockedFor!;
        const box = list.find(isContainer);
        const inner = list.filter((b) => !isContainer(b));
        const byProduct = new Map<string, number>();
        for (const b of inner) if (b.productId) byProduct.set(b.productId, (byProduct.get(b.productId) ?? 0) + b.qty);
        return (
          <Card key={ownerKey(lock)} style={styles.gap}>
            <View style={styles.headRow}>
              <Icon name="tote" size={22} color={colors.primary} />
              <View style={styles.flex}>
                <Text style={type.h2}>{`🔒 ${lock.customer}`}</Text>
                <Text style={[type.bodySemi, { color: colors.warning }]}>{stateOf(lock)}</Text>
                <Text style={type.small}>{lock.kind === 'order' ? bi('खुला ऑर्डर · बिक्री नहीं हुई', 'Open order · not sold yet') : bi('बिक्री बुक · डिलीवरी बाकी', 'Sale booked · waiting for delivery')}</Text>
              </View>
              {box ? <Chip tone="ok" label={bi(`कंटेनर ${bagId(box.no)}`, `Container ${bagId(box.no)}`)} onPress={() => onOpen(box.no)} /> : null}
            </View>
            {[...byProduct.entries()].map(([pid, q]) => (
              <View key={pid} style={styles.row}>
                <View style={[styles.dot, { backgroundColor: hexOf(pid) }]} />
                <Text style={[type.body, styles.flex]}>{bi(productById(pid).nameHi, productById(pid).nameEn)}</Text>
                <Text style={type.num}>{groupIN(q)}</Text>
              </View>
            ))}
            <View style={styles.tiles}>
              {inner.map((b) => (
                <BagTile key={b.id} bag={b} onPress={() => onOpen(b.no)} />
              ))}
              <Pressable onPress={() => onPrint(list.map((b) => b.no))} accessibilityRole="button" accessibilityLabel="Print tags" style={[styles.tile, styles.tilePrint]}>
                <Icon name="printer" size={20} color={colors.primary} />
                <Text style={type.small}>{bi('टैग', 'Tags')}</Text>
              </Pressable>
            </View>
          </Card>
        );
      })}
    </>
  );
}

/** Every bag movement ever (latest 300), filtered by bag number or customer. */
function TagHistory({ onOpen }: { onOpen: (no: number) => void }) {
  const bi = useBi();
  const moves = useBagHistory();
  const [q, setQ] = useState('');
  const no = parseBagNo(q);
  const text = q.trim().toLowerCase();
  const list = (moves ?? []).filter((m) => !text || (no && m.no === no) || m.customer?.toLowerCase().includes(text) || m.ref?.toLowerCase().includes(text));
  return (
    <Card style={styles.gap}>
      <TextField label="बैग नंबर या ग्राहक · Bag no. or customer" value={q} onChangeText={setQ} placeholder="007 / Sharma" maxLength={40} />
      {!moves ? <SkeletonCard lines={3} /> : null}
      {moves && !list.length ? <Text style={[type.small, styles.gapS]}>{bi('कुछ नहीं मिला', 'Nothing found')}</Text> : null}
      {list.map((m) => {
        const t = LOG_TEXT[m.kind] ?? { hi: m.kind, en: m.kind, sign: '' };
        const d = new Date(m.at);
        return (
          <View key={m.id} style={styles.row}>
            <Pressable onPress={() => onOpen(m.no)} accessibilityRole="button" accessibilityLabel={`Bag ${bagId(m.no)}`} style={styles.histNo}>
              <Text style={styles.histNoText}>{bagId(m.no)}</Text>
            </Pressable>
            <View style={styles.flex}>
              <Text style={type.body} numberOfLines={1}>
                {bi(t.hi, t.en)}
                {m.productId ? <Text style={type.small}>{`  ${bi(productById(m.productId).nameHi, productById(m.productId).nameEn)}`}</Text> : null}
              </Text>
              <Text style={type.small} numberOfLines={1}>
                {`${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · ${m.byName}${m.customer ? ` · ${m.customer}` : ''}${m.ref ? ` · ${m.ref}` : ''}${m.note && m.note !== m.customer ? ` · ${m.note}` : ''}`}
              </Text>
            </View>
            <Text style={type.num}>{m.qty ? `${t.sign}${groupIN(m.qty)}` : ''}</Text>
          </View>
        );
      })}
    </Card>
  );
}

function Overview({ bags, looseOf, onOpen, onPrint }: { bags: Bag[]; looseOf: (p: ProductId) => number; onOpen: (no: number) => void; onPrint: (nos: number[]) => void }) {
  const bi = useBi();
  const groups = visibleGroups();
  const filled = bags.filter((b) => b.status === 'filled');
  return (
    <>
      {groups.map(({ group, products }, gi) => {
        const rows = products.map((p) => ({ p, list: filled.filter((b) => b.productId === p.id), loose: looseOf(p.id) })).filter((r) => r.list.length || r.loose);
        if (!rows.length) return null;
        const inBags = rows.reduce((s, r) => s + r.list.reduce((t, b) => t + b.qty, 0), 0);
        return (
          <FadeIn key={group.id} delay={40 * gi}>
            <Card style={styles.gap}>
              <View style={styles.headRow}>
                <ColourArt category={group.category} colour={rows[0].p.colour} size={40} />
                <View style={styles.flex}>
                  <Text style={type.h2}>{bi(group.nameHi, group.nameEn)}</Text>
                  <Text style={type.small}>{bi(`${rows.reduce((s, r) => s + r.list.length, 0)} बैग · ${groupIN(inBags)} पीस बैग में`, `${rows.reduce((s, r) => s + r.list.length, 0)} bags · ${groupIN(inBags)} pcs in bags`)}</Text>
                </View>
              </View>
              {rows.map(({ p, list, loose }) => {
                const c = colourById(p.colour);
                return (
                  <View key={p.id} style={styles.prodBlock}>
                    <View style={styles.row}>
                      <View style={[styles.dot, { backgroundColor: c?.hex ?? colors.faint }]} />
                      <Text style={[type.bodySemi, styles.flex]} numberOfLines={1}>
                        {c ? bi(c.hi, c.en) : bi(p.nameHi, p.nameEn)}
                        <Text style={type.small}>{bi(`  · ${list.length} बैग`, `  · ${list.length} bag${list.length === 1 ? '' : 's'}`)}{list.length ? ` ${bagNos(list)}` : ''}</Text>
                      </Text>
                      <Text style={type.small}>{bi(`खुले ${groupIN(loose)}`, `loose ${groupIN(loose)}`)}</Text>
                    </View>
                    {list.length ? (
                      <View style={styles.tiles}>
                        {list.map((b) => (
                          <BagTile key={b.id} bag={b} onPress={() => onOpen(b.no)} />
                        ))}
                        <Pressable onPress={() => onPrint(list.map((b) => b.no))} accessibilityRole="button" accessibilityLabel="Print tags" style={[styles.tile, styles.tilePrint]}>
                          <Icon name="printer" size={20} color={colors.primary} />
                          <Text style={type.small}>{bi('टैग', 'Tags')}</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </Card>
          </FadeIn>
        );
      })}
      {!filled.length ? (
        <Card style={styles.gap}>
          <EmptyNote hi="अभी कोई भरा बैग नहीं" en="No filled bags yet" />
        </Card>
      ) : null}
    </>
  );
}

// ───────────── one bag ─────────────

type Action = 'quick' | 'sale' | 'loose' | 'move' | 'reject' | 'topup' | 'release';
const LOG_TEXT: Record<BagLogKind, { hi: string; en: string; sign: string }> = {
  pack: { hi: 'भरा', en: 'Packed', sign: '+' },
  topup: { hi: 'और डाला', en: 'Topped up', sign: '+' },
  unpack: { hi: 'खुले में निकाला', en: 'To loose', sign: '−' },
  'move-in': { hi: 'दूसरे बैग से आया', en: 'From bag', sign: '+' },
  'move-out': { hi: 'दूसरे बैग में', en: 'To bag', sign: '−' },
  sale: { hi: 'बिक्री', en: 'Sale', sign: '−' },
  reject: { hi: 'रिजेक्ट', en: 'Rejected', sign: '−' },
  empty: { hi: 'खाली किया', en: 'Emptied', sign: '−' },
  deleted: { hi: 'बैग हटाया (एडमिन)', en: 'Bag deleted (admin)', sign: '' },
  gone: { hi: 'पूरा बैग ग्राहक को', en: 'Whole bag to customer', sign: '−' },
  lock: { hi: 'ग्राहक के लिए रखा', en: 'Reserved for customer', sign: '' },
  unlock: { hi: 'रखा हटाया (वापस स्टॉक)', en: 'Released to stock', sign: '' },
  into: { hi: 'कंटेनर में बैग जोड़े', en: 'Bags put in container', sign: '+' },
  container: { hi: 'कंटेनर बना', en: 'Container made', sign: '' },
  place: { hi: 'जगह बदली', en: 'Moved to', sign: '' },
};

function BagDetail({ bag, bags, loose, write, onClose, onPrint, onOpen }: { bag: Bag; bags: Bag[]; loose: number; write: boolean; onClose: () => void; onPrint: () => void; onOpen: (no: number) => void }) {
  const bi = useBi();
  const { can, isAdmin } = useAuth();
  const [sureDel, setSureDel] = useState(false);
  // admin only: the tag goes away; pieces inside stay in stock as loose, bags inside a container come out
  const removeBag = () =>
    submit.run(async () => {
      const a = actions.actor();
      await backend.commit([
        { kind: 'delete', col: 'bags', id: bag.id },
        ...bags.filter((k) => k.inside === bag.no).map((k) => ({ kind: 'update' as const, col: 'bags', id: k.id, data: { inside: null } })),
        historyOp(a, bag.no, { kind: 'deleted', qty: bag.qty, productId: bag.productId, customer: bag.lockedFor?.customer, note: bag.qty ? `${bag.qty} pcs → loose` : undefined }),
      ]);
      bumpMaterials();
      onClose();
    });
  const actions = useBagActions();
  const submit = useSubmit();
  // a sale under approval cannot take goods yet
  const sales = useOpenSales(can('sales'))?.filter((x) => x.approval !== 'pending' && x.approval !== 'rejected');
  const p = bag.productId ? productById(bag.productId) : undefined;
  const hex = hexOf(bag.productId);
  const [act, setAct] = useState<Action>(bag.lockedFor ? (can('deliver') && !isContainer(bag) ? 'sale' : 'release') : can('billing') ? 'quick' : can('deliver') ? 'sale' : 'loose');
  const [qty, setQty] = useState('');
  const [saleId, setSaleId] = useState('');
  const [vehicle, setVehicle] = useState<Vehicle>('self');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState<RejectReason>('breakage');
  const [done, setDone] = useState('');
  const lock = bag.lockedFor;
  const forBag = (sales ?? []).filter((s) => s.productId === bag.productId && s.qty - deliveredOf(s) > 0 && (!lock || (lock.kind === 'sale' && lock.id === s.id)));
  const history = useBagHistory(bag.no);
  const kids = isContainer(bag) ? bags.filter((b) => b.inside === bag.no && b.status === 'filled') : [];
  const sale = forBag.find((s) => s.id === saleId) ?? forBag[0];
  const left = sale ? sale.qty - deliveredOf(sale) : 0;
  const n = Math.round(parseAmount(qty));
  // a reserved bag only goes out on its own sale, or is released by an approver (with a reason)
  const releaser = can('approve') || can('apOrders') || can('apSales');
  const actionsList: { id: Action; label: string }[] = lock
    ? [
        ...(can('deliver') && !isContainer(bag) ? [{ id: 'sale' as Action, label: bi('बिक्री के लिए', 'For its sale') }] : []),
        ...(releaser ? [{ id: 'release' as Action, label: bi('रिज़र्व छोड़ें', 'Release reservation') }] : []),
      ]
    : [
    ...(can('billing') ? [{ id: 'quick' as Action, label: bi('तुरंत बिक्री', 'Quick sale') }] : []),
    ...(can('deliver') ? [{ id: 'sale' as Action, label: bi('बिक्री के लिए', 'For a sale') }] : []),
    { id: 'loose', label: bi('खुले में', 'To loose') },
    { id: 'move', label: bi('दूसरे बैग में', 'To another bag') },
    ...(can('production') || can('stockAdd') ? [{ id: 'reject' as Action, label: bi('रिजेक्ट', 'Reject') }] : []),
    { id: 'topup', label: bi('और भरें', 'Top up') },
  ];
  const [why, setWhy] = useState('');
  const run = (f: () => Promise<unknown>, msg: string) =>
    submit.run(async () => {
      await f();
      setDone(msg);
      setQty('');
    });

  return (
    <FadeIn>
      <Card style={styles.gap}>
        <View style={styles.headRow}>
          <View style={[styles.bigTag, { borderColor: hex }]}>
            <Text style={styles.bigNo}>{bagTagNo(bag)}</Text>
            <Text style={[type.chip, { color: colors.mutedForeground }]}>{bi('बैग', 'BAG')}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={type.h2}>{isContainer(bag) ? bi(`कंटेनर · ${bag.customer ?? ''}`, `Container · ${bag.customer ?? ''}`) : p ? bi(p.nameHi, p.nameEn) : bi('खाली बैग', 'Empty bag')}</Text>
            {lock ? (
              <Text style={[type.bodySemi, { color: colors.primary }]}>
                {lock.kind === 'order' ? bi(`🔒 ${lock.customer} के ऑर्डर के लिए रखा · बिक्री नहीं`, `🔒 Reserved for ${lock.customer}'s order · not sold`) : bi(`🔒 ${lock.customer} की बिक्री के लिए`, `🔒 For ${lock.customer}'s booked sale`)}
              </Text>
            ) : null}
            {bag.inside ? <Text style={type.small}>{bi(`कंटेनर ${bagId(bag.inside)} में`, `Inside container ${bagId(bag.inside)}`)}</Text> : null}
            {bag.status !== 'gone' ? <PlaceRow bag={bag} write={write} /> : null}
            <Text style={type.small}>{bag.status === 'filled' ? bi(`${groupIN(bag.qty)} पीस अंदर`, `${groupIN(bag.qty)} pcs inside`) : bi('किसी भी माल में भर सकते हैं', 'Can be filled with any product')}</Text>
            {p ? <Text style={type.small}>{bi(`इस रंग के खुले पीस: ${groupIN(loose)}`, `Loose pieces of this colour: ${groupIN(loose)}`)}</Text> : null}
          </View>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
            <Icon name="x" size={22} color={colors.mutedForeground} />
          </Pressable>
        </View>
        <View style={styles.barWrap}>
          <Barcode value={bagCode(bag.no)} height={48} module={1.6} />
        </View>
        <View style={styles.actions}>
          <Button variant="secondary" hi="टैग छापें" en="Print tag" onPress={onPrint} style={styles.flex} />
          {isAdmin ? (
            <Button
              variant={sureDel ? 'danger' : 'secondary'}
              hi={sureDel ? 'पक्का? हटाएँ' : 'बैग हटाएँ'}
              en={sureDel ? 'Sure? Delete' : 'Delete bag'}
              disabled={submit.busy}
              onPress={() => (sureDel ? removeBag() : setSureDel(true))}
              style={styles.flex}
            />
          ) : null}
        </View>
      </Card>

      {done ? (
        <View style={styles.done}>
          <Icon name="check-circle" size={18} color={colors.success} />
          <Text style={[type.bodySemi, { color: colors.success }]}>{done}</Text>
        </View>
      ) : null}

      {kids.length ? (
        <Card style={styles.gap}>
          <Label>{bi(`इसमें ${kids.length} बैग`, `${kids.length} bags inside`)}</Label>
          <View style={styles.tiles}>
            {kids.map((b) => (
              <BagTile key={b.id} bag={b} onPress={() => onOpen(b.no)} />
            ))}
          </View>
          <Text style={[type.small, styles.gapS]}>{bi('बिल बनाते समय ये बैग अपने आप चुने जाते हैं; सब जाने पर कंटेनर भी जाता है।', 'These bags are picked first when the bill is made; the container goes when all of them go.')}</Text>
        </Card>
      ) : null}

      {write && bag.status === 'filled' && (!isContainer(bag) || lock) && actionsList.length ? (
        <Card style={styles.gap}>
          <Text style={type.h2}>{bi('पीस निकालें / डालें', 'Take out / put in')}</Text>
          <View style={styles.form}>
            <ChoiceRow value={act} options={actionsList} onChange={(v) => { setAct(v as Action); setDone(''); }} />
            {act === 'quick' ? (
              <QuickSale bag={bag} bags={bags} />
            ) : act === 'sale' ? (
              lock?.kind === 'order' ? (
                <Text style={type.small}>{bi('यह बैग खुले ऑर्डर के लिए रखा है: ऑर्डर पेज पर "बिल बनाएँ" से भेजें।', 'This bag is reserved for an open order: send it with "Make bill" on the order.')}</Text>
              ) : sales === undefined ? (
                <SkeletonCard lines={2} />
              ) : forBag.length === 0 ? (
                <Text style={type.small}>{bi('इस माल की कोई बुक बिक्री बाकी नहीं। पहले बिक्री बुक करें (या ऑर्डर को बिक्री में बदलें)।', 'No booked sale of this product is waiting. Book a sale first (or confirm an order as sale).')}</Text>
              ) : (
                <>
                  <View style={styles.wrap}>
                    {forBag.map((s) => (
                      <Chip key={s.id} tone={sale?.id === s.id ? 'ok' : 'neutral'} selected={sale?.id === s.id} label={`${s.customer} · ${groupIN(s.qty - deliveredOf(s))} ${bi('बाकी', 'left')}`} onPress={() => setSaleId(s.id)} />
                    ))}
                  </View>
                  <ChoiceRow value={vehicle} options={[{ id: 'self', label: bi('ग्राहक ले गया', 'Customer took it') }, { id: 'tempo', label: bi('टेम्पो', 'Tempo') }, { id: 'truck', label: bi('ट्रक', 'Truck') }]} onChange={(v) => setVehicle(v as Vehicle)} />
                  <TextField label="पीस · Pieces (into the customer's container)" value={qty} onChangeText={setQty} numeric placeholder={String(Math.min(bag.qty, left))} />
                  <View style={styles.actions}>
                    <Button
                      hi="पीस दें"
                      en="Give pieces"
                      disabled={submit.busy || !sale || !n}
                      onPress={() => sale && run(() => actions.dispatch(bag, { saleId: sale.id, customer: sale.customer, qty: n, whole: false, vehicle, trips: 1, bags }), bi(`${n} पीस ${sale.customer} को दिए`, `${n} pcs delivered to ${sale.customer}`))}
                      style={styles.flex}
                    />
                    <Button
                      variant="secondary"
                      hi={`पूरा बैग भेजें (${bag.qty})`}
                      en={`Send whole bag (${bag.qty})`}
                      disabled={submit.busy || !sale || bag.qty > left}
                      onPress={() => sale && run(() => actions.dispatch(bag, { saleId: sale.id, customer: sale.customer, qty: bag.qty, whole: true, vehicle, trips: 1, bags }), bi(`बैग ${bagId(bag.no)} ${sale.customer} को गया · नंबर बंद`, `Bag ${bagId(bag.no)} went to ${sale.customer} · number retired`))}
                      style={styles.flex}
                    />
                  </View>
                  {sale && bag.qty > left ? <Text style={type.small}>{bi(`पूरा बैग नहीं: बिक्री में सिर्फ़ ${left} बाकी`, `Whole bag not possible: only ${left} left on this sale`)}</Text> : null}
                  <Text style={type.small}>{bi('डिलीवरी दर्ज होगी और स्टॉक घटेगा। पूरा बैग भेजने पर उसका नंबर दोबारा नहीं मिलेगा।', 'A delivery is recorded and stock goes down. A bag sent whole has its number retired for good.')}</Text>
                </>
              )
            ) : act === 'loose' ? (
              <>
                <TextField label="पीस · Pieces back to loose" value={qty} onChangeText={setQty} numeric placeholder={String(bag.qty)} />
                <Button hi="खुले में निकालें" en="Take out to loose" disabled={submit.busy || !(n || bag.qty)} onPress={() => run(() => actions.unpack(bag, n || bag.qty), bi(`${n || bag.qty} पीस खुले में`, `${n || bag.qty} pcs to loose`))} />
                <Text style={type.small}>{bi('स्टॉक नहीं बदलता। पूरा खाली होने पर बैग खाली सूची में जाता है।', 'Stock does not change. A bag emptied fully goes to the empty list.')}</Text>
              </>
            ) : act === 'move' ? (
              <>
                <View style={styles.two}>
                  <View style={styles.flex}>
                    <TextField label="बैग नंबर · Into bag no." value={to} onChangeText={setTo} placeholder="012" maxLength={12} />
                  </View>
                  <View style={styles.flex}>
                    <TextField label="पीस · Pieces" value={qty} onChangeText={setQty} numeric placeholder={String(bag.qty)} />
                  </View>
                </View>
                <View style={styles.wrap}>
                  {bags
                    .filter((b) => b.id !== bag.id && (b.status === 'empty' || b.productId === bag.productId))
                    .slice(0, 12)
                    .map((b) => (
                      <Chip key={b.id} tone={parseBagNo(to) === b.no ? 'ok' : 'neutral'} label={`${bagId(b.no)}${b.status === 'empty' ? bi(' खाली', ' empty') : ` · ${b.qty}`}`} onPress={() => setTo(bagId(b.no))} />
                    ))}
                </View>
                <Button
                  hi="बैग में डालें"
                  en="Move"
                  disabled={submit.busy || !parseBagNo(to)}
                  onPress={() => {
                    const target = bags.find((b) => b.no === parseBagNo(to));
                    if (!target) return submit.run(async () => { throw new Error(bi('वह बैग नहीं मिला', 'That bag was not found')); });
                    run(() => actions.move(bag, target, n || bag.qty), bi(`${n || bag.qty} पीस बैग ${bagId(target.no)} में`, `${n || bag.qty} pcs moved to bag ${bagId(target.no)}`));
                  }}
                />
              </>
            ) : act === 'reject' ? (
              <>
                <ChoiceRow value={reason} options={[{ id: 'breakage', label: bi('टूटा', 'Broken') }, { id: 'quality', label: bi('क्वालिटी ख़राब', 'Bad quality') }, { id: 'other', label: bi('अन्य', 'Other') }]} onChange={(v) => setReason(v as RejectReason)} />
                <TextField label="पीस · Pieces rejected" value={qty} onChangeText={setQty} numeric />
                <Button variant="danger" hi="रिजेक्ट दर्ज करें" en="Record reject" disabled={submit.busy || !n} onPress={() => run(() => actions.reject(bag, n, reason), bi(`${n} पीस रिजेक्ट`, `${n} pcs rejected`))} />
                <Text style={type.small}>{bi('स्टॉक से घटेगा, रिजेक्ट में दिखेगा', 'Goes off stock and shows under rejects')}</Text>
              </>
            ) : act === 'release' && lock ? (
              <>
                <Text style={type.small}>{bi(`${lock.customer} के सभी रखे बैग स्टॉक में वापस जाएँगे`, `All bags reserved for ${lock.customer} go back to free stock`)}</Text>
                <TextField label="कारण · Reason (required)" value={why} onChangeText={setWhy} maxLength={120} />
                <Button variant="danger" hi="रिज़र्व छोड़ें" en="Release" disabled={submit.busy || why.trim().length < 3} onPress={() => run(() => actions.release(lock, bags, why.trim()), bi('छोड़ दिया', 'Released'))} />
              </>
            ) : !lock ? (
              <>
                <TextField label="पीस · Loose pieces to add" value={qty} onChangeText={setQty} numeric placeholder={String(loose)} />
                <Button hi="बैग में डालें" en="Top up" disabled={submit.busy || !n} onPress={() => run(() => actions.topUp(bag, n, loose), bi(`${n} पीस डाले`, `${n} pcs added`))} />
              </>
            ) : null}
            <ErrorNote message={submit.error} />
          </View>
        </Card>
      ) : null}

      {write && bag.status === 'empty' ? (
        <Card style={styles.gap}>
          <Text style={type.small}>{bi('खाली बैग: "बैग में भरें" से भरें, या दूसरे बैग से पीस यहाँ डालें।', 'Empty bag: fill it with "Pack into bags", or move pieces into it from another bag.')}</Text>
          <Button variant="secondary" hi="बैग में भरें" en="Pack into bags" onPress={onClose} style={styles.gapS} />
        </Card>
      ) : null}

      <Card style={styles.gap}>
        <Label>{bi('इतिहास', 'History')}</Label>
        {(history && history.length ? history.map((m) => ({ at: m.at, by: m.byName, kind: m.kind, qty: m.qty, note: m.note ?? m.customer })) : (bag.log ?? []).slice().reverse())
          .map((e, i) => {
            const t = LOG_TEXT[e.kind] ?? { hi: e.kind, en: e.kind, sign: '' };
            const d = new Date(e.at);
            const target = e.note?.match(/^[←→] (\d+)/)?.[1];
            return (
              <View key={i} style={styles.row}>
                <View style={styles.flex}>
                  <Text style={type.body}>
                    {bi(t.hi, t.en)}
                    {e.note ? <Text style={type.small}>{`  ${e.note}`}</Text> : null}
                  </Text>
                  <Text style={type.small}>{`${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · ${e.by}`}</Text>
                </View>
                {target ? <Chip tone="neutral" label={target} onPress={() => onOpen(Number(target))} /> : null}
                <Text style={type.num}>{e.qty ? `${t.sign}${groupIN(e.qty)}` : ''}</Text>
              </View>
            );
          })}
      </Card>
    </FadeIn>
  );
}

// ───────────── printable tags ─────────────

function TagSheet({ nos, bags, onClose }: { nos: number[]; bags: Bag[]; onClose: () => void }) {
  const brand = useBrand();
  const bi = useBi();
  const list = nos.map((no) => bags.find((b) => b.no === no)).filter((b): b is Bag => !!b);
  return (
    <>
      <Card style={styles.gap}>
        <View style={styles.headRow}>
          <Text style={[type.h2, styles.flex]}>{bi(`${list.length} टैग छापने को तैयार`, `${list.length} tag(s) ready to print`)}</Text>
        </View>
        <View style={styles.actions}>
          {Platform.OS === 'web' ? <Button hi="छापें" en="Print" onPress={printDoc} style={styles.flex} /> : null}
          <Button variant="secondary" hi="हो गया" en="Done" onPress={onClose} style={styles.flex} />
        </View>
        <Text style={[type.small, styles.gapS]}>{bi('टैग बैग पर चिपकाएँ या अंदर डालें। स्कैनर से बारकोड पढ़ने पर बैग खुल जाता है।', 'Stick the tag on the bag or put it inside. Scanning the barcode opens the bag.')}</Text>
      </Card>
      <View style={styles.sheet} {...dataAttr({ print: '' })}>
        {list.map((b) => {
          const p = b.productId ? productById(b.productId) : undefined;
          const c = p ? colourById(p.colour) : undefined;
          return (
            <View key={b.id} style={styles.tag} {...dataAttr({ tag: '' })}>
              <View style={[styles.tagBand, { backgroundColor: c?.hex ?? colors.border }]} />
              <View style={styles.tagBody}>
                <View style={styles.tagHead}>
                  <View style={styles.tagIconRow}>
                    {p ? <ProductIcon icon={p.icon} photoId={p.photoId} width={34} height={34} radius={8} /> : <Icon name={isContainer(b) ? 'cube' : 'tote'} size={26} color="#111" />}
                    <Text style={styles.tagFirm}>{brand.short}</Text>
                  </View>
                  <Text style={styles.tagNo}>{bagTagNo(b)}</Text>
                </View>
                <Text style={styles.tagName} numberOfLines={1}>{p ? p.nameEn : isContainer(b) ? `Container · ${b.customer ?? ''}` : 'Empty bag'}</Text>
                <Text style={styles.tagSub} numberOfLines={1}>
                  {p ? `${p.nameHi} · ${b.qty} pcs${b.lockedFor ? ` · for ${b.lockedFor.customer}` : ''}` : isContainer(b) ? `${b.qty} pcs · bags ${bags.filter((k) => k.inside === b.no).map((k) => bagId(k.no)).join(' ')}` : '—'}
                </Text>
                <Barcode value={bagCode(b.no)} height={44} module={1.4} />
                <Text style={styles.tagCode}>{bagCode(b.no)}</Text>
              </View>
            </View>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  tileLock: { fontSize: 9, color: colors.primary, maxWidth: 66, marginTop: 2 },
  histNo: { minWidth: 48, paddingVertical: 6, paddingHorizontal: 8, borderRadius: radius.md, backgroundColor: colors.muted, alignItems: 'center' },
  histNoText: { fontFamily: type.num.fontFamily, fontSize: 15, fontWeight: '800', color: colors.foreground },
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  gapS: { marginTop: 10 },
  form: { gap: 12, marginTop: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  two: { flexDirection: 'row', gap: 10 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' },
  scanRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  scanBtn: { minWidth: 90 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' },
  sw: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card },
  prodBlock: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border, marginTop: 8 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  tile: { width: 72, paddingBottom: 8, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', overflow: 'hidden' },
  tileEmpty: { borderStyle: 'dashed' },
  tileBand: { alignSelf: 'stretch', height: 6, marginBottom: 6 },
  tileNo: { fontFamily: type.num.fontFamily, fontSize: 18, fontWeight: '800', color: colors.foreground, letterSpacing: 0.5 },
  tilePicked: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.card },
  tilePrint: { justifyContent: 'center', paddingTop: 8, borderStyle: 'dashed', gap: 2 },
  bigTag: { width: 84, height: 84, borderRadius: radius.lg, borderWidth: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  bigNo: { fontFamily: type.num.fontFamily, fontSize: 28, fontWeight: '800', color: colors.foreground },
  barWrap: { alignItems: 'center', marginTop: 14, padding: 8, backgroundColor: '#fff', borderRadius: radius.md },
  done: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.sage },
  sheet: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12, padding: 4, backgroundColor: '#fff' },
  tag: { width: 280, flexDirection: 'row', borderWidth: 1.5, borderColor: '#111', borderRadius: 10, overflow: 'hidden', backgroundColor: '#fff' },
  tagBand: { width: 14 },
  tagBody: { flex: 1, padding: 10, gap: 2, alignItems: 'flex-start' },
  tagHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch' },
  tagIconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tagFirm: { fontSize: 12, fontWeight: '800', color: '#111', letterSpacing: 1 },
  tagNo: { fontSize: 34, fontWeight: '900', color: '#111', letterSpacing: 1 },
  tagName: { fontSize: 15, fontWeight: '700', color: '#111' },
  tagSub: { fontSize: 12, color: '#333', marginBottom: 4 },
  tagCode: { fontSize: 10, color: '#333', letterSpacing: 1 },
});
