import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { cleanUsername } from '../../lib/backend';
import { useSubmit } from '../../lib/useSubmit';
import { useAuth } from '../../store/auth';
import { groupById, GROUPS, PERM_LIST } from '../../store/catalog';
import { useStore } from '../../store/store';
import { GroupId, Member, Perms } from '../../store/types';
import { colors, radius, type } from '../../theme/tokens';
import { Avatar } from '../Avatar';
import { ChoiceRow, TextField } from '../Fields';
import { Text } from '../Text';
import { Button, ErrorNote, Label } from '../ui';
import { Toggle } from '../Toggle';


/** Approve / edit a person (group, permissions, active) or add a username + PIN login. */
export function UserSheet({ user, onDone }: { user?: Member; onDone: () => void }) {
  const { member: me } = useAuth();
  const { saveMember, createPinMember } = useStore();
  const editing = !!user;
  const [name, setName] = useState(user?.name ?? '');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [group, setGroup] = useState<GroupId>(user && user.group !== 'custom' ? user.group : user?.status === 'pending' ? 'worker' : (user?.group ?? 'worker'));
  const [perms, setPerms] = useState<Perms>(user && user.status !== 'pending' ? (user.perms ?? {}) : groupById('worker').perms);
  const [admin, setAdmin] = useState(user?.role === 'admin');
  const [status, setStatus] = useState<'active' | 'disabled'>(user?.status === 'disabled' ? 'disabled' : 'active');
  const [error, setError] = useState('');
  const submit = useSubmit();
  const self = user?.id === me?.id;

  const pickGroup = (g: GroupId) => {
    setGroup(g);
    if (g !== 'custom') setPerms({ ...groupById(g).perms });
  };
  const flip = (k: keyof Perms, v: boolean) => {
    setPerms((p) => ({ ...p, [k]: v }));
    setGroup('custom');
  };

  const save = async () => {
    if (!name.trim()) return setError('नाम लिखें · Enter a name');
    if (!editing && cleanUsername(username).length < 3) return setError('यूज़रनेम कम से कम 3 अक्षर · Username needs 3+ characters');
    if (!editing && !/^\d{4,8}$/.test(pin)) return setError('PIN 4 से 8 अंक · PIN must be 4–8 digits');
    setError('');
    const input = { name, group, perms, role: admin ? ('admin' as const) : ('member' as const), status };
    const ok = await submit.run(() =>
      editing && user ? saveMember(user.id, input) : createPinMember(cleanUsername(username), pin, input),
    );
    if (ok) onDone();
  };

  return (
    <>
      {editing && user ? (
        <View style={styles.who}>
          <Avatar name={user.name} photo={user.photo} size={48} />
          <View style={styles.flex}>
            <Text style={type.bodySemi}>{user.name}</Text>
            <Label>{user.email || (user.username ? `@${user.username}` : '')}</Label>
            {user.status === 'pending' ? <Text style={[type.small, { color: colors.destructive }]}>मंज़ूरी बाकी · Waiting for approval</Text> : null}
          </View>
        </View>
      ) : null}
      <TextField label="नाम · Name" value={name} onChangeText={setName} />
      {!editing ? (
        <>
          <TextField label="यूज़रनेम · Username (लॉगिन के लिए)" value={username} onChangeText={(t) => setUsername(cleanUsername(t))} />
          <TextField label="PIN · 4–8 अंक" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, ''))} numeric />
        </>
      ) : null}
      <ChoiceRow label="समूह · Group" value={group} onChange={pickGroup} options={GROUPS.map((g) => ({ id: g.id, label: `${g.hi} · ${g.en}` }))} />
      <View style={styles.box}>
        <Label>अनुमति · Permissions</Label>
        {PERM_LIST.map((p) => (
          <Toggle key={p.id} label={`${p.hi} · ${p.en}`} on={admin || !!perms[p.id]} onChange={(v) => flip(p.id, v)} />
        ))}
        {!self ? <Toggle label="एडमिन (सब कुछ + यूज़र) · Admin (everything + users)" on={admin} onChange={setAdmin} /> : null}
      </View>
      {editing && !self ? (
        <ChoiceRow
          label="स्थिति · Status"
          value={status}
          onChange={setStatus}
          options={[
            { id: 'active', label: 'चालू · Active' },
            { id: 'disabled', label: 'बंद · Disabled' },
          ]}
        />
      ) : null}
      <ErrorNote message={error || submit.error} />
      <Button
        hi={user?.status === 'pending' ? 'मंज़ूर करें' : 'सेव करें'}
        en={user?.status === 'pending' ? 'Approve' : 'Save'}
        onPress={save}
        disabled={submit.busy}
      />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  who: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, gap: 4, backgroundColor: colors.card },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  track: { width: 44, height: 26, borderRadius: 13, backgroundColor: colors.muted, padding: 3, borderWidth: 1, borderColor: colors.border },
  trackOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.card },
  knobOn: { transform: [{ translateX: 18 }] },
});
