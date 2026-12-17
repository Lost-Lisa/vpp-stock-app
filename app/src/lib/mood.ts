// Home card theme: festival → Christmas / New Year → rain → night → winter → cloudy → sunny.
// Colours stay dark so the cream text on the card is always readable.
//
// Hindu festivals follow the lunar calendar, so their dates change every year. The table below
// covers 2026–2027 (Indian dates as usually published); CHECK AND EXTEND IT EACH YEAR.
// Preview any theme on the website with ?mood=diwali (or holi, christmas, night, rain …).

export type MoodId =
  | 'sunny' | 'cloudy' | 'rain' | 'night' | 'winter' | 'christmas' | 'newyear'
  | 'diwali' | 'holi' | 'makar' | 'vasant' | 'shivratri' | 'ramnavami' | 'raksha'
  | 'janmashtami' | 'ganesh' | 'navratri' | 'dussehra' | 'chhath';

/**
 * Festival look for the whole app (festivals, Christmas, New Year only): sidebar colours, a garland
 * across the top, gently falling decorations, and a hat on the avatar at Christmas.
 */
export interface Skin {
  side: string; // sidebar / dark surfaces
  bg: string; // page background tint
  sideActive: string; // selected item in the sidebar
  sideText: string; // text on the selected item
  accent: string; // bottom tab bar top line
  garland: string[]; // repeated across the top of every page
  fall: string[]; // falling decorations: emoji, or colours (#…) drawn as powder dots
  rise?: boolean; // float up instead of falling (diyas, sparks)
  hat?: 'santa';
}

export interface Mood {
  id: MoodId;
  skin?: Skin;
  colors: [string, string, string];
  /** small decoration in the card corner */
  emoji: string;
  /** festival greeting shown on Home (festivals and holidays only) */
  greet?: { hi: string; en: string };
}

const M: Record<MoodId, Omit<Mood, 'id'>> = {
  sunny: { colors: ['#123F2E', '#2B6236', '#7A621C'], emoji: '☀️' },
  cloudy: { colors: ['#22353D', '#344B55', '#4A6570'], emoji: '☁️' },
  rain: { colors: ['#14283E', '#1F3D5C', '#2E5577'], emoji: '🌧️' },
  night: { colors: ['#0A1228', '#152247', '#22305C'], emoji: '🌙' },
  winter: { colors: ['#17323F', '#24505F', '#3C6E7E'], emoji: '❄️' },
  christmas: { colors: ['#4E0D14', '#6E1620', '#0F4A2A'], emoji: '🎄', greet: { hi: 'मेरी क्रिसमस', en: 'Merry Christmas' } },
  newyear: { colors: ['#160F38', '#331A60', '#5E2A80'], emoji: '🎆', greet: { hi: 'नया साल मुबारक', en: 'Happy New Year' } },
  diwali: { colors: ['#331204', '#6E2A06', '#A4500A'], emoji: '🪔', greet: { hi: 'शुभ दीपावली', en: 'Happy Diwali' } },
  holi: { colors: ['#4E1660', '#8E2760', '#B0561A'], emoji: '🎨', greet: { hi: 'होली की शुभकामनाएँ', en: 'Happy Holi' } },
  makar: { colors: ['#4A2A06', '#7A4A0C', '#1F5A6E'], emoji: '🪁', greet: { hi: 'मकर संक्रांति की शुभकामनाएँ', en: 'Happy Makar Sankranti' } },
  vasant: { colors: ['#4A3A06', '#6E560A', '#2B6236'], emoji: '🌼', greet: { hi: 'वसंत पंचमी की शुभकामनाएँ', en: 'Happy Vasant Panchami' } },
  shivratri: { colors: ['#0E1A3A', '#1E2E5A', '#3A2E6E'], emoji: '🔱', greet: { hi: 'महाशिवरात्रि की शुभकामनाएँ', en: 'Happy Maha Shivratri' } },
  ramnavami: { colors: ['#5A2A06', '#8A3E0A', '#A65A12'], emoji: '🏹', greet: { hi: 'राम नवमी की शुभकामनाएँ', en: 'Happy Ram Navami' } },
  raksha: { colors: ['#5A1030', '#7E1E44', '#A0402A'], emoji: '🧵', greet: { hi: 'रक्षाबंधन की शुभकामनाएँ', en: 'Happy Raksha Bandhan' } },
  janmashtami: { colors: ['#0E2A4A', '#1A3E6E', '#2A5A7E'], emoji: '🦚', greet: { hi: 'जन्माष्टमी की शुभकामनाएँ', en: 'Happy Janmashtami' } },
  ganesh: { colors: ['#5A2006', '#8A360A', '#A85412'], emoji: '🌺', greet: { hi: 'गणेश चतुर्थी की शुभकामनाएँ', en: 'Happy Ganesh Chaturthi' } },
  navratri: { colors: ['#5A0E18', '#86182A', '#A8460E'], emoji: '🪷', greet: { hi: 'नवरात्रि की शुभकामनाएँ', en: 'Happy Navratri' } },
  dussehra: { colors: ['#4E1A06', '#7E2E0A', '#A04A0E'], emoji: '🏹', greet: { hi: 'विजयादशमी की शुभकामनाएँ', en: 'Happy Dussehra' } },
  chhath: { colors: ['#4E2006', '#8A3A0A', '#B4600E'], emoji: '🌅', greet: { hi: 'छठ पूजा की शुभकामनाएँ', en: 'Happy Chhath Puja' } },
};

const SKIN: Partial<Record<MoodId, Skin>> = {
  christmas: { bg: '#F7EFE6', side: '#7A1420', sideActive: '#F6E7C8', sideText: '#7A1420', accent: '#C8102E', garland: ['🎄', '⭐', '🎁', '🦌', '🔔'], fall: ['❄', '❅', '❆'], hat: 'santa' },
  newyear: { bg: '#F3F0F8', side: '#24144E', sideActive: '#F2C14E', sideText: '#24144E', accent: '#F2C14E', garland: ['🎆', '✨', '🎉', '🥳'], fall: ['✨', '🎉', '⭐'] },
  diwali: { bg: '#FAF0DE', side: '#5A1C04', sideActive: '#F2C14E', sideText: '#5A1C04', accent: '#E8A317', garland: ['🪔', '🌼', '🪔', '🏵️'], fall: ['✨', '🪔', '✨'], rise: true },
  holi: { bg: '#FBF0F5', side: '#6A1B6E', sideActive: '#FFD23F', sideText: '#6A1B6E', accent: '#E83F8C', garland: ['🎨', '💧', '🌸'], fall: ['#E83F8C', '#FFD23F', '#3BB273', '#3A86FF', '#FF7F11'] },
  makar: { bg: '#FAF3E1', side: '#7A4A0C', sideActive: '#FFD23F', sideText: '#7A4A0C', accent: '#1F8FB0', garland: ['🪁', '☀️', '🪁'], fall: ['🪁'], rise: true },
  vasant: { bg: '#FAF6DC', side: '#6E560A', sideActive: '#FFE066', sideText: '#6E560A', accent: '#F2C14E', garland: ['🌼', '💛', '🌼'], fall: ['🌼', '🌸'] },
  shivratri: { bg: '#EFF1F8', side: '#1E2E5A', sideActive: '#C9D6FF', sideText: '#1E2E5A', accent: '#7A8CFF', garland: ['🔱', '🌙', '🕉️'], fall: ['✨'] },
  ramnavami: { bg: '#FAF0E3', side: '#8A3E0A', sideActive: '#FFD8A8', sideText: '#8A3E0A', accent: '#FF7F11', garland: ['🚩', '🏹', '🚩'], fall: ['🌼', '✨'] },
  raksha: { bg: '#FAEFF3', side: '#7E1E44', sideActive: '#FFD6E8', sideText: '#7E1E44', accent: '#E83F8C', garland: ['🧵', '🎁', '💝'], fall: ['🌸', '✨'] },
  janmashtami: { bg: '#EEF3F7', side: '#1A3E6E', sideActive: '#FFE066', sideText: '#1A3E6E', accent: '#2A9D8F', garland: ['🦚', '🪈', '🧈'], fall: ['🪶', '✨'] },
  ganesh: { bg: '#FAEFE3', side: '#8A360A', sideActive: '#FFD8A8', sideText: '#8A360A', accent: '#E85D04', garland: ['🌺', '🐘', '🌺', '🪔'], fall: ['🌺', '🌼'] },
  navratri: { bg: '#FAEEE8', side: '#86182A', sideActive: '#FFD23F', sideText: '#86182A', accent: '#E85D04', garland: ['🪷', '🔱', '🪔'], fall: ['🪷', '✨'] },
  dussehra: { bg: '#FAEFE3', side: '#7E2E0A', sideActive: '#FFD23F', sideText: '#7E2E0A', accent: '#E85D04', garland: ['🏹', '🔥', '🚩'], fall: ['✨', '🔥'], rise: true },
  chhath: { bg: '#FAF0E1', side: '#8A3A0A', sideActive: '#FFD8A8', sideText: '#8A3A0A', accent: '#F77F00', garland: ['🌅', '🪔', '🍌'], fall: ['✨'], rise: true },
};

/** [first day, last day] (inclusive, YYYY-MM-DD) → festival */
const FESTIVALS: [string, string, MoodId][] = [
  // 2026
  ['2026-01-14', '2026-01-14', 'makar'],
  ['2026-01-23', '2026-01-23', 'vasant'],
  ['2026-02-15', '2026-02-15', 'shivratri'],
  ['2026-03-03', '2026-03-04', 'holi'],
  ['2026-03-26', '2026-03-26', 'ramnavami'],
  ['2026-08-28', '2026-08-28', 'raksha'],
  ['2026-09-04', '2026-09-04', 'janmashtami'],
  ['2026-09-14', '2026-09-14', 'ganesh'],
  ['2026-10-11', '2026-10-19', 'navratri'],
  ['2026-10-20', '2026-10-20', 'dussehra'],
  ['2026-11-06', '2026-11-11', 'diwali'], // Dhanteras → Bhai Dooj
  ['2026-11-15', '2026-11-15', 'chhath'],
  // 2027
  ['2027-01-15', '2027-01-15', 'makar'],
  ['2027-02-11', '2027-02-11', 'vasant'],
  ['2027-03-06', '2027-03-06', 'shivratri'],
  ['2027-03-21', '2027-03-22', 'holi'],
  ['2027-04-15', '2027-04-15', 'ramnavami'],
  ['2027-08-17', '2027-08-17', 'raksha'],
  ['2027-08-25', '2027-08-25', 'janmashtami'],
  ['2027-09-04', '2027-09-04', 'ganesh'],
  ['2027-09-30', '2027-10-08', 'navratri'],
  ['2027-10-09', '2027-10-09', 'dussehra'],
  ['2027-10-27', '2027-10-31', 'diwali'],
  ['2027-11-05', '2027-11-05', 'chhath'],
];

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** WMO weather code → broad kind */
const weatherKind = (code?: number): 'clear' | 'cloud' | 'rain' | null => {
  if (code === undefined || code === null || !Number.isFinite(code)) return null;
  if (code <= 1) return 'clear';
  if (code <= 48) return 'cloud';
  return 'rain'; // drizzle, rain, snow, showers, thunder
};

function preview(): MoodId | null {
  try {
    if (typeof window === 'undefined') return null;
    const q = new URLSearchParams(window.location.search).get('mood');
    return q && q in M ? (q as MoodId) : null;
  } catch {
    return null;
  }
}

export function moodFor(now: Date, weather?: { code?: number; isDay?: boolean } | null): Mood {
  const pick = (id: MoodId): Mood => ({ id, ...M[id], skin: SKIN[id] });
  const forced = preview();
  if (forced) return pick(forced);

  const key = dayKey(now);
  const fest = FESTIVALS.find(([a, b]) => key >= a && key <= b);
  if (fest) return pick(fest[2]);
  const md = key.slice(5);
  if (md >= '12-24' && md <= '12-26') return pick('christmas');
  if (md === '12-31' || md === '01-01') return pick('newyear');

  const kind = weatherKind(weather?.code);
  if (kind === 'rain') return pick('rain');
  const h = now.getHours();
  const isDay = weather?.isDay ?? (h >= 6 && h < 18);
  if (!isDay) return pick('night');
  const m = now.getMonth(); // 0 = Jan
  if (m === 11 || m === 0 || m === 1) return pick('winter');
  if (kind === 'cloud') return pick('cloudy');
  return pick('sunny');
}
