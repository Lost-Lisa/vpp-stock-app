// Notifications: approvals, flags and low stock. Approvals: each approver sees only the kinds they may approve. Approve, turn down, or leave it:
// an item with no decision stays "under approval". The list refreshes by itself.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Card, Chip, ErrorNote, Label, SkeletonCard } from '../components/ui';
import { Item, useApprovalItems } from '../components/useApprovalItems';
import { useBi } from '../lib/lang';
import { openProof } from '../lib/proof';
import { useSubmit } from '../lib/useSubmit';
import { AP_KINDS, ApKind } from '../store/approvals';
import { useAuth } from '../store/auth';
import { Flag, useFlags } from '../store/flags';
import { LowItem, useLowStock } from '../store/lowstock';
import { useRouter } from 'expo-router';
import { useSheets } from '../components/sheets/SheetHost';
import { TextField } from '../components/Fields';
import { colors, type } from '../theme/tokens';

type Tab = 'all' | ApKind;
const TAB_TEXT: Record<ApKind, { hi: string; en: string }> = {
  apProduction: { hi: 'उत्पादन', en: 'Production' },
  apOrders: { hi: 'ऑर्डर', en: 'Orders' },
  apSales: { hi: 'बिक्री', en: 'Sales' },
  apAmount: { hi: 'रकम', en: 'Amounts' },
  apStock: { hi: 'कच्चा माल', en: 'Stock orders' },
  apTrials: { hi: 'ट्रायल', en: 'Trials' },
};

function ApprovalsSection() {
  const bi = useBi();
  const { items, mine, allowed, loaded } = useApprovalItems();
  const submit = useSubmit();
  const [tab, setTab] = useState<Tab>('all');
  const [sure, setSure] = useState('');

  if (!allowed) return null;

  const count = (k: ApKind) => items.filter((x) => x.kind === k).length;
  const shown = items.filter((x) => tab === 'all' || x.kind === tab);
  const decide = (it: Item, yes: boolean) => {
    if (!yes && sure !== it.key) return setSure(it.key);
    void submit.run(yes ? it.yes : it.no).then(() => setSure(''));
  };

  return (
    <>
      <View style={[styles.chips, styles.gap]}>
        <Chip label={bi(`सब (${items.length})`, `All (${items.length})`)} selected={tab === 'all'} tone={tab === 'all' ? 'ok' : 'neutral'} onPress={() => setTab('all')} />
        {mine.map((k) => (
          <Chip key={k} label={`${bi(TAB_TEXT[k].hi, TAB_TEXT[k].en)} (${count(k)})`} selected={tab === k} tone={tab === k ? 'ok' : 'neutral'} onPress={() => setTab(k)} />
        ))}
      </View>
      <ErrorNote message={submit.error} />
      {!loaded ? (
        <SkeletonCard lines={5} style={styles.gap} />
      ) : (
        <Card style={styles.gap}>
          <Label>{bi(`मंज़ूरी बाकी (${shown.length})`, `Under approval (${shown.length})`)}</Label>
          {shown.length ? (
            shown.map((it) => (
              <View key={it.key} style={styles.item}>
                <View style={styles.flex}>
                  <Text style={type.bodySemi}>{it.title}</Text>
                  <Text style={type.small} numberOfLines={3}>{it.sub}</Text>
                  {it.changes ? <Text style={[type.small, { color: colors.warning }]}>{`${bi('बदलाव', 'Changed')}: ${it.changes.join(' · ') || '—'}`}</Text> : null}
                </View>
                {it.proof ? <Chip label={bi('🧾 सबूत', '🧾 Proof')} onPress={() => openProof(it.proof!)} /> : null}
                {it.open ? <Chip label={bi('देखें', 'Open')} onPress={it.open} /> : null}
                <Chip tone="ok" selected label={it.yesLabel ?? bi('मंज़ूर', 'Approve')} onPress={() => decide(it, true)} />
                <Chip tone={sure === it.key ? 'due' : 'neutral'} label={sure === it.key ? it.noSure ?? bi('पक्का?', 'Sure?') : it.noLabel ?? bi('नामंज़ूर', 'Turn down')} onPress={() => decide(it, false)} />
              </View>
            ))
          ) : (
            <Text style={type.small}>{bi('कुछ बाकी नहीं', 'Nothing waiting')}</Text>
          )}
        </Card>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  flex: { flex: 1, minWidth: 200, gap: 2 },
  item: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});

type Section = 'approvals' | 'flags' | 'low';

/**
 * Notifications (bottom tab): approvals waiting for me, flags (who did what outside the normal flow),
 * and low stock (tap to refill: production for goods, a pre-filled raw material order for material).
 */
export default function NotificationsScreen() {
  const bi = useBi();
  const { items, allowed } = useApprovalItems();
  const { can, isAdmin } = useAuth();
  // flags name people and amounts: only admin and approvers
  const flagReader = isAdmin || can('approve') || AP_KINDS.some((k) => can(k));
  const { flags, explain } = useFlags(flagReader);
  const low = useLowStock();
  const [sec, setSec] = useState<Section>(allowed ? 'approvals' : flagReader ? 'flags' : 'low');
  return (
    <Screen header={<ScreenHeader eyebrow="सूचना · Notifications" title={bi('सूचनाएँ', 'Notifications')} subtitle={bi('मंज़ूरी, फ़्लैग और कम स्टॉक · अपने-आप ताज़ा होता है', 'Approvals, flags and low stock · refreshes by itself')} />}>
      <View style={[styles.chips, styles.gap]}>
        {allowed ? <Chip label={bi(`मंज़ूरी (${items.length})`, `Approvals (${items.length})`)} selected={sec === 'approvals'} tone={sec === 'approvals' ? 'ok' : 'neutral'} onPress={() => setSec('approvals')} /> : null}
        {flagReader ? <Chip label={bi(`फ़्लैग (${flags?.length ?? 0})`, `Flags (${flags?.length ?? 0})`)} selected={sec === 'flags'} tone={sec === 'flags' ? 'due' : 'neutral'} onPress={() => setSec('flags')} /> : null}
        <Chip label={bi(`कम स्टॉक (${low.length})`, `Low stock (${low.length})`)} selected={sec === 'low'} tone={sec === 'low' ? 'ok' : 'neutral'} onPress={() => setSec('low')} />
      </View>
      {sec === 'approvals' ? <ApprovalsSection /> : sec === 'flags' ? <FlagsSection flags={flags} explain={explain} /> : <LowSection low={low} />}
    </Screen>
  );
}

const FLAG_TEXT: Record<string, { hi: string; en: string }> = {
  negMaterial: { hi: 'कच्चा माल माइनस', en: 'Raw material below zero' },
  noMaterial: { hi: 'बिना कच्चे माल के उत्पादन', en: 'Production without raw material' },
  negStock: { hi: 'स्टॉक माइनस', en: 'Stock below zero' },
  lockReleased: { hi: 'रखा बैग छोड़ा', en: 'Reserved bag released' },
  upiMismatch: { hi: 'भुगतान स्लिप मेल नहीं', en: 'Payment slip mismatch' },
  dupUtr: { hi: 'UTR पहले इस्तेमाल', en: 'Reference used before' },
  lateDelivery: { hi: 'डिलीवरी देर', en: 'Late delivery' },
  stockCheck: { hi: 'गिनती में फ़र्क', en: 'Stock count difference' },
};
const ROUTE: Record<string, string> = { movements: '/stock', payments: '/statement', bags: '/bags', orders: '/orders', sales: '/sales' };

function FlagsSection({ flags, explain }: { flags?: Flag[]; explain: (f: Flag, note: string) => Promise<void> }) {
  const bi = useBi();
  const router = useRouter();
  const submit = useSubmit();
  const { can, isAdmin } = useAuth();
  const canExplain = isAdmin || can('approve') || AP_KINDS.some((k) => can(k));
  const [note, setNote] = useState<{ id: string; text: string } | null>(null);
  if (!flags) return <SkeletonCard lines={4} style={styles.gap} />;
  return (
    <Card style={styles.gap}>
      <Label>{bi(`जवाब बाकी (${flags.length})`, `Not explained yet (${flags.length})`)}</Label>
      <ErrorNote message={submit.error} />
      {flags.length ? (
        flags.map((f) => (
          <View key={f.id} style={styles.item}>
            <View style={styles.flex}>
              <Text style={[type.bodySemi, { color: colors.destructive }]}>{`⚑ ${bi(FLAG_TEXT[f.kind]?.hi ?? f.kind, FLAG_TEXT[f.kind]?.en ?? f.kind)}`}</Text>
              <Text style={type.small}>{f.text}</Text>
              <Text style={type.small}>{`${f.byName} · ${new Date(f.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' })}`}</Text>
              {note?.id === f.id ? (
                <View style={styles.chips}>
                  <TextField label={bi('क्या हुआ था?', 'What happened? (note)')} value={note.text} onChangeText={(t) => setNote({ id: f.id, text: t })} maxLength={300} />
                  <Chip tone="ok" selected label={bi('सेव', 'Save')} onPress={() => note.text.trim().length >= 3 && void submit.run(async () => { await explain(f, note.text.trim()); setNote(null); })} />
                </View>
              ) : null}
            </View>
            {f.ref && ROUTE[f.ref.col] ? <Chip label={bi('देखें', 'Open')} onPress={() => router.push(ROUTE[f.ref!.col] as never)} /> : null}
            {canExplain && note?.id !== f.id ? <Chip label={bi('समझाया', 'Mark explained')} onPress={() => setNote({ id: f.id, text: '' })} /> : null}
          </View>
        ))
      ) : (
        <Text style={type.small}>{bi('कोई फ़्लैग नहीं', 'No flags')}</Text>
      )}
    </Card>
  );
}

function LowSection({ low }: { low: LowItem[] }) {
  const bi = useBi();
  const sheets = useSheets();
  const { can } = useAuth();
  return (
    <Card style={styles.gap}>
      <Label>{bi('कम स्टॉक · दबाएँ, भरने का फ़ॉर्म तैयार मिलेगा', 'Low stock · tap to refill (form comes pre-filled)')}</Label>
      {low.length ? (
        low.map((l) => (
          <View key={l.key} style={styles.item}>
            <View style={styles.flex}>
              <Text style={type.bodySemi}>{l.title}</Text>
              <Text style={type.small}>{l.sub}</Text>
            </View>
            {l.kind === 'goods' && (can('production') || can('stockAdd')) ? <Chip tone="ok" label={bi('उत्पादन जोड़ें', 'Add production')} onPress={() => sheets.open({ kind: 'production', mode: 'production', productId: l.id })} /> : null}
            {l.kind === 'material' && can('materials') ? <Chip tone="ok" label={bi(`ऑर्डर ${l.suggest}`, `Order ${l.suggest}`)} onPress={() => sheets.open({ kind: 'purchase', materialId: l.id, qty: l.suggest })} /> : null}
          </View>
        ))
      ) : (
        <Text style={type.small}>{bi('सब ठीक है', 'Nothing is low')}</Text>
      )}
    </Card>
  );
}
