// Product photos the admin adds live in productPhotos/{id} (never changed once written, shared by
// live and test data). Each phone downloads a photo once and keeps it, so syncs stay small.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { liveBackend, SERVER_TIME } from './backend';
import { newId } from './format';

const mem = new Map<string, string>();
const inflight = new Map<string, Promise<string | null>>();
const key = (id: string) => `ae-photo-${id}`;

export function loadPhoto(id: string): Promise<string | null> {
  const hit = mem.get(id);
  if (hit) return Promise.resolve(hit);
  let p = inflight.get(id);
  if (!p) {
    p = (async () => {
      const saved = await AsyncStorage.getItem(key(id)).catch(() => null);
      if (saved) return saved;
      const d = await liveBackend.getDoc('productPhotos', id).catch(() => null);
      const data = typeof d?.data === 'string' ? d.data : null;
      if (data) AsyncStorage.setItem(key(id), data).catch(() => {});
      return data;
    })().then((v) => {
      if (v) mem.set(id, v);
      inflight.delete(id);
      return v;
    });
    inflight.set(id, p);
  }
  return p;
}

export function usePhoto(id?: string): string | null {
  const [src, setSrc] = useState<string | null>(() => (id ? (mem.get(id) ?? null) : null));
  useEffect(() => {
    if (!id) return setSrc(null);
    let alive = true;
    loadPhoto(id).then((v) => alive && setSrc(v));
    return () => {
      alive = false;
    };
  }, [id]);
  return src;
}

/** Stores a picked photo (data URL) and returns its id. */
export async function savePhoto(dataUrl: string): Promise<string> {
  const id = newId();
  await liveBackend.commit([{ kind: 'set', col: 'productPhotos', id, data: { data: dataUrl, createdAt: SERVER_TIME } }]);
  mem.set(id, dataUrl);
  AsyncStorage.setItem(key(id), dataUrl).catch(() => {});
  return id;
}
