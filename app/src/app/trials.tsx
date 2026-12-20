// Mould trials: machine board (running, booked, next free slot), moulds with tags and correction count,
// trials T0/T1/T2 … with costing, trial invoices with GST and payments. Shown when Trials is turned on.
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { code128 } from '../components/Barcode';
import { ChoiceRow, SelectField, TextField } from '../components/Fields';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, ErrorNote, Label, SkeletonCard } from '../components/ui';
import { parseAmount, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { BillingSettings, useBilling } from '../store/billing';
import { useBrand } from '../store/brand';
import { useMachines } from '../store/machines';
import {
  MOULD_STATUS,
  Mould,
  mouldCode,
  mouldTag,
  nextFree,
  roundLabel,
  Trial,
  trialCost,
  trialEnd,
  trialHours,
  TrialInvoice,
  TRIAL_RESULTS,
  TrialResult,
  useModules,
  useTrials,
} from '../store/trials';
import { colors, type } from '../theme/tokens';
import { useSeePrices } from '../store/money';

type Tab = 'board' | 'moulds' | 'trials' | 'invoices';
const p2 = (n: number) => String(n).padStart(2, '0');
const local = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
const short = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** "2026-12-20 14:30" (local) → ISO, or undefined */
const parseLocal = (s: string) => {
  const m = s.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 9), Number(m[5] ?? 0));
  return isNaN(d.getTime()) ? undefined : d.toISOString();
};
const num = (s: string) => parseAmount(s) || 0;

export default function TrialsScreen() {
  const money = useSeePrices();
  const bi = useBi();
  const { can, isAdmin } = useAuth();
  const { modules } = useModules();
  const allowed = can('trials');
  const on = !!modules?.trials;
  const t = useTrials(allowed && on);
  const { machines } = useMachines();
  const [tab, setTab] = useState<Tab>('board');

  const header = <ScreenHeader back eyebrow="ट्रायल · Trials" title={bi('मोल्ड ट्रायल', 'Mould trials')} subtitle={bi('मशीन बुकिंग, मोल्ड, सुधार, बिल', 'Machine booking, moulds, corrections, invoices')} />;
  if (!modules) return <Screen header={header}><SkeletonCard lines={4} style={styles.gap} /></Screen>;
  if (!on)
    return (
      <Screen header={header}>
        <Card style={styles.gap}>
          <EmptyNote hi="ट्रायल चालू नहीं है" en="Trials are turned off for this firm" />
          {isAdmin ? <Text style={type.small}>{bi('और → कंपनी में चालू करें', 'Turn them on in More → Company')}</Text> : null}
        </Card>
      </Screen>
    );
  if (!allowed) return <Screen header={header}><EmptyNote hi="आपको ट्रायल की अनुमति नहीं" en="You don't have access to trials" /></Screen>;

  return (
    <Screen header={header}>
      <View style={[styles.chips, styles.gap]}>
        {(
          [
            ['board', 'मशीनें', 'Machines'],
            ['moulds', 'मोल्ड', 'Moulds'],
            ['trials', 'ट्रायल', 'Trials'],
            ...(money ? [['invoices', 'बिल', 'Invoices'] as const] : []),
          ] as const
        ).map(([id, hi, en]) => (
          <Chip key={id} label={bi(hi, en)} selected={tab === id} tone={tab === id ? 'ok' : 'neutral'} onPress={() => setTab(id)} />
        ))}
      </View>
      {!t.data || !machines ? (
        <SkeletonCard lines={5} style={styles.gap} />
      ) : tab === 'board' ? (
        <Board trials={t.data.trials} machines={machines.filter((m) => m.active)} />
      ) : tab === 'moulds' ? (
        <Moulds api={t as Api} />
      ) : tab === 'trials' ? (
        <Trials api={t as Api} machines={machines.filter((m) => m.active)} />
      ) : (
        <Invoices api={t as Api} />
      )}
    </Screen>
  );
}

type Api = ReturnType<typeof useTrials> & { data: NonNullable<ReturnType<typeof useTrials>['data']> };
type M = { id: string; name: string; tonnage?: number; ratePerHour?: number };

function Board({ trials, machines }: { trials: Trial[]; machines: M[] }) {
  const money = useSeePrices();
  const bi = useBi();
  const [now] = useState(() => Date.now());
  if (!machines.length) return <Card style={styles.gap}><EmptyNote hi="पहले मशीनें जोड़ें (और → मशीनें)" en="Add machines first (More → Machines)" /></Card>;
  return (
    <>
      {machines.map((m) => {
        const mine = trials.filter((x) => x.machineId === m.id && (x.status === 'running' || x.status === 'booked') && new Date(trialEnd(x)).getTime() > now - 86400000).sort((a, b) => (a.startedAt ?? a.plannedStart).localeCompare(b.startedAt ?? b.plannedStart));
        const running = mine.find((x) => x.status === 'running');
        const nf = nextFree(m.id, trials, now);
        return (
          <Card key={m.id} style={styles.gap}>
            <View style={styles.head}>
              <Text style={[type.bodySemi, styles.flex]}>{`${m.name}${m.tonnage ? ` · ${m.tonnage} T` : ''}`}</Text>
              <Chip tone={running ? 'pending' : 'ok'} label={running ? bi('चल रहा', 'Running') : bi('खाली', 'Free')} />
            </View>
            <Text style={type.small}>{`${m.ratePerHour && money ? `₹${m.ratePerHour}/h · ` : ''}${bi('अगला खाली', 'Next free')}: ${new Date(nf.free).getTime() <= now + 60000 ? bi('अभी', 'now') : short(nf.free)}`}</Text>
            {mine.map((x) => (
              <View key={x.id} style={styles.slot}>
                <Text style={[type.body, styles.flex]} numberOfLines={1}>{`${mouldTag(x.mouldNo)} ${x.mouldName} · ${roundLabel(x.round)} · ${x.party}`}</Text>
                <Text style={type.small}>{`${short(x.startedAt ?? x.plannedStart)} → ${short(trialEnd(x))}`}</Text>
              </View>
            ))}
          </Card>
        );
      })}
    </>
  );
}

function Moulds({ api }: { api: Api }) {
  const money = useSeePrices();
  const bi = useBi();
  const brand = useBrand();
  const submit = useSubmit();
  const [edit, setEdit] = useState<Partial<Mould> | null>(null);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<string[]>([]);
  const list = api.data.moulds.filter((m) => !q || `${mouldTag(m.no)} ${m.name} ${m.party}`.toLowerCase().includes(q.toLowerCase()));
  const s = (k: keyof Mould) => (v: string) => setEdit((e) => ({ ...e, [k]: v }));
  return (
    <>
      <View style={[styles.chips, styles.gap]}>
        <Chip tone="ok" label={bi('+ नया मोल्ड', '+ New mould')} onPress={() => setEdit({})} />
        {pick.length ? <Chip label={bi(`${pick.length} टैग छापें`, `Print ${pick.length} tag(s)`)} onPress={() => printTags(api.data.moulds.filter((m) => pick.includes(m.id)), brand.short)} /> : null}
      </View>
      {edit ? (
        <Card style={styles.gap}>
          <Label>{edit.id ? `${bi('बदलें', 'Edit')} ${mouldTag(edit.no ?? 0)}` : bi('नया मोल्ड आया', 'New mould received')}</Label>
          <TextField label="मोल्ड का नाम · Mould / part name" value={edit.name ?? ''} onChangeText={s('name')} maxLength={80} />
          <TextField label="किसका (वेंडर / पार्टी) · Party / vendor" value={edit.party ?? ''} onChangeText={s('party')} maxLength={60} />
          <TextField label="फ़ोन · Phone" value={edit.partyPhone ?? ''} onChangeText={s('partyPhone')} maxLength={15} />
          <View style={styles.two}>
            <View style={styles.flex}><TextField label="कैविटी · Cavities" value={edit.cavities ? String(edit.cavities) : ''} onChangeText={(v) => setEdit((e) => ({ ...e, cavities: Number(v.replace(/\D/g, '')) || undefined }))} numeric /></View>
            <View style={styles.flex}><TextField label="टन · Tonnage needed" value={edit.tonnage ? String(edit.tonnage) : ''} onChangeText={(v) => setEdit((e) => ({ ...e, tonnage: Number(v.replace(/\D/g, '')) || undefined }))} numeric /></View>
          </View>
          <View style={styles.two}>
            <View style={styles.flex}><TextField label="मटीरियल · Material" value={edit.material ?? ''} onChangeText={s('material')} placeholder="PP / ABS" maxLength={40} /></View>
            <View style={styles.flex}><TextField label="पीस वज़न (g) · Part weight" value={edit.partWeightG ? String(edit.partWeightG) : ''} onChangeText={(v) => setEdit((e) => ({ ...e, partWeightG: num(v) || undefined }))} numeric /></View>
          </View>
          {edit.id ? <ChoiceRow label="स्थिति · Status" value={edit.status ?? 'received'} onChange={(v) => setEdit((e) => ({ ...e, status: v }))} options={MOULD_STATUS.map((x) => ({ id: x.id, label: bi(x.hi, x.en) }))} /> : null}
          <TextField label="टिप्पणी · Note" value={edit.note ?? ''} onChangeText={s('note')} maxLength={200} />
          <ErrorNote message={submit.error} />
          <View style={styles.chips}>
            <Button
              hi="सेव करें"
              en="Save"
              disabled={submit.busy || !edit.name?.trim() || !edit.party?.trim()}
              onPress={async () => {
                const e = edit;
                const clean = Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined && v !== '')) as Partial<Mould>;
                if (await submit.run(() => api.saveMould({ ...clean, name: e.name!.trim(), party: e.party!.trim() }).then(() => undefined))) setEdit(null);
              }}
            />
            <Button variant="secondary" hi="रद्द" en="Cancel" onPress={() => setEdit(null)} />
          </View>
        </Card>
      ) : null}
      <TextField label="खोजें · Search (tag, name, party)" value={q} onChangeText={setQ} />
      {!list.length ? <Card style={styles.gap}><EmptyNote hi="कोई मोल्ड नहीं" en="No moulds yet" /></Card> : null}
      {list.map((m) => {
        const st = MOULD_STATUS.find((x) => x.id === m.status) ?? MOULD_STATUS[0];
        const trials = api.data.trials.filter((x) => x.mouldId === m.id && x.status !== 'cancelled');
        const hours = trials.reduce((s2, x) => s2 + (x.status === 'done' ? trialHours(x) : 0), 0);
        const cost = trials.filter((x) => x.status === 'done').reduce((s2, x) => s2 + trialCost(x).total, 0);
        return (
          <Card key={m.id} style={styles.gap}>
            <View style={styles.head}>
              <Pressable onPress={() => setPick((p) => (p.includes(m.id) ? p.filter((x) => x !== m.id) : [...p, m.id]))} accessibilityRole="checkbox" accessibilityState={{ checked: pick.includes(m.id) }} style={[styles.tagBox, pick.includes(m.id) && styles.tagBoxOn]}>
                <Text style={styles.tagText}>{mouldTag(m.no)}</Text>
              </Pressable>
              <View style={styles.flex}>
                <Text style={type.bodySemi} numberOfLines={1}>{m.name}</Text>
                <Text style={type.small}>{[m.party, m.cavities && `${m.cavities} cav`, m.tonnage && `${m.tonnage} T`, m.material].filter(Boolean).join(' · ')}</Text>
              </View>
              <Chip tone={st.tone} label={bi(st.hi, st.en)} />
            </View>
            <Text style={[type.small, styles.gapS]}>
              {bi(`${trials.length} ट्रायल · ${m.corrections} सुधार · ${hours.toFixed(1)} घंटे${money ? ` · ${rupee(cost)}` : ''}`, `${trials.length} trials · ${m.corrections} corrections · ${hours.toFixed(1)} h run${money ? ` · ${rupee(cost)}` : ''}`)}
              {trials.length ? ` · ${trials.map((x) => `${roundLabel(x.round)} ${x.machineName}${x.result ? ` (${x.result})` : ''}`).join(', ')}` : ''}
            </Text>
            <View style={[styles.chips, styles.gapS]}>
              <Chip label={bi('बदलें', 'Edit')} onPress={() => setEdit(m)} />
              <Chip label={bi('टैग छापें', 'Print tag')} onPress={() => printTags([m], brand.short)} />
            </View>
          </Card>
        );
      })}
    </>
  );
}

function Trials({ api, machines }: { api: Api; machines: M[] }) {
  const money = useSeePrices();
  const bi = useBi();
  const submit = useSubmit();
  const [book, setBook] = useState(false);
  const [mouldId, setMouldId] = useState('');
  const [machineId, setMachineId] = useState(machines[0]?.id ?? '');
  const machine = machines.find((m) => m.id === machineId);
  const [now] = useState(() => Date.now());
  const free = machine ? nextFree(machine.id, api.data.trials, now).free : new Date(now).toISOString();
  const [start, setStart] = useState<string | null>(null);
  const [hours, setHours] = useState('4');
  const [rate, setRate] = useState<string | null>(null);
  const [f, setF] = useState({ materialKg: '', materialRate: '', setup: '', delivery: '', other: '', note: '' });
  const [matBy, setMatBy] = useState<'us' | 'party'>('us');
  const [matName, setMatName] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<'open' | 'done' | 'all'>('open');
  const moulds = api.data.moulds.filter((m) => m.status !== 'returned');
  const list = api.data.trials.filter((x) => (filter === 'all' ? true : filter === 'open' ? x.status === 'booked' || x.status === 'running' : x.status === 'done' || x.status === 'cancelled'));
  const startV = start ?? local(free);
  const rateV = rate ?? String(machine?.ratePerHour ?? '');
  const mould = api.data.moulds.find((m) => m.id === mouldId);
  const nextRound = api.data.trials.filter((x) => x.mouldId === mouldId && x.status !== 'cancelled').length;

  return (
    <>
      <View style={[styles.chips, styles.gap]}>
        <Chip tone="ok" label={bi('+ ट्रायल बुक करें', '+ Book a trial')} onPress={() => setBook((b) => !b)} />
        {(['open', 'done', 'all'] as const).map((k) => (
          <Chip key={k} label={k === 'open' ? bi('बाकी', 'Open') : k === 'done' ? bi('हो गए', 'Done') : bi('सब', 'All')} selected={filter === k} onPress={() => setFilter(k)} />
        ))}
      </View>
      {book ? (
        <Card style={styles.gap}>
          <SelectField label="मोल्ड · Mould" value={mouldId} onChange={setMouldId} options={moulds.map((m) => ({ value: m.id, label: `${mouldTag(m.no)} ${m.name}`, sub: `${m.party}${m.tonnage ? ` · ${m.tonnage} T` : ''}` }))} />
          {mould ? <Text style={type.small}>{bi(`यह ${roundLabel(nextRound)} होगा${nextRound ? ' (दोबारा ट्रायल)' : ''}`, `This will be ${roundLabel(nextRound)}${nextRound ? ' (re-trial)' : ''}`)}</Text> : null}
          <SelectField
            label="मशीन · Machine"
            value={machineId}
            onChange={(v) => {
              setMachineId(v);
              setStart(null);
              setRate(null);
            }}
            options={machines.map((m) => ({ value: m.id, label: `${m.name}${m.tonnage ? ` · ${m.tonnage} T` : ''}`, sub: `${bi('खाली', 'free')} ${short(nextFree(m.id, api.data.trials, now).free)}${m.ratePerHour ? ` · ₹${m.ratePerHour}/h` : ''}` }))}
          />
          {mould?.tonnage && machine?.tonnage && machine.tonnage < mould.tonnage ? <Text style={[type.small, { color: colors.destructive }]}>{bi('यह मशीन मोल्ड के लिए छोटी है', 'This machine is smaller than the mould needs')}</Text> : null}
          <View style={styles.two}>
            <View style={styles.flex}><TextField label="शुरू · Start (YYYY-MM-DD HH:MM)" value={startV} onChangeText={setStart} maxLength={16} /></View>
            <View style={styles.flex}><TextField label="अनुमानित घंटे · Est. hours" value={hours} onChangeText={setHours} numeric /></View>
          </View>
          <View style={[styles.two, !money && { display: 'none' }]}>
            <View style={styles.flex}><TextField label="₹/घंटा · Rate per hour" value={rateV} onChangeText={setRate} numeric /></View>
            <View style={styles.flex}><TextField label="सेटअप ₹ · Setup / loading" value={f.setup} onChangeText={(v) => setF({ ...f, setup: v })} numeric /></View>
          </View>
          <ChoiceRow label="माल किसका · Material from" value={matBy} onChange={setMatBy} options={[{ id: 'us', label: bi('हमारा (बिल में)', 'Ours (charged)') }, { id: 'party', label: bi('पार्टी का (फ़्री)', "Party's (not charged)") }]} />
          {matBy === 'party' ? <TextField label="कौन सा माल · Which material (party register)" value={matName} onChangeText={setMatName} placeholder="PP granules · Natural" maxLength={80} /> : null}
          <View style={styles.two}>
            <View style={styles.flex}><TextField label="मटीरियल kg · Material kg" value={f.materialKg} onChangeText={(v) => setF({ ...f, materialKg: v })} numeric /></View>
            <View style={[styles.flex, !money && { display: 'none' }]}><TextField label="₹/kg" value={f.materialRate} onChangeText={(v) => setF({ ...f, materialRate: v })} numeric /></View>
          </View>
          <View style={[styles.two, !money && { display: 'none' }]}>
            <View style={styles.flex}><TextField label="डिलीवरी ₹ · Delivery" value={f.delivery} onChangeText={(v) => setF({ ...f, delivery: v })} numeric /></View>
            <View style={styles.flex}><TextField label="अन्य ₹ · Other" value={f.other} onChangeText={(v) => setF({ ...f, other: v })} numeric /></View>
          </View>
          <TextField label="टिप्पणी · Note" value={f.note} onChangeText={(v) => setF({ ...f, note: v })} maxLength={200} />
          <Text style={[type.small, !money && { display: 'none' }]}>{bi(`अनुमानित ख़र्च ${rupee(Math.round(num(hours) * num(rateV) + (matBy === 'party' ? 0 : num(f.materialKg) * num(f.materialRate)) + num(f.setup) + num(f.delivery) + num(f.other)))}`, `Estimated ${rupee(Math.round(num(hours) * num(rateV) + (matBy === 'party' ? 0 : num(f.materialKg) * num(f.materialRate)) + num(f.setup) + num(f.delivery) + num(f.other)))}`)}</Text>
          <ErrorNote message={submit.error} />
          <Button
            hi="बुक करें"
            en="Book trial"
            disabled={submit.busy || !mould || !machine || !parseLocal(startV) || num(hours) <= 0}
            onPress={async () => {
              if (!mould || !machine) return;
              const ok = await submit.run(() =>
                api.bookTrial({
                  mouldId: mould.id,
                  mouldNo: mould.no,
                  mouldName: mould.name,
                  party: mould.party,
                  machineId: machine.id,
                  machineName: machine.name,
                  plannedStart: parseLocal(startV)!,
                  plannedHours: num(hours),
                  ratePerHour: num(rateV),
                  materialKg: num(f.materialKg) || undefined,
                  materialRate: matBy === 'party' ? undefined : num(f.materialRate) || undefined,
                  materialBy: matBy,
                  materialName: matBy === 'party' ? matName.trim() || undefined : undefined,
                  setupCharge: num(f.setup) || undefined,
                  deliveryCharge: num(f.delivery) || undefined,
                  otherCharge: num(f.other) || undefined,
                  note: f.note.trim() || undefined,
                }),
              );
              if (ok) {
                setBook(false);
                setStart(null);
                setF({ materialKg: '', materialRate: '', setup: '', delivery: '', other: '', note: '' });
              }
            }}
          />
        </Card>
      ) : null}
      {!list.length ? <Card style={styles.gap}><EmptyNote hi="कोई ट्रायल नहीं" en="No trials here" /></Card> : null}
      {list.map((x) => (
        <TrialCard key={x.id} t={x} open={open === x.id} onToggle={() => setOpen(open === x.id ? null : x.id)} api={api} />
      ))}
    </>
  );
}

function TrialCard({ t, open, onToggle, api }: { t: Trial; open: boolean; onToggle: () => void; api: Api }) {
  const money = useSeePrices();
  const bi = useBi();
  const submit = useSubmit();
  const c = trialCost(t);
  const [hours, setHours] = useState<string | null>(null);
  const [result, setResult] = useState<TrialResult>(t.result ?? 'ok');
  const [correction, setCorrection] = useState(t.correction ?? '');
  const [shots, setShots] = useState(t.shots ? String(t.shots) : '');
  const [kg, setKg] = useState(t.materialKg ? String(t.materialKg) : '');
  const [delivery, setDelivery] = useState(t.deliveryCharge ? String(t.deliveryCharge) : '');
  const tone = t.status === 'running' ? 'pending' : t.status === 'done' ? 'ok' : t.status === 'cancelled' ? 'neutral' : 'neutral';
  const [openedAt] = useState(() => Date.now());
  const actualH = t.startedAt ? Math.max(0, (openedAt - new Date(t.startedAt).getTime()) / 3600000) : t.plannedHours;
  return (
    <Card style={styles.gap}>
      <Pressable onPress={onToggle} accessibilityRole="button" style={styles.head}>
        <View style={styles.flex}>
          <Text style={type.bodySemi} numberOfLines={1}>{`${mouldTag(t.mouldNo)} ${t.mouldName} · ${roundLabel(t.round)}`}</Text>
          <Text style={type.small}>{`${t.party} · ${t.machineName} · ${short(t.startedAt ?? t.plannedStart)} · ${trialHours(t).toFixed(1)} h${t.invoiceNo ? ` · ${t.invoiceNo}` : ''}`}</Text>
          {t.correction ? <Text style={type.small}>{bi(`सुधार: ${t.correction}`, `Correction: ${t.correction}`)}</Text> : null}
        </View>
        <View style={styles.right}>
          <Chip tone={tone} label={t.status === 'booked' ? bi('बुक', 'Booked') : t.status === 'running' ? bi('चल रहा', 'Running') : t.status === 'done' ? bi(`हो गया${t.result ? ` · ${t.result}` : ''}`, `Done${t.result ? ` · ${t.result}` : ''}`) : bi('रद्द', 'Cancelled')} />
          {money ? <Text style={type.num}>{rupee(c.total)}</Text> : null}
        </View>
      </Pressable>
      {open ? (
        <>
          <Text style={[type.small, styles.gapS, !money && { display: 'none' }]}>{`Machine ${rupee(c.machine)} (${trialHours(t).toFixed(1)} h × ₹${t.ratePerHour}) · material ${rupee(c.material)} · setup/delivery/other ${rupee(c.extra)}`}</Text>
          {t.approval === 'pending' ? <Text style={[type.bodySemi, { color: colors.warning }]}>{bi('⏳ बुकिंग मंज़ूरी के लिए · मंज़ूरी के बाद शुरू होगा', '⏳ Booking under approval · can start after approval')}</Text> : null}
          {t.status === 'booked' ? (
            <View style={[styles.chips, styles.gapS]}>
              <Button hi="ट्रायल शुरू" en="Start trial" disabled={submit.busy || t.approval === 'pending'} onPress={() => submit.run(() => api.updateTrial(t, { status: 'running', startedAt: new Date().toISOString() }))} />
              <Button variant="secondary" hi="रद्द करें" en="Cancel booking" disabled={submit.busy} onPress={() => submit.run(() => api.updateTrial(t, { status: 'cancelled' }))} />
            </View>
          ) : null}
          {t.status === 'running' || (t.status === 'done' && !t.invoiceId) ? (
            <>
              <View style={styles.two}>
                <View style={styles.flex}><TextField label="चले घंटे · Hours run" value={hours ?? (t.hours ?? actualH).toFixed(1)} onChangeText={setHours} numeric /></View>
                <View style={styles.flex}><TextField label="शॉट · Shots" value={shots} onChangeText={setShots} numeric /></View>
              </View>
              <View style={styles.two}>
                <View style={styles.flex}><TextField label="मटीरियल kg · Material used" value={kg} onChangeText={setKg} numeric /></View>
                <View style={[styles.flex, !money && { display: 'none' }]}><TextField label="डिलीवरी ₹ · Delivery" value={delivery} onChangeText={setDelivery} numeric /></View>
              </View>
              <ChoiceRow label="नतीजा · Result" value={result} onChange={setResult} options={TRIAL_RESULTS.map((r) => ({ id: r.id, label: bi(r.hi, r.en) }))} />
              {result !== 'ok' ? <TextField label="क्या सुधारना है · What to correct" value={correction} onChangeText={setCorrection} multiline maxLength={300} /> : null}
              <ErrorNote message={submit.error} />
              <Button
                hi={t.status === 'running' ? 'ट्रायल ख़त्म' : 'बदलाव सेव'}
                en={t.status === 'running' ? 'Finish trial' : 'Save changes'}
                disabled={submit.busy}
                onPress={() =>
                  submit.run(() =>
                    api.updateTrial(t, {
                      status: 'done',
                      endedAt: t.endedAt ?? new Date().toISOString(),
                      hours: num(hours ?? (t.hours ?? actualH).toFixed(1)),
                      shots: num(shots) || undefined,
                      materialKg: num(kg) || undefined,
                      deliveryCharge: num(delivery) || undefined,
                      result,
                      correction: result !== 'ok' ? correction.trim() || undefined : undefined,
                    }),
                  )
                }
              />
            </>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function Invoices({ api }: { api: Api }) {
  const bi = useBi();
  const brand = useBrand();
  const { settings } = useBilling();
  const submit = useSubmit();
  const unbilled = api.data.trials.filter((x) => x.status === 'done' && !x.invoiceId);
  const parties = [...new Set(unbilled.map((x) => x.party))];
  const [party, setParty] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const mine = unbilled.filter((x) => x.party === party);
  const [pay, setPay] = useState<{ id: string; amount: string; mode: string; ref: string } | null>(null);
  const totals = useMemo(() => {
    const total = api.data.invoices.reduce((s, i) => s + i.total, 0);
    const paid = api.data.invoices.reduce((s, i) => s + i.paid, 0);
    return { total, paid, due: total - paid };
  }, [api.data.invoices]);
  return (
    <>
      <Card style={styles.gap}>
        <Label>{bi('नया ट्रायल बिल', 'New trial invoice')}</Label>
        {!parties.length ? <Text style={type.small}>{bi('बिना बिल का कोई पूरा ट्रायल नहीं', 'No finished trials waiting for a bill')}</Text> : null}
        {parties.length ? (
          <SelectField label="पार्टी · Party" value={party} onChange={(v) => { setParty(v); setSel(unbilled.filter((x) => x.party === v).map((x) => x.id)); }} options={parties.map((p) => ({ value: p, label: p, sub: `${unbilled.filter((x) => x.party === p).length} trials` }))} />
        ) : null}
        {mine.map((x) => (
          <Pressable key={x.id} onPress={() => setSel((s) => (s.includes(x.id) ? s.filter((k) => k !== x.id) : [...s, x.id]))} accessibilityRole="checkbox" accessibilityState={{ checked: sel.includes(x.id) }} style={styles.slot}>
            <Text style={[type.body, styles.flex]}>{`${sel.includes(x.id) ? '☑' : '☐'} ${mouldTag(x.mouldNo)} ${x.mouldName} · ${roundLabel(x.round)} · ${x.machineName}`}</Text>
            <Text style={type.num}>{rupee(trialCost(x).total)}</Text>
          </Pressable>
        ))}
        {party && sel.length ? (
          <>
            <Text style={[type.small, styles.gapS]}>{bi(`GST ${settings?.gstRate ?? 18}% जुड़ेगा`, `GST ${settings?.gstRate ?? 18}% will be added`)}</Text>
            <ErrorNote message={submit.error} />
            <Button
              hi="बिल बनाएँ"
              en="Make invoice"
              disabled={submit.busy || !settings}
              onPress={async () => {
                if (!settings) return;
                const ok = await submit.run(() => api.makeInvoice(party, mine.filter((x) => sel.includes(x.id)), settings.gstRate, settings.prefix || brand.short).then(() => undefined));
                if (ok) {
                  setParty('');
                  setSel([]);
                }
              }}
            />
          </>
        ) : null}
      </Card>
      <Card style={styles.gap}>
        <View style={styles.kpis}>
          <Kpi label={bi('कुल बिल', 'Billed')} value={rupee(totals.total)} />
          <Kpi label={bi('मिला', 'Received')} value={rupee(totals.paid)} />
          <Kpi label={bi('बाकी', 'Due')} value={rupee(totals.due)} tone={totals.due > 0 ? colors.destructive : undefined} />
        </View>
      </Card>
      {api.data.invoices.map((inv) => (
        <Card key={inv.id} style={styles.gap}>
          <View style={styles.head}>
            <View style={styles.flex}>
              <Text style={type.bodySemi}>{`${inv.no} · ${inv.party}`}</Text>
              <Text style={type.small}>{`${short(inv.at)} · ${inv.trialIds.length} trial(s) · GST ${inv.gstRate}%`}</Text>
            </View>
            <View style={styles.right}>
              <Text style={type.num}>{rupee(inv.total)}</Text>
              <Chip tone={inv.paid >= inv.total ? 'ok' : inv.paid > 0 ? 'pending' : 'due'} label={inv.paid >= inv.total ? bi('पूरा मिला', 'Paid') : bi(`बाकी ${rupee(inv.total - inv.paid)}`, `Due ${rupee(inv.total - inv.paid)}`)} />
            </View>
          </View>
          {inv.approval === 'pending' || inv.approval === 'rejected' ? (
            <Text style={[type.bodySemi, { color: colors.warning }]}>{inv.approval === 'pending' ? bi('⏳ बिल मंज़ूरी के लिए · छापना और भुगतान मंज़ूरी के बाद', '⏳ Invoice under approval · print and payments after approval') : bi('बिल नामंज़ूर', 'Invoice turned down')}</Text>
          ) : null}
          <View style={[styles.chips, styles.gapS, (inv.approval === 'pending' || inv.approval === 'rejected') && { display: 'none' }]}>
            {Platform.OS === 'web' && settings ? <Chip label={bi('बिल छापें', 'Print invoice')} onPress={() => printInvoice(inv, settings, brand.logo)} /> : null}
            {inv.paid < inv.total ? <Chip label={bi('भुगतान जोड़ें', 'Add payment')} onPress={() => setPay({ id: inv.id, amount: String(inv.total - inv.paid), mode: 'upi', ref: '' })} /> : null}
          </View>
          {pay?.id === inv.id ? (
            <>
              <TextField label="रकम · Amount (₹)" value={pay.amount} onChangeText={(v) => setPay({ ...pay, amount: v })} numeric />
              <ChoiceRow label="माध्यम · Mode" value={pay.mode} onChange={(v) => setPay({ ...pay, mode: v })} options={[{ id: 'cash', label: 'Cash' }, { id: 'upi', label: 'UPI' }, { id: 'bank', label: 'Bank' }]} />
              <TextField label="UTR / Ref" value={pay.ref} onChangeText={(v) => setPay({ ...pay, ref: v })} maxLength={40} />
              <ErrorNote message={submit.error} />
              <Button hi="सेव करें" en="Save payment" disabled={submit.busy || num(pay.amount) <= 0} onPress={async () => { if (await submit.run(() => api.addInvoicePayment(inv, { amount: num(pay.amount), mode: pay.mode, ref: pay.ref }))) setPay(null); }} />
            </>
          ) : null}
          {(inv.payments ?? []).map((p, i) => (
            <Text key={i} style={type.small}>{`${short(p.at)} · ${rupee(p.amount)} ${p.mode}${p.ref ? ` · ${p.ref}` : ''}${p.byName ? ` · ${p.byName}` : ''}`}</Text>
          ))}
        </Card>
      ))}
    </>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={styles.kpi}>
      <Text style={type.small}>{label}</Text>
      <Text style={[type.midNum, tone ? { color: tone } : null]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

// ---- printing (self-contained HTML in a new tab that prints itself) ----
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
function barcodeSvg(text: string, h = 44, mod = 1.4) {
  let x = 10 * mod;
  const rects: string[] = [];
  code128(text).forEach((w, i) => {
    if (i % 2 === 0) rects.push(`<rect x="${x.toFixed(1)}" y="0" width="${(w * mod).toFixed(1)}" height="${h}"/>`);
    x += w * mod;
  });
  const width = x + 10 * mod;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width.toFixed(0)}" height="${h}" viewBox="0 0 ${width.toFixed(1)} ${h}"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${rects.join('')}</g></svg>`;
}
function printHtml(title: string, body: string, css: string) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:system-ui,Segoe UI,Arial,sans-serif;color:#111;margin:16px}${css}</style></head><body>${body}<script>setTimeout(function(){window.print()},300)</script></body></html>`);
  w.document.close();
}
function printTags(ms: Mould[], firm: string) {
  printHtml(
    'Mould tags',
    `<div class="grid">${ms
      .map(
        (m) => `<div class="tag"><div class="top"><b>${esc(firm)} · TRIAL</b><span class="no">${mouldTag(m.no)}</span></div><div class="name">${esc(m.name)}</div><div class="sub">${esc([m.party, m.cavities && `${m.cavities} cav`, m.tonnage && `${m.tonnage} T`, m.material].filter(Boolean).join(' · '))}</div>${barcodeSvg(mouldCode(m.no))}<div class="code">${mouldCode(m.no)}</div></div>`,
      )
      .join('')}</div>`,
    '.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}.tag{border:2px solid #111;border-radius:10px;padding:10px;break-inside:avoid}.top{display:flex;justify-content:space-between;align-items:center}.no{font-size:30px;font-weight:900}.name{font-weight:800;font-size:16px;margin-top:4px}.sub{font-size:12px;color:#444;margin:2px 0 6px}.code{font-size:11px;letter-spacing:1px}',
  );
}
function printInvoice(inv: TrialInvoice, s: BillingSettings, logo: string) {
  const intra = true;
  const half = inv.gst / 2;
  printHtml(
    inv.no,
    `<div class="head">${logo ? `<img src="${esc(logo)}" class="logo">` : ''}<div><div class="firm">${esc(s.firmName)}</div><div class="small">${esc(s.address)}</div><div class="small">${s.gstin ? `GSTIN ${esc(s.gstin)} · ` : ''}${esc(s.phone)}</div></div><div class="inv"><b>TAX INVOICE · MOULD TRIAL</b><div>${esc(inv.no)}</div><div>${new Date(inv.at).toLocaleDateString('en-IN')}</div></div></div>
<div class="to"><b>Bill to:</b> ${esc(inv.party)}${inv.partyPhone ? ` · ${esc(inv.partyPhone)}` : ''}</div>
<table><thead><tr><th>#</th><th>Description</th><th class="r">Amount (₹)</th></tr></thead><tbody>${inv.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.label)}</td><td class="r">${l.amount.toLocaleString('en-IN')}</td></tr>`).join('')}</tbody>
<tfoot><tr><td></td><td class="r">Taxable value</td><td class="r">${inv.subtotal.toLocaleString('en-IN')}</td></tr>${intra ? `<tr><td></td><td class="r">CGST ${inv.gstRate / 2}%</td><td class="r">${half.toLocaleString('en-IN')}</td></tr><tr><td></td><td class="r">SGST ${inv.gstRate / 2}%</td><td class="r">${half.toLocaleString('en-IN')}</td></tr>` : ''}<tr class="tot"><td></td><td class="r">Total</td><td class="r">${inv.total.toLocaleString('en-IN')}</td></tr>${inv.paid ? `<tr><td></td><td class="r">Received</td><td class="r">${inv.paid.toLocaleString('en-IN')}</td></tr><tr><td></td><td class="r"><b>Balance due</b></td><td class="r"><b>${(inv.total - inv.paid).toLocaleString('en-IN')}</b></td></tr>` : ''}</tfoot></table>
<div class="small">SAC 998898 (other manufacturing services, job work). ${s.bankName ? `Bank: ${esc(s.bankName)} · A/c ${esc(s.bankAccount)} · IFSC ${esc(s.bankIfsc)}` : ''}${s.upi ? ` · UPI ${esc(s.upi)}` : ''}</div>
<div class="small">${esc(s.terms)}</div><div class="sign">For ${esc(s.firmName)}<br><br><br>Authorised signatory</div>`,
    '.head{display:flex;gap:14px;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:10px}.logo{width:70px;height:70px;object-fit:contain}.firm{font-size:20px;font-weight:900}.inv{margin-left:auto;text-align:right}.small{font-size:12px;color:#333;margin-top:6px}.to{margin:12px 0}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #999;padding:6px}.r{text-align:right}.tot td{font-weight:900;font-size:15px}.sign{margin-top:30px;text-align:right}',
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  gapS: { marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  two: { flexDirection: 'row', gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  right: { alignItems: 'flex-end', gap: 4 },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border, flexWrap: 'wrap' },
  tagBox: { borderWidth: 2, borderColor: colors.foreground, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  tagBoxOn: { backgroundColor: colors.muted, borderColor: colors.primary },
  tagText: { fontWeight: '900', fontSize: 16, color: colors.foreground },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  kpi: { flexGrow: 1, flexBasis: 90 },
});
