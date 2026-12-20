// Approvals: each approver sees only the kinds they may approve. Approve, turn down, or leave it:
// an item with no decision stays "under approval". The list refreshes by itself.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Card, Chip, EmptyNote, ErrorNote, Label, SkeletonCard } from '../components/ui';
import { Item, useApprovalItems } from '../components/useApprovalItems';
import { useBi } from '../lib/lang';
import { openProof } from '../lib/proof';
import { useSubmit } from '../lib/useSubmit';
import { ApKind } from '../store/approvals';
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

export default function ApprovalsScreen() {
  const bi = useBi();
  const { items, mine, allowed, loaded } = useApprovalItems();
  const submit = useSubmit();
  const [tab, setTab] = useState<Tab>('all');
  const [sure, setSure] = useState('');

  if (!allowed)
    return (
      <Screen header={<ScreenHeader back eyebrow="मंज़ूरी · Approvals" title={bi('मंज़ूरी', 'Approvals')} />}>
        <Card style={styles.gap}>
          <EmptyNote hi="यह पेज मंज़ूरी देने वालों के लिए है" en="This page is for approvers" />
        </Card>
      </Screen>
    );

  const count = (k: ApKind) => items.filter((x) => x.kind === k).length;
  const shown = items.filter((x) => tab === 'all' || x.kind === tab);
  const decide = (it: Item, yes: boolean) => {
    if (!yes && sure !== it.key) return setSure(it.key);
    void submit.run(yes ? it.yes : it.no).then(() => setSure(''));
  };

  return (
    <Screen header={<ScreenHeader eyebrow="मंज़ूरी · Approvals" title={bi('मंज़ूरी के लिए', 'Waiting for approval')} subtitle={bi('मंज़ूर करें, नामंज़ूर करें, या छोड़ दें (बाकी रहेगा) · अपने-आप ताज़ा होता है', 'Approve, turn down, or leave it (it stays pending) · refreshes by itself')} />}>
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  flex: { flex: 1, minWidth: 200, gap: 2 },
  item: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
