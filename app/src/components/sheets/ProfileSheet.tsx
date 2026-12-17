import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { backend } from '../../lib/backend';
import { pickPhoto } from '../../lib/photo';
import { useSubmit } from '../../lib/useSubmit';
import { useAuth } from '../../store/auth';
import { useStore } from '../../store/store';
import { type } from '../../theme/tokens';
import { Avatar } from '../Avatar';
import { TextField } from '../Fields';
import { Text } from '../Text';
import { Button, ErrorNote, Label } from '../ui';

/** The signed-in person's own details. Phone/address are visible only to them and admins. */
export function ProfileSheet({ onDone }: { onDone: () => void }) {
  const { member, info } = useAuth();
  const { saveMyProfile, loadProfile } = useStore();
  const [name, setName] = useState(member?.name ?? '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [dob, setDob] = useState('');
  const [emergency, setEmergency] = useState('');
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const submit = useSubmit();
  const pinSubmit = useSubmit();

  useEffect(() => {
    if (!info) return;
    loadProfile(info.uid)
      .then((p) => {
        if (!p) return;
        setPhone(p.phone ?? '');
        setAddress(p.address ?? '');
        setDob(p.dob ?? '');
        setEmergency(p.emergency ?? '');
      })
      .catch(() => {});
  }, [info, loadProfile]);

  const shown = photo === undefined ? member?.photo : (photo ?? undefined);
  const choose = async (camera: boolean) => {
    const p = await pickPhoto(camera).catch(() => null);
    if (p) setPhoto(p);
  };

  const save = async () => {
    if (!name.trim()) return;
    if (await submit.run(() => saveMyProfile({ phone: phone.trim(), address: address.trim(), dob: dob.trim(), emergency: emergency.trim() }, name, photo)))
      onDone();
  };

  const changePin = async () => {
    setPinMsg('');
    if (!/^\d{4,8}$/.test(newPin)) return setPinMsg('PIN 4 से 8 अंक · PIN must be 4–8 digits');
    if (await pinSubmit.run(() => backend.changeOwnPin(oldPin, newPin))) {
      setOldPin('');
      setNewPin('');
      setPinMsg('PIN बदल गया · PIN changed');
    }
  };

  return (
    <>
      <View style={styles.photoRow}>
        <Avatar name={name} photo={shown} size={72} />
        <View style={styles.photoBtns}>
          <Button variant="secondary" hi="फ़ोटो चुनें" en="Choose photo" onPress={() => choose(false)} />
          {Platform.OS !== 'web' ? <Button variant="secondary" hi="कैमरा" en="Camera" onPress={() => choose(true)} /> : null}
          {shown ? <Button variant="secondary" hi="फ़ोटो हटाएँ" en="Remove" onPress={() => setPhoto(null)} /> : null}
        </View>
      </View>
      <TextField label="नाम · Name" value={name} onChangeText={setName} />
      <TextField label="मोबाइल · Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="98XXXXXXXX" />
      <TextField label="पता · Address" value={address} onChangeText={setAddress} />
      <TextField label="जन्म तिथि · Date of birth" value={dob} onChangeText={setDob} placeholder="15-08-1990" />
      <TextField label="ज़रूरत पर संपर्क · Emergency contact" value={emergency} onChangeText={setEmergency} />
      <Label>सिर्फ़ आप और एडमिन देख सकते हैं · Only you and admins can see these</Label>
      <ErrorNote message={submit.error} />
      <Button hi="सेव करें" en="Save" onPress={save} disabled={submit.busy} />

      {info?.provider === 'pin' ? (
        <View style={styles.pinBox}>
          <Text style={type.bodySemi}>PIN बदलें · Change PIN</Text>
          <TextField label="पुराना PIN · Old PIN" value={oldPin} onChangeText={(t) => setOldPin(t.replace(/\D/g, ''))} numeric />
          <TextField label="नया PIN · New PIN" value={newPin} onChangeText={(t) => setNewPin(t.replace(/\D/g, ''))} numeric />
          <ErrorNote message={pinSubmit.error || (pinMsg && !pinMsg.includes('बदल गया') ? pinMsg : '')} />
          {pinMsg.includes('बदल गया') ? <Text style={type.small}>{pinMsg}</Text> : null}
          <Button variant="secondary" hi="PIN बदलें" en="Change PIN" onPress={changePin} disabled={pinSubmit.busy} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  photoBtns: { flex: 1, gap: 8 },
  pinBox: { marginTop: 12, gap: 12 },
});
