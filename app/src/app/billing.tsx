// Billing & GST settings (admin): the firm's GSTIN and details printed on every bill.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SelectField, TextField } from '../components/Fields';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, ErrorNote, Label, SkeletonCard } from '../components/ui';
import { useBi } from '../lib/lang';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { BillingSettings, gstinValid, STATES, stateOfGstin, useBilling } from '../store/billing';
import { colors, type } from '../theme/tokens';

export default function BillingScreen() {
  const bi = useBi();
  const { settings } = useBilling();
  return (
    <Screen header={<ScreenHeader back eyebrow="GST" title={bi('बिल और GST', 'Billing & GST')} subtitle={bi('हर बिल पर छपने वाली फ़र्म की जानकारी', 'Firm details printed on every bill')} />}>
      {!settings ? <SkeletonCard lines={6} style={styles.gap} /> : <Form initial={settings} />}
    </Screen>
  );
}

function Form({ initial }: { initial: BillingSettings }) {
  const bi = useBi();
  const { isAdmin } = useAuth();
  const { save } = useBilling();
  const submit = useSubmit();
  const [f, setF] = useState<BillingSettings>(initial);
  const [saved, setSaved] = useState(false);
  const set = (k: keyof BillingSettings) => (v: string) => {
    setSaved(false);
    setF((x) => ({ ...x, [k]: v }));
  };
  const gstOk = !f.gstin || gstinValid(f.gstin);
  const gstState = stateOfGstin(f.gstin);
  return (
    <>
      <Card style={styles.gap}>
        <Label>{bi('फ़र्म', 'Firm')}</Label>
        <View style={styles.form}>
          <TextField label="फ़र्म का नाम · Firm name" value={f.firmName} onChangeText={set('firmName')} editable={isAdmin} maxLength={80} />
          <TextField
            label="हमारा GSTIN · Our GSTIN"
            value={f.gstin}
            onChangeText={(v) => set('gstin')(v.toUpperCase())}
            editable={isAdmin}
            maxLength={15}
            placeholder="09ABCDE1234F1Z5"
            error={gstOk ? undefined : bi('GSTIN सही नहीं (15 अक्षर, आख़िरी जाँच अंक)', 'Not a valid GSTIN (15 characters, check digit)')}
            hint={gstOk && f.gstin ? bi('✓ सही GSTIN', '✓ Valid GSTIN') : undefined}
          />
          <SelectField
            label="राज्य · State"
            value={gstState ?? f.stateCode}
            options={STATES.map((s) => ({ value: s.code, label: `${s.code} · ${s.name}` }))}
            onChange={(v) => set('stateCode')(v)}
          />
          <TextField label="पता · Address" value={f.address} onChangeText={set('address')} editable={isAdmin} multiline maxLength={200} />
          <TextField label="फ़ोन · Phone" value={f.phone} onChangeText={set('phone')} editable={isAdmin} maxLength={80} />
          <TextField label="ईमेल · Email" value={f.email} onChangeText={set('email')} editable={isAdmin} maxLength={80} />
        </View>
      </Card>
      <Card style={styles.gap}>
        <Label>{bi('GST', 'GST')}</Label>
        <View style={styles.form}>
          <View style={styles.two}>
            <View style={styles.flex}>
              <TextField label="GST दर % · GST rate %" value={String(f.gstRate)} onChangeText={(v) => set('gstRate')(v.replace(/[^\d.]/g, ''))} editable={isAdmin} numeric />
            </View>
            <View style={styles.flex}>
              <TextField label="HSN कोड · HSN code" value={f.hsn} onChangeText={set('hsn')} editable={isAdmin} maxLength={8} hint={bi('3924 = प्लास्टिक घरेलू सामान', '3924 = plastic household articles')} />
            </View>
          </View>
          <TextField label="बिल नंबर की शुरुआत · Invoice prefix" value={f.prefix} onChangeText={(v) => set('prefix')(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))} editable={isAdmin} maxLength={8} hint={`${f.prefix || 'INV'}/26-27/0001`} />
          <Text style={type.small}>
            {bi(
              'B2B: रेट पर GST जोड़ा जाता है। B2C: रेट में GST शामिल है। ग्राहक का राज्य अलग हो तो IGST, वरना CGST + SGST।',
              'B2B: GST is added to the rate. B2C: the rate includes GST. Buyer in another state → IGST, same state → CGST + SGST.',
            )}
          </Text>
        </View>
      </Card>
      <Card style={styles.gap}>
        <Label>{bi('बैंक (बिल पर)', 'Bank (printed on bills)')}</Label>
        <View style={styles.form}>
          <TextField label="बैंक · Bank" value={f.bankName} onChangeText={set('bankName')} editable={isAdmin} maxLength={60} />
          <View style={styles.two}>
            <View style={styles.flex}>
              <TextField label="खाता नंबर · Account no." value={f.bankAccount} onChangeText={set('bankAccount')} editable={isAdmin} maxLength={24} />
            </View>
            <View style={styles.flex}>
              <TextField label="IFSC" value={f.bankIfsc} onChangeText={(v) => set('bankIfsc')(v.toUpperCase())} editable={isAdmin} maxLength={11} />
            </View>
          </View>
          <TextField label="शाखा · Branch" value={f.bankBranch} onChangeText={set('bankBranch')} editable={isAdmin} maxLength={60} />
          <TextField label="UPI" value={f.upi} onChangeText={set('upi')} editable={isAdmin} maxLength={60} />
          <TextField label="उधार के दिन · Credit days (later = late payment)" value={String(f.creditDays ?? 30)} onChangeText={(v) => set('creditDays')(v.replace(/\D/g, ''))} editable={isAdmin} numeric />
          <TextField label="शर्तें · Terms" value={f.terms} onChangeText={set('terms')} editable={isAdmin} multiline maxLength={400} />
        </View>
      </Card>
      <ErrorNote message={submit.error} />
      {isAdmin ? (
        <Button
          hi={saved ? 'सेव हो गया ✓' : 'सेव करें'}
          en={saved ? 'Saved ✓' : 'Save'}
          disabled={submit.busy || !gstOk}
          onPress={() => submit.run(async () => { await save({ ...f, stateCode: gstState ?? f.stateCode, gstRate: Number(f.gstRate) || 0 }); setSaved(true); })}
          style={styles.gap}
        />
      ) : (
        <Text style={[type.small, styles.gap, { color: colors.mutedForeground }]}>{bi('सिर्फ़ एडमिन बदल सकते हैं', 'Only an admin can change these')}</Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  form: { gap: 12, marginTop: 8 },
  two: { flexDirection: 'row', gap: 10 },
});
