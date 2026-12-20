// A4 colour document for printing / "Save as PDF": a tax invoice (?id=inv-…) or an order
// confirmation / quotation (?order=…). Only the page itself goes on paper (see WebPolish print CSS).
import { useBrand } from '../store/brand';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, SkeletonCard } from '../components/ui';
import { dataAttr } from '../components/WebPolish';
import { BRAND } from '../config/brand';
import { backend } from '../lib/backend';
import { printDoc } from '../lib/printDoc';
import { useBi } from '../lib/lang';
import { bagId, useBags } from '../store/bags';
import { amountInWords, billMath, BillingSettings, Invoice, InvoiceLine, SaleType, stateName, stateOfGstin, useBilling, useInvoice } from '../store/billing';
import { colourById, productById } from '../store/catalog';
import { Order } from '../store/orders';
import { computeTotal } from '../store/selectors';
import { Customer } from '../store/types';

const LOGO = require('../../assets/brand/vpp-logo.png');
const BLUE = '#1d4f9e';
const INK = '#1f2733';
const SOFT = '#eef3fb';
const LINE = '#c9d5e8';

const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateText = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

interface Doc {
  title: string;
  sub: string;
  no: string;
  date: string;
  extra: { label: string; value: string }[];
  type: SaleType;
  customer: string;
  address?: string;
  phone?: string;
  gstin?: string;
  stateCode: string;
  inter: boolean;
  lines: (InvoiceLine & { colour?: string })[];
  deliveryFee: number;
  feeTaxable: number;
  feeTax: number;
  gstRate: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  received?: number;
  firm: Partial<BillingSettings>;
  isOrder: boolean;
}

export default function InvoiceScreen() {
  const bi = useBi();
  const router = useRouter();
  const { id, order } = useLocalSearchParams<{ id?: string; order?: string }>();
  const inv = useInvoice(id);
  const { settings } = useBilling();
  const { bags } = useBags();
  const [o, setO] = useState<Order | null | undefined>(undefined);
  const [cust, setCust] = useState<Customer & { gstin?: string; billAddress?: string; stateCode?: string } | null>(null);
  const [type, setType] = useState<SaleType>('b2b');
  useEffect(() => {
    if (!order) return;
    let alive = true;
    backend
      .getDoc('orders', order)
      .then(async (d) => {
        if (!alive) return;
        const ord = d as unknown as Order | null;
        setO(ord);
        if (ord?.customerId) setCust((await backend.getDoc('customers', ord.customerId).catch(() => null)) as never);
      })
      .catch(() => alive && setO(null));
    return () => {
      alive = false;
    };
  }, [order]);

  const doc: Doc | null | undefined = useMemo(() => {
    if (id) {
      if (inv === undefined) return undefined;
      if (!inv) return null;
      return fromInvoice(inv);
    }
    if (o === undefined || !settings) return undefined;
    if (!o) return null;
    return fromOrder(o, settings, type, cust, bags ?? []);
  }, [id, inv, o, settings, type, cust, bags]);

  return (
    <Screen header={<ScreenHeader back eyebrow="PDF" title={order ? bi('ऑर्डर PDF', 'Order PDF') : bi('बिल PDF', 'Invoice PDF')} subtitle={bi('छापें या "PDF में सेव करें" चुनें', 'Print, or choose "Save as PDF"')} />}>
      <Card style={styles.bar}>
        <View style={styles.barRow}>
          {Platform.OS === 'web' ? <Button hi="छापें / PDF" en="Print / Save PDF" onPress={printDoc} style={styles.flex} disabled={!doc} /> : null}
          <Button variant="secondary" hi="वापस" en="Back" onPress={() => router.back()} style={styles.flex} />
        </View>
        {order ? (
          <View style={styles.barRow}>
            <Chip tone={type === 'b2b' ? 'ok' : 'neutral'} selected={type === 'b2b'} label="B2B · GST extra" onPress={() => setType('b2b')} />
            <Chip tone={type === 'b2c' ? 'ok' : 'neutral'} selected={type === 'b2c'} label="B2C · GST included" onPress={() => setType('b2c')} />
          </View>
        ) : null}
        <Text style={styles.hint}>{bi('प्रिंट में "Background graphics" चालू रखें ताकि रंग आएँ', 'Keep "Background graphics" on in the print dialog for colours')}</Text>
      </Card>
      {doc === undefined ? <SkeletonCard lines={8} /> : doc === null ? <EmptyNote hi="नहीं मिला" en="Not found" /> : <Sheet doc={doc} />}
    </Screen>
  );
}

function fromInvoice(inv: Invoice): Doc {
  return {
    title: 'TAX INVOICE',
    sub: inv.type === 'b2b' ? 'B2B · Original for recipient' : 'B2C · Retail',
    no: inv.no,
    date: dateText(inv.at),
    extra: [
      ...(inv.orderNo ? [{ label: 'Order no.', value: inv.orderNo }] : []),
      { label: 'Place of supply', value: `${stateName(inv.stateCode)} (${inv.stateCode})` },
      ...(inv.vehicle && inv.vehicle !== 'self' ? [{ label: 'Transport', value: inv.vehicle === 'truck' ? 'Truck' : 'Tempo' }] : []),
    ],
    type: inv.type,
    customer: inv.customer,
    address: inv.address,
    phone: inv.phone,
    gstin: inv.gstin,
    stateCode: inv.stateCode,
    inter: inv.inter,
    lines: inv.lines.map((l) => ({ ...l, colour: productById(l.productId).colour })),
    deliveryFee: inv.deliveryFee,
    feeTaxable: inv.feeTaxable,
    feeTax: inv.feeTax,
    gstRate: inv.gstRate,
    taxable: inv.taxable,
    cgst: inv.cgst,
    sgst: inv.sgst,
    igst: inv.igst,
    roundOff: inv.roundOff,
    total: inv.total,
    received: inv.received,
    firm: inv.firm,
    isOrder: false,
  };
}

function fromOrder(o: Order, s: BillingSettings, type: SaleType, c: { gstin?: string; billAddress?: string; address?: string; stateCode?: string; phone?: string } | null, bags: { no: number; productId: string | null; status: string; lockedFor?: { kind: string; id: string } | null }[]): Doc {
  const gstin = c?.gstin;
  const stateCode = stateOfGstin(gstin) ?? c?.stateCode ?? s.stateCode;
  const inter = stateCode !== s.stateCode;
  const amounts = o.lines.map((l) => computeTotal(l.productId, l.qty, l.rate));
  const m = billMath(type, amounts, o.deliveryFee ?? 0, s.gstRate, inter);
  const mine = bags.filter((b) => b.status === 'filled' && b.lockedFor?.kind === 'order' && b.lockedFor.id === o.id);
  return {
    title: 'ORDER CONFIRMATION',
    sub: 'Proforma · not a tax invoice',
    no: o.no,
    date: dateText(o.at),
    extra: [...(o.dueDate ? [{ label: 'Required by', value: dateText(`${o.dueDate}T00:00:00`) }] : []), { label: 'Place of supply', value: `${stateName(stateCode)} (${stateCode})` }],
    type,
    customer: o.customer,
    address: c?.billAddress ?? c?.address,
    phone: o.phone ?? c?.phone,
    gstin,
    stateCode,
    inter,
    lines: o.lines.map((l, n) => {
      const p = productById(l.productId);
      return {
        productId: l.productId,
        name: p.nameEn,
        hsn: s.hsn,
        unit: p.rateUnit === 'per1000' ? '1000 pcs' : 'pcs',
        qty: l.qty,
        rate: l.rate,
        amount: amounts[n],
        taxable: m.lines[n].taxable,
        tax: m.lines[n].tax,
        saleId: '',
        bags: mine.filter((b) => b.productId === l.productId).map((b) => b.no),
        colour: p.colour,
      };
    }),
    deliveryFee: o.deliveryFee ?? 0,
    feeTaxable: m.fee.taxable,
    feeTax: m.fee.tax,
    gstRate: s.gstRate,
    taxable: m.taxable,
    cgst: m.cgst,
    sgst: m.sgst,
    igst: m.igst,
    roundOff: m.roundOff,
    total: m.total,
    firm: s,
    isOrder: true,
  };
}

function Sheet({ doc }: { doc: Doc }) {
  const brand = useBrand();
  const { width } = useWindowDimensions();
  const f = doc.firm;
  const half = doc.gstRate / 2;
  const page = (
    <View style={styles.page} {...dataAttr({ print: '' })}>
      {/* header */}
      <View style={styles.head}>
        <Image source={brand.logo ? { uri: brand.logo } : LOGO} style={styles.logo} resizeMode="contain" />
        <View style={styles.flex}>
          <Text style={styles.firm}>{f.firmName || BRAND.name}</Text>
          <Text style={styles.tag}>{BRAND.tagline.en}</Text>
          <Text style={styles.small}>{f.address}</Text>
          <Text style={styles.small}>{[f.phone, f.email].filter(Boolean).join('  ·  ')}</Text>
          {f.gstin ? <Text style={styles.gst}>{`GSTIN: ${f.gstin}   ·   State: ${stateName(f.stateCode)} (${f.stateCode})`}</Text> : <Text style={styles.small}>{`State: ${stateName(f.stateCode)} (${f.stateCode})`}</Text>}
        </View>
        <View style={styles.titleBox}>
          <Text style={styles.title}>{doc.title}</Text>
          <Text style={styles.titleSub}>{doc.sub}</Text>
        </View>
      </View>
      <View style={styles.band} />

      {/* parties and numbers */}
      <View style={styles.two}>
        <View style={[styles.box, styles.flex]}>
          <Text style={styles.boxLabel}>BILL TO</Text>
          <Text style={styles.party}>{doc.customer}</Text>
          {doc.address ? <Text style={styles.small}>{doc.address}</Text> : null}
          {doc.phone ? <Text style={styles.small}>{`Phone: ${doc.phone}`}</Text> : null}
          {doc.gstin ? <Text style={styles.gst}>{`GSTIN: ${doc.gstin}`}</Text> : doc.type === 'b2b' ? <Text style={styles.small}>GSTIN: —</Text> : null}
          <Text style={styles.small}>{`State: ${stateName(doc.stateCode)} (${doc.stateCode})`}</Text>
        </View>
        <View style={[styles.box, styles.meta]}>
          <Meta label={doc.isOrder ? 'Order no.' : 'Invoice no.'} value={doc.no} strong />
          <Meta label="Date" value={doc.date} />
          {doc.extra.map((e) => (
            <Meta key={e.label} label={e.label} value={e.value} />
          ))}
          <Meta label="Type" value={doc.type === 'b2b' ? 'B2B (GST extra)' : 'B2C (GST included)'} />
        </View>
      </View>

      {/* items */}
      <View style={styles.table}>
        <View style={[styles.tr, styles.th]}>
          <Text style={[styles.thText, styles.cNo]}>#</Text>
          <Text style={[styles.thText, styles.cItem]}>Item</Text>
          <Text style={[styles.thText, styles.cHsn]}>HSN</Text>
          <Text style={[styles.thText, styles.cQty]}>Qty</Text>
          <Text style={[styles.thText, styles.cRate]}>{doc.type === 'b2b' ? 'Rate' : 'Rate (incl.)'}</Text>
          <Text style={[styles.thText, styles.cAmt]}>Taxable</Text>
          <Text style={[styles.thText, styles.cGst]}>GST</Text>
          <Text style={[styles.thText, styles.cAmt]}>Amount</Text>
        </View>
        {doc.lines.map((l, i) => (
          <View key={i} style={[styles.tr, i % 2 ? styles.trAlt : null]}>
            <Text style={[styles.td, styles.cNo]}>{i + 1}</Text>
            <View style={styles.cItem}>
              <View style={styles.itemRow}>
                <View style={[styles.swatch, { backgroundColor: colourById(l.colour)?.hex ?? '#ccc' }]} />
                <Text style={styles.tdStrong}>{l.name}</Text>
              </View>
              {l.bags?.length ? <Text style={styles.tdSmall}>{`Bags: ${l.bags.map(bagId).join(', ')}`}</Text> : null}
            </View>
            <Text style={[styles.td, styles.cHsn]}>{l.hsn}</Text>
            <Text style={[styles.td, styles.cQty]}>{`${l.qty.toLocaleString('en-IN')} ${l.unit === 'pcs' ? 'pcs' : ''}`}</Text>
            <Text style={[styles.td, styles.cRate]}>{money(l.rate)}</Text>
            <Text style={[styles.td, styles.cAmt]}>{money(l.taxable)}</Text>
            <Text style={[styles.td, styles.cGst]}>{`${doc.gstRate}%`}</Text>
            <Text style={[styles.td, styles.cAmt]}>{money(l.taxable + l.tax)}</Text>
          </View>
        ))}
        {doc.deliveryFee ? (
          <View style={styles.tr}>
            <Text style={[styles.td, styles.cNo]}>{doc.lines.length + 1}</Text>
            <Text style={[styles.tdStrong, styles.cItem]}>Delivery / freight</Text>
            <Text style={[styles.td, styles.cHsn]}>9965</Text>
            <Text style={[styles.td, styles.cQty]}>1</Text>
            <Text style={[styles.td, styles.cRate]}>{money(doc.deliveryFee)}</Text>
            <Text style={[styles.td, styles.cAmt]}>{money(doc.feeTaxable)}</Text>
            <Text style={[styles.td, styles.cGst]}>{`${doc.gstRate}%`}</Text>
            <Text style={[styles.td, styles.cAmt]}>{money(doc.feeTaxable + doc.feeTax)}</Text>
          </View>
        ) : null}
        <View style={[styles.tr, styles.tfoot]}>
          <Text style={[styles.tdStrong, styles.cNo]} />
          <Text style={[styles.tdStrong, styles.cItem]}>Total</Text>
          <Text style={[styles.td, styles.cHsn]} />
          <Text style={[styles.tdStrong, styles.cQty]}>{doc.lines.reduce((s, l) => s + l.qty, 0).toLocaleString('en-IN')}</Text>
          <Text style={[styles.td, styles.cRate]} />
          <Text style={[styles.tdStrong, styles.cAmt]}>{money(doc.taxable)}</Text>
          <Text style={[styles.td, styles.cGst]} />
          <Text style={[styles.tdStrong, styles.cAmt]}>{money(doc.total - doc.roundOff)}</Text>
        </View>
      </View>

      {/* totals */}
      <View style={styles.two}>
        <View style={[styles.flex, styles.words]}>
          <Text style={styles.boxLabel}>AMOUNT IN WORDS</Text>
          <Text style={styles.wordsText}>{amountInWords(doc.total)}</Text>
          {f.bankAccount || f.upi ? (
            <View style={styles.bank}>
              <Text style={styles.boxLabel}>BANK DETAILS</Text>
              {f.bankName ? <Text style={styles.small}>{`Bank: ${f.bankName}${f.bankBranch ? `, ${f.bankBranch}` : ''}`}</Text> : null}
              {f.bankAccount ? <Text style={styles.small}>{`A/c: ${f.bankAccount}   IFSC: ${f.bankIfsc ?? ''}`}</Text> : null}
              {f.upi ? <Text style={styles.small}>{`UPI: ${f.upi}`}</Text> : null}
            </View>
          ) : null}
        </View>
        <View style={styles.sum}>
          <Row label="Taxable value" value={money(doc.taxable)} />
          {doc.inter ? (
            <Row label={`IGST @ ${doc.gstRate}%`} value={money(doc.igst)} />
          ) : (
            <>
              <Row label={`CGST @ ${half}%`} value={money(doc.cgst)} />
              <Row label={`SGST @ ${half}%`} value={money(doc.sgst)} />
            </>
          )}
          {doc.roundOff ? <Row label="Round off" value={money(doc.roundOff)} /> : null}
          <View style={styles.grand}>
            <Text style={styles.grandLabel}>{doc.isOrder ? 'ORDER VALUE' : 'GRAND TOTAL'}</Text>
            <Text style={styles.grandValue}>{`₹ ${money(doc.total)}`}</Text>
          </View>
          {doc.received !== undefined ? (
            <>
              <Row label="Received" value={money(doc.received)} />
              <Row label="Balance due" value={money(doc.total - doc.received)} strong />
            </>
          ) : null}
        </View>
      </View>

      {/* terms, stamp and signature */}
      <View style={[styles.two, styles.foot]}>
        <View style={styles.flex}>
          <Text style={styles.boxLabel}>TERMS</Text>
          <Text style={styles.small}>{f.terms}</Text>
          {doc.isOrder ? <Text style={styles.small}>Prices and GST as on the order date. Final tax invoice is issued at dispatch.</Text> : null}
        </View>
        {doc.type === 'b2b' ? (
          <View style={styles.signs}>
            <View style={styles.stamp}>
              <Text style={styles.stampText}>Stamp</Text>
            </View>
            <View style={styles.sign}>
              <Text style={styles.signFor}>{`For ${f.firmName || BRAND.name}`}</Text>
              <View style={styles.signLine} />
              <Text style={styles.small}>Authorised Signatory</Text>
            </View>
          </View>
        ) : (
          <View style={styles.sign}>
            <Text style={styles.signFor}>{`For ${f.firmName || BRAND.name}`}</Text>
            <View style={styles.signLine} />
            <Text style={styles.small}>Authorised Signatory</Text>
          </View>
        )}
      </View>
      {doc.type === 'b2b' && !doc.isOrder ? (
        <View style={styles.receiver}>
          <Text style={styles.small}>Received the goods in good condition</Text>
          <View style={[styles.signLine, styles.receiverLine]} />
          <Text style={styles.small}>{"Receiver's signature & stamp"}</Text>
        </View>
      ) : null}
      <Text style={styles.thanks}>Thank you for your business · This is a computer generated document</Text>
    </View>
  );
  return width < 820 ? (
    <ScrollView horizontal contentContainerStyle={styles.scroll}>
      {page}
    </ScrollView>
  ) : (
    <View style={styles.center}>{page}</View>
  );
}

function Meta({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.metaRow}>
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={[styles.metaValue, strong && styles.metaStrong]}>{value}</Text>
    </View>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.sumRow}>
      <Text style={[styles.small, strong && styles.tdStrong]}>{label}</Text>
      <Text style={[styles.sumValue, strong && styles.tdStrong]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bar: { marginTop: 12, gap: 10 },
  barRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  hint: { fontSize: 12, color: '#667' },
  scroll: { paddingVertical: 12 },
  center: { alignItems: 'center', paddingVertical: 12 },
  page: { width: 794, minHeight: 1100, backgroundColor: '#fff', padding: 30, gap: 14, borderRadius: 4, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  head: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  logo: { width: 86, height: 78 },
  firm: { fontSize: 22, fontWeight: '900', color: BLUE, letterSpacing: 0.3 },
  tag: { fontSize: 11, fontWeight: '700', color: '#c0392b', marginBottom: 3 },
  small: { fontSize: 10.5, color: INK, lineHeight: 15 },
  gst: { fontSize: 11, fontWeight: '800', color: INK, marginTop: 2 },
  titleBox: { alignItems: 'flex-end', paddingLeft: 10 },
  title: { fontSize: 18, fontWeight: '900', color: '#fff', backgroundColor: BLUE, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 6, letterSpacing: 1 },
  titleSub: { fontSize: 10, color: '#556', marginTop: 4 },
  band: { height: 4, borderRadius: 2, backgroundColor: BLUE },
  two: { flexDirection: 'row', gap: 14 },
  box: { borderWidth: 1, borderColor: LINE, borderRadius: 8, padding: 12, gap: 2, backgroundColor: SOFT },
  boxLabel: { fontSize: 9.5, fontWeight: '900', color: BLUE, letterSpacing: 1.2, marginBottom: 3 },
  party: { fontSize: 15, fontWeight: '800', color: INK },
  meta: { width: 270, gap: 4 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  metaLabel: { fontSize: 10.5, color: '#556' },
  metaValue: { fontSize: 10.5, fontWeight: '700', color: INK, textAlign: 'right', flexShrink: 1 },
  metaStrong: { fontSize: 13, color: BLUE, fontWeight: '900' },
  table: { borderWidth: 1, borderColor: LINE, borderRadius: 8, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: LINE },
  trAlt: { backgroundColor: '#f8fafd' },
  th: { backgroundColor: BLUE, borderBottomWidth: 0 },
  thText: { fontSize: 10, fontWeight: '800', color: '#fff', letterSpacing: 0.4 },
  tfoot: { backgroundColor: SOFT, borderBottomWidth: 0 },
  td: { fontSize: 10.5, color: INK },
  tdStrong: { fontSize: 11, fontWeight: '800', color: INK },
  tdSmall: { fontSize: 9, color: '#667', marginTop: 2 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(0,0,0,0.2)' },
  cNo: { width: 22 },
  cItem: { flex: 1, minWidth: 0, paddingRight: 6 },
  cHsn: { width: 44 },
  cQty: { width: 70, textAlign: 'right' },
  cRate: { width: 70, textAlign: 'right' },
  cAmt: { width: 84, textAlign: 'right' },
  cGst: { width: 40, textAlign: 'right' },
  words: { gap: 2 },
  wordsText: { fontSize: 11, fontWeight: '700', color: INK, fontStyle: 'italic' },
  bank: { marginTop: 10 },
  sum: { width: 280, borderWidth: 1, borderColor: LINE, borderRadius: 8, padding: 10, gap: 4 },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  sumValue: { fontSize: 10.5, color: INK, fontVariant: ['tabular-nums'] },
  grand: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: BLUE, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8, marginVertical: 4 },
  grandLabel: { fontSize: 11, fontWeight: '900', color: '#fff', letterSpacing: 1 },
  grandValue: { fontSize: 16, fontWeight: '900', color: '#fff' },
  foot: { marginTop: 6, alignItems: 'flex-end' },
  signs: { flexDirection: 'row', gap: 14, alignItems: 'flex-end' },
  stamp: { width: 110, height: 90, borderWidth: 1.5, borderColor: LINE, borderStyle: 'dashed', borderRadius: 50, alignItems: 'center', justifyContent: 'center' },
  stampText: { fontSize: 10, color: '#99a' },
  sign: { width: 190, alignItems: 'center', gap: 4 },
  signFor: { fontSize: 10.5, fontWeight: '800', color: INK, marginBottom: 36 },
  signLine: { alignSelf: 'stretch', height: 1, backgroundColor: INK },
  receiver: { alignSelf: 'flex-start', width: 260, gap: 4, marginTop: 6 },
  receiverLine: { marginTop: 34 },
  thanks: { marginTop: 'auto', textAlign: 'center', fontSize: 9.5, color: '#778', paddingTop: 10, borderTopWidth: 1, borderTopColor: LINE },
});
