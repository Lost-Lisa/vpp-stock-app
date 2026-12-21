import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/** both = हिंदी + English (default), en = English only, hi = हिंदी only */
export type Lang = 'both' | 'en' | 'hi';
const KEY = 'ui-language';

const DEV = /[ऀ-ॿ]/g;
const LATIN = /[A-Za-z]/g;
const DIGITS = /\d[\d,.]*/g;

/** Hindi → English, longest phrase first (applied as substring replacement). */
const HI_EN: Record<string, string> = {
  'उत्पादन जोड़ें': 'Add production',
  'बिक्री जोड़ें': 'Add sale',
  'भुगतान जोड़ें': 'Add payment',
  'खर्च जोड़ें': 'Add expense',
  'आज का हिसाब': "Today's ledger",
  'खाते बाकी': 'accounts pending',
  'प्रति हज़ार': 'per 1,000',
  'प्रति नग': 'per piece',
  'मग 1 लीटर, सभी रंग': 'Mug 1L, all colours',
  'मग 1 लीटर': 'Mug 1L',
  '96 ढक्कन': '96 Cap',
  'मोल्ड / मशीन मरम्मत': 'Mould / machine repair',
  'डीज़ल / भाड़ा': 'Diesel / transport',
  'टेम्पो / पिकअप': 'Tempo / pickup',
  'ग्राहक ख़ुद ले गया': 'Customer pickup',
  'नग': 'pcs',
  'फुट': 'ft',
  'डीज़ल': 'Diesel',
  'बिजली बिल': 'Electricity',
  'मज़दूरी': 'Labour wages',
  'मरम्मत': 'Repair',
  'अन्य': 'Other',
  'नकद': 'Cash',
  'बैंक': 'Bank',
  'दिन (A)': 'Day (A)',
  'रात (B)': 'Night (B)',
  'फर्म लौटाएगी': 'Firm owes to return',
  'फर्म पर कुल देय': 'Total owed by firm',
  'फर्म पर देय': 'Owed by firm',
  'साझेदारों को लौटाना': 'to return to partners',
  'इस महीने कोई खर्च नहीं': 'No expenses this month',
  'इस महीने': 'this month',
  'खर्च की सूची': 'Expense list',
  'खर्च दर्ज': 'Expense recorded',
  'उत्पादन दर्ज': 'Production logged',
  'पैसे दिए:': 'Paid by:',
  'पैसे दिए': 'Paid by',
  'वापसी दर्ज करें': 'Settle',
  'सारा डेटा मिटाएँ': 'Erase all data',
  'सब मिटाएँ': 'Erase all',
  'सारा स्टॉक, बिक्री, भुगतान और खर्च मिट जाएगा। यूज़र और साझेदार रहेंगे। यह वापस नहीं होगा।':
    'All stock, sales, payments and expenses will be erased. Users and partners stay. This cannot be undone.',
  'लाइव जाने से पहले टेस्ट एंट्री साफ़ करने के लिए।': 'Use this to clear test entries before going live.',
  'वही पता लिखें जो वेबसाइट का है, जैसे stock.yourname.com या 192.168.1.10:3000':
    'Enter the same address as the website, e.g. stock.yourname.com or 192.168.1.10:3000',
  'यह पहला खाता Admin होगा। बाकी लोगों को बाद में "और" टैब से जोड़ें।':
    'This first account will be the Admin. Add everyone else later from the More tab.',
  'सर्वर से जुड़ें': 'Connect to server',
  'सर्वर नहीं मिला': 'Server not found',
  'पहली बार सेटअप': 'First-time setup',
  'सर्वर का पता': 'Server address',
  'सर्वर बदलें': 'Change server',
  'सर्वर': 'Server',
  'दोबारा कोशिश करें': 'Retry',
  'एडमिन बनाएँ': 'Create admin',
  'लॉग आउट': 'Log out',
  'लॉगिन करें': 'Log in',
  'लॉगिन': 'Log in',
  'जुड़ें': 'Connect',
  'यूज़र जोड़ें': 'Add user',
  'यूज़र': 'Users',
  'नाम बदलें': 'Rename',
  'बदलें': 'Change',
  'साझेदार का नाम': 'Partner name',
  'साझेदार नहीं मिला': 'Partner not found',
  'साझेदार': 'partners',
  'आपका खाता': 'Your account',
  'आपका नाम': 'Your name',
  '(आप)': '(you)',
  'खर्च और साझेदार': 'Expenses & partners',
  'सेव करें': 'Save',
  'बिक्री सेव करें': 'Save sale',
  'खर्च सेव करें': 'Save expense',
  'भुगतान सेव करें': 'Save payment',
  'नई बिक्री': 'New sale',
  'बिक्री और ऑर्डर': 'Sales & orders',
  'आज की बिक्री': 'Sales today',
  'आज की डिस्पैच': "today's dispatch",
  'आज के ऑर्डर': "Today's orders",
  'आज कोई ऑर्डर नहीं': 'No orders today',
  'आज उत्पादन हुआ': 'Today produced',
  'उत्पादन आज': 'Produced today',
  'उत्पादन आया': 'Production in',
  'बिक्री आज': 'Sold today',
  'बिक्री गई': 'Sales out',
  'अभी स्टॉक': 'Stock now',
  'स्टॉक में सिर्फ़': 'Only',
  'टूट-फूट': 'Breakage',
  'कम स्टॉक': 'Low stock',
  'सभी उत्पाद': 'All products',
  'उत्पादन': 'Production',
  'उत्पाद': 'Product',
  'चाल': 'Movement history',
  'स्टॉक = उत्पादन + जोड़ा − बिक्री − रिजेक्ट': 'Stock = production + added − sales − rejected',
  'किसी उत्पाद पर टैप करके स्टॉक जोड़ें या रिजेक्ट करें': 'tap a product to add stock or reject',
  'रिजेक्ट': 'Rejected',
  'डेमो मोड: डेटा सिर्फ़ इसी ब्राउज़र में है': 'Demo mode',
  'डेटा इस तारीख से गिना जा रहा है:': 'Counting data from:',
  'यूज़रनेम': 'Username',
  'आपका कारोबार, एक नज़र में': 'Your business, at a glance',
  'स्टॉक, बिक्री और हिसाब — सब एक जगह।': 'Stock, sales and accounts — all in one place.',
  'Google से जारी रखें': 'Continue with Google',
  'सुप्रभात': 'Good morning',
  'शुभ संध्या': 'Good evening',
  'शुभ रात्रि': 'Good night',
  'ग्राफ़ देखें': 'See charts',
  'ग्राफ़': 'charts',
  'नमस्ते': 'Good afternoon',
  'स्टॉक सारांश': 'Stock summary',
  'बकाया राशि': 'Pending dues',
  'हाल की गतिविधि': 'Recent activity',
  'इन्वेंटरी': 'Inventory',
  'पर्याप्त': 'In stock',
  'खत्म': 'Out',
  'कुल स्टॉक': 'All products',
  'कोई उत्पाद नहीं': 'Nothing here',
  'सभी': 'All',
  'सेटिंग': 'Settings',
  'रिपोर्ट': 'Reports',
  'रेट सूची': 'Price list',
  'रेट': 'Rate',
  'दैनिक': 'Daily',
  'साप्ताहिक': 'Weekly',
  'मासिक': 'Monthly',
  'वार्षिक': 'Yearly',
  'मोबाइल': 'Phone',
  'गाड़ी नंबर': 'Vehicle no.',
  'ग्राहक खोजें': 'Find customers',
  'खोजें': 'search',
  'ड्राइवर': 'Drivers',
  'भाड़ा प्रति खेप': 'Delivery fee per load',
  'प्रति': 'per',
  'भाड़ा': 'Delivery fee',
  'सूचियाँ': 'Lists',
  'रिपोर्ट और ग्राफ़': 'Reports & charts',
  'आंशिक': 'Part delivered',
  'पूरा डिलीवर': 'Delivered',
  'डिलीवरी जोड़ें': 'Add delivery',
  'भेजा': 'Delivered',
  'माल': 'Goods',
  'अभी भेजा': 'Loaded now',
  'बाकी बाद में': 'rest later',
  'विवरण': 'Details',
  'कॉल करें': 'Call',
  'पता': 'Address',
  'ग्राहक का नाम': 'Customer name',
  'गुणवत्ता हमारी पहचान, भरोसा आपका': 'Quality is our identity, trust is yours',
  'Android ऐप डाउनलोड करें': 'Download Android app',
  'फ़ोन में खोलें, "अनजान ऐप" की अनुमति दें': 'Open on the phone and allow install from this source',
  'होम': 'Home',
  'ट्रायल': 'Trials',
  'मंज़ूरी': 'Approvals',
  'सूचना': 'Notifications',
  'दोनों': 'Both',
  'हिं': 'HI',
  'यह डेटाबेस अभी खाली है। आप इसके पहले Admin बनेंगे और बाकी लोगों को मंज़ूरी देंगे।': 'This database is empty. You become the first Admin and approve everyone else.',
  'डेटाबेस नहीं खुला': "Can't open the database",
  'फर्म शुरू करें': 'Start firm',
  'फर्म का नाम': 'Firm name',
  'मंज़ूरी का इंतज़ार': 'Waiting for approval',
  'मंज़ूरी बाकी': 'Pending',
  'मंज़ूर करें': 'Approve',
  'लोग और अनुमति': 'People & permissions',
  'स्टॉक जोड़ा': 'Stock added',
  'स्टॉक जोड़ें': 'Add stock',
  'स्टॉक एंट्री': 'Stock entry',
  'खराब माल': 'Quality reject',
  'कारण': 'Reason',
  'पहला हाफ़': '1st half',
  'दूसरा हाफ़': '2nd half',
  'किसने बनाया': 'Produced by',
  'दर्ज करने वाले': 'Entered by',
  'समय': 'Time',
  'अपने आप': 'Auto',
  'ग्राहक खाता': 'Customer ledger',
  'ग्राहक': 'Customer',
  'डिलीवरी बाकी': 'Pending',
  'डिलीवर': 'Delivered',
  'रास्ते में': 'In transit',
  'डिस्पैच': 'Dispatch',
  'कुल बकाया': 'Total pending dues',
  'बकाया उधारी': 'Dues',
  'बकाया': 'Due',
  'कुल': 'Total',
  'मिला': 'Received',
  'भुगतान': 'Payment',
  'बिक्री': 'Sales',
  'खेप': 'Trips',
  'लाख': 'lakh',
  'लौटाया': 'returned',
  'लौटाई रकम': 'Amount returned',
  'खर्च': 'spent',
  'रकम': 'Amount',
  'माध्यम': 'Mode',
  'श्रेणी': 'Category',
  'टिप्पणी': 'Note',
  'पारी': 'Shift',
  'दर्ज किया': 'Entered by',
  'जुड़े': 'added',
  'देय अपडेट': 'dues updated',
  'हर 1,000 पीस = एक कोर्स': 'every 1,000 pcs = one course',
  'अंक': 'digits',
  'अक्षर': 'characters',
  'कम से कम': 'at least',
  'बदल नहीं सकते': "can't be changed",
  'लॉगिन के लिए': 'for login',
  'खाली छोड़ें तो वही रहेगा': 'leave blank to keep the same',
  'दोबारा': 'again',
  'भूमिका': 'Role',
  'स्थिति': 'Status',
  'चालू': 'Active',
  'बंद': 'Disabled',
  'पूरा अधिकार': 'full access',
  'सिर्फ़ देखना': 'view only',
  'एंट्री': 'entries',
  'नाम': 'Name',
  'घर': 'Home',
  'हिसाब': 'Accounts',
  'स्टॉक': 'Stock',
  'ताज़ा गतिविधि': 'Recent activity',
  'चुनें': 'Select',
  'सेव': 'Save',
  'पुष्टि के लिए': 'To confirm',
  'लिखें': 'type',
  ' और ': ' & ',
  ' में ': ' in ',
};

/** Whole-token Hindi (short or ambiguous words, months). */
const TOKENS: Record<string, string> = {
  'और': 'More',
  'जन': 'Jan', 'फ़र': 'Feb', 'मार्च': 'Mar', 'अप्रै': 'Apr', 'मई': 'May', 'जून': 'Jun',
  'जुला': 'Jul', 'अग': 'Aug', 'सित': 'Sep', 'अक्टू': 'Oct', 'नव': 'Nov', 'दिस': 'Dec',
  'जनवरी': 'January', 'फ़रवरी': 'February', 'अप्रैल': 'April', 'जुलाई': 'July', 'अगस्त': 'August',
  'सितंबर': 'September', 'अक्टूबर': 'October', 'नवंबर': 'November', 'दिसंबर': 'December',
  'को': 'to',
  'गुलाबी': 'Pink', 'नारंगी': 'Orange', 'बैंगनी': 'Purple', 'सफ़ेद': 'White', 'नेचुरल': 'Natural',
  'लाल': 'Red', 'नीला': 'Blue', 'हरा': 'Green', 'पीला': 'Yellow', 'काला': 'Black',
  'ढक्कन': 'Caps', 'मग': 'Mugs', 'ट्रक': 'Truck', 'मालिक': 'Owner',
  'दिन': 'days', 'रात': 'night', 'आप': 'you', 'हैं': '',
};

/** English → Hindi (whole string first, then per piece). */
const EN_HI: Record<string, string> = {
  'Mug 1L': 'मग 1 लीटर',
  '96 Cap': '96 ढक्कन',
  Owner: 'मालिक',
  Partner: 'साझेदार',
  Admin: 'एडमिन',
  Normal: 'सामान्य',
  Guest: 'अतिथि',
  pcs: 'पीस',
  'nos.': 'नग',
  'Stock · yard pallet, 1,000 pcs per course': 'स्टॉक · यार्ड में हर कोर्स 1,000 पीस',
  'More · account & settings': 'खाता और सेटिंग',
  "Today's yard ledger": 'आज का यार्ड हिसाब',
  'Low stock': 'कम स्टॉक',
  'Expenses paid by a partner on behalf of the firm are added to what the firm owes back.':
    'फर्म की तरफ़ से साझेदार ने जो खर्च किया, वह फर्म पर देय में जुड़ता है।',
  'Admin: everything · Normal: add entries · Guest: view only. Only an Admin can return money to partners.':
    'Admin: सब कुछ · Normal: एंट्री जोड़ना · Guest: सिर्फ़ देखना। साझेदारों को पैसे लौटाने का अधिकार सिर्फ़ Admin के पास है।',
  'Erase all stock, sales, payments and expenses for everyone':
    'सबके लिए सारा स्टॉक, बिक्री, भुगतान और खर्च मिटाएँ',
  'Reports and the WhatsApp bot are not built yet.': 'रिपोर्ट और WhatsApp बॉट अभी नहीं बने हैं।',
};

const PHRASES = Object.keys(HI_EN).sort((a, b) => b.length - a.length);
const PHRASE_RE = new RegExp(PHRASES.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
const TOKEN_RE = /[ऀ-ॿ]+/g;

function glossary(s: string): string {
  // whole words only: "माल" must not change inside "मालिक" or "साझेदारों"
  const isDev = (c?: string) => !!c && /[\u0900-\u097F]/.test(c);
  const out = s.replace(PHRASE_RE, (m, at: number, all: string) => (isDev(all[at - 1]) || isDev(all[at + m.length]) ? m : HI_EN[m] ?? m));
  return out
    .replace(TOKEN_RE, (m) => (m in TOKENS ? TOKENS[m] : m))
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const isHiPiece = (p: string) => {
  const d = count(p, DEV);
  return d > 0 && d >= count(p, LATIN);
};
const isEnPiece = (p: string) => count(p, LATIN) > 0 && !isHiPiece(p);
const digitSig = (p: string) => (p.match(DIGITS) ?? []).join('|');

export function translate(raw: string, lang: Lang): string {
  if (lang === 'both' || !raw) return raw;
  if (lang === 'en' && count(raw, DEV) === 0) return raw;
  if (lang === 'hi' && raw in EN_HI) return EN_HI[raw];

  const parts = raw.split(' · ');
  if (lang === 'en') {
    const enSigs = parts.filter(isEnPiece).map(digitSig);
    const kept = parts.filter((p) => !(isHiPiece(p) && enSigs.includes(digitSig(p))));
    const done = (kept.length ? kept : parts).map(glossary).filter(Boolean);
    return done.filter((p, i) => p !== done[i - 1]).join(' · ');
  }
  // hi: English pieces are dropped when a Hindi piece carries the same numbers
  const hiSigs = parts.filter(isHiPiece).map(digitSig);
  const out: string[] = [];
  for (const p of parts) {
    if (isEnPiece(p)) {
      if (p in EN_HI) out.push(EN_HI[p]);
      else if (p.startsWith('Virendra') || p.startsWith('VPP') || !hiSigs.includes(digitSig(p))) out.push(p);
    } else out.push(p);
  }
  return out.filter((p, i) => p !== out[i - 1]).join(' · ');
}

interface LangCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  tr: (s: string) => string;
}
const Ctx = createContext<LangCtx>({ lang: 'both', setLang: () => {}, tr: (s) => s });

export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>('both');
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === 'en' || v === 'hi' || v === 'both') setLangState(v);
      })
      .catch(() => {});
  }, []);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    AsyncStorage.setItem(KEY, l).catch(() => {});
  }, []);
  const value = useMemo<LangCtx>(() => ({ lang, setLang, tr: (s) => translate(s, lang) }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);

/**
 * For text built from data (names, times, numbers): returns exactly the chosen language,
 * or "हिंदी · English" in both-mode. Use this instead of mixing data into a "hi · en" string,
 * which the automatic translator cannot split reliably.
 */
export function useBi() {
  const { lang } = useLang();
  return (hi: string, en: string) => (lang === 'en' ? en : lang === 'hi' ? hi : `${hi} · ${en}`);
}

/** A Hindi heading with its small English line. Shows both, or just the chosen language. */
export function usePick() {
  const { lang } = useLang();
  return (hi: string, en: string) => (lang === 'en' ? en : lang === 'hi' ? hi : null);
}
