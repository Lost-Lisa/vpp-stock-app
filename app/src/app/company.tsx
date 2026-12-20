// Admin: company name (shown in the app and printed on bills), short name (tags, tab bar) and logo.
import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { BrandLogo } from '../components/BrandLogo';
import { TextField } from '../components/Fields';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, ErrorNote, Label } from '../components/ui';
import { backend } from '../lib/backend';
import { useBi } from '../lib/lang';
import { pickPhoto } from '../lib/photo';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { useBilling } from '../store/billing';
import { saveBrand, useBrand } from '../store/brand';
import { useModules } from '../store/trials';
import { useStore } from '../store/store';
import { colors, type } from '../theme/tokens';

export default function CompanyScreen() {
  const bi = useBi();
  const { isAdmin } = useAuth();
  const { data } = useStore();
  const brand = useBrand();
  const { settings, save } = useBilling();
  const submit = useSubmit();
  const { modules, save: saveModules } = useModules();
  const [name, setName] = useState<string | null>(null);
  const [short, setShort] = useState<string | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const nameV = name ?? data.meta?.firmName ?? settings?.firmName ?? '';
  const shortV = short ?? brand.short;
  const logoV = logo ?? brand.logo;
  if (!isAdmin)
    return (
      <Screen header={<ScreenHeader back eyebrow="कंपनी · Company" title={bi('कंपनी', 'Company')} />}>
        <EmptyNote hi="सिर्फ़ एडमिन बदल सकते हैं" en="Only admins can change this" />
      </Screen>
    );
  return (
    <Screen header={<ScreenHeader back eyebrow="कंपनी · Company" title={bi('कंपनी का नाम और लोगो', 'Company name & logo')} subtitle={bi('ऐप, बिल और बैग टैग पर दिखता है', 'Shown in the app, on bills and on bag tags')} />}>
      <Card style={styles.gap}>
        <TextField label="कंपनी का नाम · Company name" value={nameV} onChangeText={(v) => { setName(v); setSaved(false); }} maxLength={60} />
        <TextField label="छोटा नाम · Short name (tags, max 8)" value={shortV} onChangeText={(v) => { setShort(v.slice(0, 8)); setSaved(false); }} maxLength={8} />
        <Label style={styles.gap}>{'लोगो · Logo'}</Label>
        <View style={styles.row}>
          {logoV ? <Image source={{ uri: logoV }} style={styles.logo} resizeMode="contain" accessibilityLabel="New logo" /> : <BrandLogo size={72} />}
          <View style={styles.col}>
            <Chip label={bi('नया लोगो चुनें', 'Choose new logo')} onPress={() => void submit.run(async () => { const p = await pickPhoto(false, { crop: false, width: 360, quality: 0.85 }); if (p) { setLogo(p); setSaved(false); } })} />
            {logoV ? <Chip label={bi('पुराना लोगो वापस', 'Use the original logo')} onPress={() => { setLogo(''); setSaved(false); }} /> : null}
            <Text style={type.small}>{bi('चौकोर लोगो सबसे अच्छा दिखता है', 'A square logo looks best')}</Text>
          </View>
        </View>
        <ErrorNote message={submit.error} />
        {saved ? <Text style={[type.small, { color: colors.primary }]}>{bi('सेव हो गया', 'Saved')}</Text> : null}
        <Button
          hi="सेव करें"
          en="Save"
          style={styles.gap}
          disabled={submit.busy || !nameV.trim() || !settings}
          onPress={async () => {
            const ok = await submit.run(async () => {
              await saveBrand({ short: shortV, logo: logoV });
              const n = nameV.trim();
              if (n !== data.meta?.firmName) await backend.commit([{ kind: 'update', col: 'meta', id: 'app', data: { firmName: n } }]);
              if (settings && n !== settings.firmName) await save({ ...settings, firmName: n });
            });
            if (ok) setSaved(true);
          }}
        />
        <Text style={[type.small, styles.gapS]}>{bi('GSTIN, पता, बैंक: "बिल और GST" में', 'GSTIN, address and bank are in "Billing & GST"')}</Text>
      </Card>
      <Card style={styles.gap}>
        <Label>{bi('फ़र्म का काम', 'What this firm does')}</Label>
        <View style={styles.row}>
          <Chip tone="ok" selected label={bi('इंजेक्शन मोल्डिंग (हमेशा चालू)', 'Injection moulding (always on)')} />
          <Chip
            tone={modules?.trials ? 'ok' : 'neutral'}
            selected={!!modules?.trials}
            label={modules?.trials ? bi('मोल्ड ट्रायल: चालू', 'Mould trials: on') : bi('मोल्ड ट्रायल: बंद', 'Mould trials: off')}
            onPress={() => modules && void submit.run(() => saveModules({ trials: !modules.trials }))}
          />
        </View>
        <Text style={[type.small, styles.gapS]}>{bi('ट्रायल चालू करने पर "और" में ट्रायल पेज दिखेगा। लोगों को "मोल्ड ट्रायल" अनुमति दें।', 'With trials on, a Trials page appears in More. Give people the "Mould trials" permission.')}</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: 12 },
  gapS: { marginTop: 8 },
  row: { flexDirection: 'row', gap: 14, alignItems: 'center', marginTop: 6 },
  col: { flex: 1, gap: 8, alignItems: 'flex-start' },
  logo: { width: 72, height: 72, borderRadius: 16, backgroundColor: '#fff' },
});
