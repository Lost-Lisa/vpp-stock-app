import React from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '../components/Avatar';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, Hairline } from '../components/ui';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { type } from '../theme/tokens';

export default function DriversScreen() {
  const { data } = useStore();
  const { can } = useAuth();
  const sheets = useSheets();
  const edit = can('sales');
  const list = data.drivers.slice().sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.name.localeCompare(b.name));
  return (
    <Screen header={<ScreenHeader back eyebrow="ड्राइवर · Drivers" title="ड्राइवर" subtitle="नाम, मोबाइल और गाड़ी नंबर · name, phone and vehicle" />}>
      {edit ? <Button variant="accent" hi="ड्राइवर जोड़ें" en="Add driver" onPress={() => sheets.open({ kind: 'driver' })} /> : null}
      <Card flush style={styles.gap}>
        {list.length === 0 ? (
          <EmptyNote hi="अभी कोई ड्राइवर नहीं" en="No drivers yet" />
        ) : (
          list.map((d, i) => (
            <View key={d.id}>
              {i > 0 ? <Hairline inset /> : null}
              <Pressable disabled={!edit} onPress={() => sheets.open({ kind: 'driver', driver: d })} style={styles.row} accessibilityRole="button">
                <Avatar name={d.name} size={40} />
                <View style={styles.flex}>
                  <Text style={type.bodySemi}>{d.name}</Text>
                  <Text style={type.small}>{[d.phone, d.vehicleNo].filter(Boolean).join(' · ')}</Text>
                </View>
                {d.active === false ? <Chip tone="due" label="बंद · Off" /> : <Chip tone="neutral" label="कॉल · Call" onPress={() => Linking.openURL(`tel:${d.phone}`)} />}
              </Pressable>
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
});
