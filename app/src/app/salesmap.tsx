// Where sales happen: every sale saved with a location (Quick sale), on an OpenStreetMap map (web).
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Card, EmptyNote, SkeletonCard } from '../components/ui';
import { backend } from '../lib/backend';
import { groupIN, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { productById } from '../store/catalog';
import { Sale } from '../store/types';
import { type } from '../theme/tokens';

type L = { map: (el: HTMLElement) => LMap; tileLayer: (u: string, o: object) => { addTo: (m: LMap) => void }; circleMarker: (p: [number, number], o: object) => { addTo: (m: LMap) => { bindPopup: (h: string) => void } }; latLngBounds: (p: [number, number][]) => unknown };
type LMap = { fitBounds: (b: unknown, o?: object) => void; setView: (p: [number, number], z: number) => void; remove: () => void };

function loadLeaflet(): Promise<L> {
  const w = window as unknown as { L?: L };
  if (w.L) return Promise.resolve(w.L);
  return new Promise((ok, fail) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(css);
    const js = document.createElement('script');
    js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    js.onload = () => (w.L ? ok(w.L) : fail(new Error('map')));
    js.onerror = fail;
    document.head.appendChild(js);
  });
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export default function SalesMapScreen() {
  const bi = useBi();
  const [sales, setSales] = useState<Sale[] | undefined>(undefined);
  const box = useRef<unknown>(null);
  useEffect(() => {
    backend
      .query('sales', [], { orderBy: 'at', desc: true, limit: 1000 })
      .then((l) => setSales((l as unknown as Sale[]).filter((s) => s.geo)))
      .catch(() => setSales([]));
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web' || !sales?.length || !box.current) return;
    let map: LMap | undefined;
    loadLeaflet().then((L) => {
      const el = box.current as unknown as HTMLElement;
      map = L.map(el);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      const pts: [number, number][] = [];
      for (const s of sales) {
        const p: [number, number] = [s.geo!.lat, s.geo!.lon];
        pts.push(p);
        L.circleMarker(p, { radius: 8, color: '#1d4f9e', fillColor: '#3b82f6', fillOpacity: 0.7 })
          .addTo(map)
          .bindPopup(`<b>${esc(s.customer)}</b><br>${esc(productById(s.productId).nameEn)} · ${s.qty} pcs<br>${new Date(s.at).toLocaleDateString('en-IN')}`);
      }
      map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 15 });
    });
    return () => map?.remove();
  }, [sales]);
  const total = (sales ?? []).reduce((x, s) => x + s.total, 0);
  return (
    <Screen header={<ScreenHeader back eyebrow="Map" title={bi('बिक्री का नक्शा', 'Sales map')} subtitle={bi('जगह के साथ सेव हुई बिक्री', 'Sales saved with a location')} />}>
      {sales === undefined ? (
        <SkeletonCard lines={5} style={styles.gap} />
      ) : !sales.length ? (
        <Card style={styles.gap}>
          <EmptyNote hi="अभी कोई जगह वाली बिक्री नहीं" en="No sales with a location yet" />
          <Text style={type.small}>{bi('बैग खोलें → तुरंत बिक्री: जगह अपने आप सेव होती है।', 'Open a bag → Quick sale: the location is saved by itself.')}</Text>
        </Card>
      ) : (
        <>
          <Text style={[type.small, styles.gap]}>{bi(`${sales.length} बिक्री · ${rupee(total)} · ${groupIN(sales.reduce((x, s) => x + s.qty, 0))} पीस`, `${sales.length} sales · ${rupee(total)} · ${groupIN(sales.reduce((x, s) => x + s.qty, 0))} pcs`)}</Text>
          <View ref={box as never} style={styles.map} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: 12 },
  map: { height: 480, borderRadius: 12, overflow: 'hidden', marginTop: 8 },
});
