import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useLang } from '../lib/lang';
import { ExpenseGlyph, WaBadge } from '../components/Glyphs';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { Button, Card, EmptyNote, Hairline, Label, SectionHeader, Tally } from '../components/ui';
import { enMonth, hiDateShort, rupee, rupeeShort } from '../lib/format';
import { categoryLabel } from '../store/catalog';
import { PartnerSummary, monthExpenses, partnerSummaries } from '../store/selectors';
import { useAuth } from '../store/auth';
import { useNow, useStore } from '../store/store';
import { VIVID } from '../theme/design';
import { colors, fonts, type } from '../theme/tokens';

function Avatar({ name }: { name: string }) {
  const { tr } = useLang();
  return (
    <View style={styles.avatar}>
      <Text style={styles.avatarText}>{tr(name).charAt(0)}</Text>
    </View>
  );
}

function PartnerCard({ s }: { s: PartnerSummary }) {
  const sheets = useSheets();
  const isAdmin = useAuth().can('settle');
  return (
    <Card style={styles.cardGap}>
      <View style={styles.partnerHead}>
        <Avatar name={s.partner.nameHi} />
        <View style={styles.flex}>
          <Text style={type.bodySemi}>
            {s.partner.nameHi} · {s.partner.roleHi}
          </Text>
          <Text style={type.small}>
            {s.partner.roleEn} · खर्च {rupee(s.spent)} · लौटाया {rupee(s.returned)}
          </Text>
        </View>
      </View>
      <View style={styles.owedRow}>
        <View style={styles.flex}>
          <Text style={type.small}>फर्म लौटाएगी · Firm owes to return</Text>
          <Text style={[type.midNum, styles.gapTop4]}>{rupee(s.owed)}</Text>
        </View>
        <Text style={type.num}>{s.percent}%</Text>
      </View>
      <View style={styles.gapTop12}>
        <Tally gates={s.gates} label={`${s.percent}% लौटाया`} />
      </View>
      {isAdmin ? (
        <Button
          hi="वापसी दर्ज करें"
          en="Settle"
          disabled={s.owed <= 0}
          onPress={() => sheets.open({ kind: 'settle', partnerId: s.partner.id })}
          style={styles.gapTop16}
        />
      ) : null}
    </Card>
  );
}

export default function AccountsScreen() {
  const { data } = useStore();
  const canWrite = useAuth().can('expenses');
  const sheets = useSheets();
  const now = useNow();
  const partners = partnerSummaries(data);
  const owedTotal = partners.reduce((s, p) => s + p.owed, 0);
  const expenses = monthExpenses(data, now);
  const monthTotal = expenses.reduce((s, e) => s + e.amount, 0);
  const nameOf = (id: string) => data.partners.find((p) => p.id === id)?.nameHi ?? '';

  return (
    <Screen
      header={
        <ScreenHeader back={VIVID} eyebrow="Accounts · हिसाब" title="खर्च और साझेदार" subtitle="Expenses & partner dues · फर्म पर देय">
          <View style={styles.headline}>
            <Text style={[type.bodySemi, { color: colors.cream85 }]}>
              फर्म पर कुल देय · साझेदारों को लौटाना
            </Text>
            <Text style={[type.bigNum, styles.headNum]}>{rupeeShort(owedTotal)}</Text>
            <Text style={[type.small, { color: colors.cream80 }]}>
              {partners.length} साझेदार · इस महीने {rupee(monthTotal)} खर्च
            </Text>
          </View>
        </ScreenHeader>
      }
    >
      <SectionHeader hi="साझेदार" en="Partners" />
      {partners.map((s) => (
        <PartnerCard key={s.partner.id} s={s} />
      ))}

      <View style={styles.section}>
        <SectionHeader hi="खर्च की सूची" en={`Expenses · ${enMonth(now)}`} />
        <Card flush style={styles.cardGap}>
          {expenses.length === 0 ? (
            <EmptyNote hi="इस महीने कोई खर्च नहीं" en="No expenses this month" />
          ) : (
            expenses.map((e, i) => {
              const cat = categoryLabel(e.category);
              return (
                <View key={e.id}>
                  {i > 0 ? <Hairline inset /> : null}
                  <View style={styles.expenseRow}>
                    <ExpenseGlyph category={e.category} />
                    <View style={styles.flex}>
                      <Text style={type.bodySemi}>
                        {cat.hi} · {e.note ?? cat.en}
                      </Text>
                      <Text style={type.small}>
                        पैसे दिए: {e.paidBy === 'other' ? `${e.paidByName ?? 'अन्य'} (बाहर से)` : nameOf(e.paidBy)} · {hiDateShort(new Date(e.at))}
                      </Text>
                    </View>
                    <View style={styles.right}>
                      <Text style={type.num}>{rupee(e.amount)}</Text>
                      {e.via.channel === 'whatsapp' ? (
                        <View style={styles.gapTop4}>
                          <WaBadge />
                        </View>
                      ) : null}
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </Card>
        {canWrite ? (
          <Button
            variant="accent"
            hi="खर्च जोड़ें"
            en="Add expense"
            onPress={() => sheets.open({ kind: 'expense' })}
            style={styles.gapTop12}
          />
        ) : null}
        <Label style={styles.note}>
          Expenses paid by a partner on behalf of the firm are added to what the firm owes back.
        </Label>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  right: { alignItems: 'flex-end' },
  section: { marginTop: 24 },
  cardGap: { marginTop: 12 },
  gapTop4: { marginTop: 4 },
  gapTop12: { marginTop: 12 },
  gapTop16: { marginTop: 16 },
  headline: { marginTop: 20 },
  headNum: { color: colors.cream, marginTop: 4 },
  partnerHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: fonts.headingBold, fontWeight: '800', fontSize: 20, lineHeight: 28, color: colors.primary },
  owedRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginTop: 16 },
  expenseRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  note: { marginTop: 12 },
});
