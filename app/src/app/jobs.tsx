// Job work: vendor's mould and raw material, our machine and labour. Pieces made here are NOT our stock.
// Orders (wait for a job approver) → Made (pieces, hours, vendor material used) → Challan (sent back) → Bill.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ChoiceRow, SelectField, TextField } from '../components/Fields';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, ErrorNote, Label, SkeletonCard } from '../components/ui';
import { groupIN, parseAmount, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { useBilling } from '../store/billing';
import { useBrand } from '../store/brand';
import { JobBasis, JobOrder, useJobs } from '../store/jobs';
import { useMachines } from '../store/machines';
import { useSeePrices } from '../store/money';
import { usePartyMaterial } from '../store/partyMaterial';
import { useTrials } from '../store/trials';
import { colors, type } from '../theme/tokens';

type Tab = 'jobs' | 'new' | 'register';

export default function JobsScreen() {
  const bi = useBi();
  const { can, isAdmin } = useAuth();
  const allowed = isAdmin || can('trials') || can('production') || can('approve') || can('apTrials');
  const api = useJobs(allowed);
  const party = usePartyMaterial(allowed && (isAdmin || can('materials') || can('trials')));
  const [tab, setTab] = useState<Tab>('jobs');
  if (!allowed)
    return (
      <Screen header={<ScreenHeader back eyebrow="जॉब वर्क · Job work" title={bi('जॉब वर्क', 'Job work')} />}>
        <EmptyNote hi="आपको अनुमति नहीं" en="You don't have access" />
      </Screen>
    );
  return (
    <Screen header={<ScreenHeader back eyebrow="जॉब वर्क · Job work" title={bi('जॉब वर्क', 'Job work')} subtitle={bi('पार्टी का मोल्ड और माल, हमारी मशीन और मज़दूरी', "Vendor's mould and material, our machine and labour")} />}>
      <View style={[styles.wrap, styles.gap]}>
        <Chip label={bi('जॉब', 'Jobs')} selected={tab === 'jobs'} tone={tab === 'jobs' ? 'ok' : 'neutral'} onPress={() => setTab('jobs')} />
        {can('trials') || isAdmin ? <Chip label={bi('+ नया जॉब', '+ New job')} selected={tab === 'new'} tone={tab === 'new' ? 'ok' : 'neutral'} onPress={() => setTab('new')} /> : null}
        {party.stocks ? <Chip label={bi('पार्टी का माल', 'Vendor material')} selected={tab === 'register'} tone={tab === 'register' ? 'ok' : 'neutral'} onPress={() => setTab('register')} /> : null}
      </View>
      {tab === 'new' ? <NewJob api={api} onDone={() => setTab('jobs')} /> : tab === 'register' ? <Register party={party} /> : <Jobs api={api} party={party} />}
    </Screen>
  );
}

type Api = ReturnType<typeof useJobs>;
type Party = ReturnType<typeof usePartyMaterial>;

function NewJob({ api, onDone }: { api: Api; onDone: () => void }) {
  const bi = useBi();
  const submit = useSubmit();
  const [party, setParty] = useState('');
  const [phone, setPhone] = useState('');
  const [item, setItem] = useState('');
  const [basis, setBasis] = useState<JobBasis>('pieces');
  const [rate, setRate] = useState('');
  const [planned, setPlanned] = useState('');
  const [note, setNote] = useState('');
  return (
    <Card style={styles.gap}>
      <TextField label={bi('पार्टी (वेंडर)', 'Vendor')} value={party} onChangeText={setParty} maxLength={60} />
      <TextField label={bi('मोबाइल', 'Phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={15} />
      <TextField label={bi('आइटम / मोल्ड', 'Item / mould')} value={item} onChangeText={setItem} maxLength={80} />
      <ChoiceRow label={bi('बिल कैसे', 'Bill by')} value={basis} onChange={setBasis} options={[{ id: 'pieces', label: bi('प्रति पीस', 'Per piece') }, { id: 'hours', label: bi('प्रति घंटा', 'Per hour') }]} />
      <TextField label={basis === 'pieces' ? bi('रेट प्रति पीस (₹)', 'Rate per piece (₹)') : bi('रेट प्रति घंटा (₹)', 'Rate per hour (₹)')} value={rate} onChangeText={setRate} numeric />
      <TextField label={bi('कितने पीस चाहिए', 'Pieces ordered')} value={planned} onChangeText={setPlanned} numeric />
      <TextField label={bi('नोट', 'Note')} value={note} onChangeText={setNote} maxLength={200} />
      <ErrorNote message={submit.error} />
      <Button
        hi="जॉब ऑर्डर सेव करें"
        en="Save job order"
        disabled={submit.busy}
        onPress={() =>
          void submit
            .run(async () => {
              if (!party.trim() || !item.trim()) throw new Error('पार्टी और आइटम लिखें · Enter vendor and item');
              await api.place({ party, partyPhone: phone.trim() || undefined, item, basis, rate: parseAmount(rate), planned: parseAmount(planned), note });
            })
            .then((ok) => ok && onDone())
        }
      />
      {!api.approver ? <Text style={type.small}>{bi('जॉब मंज़ूरी के बाद ही शुरू होगा', 'The job starts after a job approver approves it')}</Text> : null}
    </Card>
  );
}

function Jobs({ api, party }: { api: Api; party: Party }) {
  const bi = useBi();
  const money = useSeePrices();
  const { can, isAdmin } = useAuth();
  const bills = useTrials(money && (isAdmin || can('trials'))).data?.invoices.filter((x) => (x as { jobId?: string }).jobId);
  const [open, setOpen] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  if (!api.jobs) return <SkeletonCard lines={4} style={styles.gap} />;
  const list = api.jobs.filter((j) => (showClosed ? j.status === 'closed' : j.status === 'open'));
  return (
    <>
      <View style={[styles.wrap, styles.gap]}>
        <Chip tone={!showClosed ? 'ok' : 'neutral'} label={bi('चालू', 'Open')} selected={!showClosed} onPress={() => setShowClosed(false)} />
        <Chip tone={showClosed ? 'ok' : 'neutral'} label={bi('बंद', 'Closed')} selected={showClosed} onPress={() => setShowClosed(true)} />
      </View>
      {list.length ? null : (
        <Card style={styles.gap}>
          <EmptyNote hi="कोई जॉब नहीं" en="No jobs" />
        </Card>
      )}
      {list.map((j) => (
        <Card key={j.id} style={styles.gap}>
          <Text style={type.eyebrow}>{`${j.no}${j.approval === 'pending' ? ' · ⏳ Under approval' : j.approval === 'rejected' ? ' · Turned down' : ''}`}</Text>
          <Text style={type.h2}>{`${j.party} · ${j.item}`}</Text>
          <Text style={type.small}>
            {bi(`बने ${groupIN(j.made)} / ${groupIN(j.planned)} · भेजे ${groupIN(j.sent)} · ${j.hours} घंटे`, `Made ${groupIN(j.made)} / ${groupIN(j.planned)} · sent ${groupIN(j.sent)} · ${j.hours} h`)}
            {money ? ` · ${j.basis === 'pieces' ? `₹${j.rate}/pc` : `₹${j.rate}/h`} · billed ${j.billedQty}` : ''}
          </Text>
          {j.approval === 'pending' && api.approver ? (
            <View style={styles.wrap}>
              <Chip tone="ok" label={bi('मंज़ूर', 'Approve')} onPress={() => void api.decide(j, true)} />
              <Chip tone="due" label={bi('नामंज़ूर', 'Turn down')} onPress={() => void api.decide(j, false)} />
            </View>
          ) : null}
          {j.status === 'open' && j.approval !== 'pending' && j.approval !== 'rejected' ? (
            <Chip label={open === j.id ? bi('बंद करें', 'Close') : bi('एंट्री / चालान / बिल', 'Entry / challan / bill')} onPress={() => setOpen(open === j.id ? null : j.id)} />
          ) : null}
          {open === j.id ? <JobActions j={j} api={api} party={party} /> : null}
          {(bills ?? [])
            .filter((b) => (b as { jobId?: string }).jobId === j.id)
            .map((b) => (
              <Text key={b.id} style={[type.small, { color: colors.primary }]}>
                {`• ${bi('बिल', 'Bill')} ${b.no}: ${rupee(b.total)} (GST ${b.gstRate}%) · ${b.approval === 'pending' ? '⏳ Under approval' : b.approval === 'rejected' ? 'Turned down' : `paid ${rupee(b.paid)}`}`}
              </Text>
            ))}
          {api.entries
            ?.filter((e) => e.jobId === j.id)
            .slice(0, 5)
            .map((e) => (
              <Text key={e.id} style={type.small}>
                {e.kind === 'made'
                  ? `• ${new Date(e.at).toLocaleDateString('en-IN')} made ${groupIN(e.pcs)} pcs${e.hours ? `, ${e.hours} h` : ''}${e.machine ? ` on ${e.machine}` : ''}${e.material ? ` · used ${e.matQty} ${e.unit} ${e.material}` : ''} · ${e.byName ?? ''}`
                  : `• ${new Date(e.at).toLocaleDateString('en-IN')} challan ${e.challanNo}: ${groupIN(e.pcs)} pcs sent${e.vehicle ? ` · ${e.vehicle}` : ''} · ${e.byName ?? ''}`}
              </Text>
            ))}
        </Card>
      ))}
    </>
  );
}

function JobActions({ j, api, party }: { j: JobOrder; api: Api; party: Party }) {
  const bi = useBi();
  const { can, isAdmin } = useAuth();
  const submit = useSubmit();
  const brand = useBrand();
  const { settings } = useBilling();
  const trials = useTrials(isAdmin || can('trials'));
  const { active: machines } = useMachines();
  const [mode, setMode] = useState<'made' | 'challan' | 'bill'>(can('production') || isAdmin ? 'made' : 'challan');
  const [pcs, setPcs] = useState('');
  const [hours, setHours] = useState('');
  const [machine, setMachine] = useState('');
  const vendor = party.stocks?.find((s) => s.party.toLowerCase() === j.party.toLowerCase());
  const [material, setMaterial] = useState('');
  const [matQty, setMatQty] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [done, setDone] = useState('');
  const left = j.made - j.sent;
  return (
    <View style={styles.box}>
      <View style={styles.wrap}>
        {can('production') || isAdmin ? <Chip label={bi('बने पीस', 'Made')} selected={mode === 'made'} onPress={() => setMode('made')} /> : null}
        <Chip label={bi('चालान', 'Challan')} selected={mode === 'challan'} onPress={() => setMode('challan')} />
        {can('trials') || isAdmin ? <Chip label={bi('बिल', 'Bill')} selected={mode === 'bill'} onPress={() => setMode('bill')} /> : null}
      </View>
      {mode === 'made' ? (
        <>
          <TextField label={bi('पीस बने', 'Pieces made')} value={pcs} onChangeText={setPcs} numeric />
          <TextField label={bi('मशीन घंटे', 'Machine hours')} value={hours} onChangeText={setHours} numeric />
          <SelectField label={bi('मशीन', 'Machine')} value={machine} onChange={setMachine} options={(machines ?? []).map((m) => ({ value: m.name, label: m.name }))} />
          <SelectField
            label={bi('पार्टी का माल लगा', "Vendor's material used")}
            value={material}
            onChange={setMaterial}
            options={[{ value: '', label: bi('कोई नहीं', 'None') }, ...(vendor?.lines ?? []).map((l) => ({ value: l.material, label: l.material, sub: `${l.qty} ${l.unit} left` }))]}
          />
          {material ? <TextField label={bi('कितना (kg)', 'How much')} value={matQty} onChangeText={setMatQty} numeric /> : null}
          <Text style={type.small}>{bi('यह हमारा स्टॉक नहीं है', 'This is not our stock')}</Text>
        </>
      ) : mode === 'challan' ? (
        <>
          <Text style={type.small}>{bi(`भेजने को बाकी: ${groupIN(left)} पीस`, `Made, not sent: ${groupIN(left)} pcs`)}</Text>
          <TextField label={bi('पीस भेजे', 'Pieces sent')} value={pcs} onChangeText={setPcs} numeric />
          <TextField label={bi('गाड़ी नंबर', 'Vehicle no.')} value={vehicle} onChangeText={setVehicle} maxLength={20} />
        </>
      ) : (
        <Text style={type.small}>
          {j.basis === 'pieces'
            ? bi(`बिल: ${groupIN(j.sent - j.billedQty)} भेजे पीस × ₹${j.rate} = ${rupee((j.sent - j.billedQty) * j.rate)} + GST`, `Bill: ${groupIN(j.sent - j.billedQty)} sent pcs × ₹${j.rate} = ${rupee((j.sent - j.billedQty) * j.rate)} + GST`)
            : bi(`बिल: ${j.hours - j.billedQty} घंटे × ₹${j.rate} = ${rupee((j.hours - j.billedQty) * j.rate)} + GST`, `Bill: ${j.hours - j.billedQty} h × ₹${j.rate} = ${rupee((j.hours - j.billedQty) * j.rate)} + GST`)}
        </Text>
      )}
      <ErrorNote message={submit.error} />
      {done ? <Text style={[type.bodySemi, { color: colors.primary }]}>{done}</Text> : null}
      <Button
        hi="सेव करें"
        en="Save"
        disabled={submit.busy}
        onPress={() =>
          void submit.run(async () => {
            if (mode === 'made') {
              if (parseAmount(pcs) <= 0) throw new Error('पीस लिखें · Enter pieces');
              await api.addMade(j, { pcs: parseAmount(pcs), hours: parseAmount(hours), machine: machine || undefined, material: material || undefined, matQty: parseAmount(matQty) || undefined, unit: vendor?.lines.find((l) => l.material === material)?.unit }, vendor);
              setDone(bi('बने पीस जुड़े', 'Pieces made saved'));
            } else if (mode === 'challan') {
              if (parseAmount(pcs) <= 0) throw new Error('पीस लिखें · Enter pieces');
              const no = await api.addChallan(j, { pcs: parseAmount(pcs), vehicle });
              setDone(bi(`चालान ${no} बना`, `Challan ${no} made`));
            } else {
              const no = await api.bill(j, settings?.gstRate ?? 18, settings?.prefix || brand.short, trials.data?.invoices ?? []);
              setDone(bi(`बिल ${no} बना, नीचे दिखेगा`, `Bill ${no} made; it shows under this job`));
            }
            setPcs('');
            setHours('');
            setMatQty('');
          })
        }
      />
      {j.made >= j.planned && j.sent >= j.made && (can('trials') || isAdmin) ? <Chip label={bi('जॉब बंद करें', 'Close job')} onPress={() => void api.close(j)} /> : null}
    </View>
  );
}

function Register({ party }: { party: Party }) {
  const bi = useBi();
  const submit = useSubmit();
  const [who, setWho] = useState('');
  const [material, setMaterial] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('kg');
  const [challan, setChallan] = useState('');
  return (
    <>
      <Card style={styles.gap}>
        <Label>{bi('पार्टी से माल आया', 'Material received from vendor')}</Label>
        <TextField label={bi('पार्टी', 'Vendor')} value={who} onChangeText={setWho} maxLength={60} />
        <TextField label={bi('माल', 'Material')} value={material} onChangeText={setMaterial} maxLength={80} />
        <TextField label={bi('मात्रा', 'Quantity')} value={qty} onChangeText={setQty} numeric />
        <TextField label={bi('इकाई', 'Unit')} value={unit} onChangeText={setUnit} maxLength={8} />
        <TextField label={bi('चालान नंबर', 'Their challan no.')} value={challan} onChangeText={setChallan} maxLength={30} />
        <ErrorNote message={submit.error} />
        <Button
          hi="जोड़ें"
          en="Add"
          disabled={submit.busy}
          onPress={() =>
            void submit.run(async () => {
              if (!who.trim() || !material.trim() || parseAmount(qty) <= 0) throw new Error('पार्टी, माल और मात्रा लिखें · Enter vendor, material and quantity');
              await party.add({ party: who, material, kind: 'in', qty: parseAmount(qty), unit: unit.trim() || 'kg', challan: challan.trim() || undefined });
              setQty('');
              setChallan('');
            })
          }
        />
      </Card>
      {(party.stocks ?? []).map((s) => (
        <Card key={s.party} style={styles.gap}>
          <Text style={type.bodySemi}>{s.party}</Text>
          {s.lines.map((l) => (
            <Text key={l.material + l.unit} style={[type.small, l.qty < 0 && { color: colors.destructive }]}>{`${l.material}: ${l.qty} ${l.unit} left (received ${l.inQty})`}</Text>
          ))}
        </Card>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  box: { gap: 10, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
});
