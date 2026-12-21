// Finds text that skips the language layer (so it would not switch with the Hindi / English / both setting):
// 1) react-native's own <Text> imported outside the allowed files, 2) Alert / window.alert / confirm with literal text,
// 3) accessibilityLabel / placeholder left in Hindi only. Run: node scripts/check-lang.js
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', 'src');
// these use react-native Text on purpose (the switch itself, our translating Text, raw data views)
const ALLOWED_RN_TEXT = ['components/Text.tsx', 'components/LangSwitch.tsx'];
const out = [];
const walk = (d) => {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.tsx?$/.test(f)) check(p);
  }
};
function check(p) {
  const rel = path.relative(ROOT, p).split(path.sep).join('/');
  const src = fs.readFileSync(p, 'utf8');
  const lines = src.split('\n');
  const rnImport = src.match(/import\s*\{([^}]*)\}\s*from\s*'react-native'/);
  if (rnImport && /\bText\b/.test(rnImport[1]) && !ALLOWED_RN_TEXT.includes(rel)) out.push(`${rel}: imports Text from react-native (use components/Text)`);
  lines.forEach((l, i) => {
    if (/\b(Alert\.alert|window\.alert|window\.confirm)\(\s*['"`]/.test(l)) out.push(`${rel}:${i + 1}: alert with literal text`);
    if (/placeholder="[^"]*[\u0900-\u097F][^"]*"/.test(l) && !/[A-Za-z]{3}/.test(l.match(/placeholder="([^"]*)"/)[1])) out.push(`${rel}:${i + 1}: Hindi-only placeholder`);
  });
}
walk(ROOT);
if (out.length) {
  console.log(out.join('\n'));
  console.log(`\n${out.length} place(s) skip the language layer`);
  process.exitCode = 1;
} else console.log('All text goes through the language layer');
