// Camera barcode scanning on the web (Chrome on Android, the phone app's browser) via BarcodeDetector.
// Where the browser has no BarcodeDetector the button is not shown: type the number, or use a
// USB/Bluetooth scanner (it types the code and presses Enter).
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { colors, radius, type } from '../theme/tokens';
import { Text } from './Text';
import { Button } from './ui';

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

export const cameraScanAvailable = () => Platform.OS === 'web' && typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

export function CameraScan({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const host = useRef<unknown>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    const el = host.current as unknown as HTMLElement | null;
    if (!el) return;
    let stop = false;
    let stream: MediaStream | undefined;
    const video = document.createElement('video');
    video.setAttribute('playsinline', 'true');
    video.muted = true;
    Object.assign(video.style, { width: '100%', height: '100%', objectFit: 'cover', borderRadius: '16px' });
    el.appendChild(video);
    const Det = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
    const det = new Det({ formats: ['code_128', 'qr_code', 'ean_13', 'code_39'] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stop) return stream.getTracks().forEach((t) => t.stop());
        video.srcObject = stream;
        await video.play();
        while (!stop) {
          const found = await det.detect(video).catch(() => []);
          if (found[0]?.rawValue) {
            onCode(found[0].rawValue);
            break;
          }
          await new Promise((r) => setTimeout(r, 200));
        }
      } catch (e) {
        setErr(String((e as Error)?.message ?? e));
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
      video.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View style={styles.wrap}>
      <View ref={host as never} style={styles.video} />
      <View style={styles.frame} pointerEvents="none" />
      {err ? <Text style={[type.small, { color: colors.destructive }]}>{err}</Text> : <Text style={type.small}>बैग का बारकोड कैमरे के सामने रखें · Hold the bag barcode in front of the camera</Text>}
      <Button variant="secondary" hi="बंद करें" en="Close camera" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, marginTop: 10 },
  video: { height: 240, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000' },
  frame: { position: 'absolute', left: '12%', right: '12%', top: 80, height: 80, borderWidth: 2, borderColor: colors.white, borderRadius: 10, opacity: 0.8 },
});
