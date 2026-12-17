import React, { useEffect, useState } from 'react';
import { backend, SERVER_TIME } from '../../lib/backend';
import { useSubmit } from '../../lib/useSubmit';
import { PRODUCTS } from '../../store/catalog';
import type { Showcase } from '../../app/showcase';
import { TextField } from '../Fields';
import { Button, ErrorNote, Label } from '../ui';

/**
 * Admin: what the public "View our products" page shows. Test reports are typed one per line:
 * "Title | Grade | Details", e.g. "NABL lab compressive strength test | A+ | 7.5 N/mm², report no. 123".
 * Only enter results you actually have reports for.
 */
export function ShowcaseSheet({ onDone }: { onDone: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [about, setAbout] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [certs, setCerts] = useState('');
  const [error, setError] = useState('');
  const submit = useSubmit();

  useEffect(() => {
    backend.getDoc('public', 'showcase').then((d) => {
      const s = (d ?? {}) as Showcase;
      setAbout(s.about ?? '');
      setPhone(s.phone ?? '');
      setAddress(s.address ?? '');
      setCerts((s.certs ?? []).map((c) => [c.title, c.grade ?? '', c.detail ?? ''].join(' | ')).join('\n'));
      setLoaded(true);
    }).catch(() => setLoaded(true));
  }, []);

  const save = async () => {
    const list = certs.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [title, grade = '', detail = ''] = l.split('|').map((x) => x.trim());
      return { title: title.slice(0, 80), grade: grade.slice(0, 10), detail: detail.slice(0, 160) };
    });
    if (list.length > 12) return setError('ज़्यादा से ज़्यादा 12 रिपोर्ट · At most 12 reports');
    if (phone && !/^[+\d\s-]{6,20}$/.test(phone)) return setError('फ़ोन नंबर देखें · Check the phone number');
    setError('');
    // the public page cannot read the private product list, so a copy of names goes with it
    const products = PRODUCTS.slice(0, 40).map((p) => ({ id: p.id, nameHi: p.nameHi, nameEn: p.nameEn, note: p.note ?? '', category: p.category ?? '' }));
    const ok = await submit.run(() =>
      backend.commit([{ kind: 'set', col: 'public', id: 'showcase', data: { about: about.trim().slice(0, 600), phone: phone.trim(), address: address.trim().slice(0, 160), certs: list, products, updatedAt: SERVER_TIME } }]),
    );
    if (ok) onDone();
  };

  if (!loaded) return <Label>लोड हो रहा है… · Loading…</Label>;
  return (
    <>
      <Label>यह पेज सबके लिए खुला है (लॉगिन के बिना) · This page is public (no login needed)</Label>
      <TextField label="हमारे बारे में · About us" value={about} onChangeText={setAbout} multiline maxLength={600} />
      <TextField label="फ़ोन · Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <TextField label="पता · Address" value={address} onChangeText={setAddress} multiline maxLength={160} />
      <TextField
        label="टेस्ट रिपोर्ट (हर लाइन में एक) · Test reports (one per line)"
        value={certs}
        onChangeText={setCerts}
        multiline
        placeholder="NABL lab test | A+ | 7.5 N/mm², report no. 123"
        hint="नाम | ग्रेड | विवरण · Title | Grade | Details. सिर्फ़ असली रिपोर्ट लिखें · Only reports you really have"
      />
      <ErrorNote message={error || submit.error} />
      <Button hi="सेव करें" en="Save" onPress={save} disabled={submit.busy} />
    </>
  );
}
