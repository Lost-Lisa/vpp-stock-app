import React, { useEffect, useState } from 'react';
import { backend } from '../../lib/backend';
import { useSubmit } from '../../lib/useSubmit';
import { geocode, WeatherSettings } from '../../store/weather';
import { TextField } from '../Fields';
import { Button, ErrorNote, Label } from '../ui';

/** Admin: the town (or exact point) whose weather shows on everyone's Home screen. */
export function WeatherSheet({ onDone }: { onDone: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [place, setPlace] = useState('');
  const [pin, setPin] = useState('');
  const [found, setFound] = useState('');
  const [error, setError] = useState('');
  const submit = useSubmit();

  useEffect(() => {
    backend
      .getDoc('settings', 'weather')
      .then((d) => {
        const v = (d ?? {}) as WeatherSettings;
        setPlace(v.place ?? '');
        setPin(typeof v.pinLat === 'number' && typeof v.pinLon === 'number' ? `${v.pinLat}, ${v.pinLon}` : '');
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const save = async () => {
    setError('');
    setFound('');
    if (place.trim().length > 60) return setError('जगह का नाम छोटा रखें · Place name too long');
    // "25.143869, 81.870291" (as copied from Google Maps); empty = look the place name up instead
    let pinLat: number | null = null;
    let pinLon: number | null = null;
    if (pin.trim()) {
      const m = pin.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
      pinLat = m ? Number(m[1]) : NaN;
      pinLon = m ? Number(m[2]) : NaN;
      if (!(Math.abs(pinLat) <= 90 && Math.abs(pinLon) <= 180)) return setError('लोकेशन ऐसे लिखें: 25.4358, 81.8463 · Write the location like 25.4358, 81.8463');
    } else if (place.trim()) {
      const g = await geocode(place.trim()).catch(() => null);
      if (!g) return setError(`"${place.trim()}" नहीं मिला, पास का बड़ा शहर लिखें · Not found, try a nearby town`);
      setFound(g.place);
    }
    const ok = await submit.run(() =>
      backend.commit([{ kind: 'set', col: 'settings', id: 'weather', data: { place: place.trim(), pinLat, pinLon } }]),
    );
    if (ok) onDone();
  };

  if (!loaded) return <Label>लोड हो रहा है… · Loading…</Label>;
  return (
    <>
      <TextField label="जगह (मौसम के लिए) · Town for weather" value={place} onChangeText={setPlace} placeholder="Prayagraj" hint="होम पर दिखने वाला नाम · Name shown on Home" />
      <TextField
        label="सटीक लोकेशन (वैकल्पिक) · Exact location (optional)"
        value={pin}
        onChangeText={setPin}
        keyboardType="numbers-and-punctuation"
        placeholder="25.4358, 81.8463"
        hint="Google Maps पर जगह दबाकर रखें और नंबर कॉपी करें · Long-press the spot in Google Maps and copy the numbers"
      />
      {found ? <Label>{`मिला · Found: ${found}`}</Label> : null}
      <ErrorNote message={error || submit.error} />
      <Button hi="सेव करें" en="Save" onPress={save} disabled={submit.busy} />
    </>
  );
}
