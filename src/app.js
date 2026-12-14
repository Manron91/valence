{
// ================= utilities =================
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const SUP = {'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹'};
const sup = s => String(s).replace(/\d/g, d => SUP[d]);
const fmt = (v, d = 0) => Number(v).toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});
const DAY = 864e5;

// ================= element data =================
const EL = ELEMENTS;
const BY = {}; EL.forEach(e => BY[e.s] = e);
// Curated corrections (CRC / Allred Pauling values) and IUPAC spellings
Object.assign(BY.W, {en: 2.36}); Object.assign(BY.Pt, {en: 2.28}); Object.assign(BY.Au, {en: 2.54}); Object.assign(BY.Hg, {en: 2.00});
BY.Tl.en = null; BY.Pb.en = null; // depends strongly on oxidation state
BY.Al.n = 'Aluminium'; BY.Cs.n = 'Caesium';
EL.forEach(e => { if (e.ea !== null && e.ea <= 0) e.ea = null; });
const isF = z => (z >= 57 && z <= 71) || (z >= 89 && z <= 103);
function pos(e) {
  if (isF(e.z)) return {r: e.z < 89 ? 9 : 10, c: (e.z < 89 ? e.z - 57 : e.z - 89) + 3};
  return {r: e.p, c: e.g};
}
function parseConf(c) { // "[Ar] 3d5 4s" -> {core:'[Ar]', subs:[['3d',5],['4s',1]]}
  const parts = c.trim().split(/\s+/); let core = '';
  if (parts[0].startsWith('[')) core = parts.shift();
  return {core, subs: parts.map(p => { const m = p.match(/^(\d[spdf])(\d*)$/); return [m[1], m[2] ? +m[2] : 1]; })};
}
const confHTML = c => { const p = parseConf(c); return (p.core ? p.core + ' ' : '') + p.subs.map(([s, n]) => s + sup(n)).join(' '); };

// ================= state =================
const KEY = 'valence.v1';
const blank = () => ({v: 1, upd: 0, sessions: 0, rhythm: 0, stats: {}, seen: {}, reviews: [], flags: [], lessons: {}, topicDone: {}, history: [], len: 'std', lv: {gen: 2, topic: 2, org: 2, bio: 2}});
let S = blank();
try { const raw = localStorage.getItem(KEY); if (raw) S = Object.assign(blank(), JSON.parse(raw)); } catch (e) {}
if (!S.lv) S.lv = blank().lv;
let remote = null, saveTimer = null;
function save() {
  S.upd = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
  if (remote) { clearTimeout(saveTimer); saveTimer = setTimeout(pushRemote, 1500); }
}
let pushing = false;
async function pushRemote() {
  if (!remote || pushing) return; pushing = true;
  try { await remote.set({json: JSON.stringify(S), upd: S.upd}); } catch (e) {}
  pushing = false;
}
(async () => { // optional cross-device sync through the artifact store
  try {
    if (!window.claude || !claude.use) return;
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    const ref = db.collection('data/users/' + id).doc('state');
    const snap = await ref.get();
    if (snap.exists) {
      const d = snap.data();
      if (d && d.upd > (S.upd || 0)) { S = Object.assign(blank(), JSON.parse(d.json)); try { localStorage.setItem(KEY, d.json); } catch (e) {} if (view !== 'session') render(); }
    }
    remote = ref;
    if (!snap.exists || (snap.data().upd || 0) < S.upd) pushRemote();
  } catch (e) {}
})();

// ================= tracks and rhythm =================
const TR = {
  gen: {name: 'General chemistry', sym: 'Gc', z: 1, col: 'var(--s)'},
  topic: {name: 'Random topic', sym: 'Rt', z: 2, col: 'var(--p)'},
  org: {name: 'Organic', sym: 'Or', z: 3, col: 'var(--d)'},
  bio: {name: 'Biochemistry', sym: 'Bc', z: 4, col: 'var(--f)'}
};
const RHYTHM = [['gen', 'topic'], ['org', 'bio'], ['gen', 'org'], ['gen', 'bio'], ['org', 'topic']];
const LEN = {short: {gen: 5, org: 4, label: 'Short, about 10 min'}, std: {gen: 7, org: 6, label: 'Standard, about 15 min'}, long: {gen: 9, org: 8, label: 'Long, about 20 min'}};
// ================= levels =================
const LVN = {1: 'Light', 2: 'Medium', 3: 'Hard'};
const LVD = {1: 'First-year university: the foundations', 2: 'Solid undergraduate to early graduate', 3: 'Graduate and research level'};
const lvOf = (x, id) => (x && x.lv) || LVMAP[id || (x && x.id)] || 2;
const lvNow = track => (S.lv && S.lv[track]) || 2;
// Items at exactly level L. If a pool has nothing there, medium and hard borrow from each other; light never gets harder material.
function atLevel(arr, L, idf = x => x.id) {
  const exact = arr.filter(x => lvOf(x, idf(x)) === L);
  if (exact.length || L === 1) return exact;
  return arr.filter(x => lvOf(x, idf(x)) === (L === 2 ? 3 : 2));
}
let GL = 2; // level used by the generated general-chemistry games
const UNIT_NAMES = Object.assign({}, ...Object.entries(GEN_UNITS).map(([k, v]) => ({['gen:' + k]: v})),
  ...Object.entries(ORG_UNITS).map(([k, v]) => ({['org:' + k]: v})),
  ...TOPICS.map(t => ({['topic:' + t.id]: t.name})), ...LESSONS.map(l => ({['bio:' + l.id]: l.title})));

// ================= generators: general chemistry =================
const PROPS = {
  ie: {k: 'ie', label: 'first ionization energy', unit: 'kJ/mol', gap: 40, d: 0, src: ['NIST Atomic Spectra Database', 'https://physics.nist.gov/PhysRefData/ASD/ionEnergy.html'],
    trend: 'IE₁ rises across a period as Z_eff grows, and falls down a group as the electron sits in a larger, better-shielded shell.',
    trap: 'Expecting a smooth rise across a period: IE dips where p filling starts (group 13) and where the first p electron pairs (group 16).',
    more: 'Ionization energy measures how tightly the outermost electron is held, so it tracks two things: how far that electron sits from the nucleus (its shell, n) and how much nuclear charge it actually feels after the inner electrons shield it (Z_eff). Across a period electrons are added to the same shell while the nuclear charge rises by one each step, and the new electrons in the same shell shield each other poorly, so Z_eff climbs and IE rises roughly threefold from the alkali metal to the noble gas. Going down a group the valence electron starts a new, larger shell that is well shielded by a full core, so IE falls (Li 520, Na 496, K 419, Rb 403, Cs 376 kJ/mol). The transition metals change little across a row because their added electrons go into an inner (n−1)d shell, which shields the outer ns electrons rather well. Remembering a few anchor values makes these questions quick: alkali metals around 400–520, carbon about 1086, fluorine 1681 and helium 2372 kJ/mol.'},
  en: {k: 'en', label: 'Pauling electronegativity', unit: '', gap: 0.15, d: 2, src: ['Wikipedia: Electronegativity (Pauling values)', 'https://en.wikipedia.org/wiki/Electronegativities_of_the_elements_(data_page)'],
    trend: 'Electronegativity rises across a period and falls down a group, following effective nuclear charge felt at the bonding radius.',
    trap: 'Confusing electronegativity with electron affinity, or forgetting the d-block contraction that makes Ga and Ge more electronegative than Al and Si.',
    more: 'Electronegativity describes how strongly an atom pulls shared bonding electrons toward itself. It is not directly measurable: Pauling derived his scale from bond energies, noting that a bond A–B is stronger than the average of A–A and B–B whenever the two atoms differ in electronegativity, because the bond gains some ionic character. The scale runs from caesium (0.79) to fluorine (3.98). The trend mirrors ionization energy and atomic size: small atoms with a high effective nuclear charge (top right of the table, F, O, N, Cl) hold electrons tightly, while large, well-shielded atoms (bottom left) give them up. Differences matter more than absolute values: a difference above about 1.7–2 means a mostly ionic bond (NaCl, 2.23), 0.5–1.7 a polar covalent bond (O–H, 1.24), and below 0.5 an essentially nonpolar bond (C–H, 0.35). Noble gases are usually left off the scale because most of them form no bonds to measure.'},
  rc: {k: 'rc', label: 'covalent radius', unit: 'pm', gap: 8, d: 0, src: ['Pyykkö & Atsumi single-bond covalent radii (2009)', 'https://en.wikipedia.org/wiki/Covalent_radius'],
    trend: 'Radius shrinks across a period (higher Z_eff, same shell) and grows down a group (new shell), with the d- and f-block contractions as brakes.',
    trap: 'Ranking by atomic number or mass rather than by shell and effective nuclear charge.',
    more: 'An atom has no sharp edge, so "radius" always means a particular measurement. The covalent radius used here is half the length of a single bond between two identical atoms (corrected for other bond partners), as tabulated by Pyykkö and Atsumi. Two forces decide it. Adding a shell going down a group places the valence electrons farther out, so atoms grow (C 75, Si 116, Ge 121 pm). Going across a period, each added proton increases the effective nuclear charge on electrons in the same shell, so the cloud is pulled in and atoms shrink (Li 133 down to F 64 pm). The surprises come where a set of poorly shielding inner electrons has just been filled: after the 3d series Ga is about the same size as Al, and after the 4f series Hf is almost the same size as Zr. Remember also that cations are smaller than their atoms and anions larger, because electrons are removed or added while the nuclear charge stays the same.'},
  ea: {k: 'ea', label: 'electron affinity (energy released)', unit: 'kJ/mol', gap: 25, d: 0, src: ['Wikipedia: Electron affinity (data page)', 'https://en.wikipedia.org/wiki/Electron_affinity_(data_page)'],
    trend: 'EA generally grows toward the halogens. Group 2, group 15 (half-filled p) and the noble gases bind an extra electron weakly or not at all, and the compact 2p elements bind less than their 3p neighbours.',
    trap: 'Assuming fluorine has the highest electron affinity: chlorine does, because the small 2p shell of F is crowded.',
    more: 'Electron affinity is the energy released when a gaseous atom takes up one electron, X(g) + e⁻ → X⁻(g). A large positive value (as used here, energy released) means the anion is much more stable than the atom. Halogens lead because one extra electron completes their p subshell, giving a noble-gas configuration. Several groups break the pattern for clear reasons: group 2 atoms (ns²) would have to put the new electron into a higher p subshell; nitrogen (2p³, half-filled) would have to pair it; noble gases would need a whole new shell, so their anions are unbound. The second-period elements O and F release less energy than S and Cl because their compact 2p shell is already crowded, so the incoming electron feels strong repulsion from the electrons already there. Keep electron affinity (a property of an isolated atom) separate from electronegativity (a property of an atom in a bond), even though both broadly increase toward fluorine.'}
};
const ANOM = {
  ie: [[['Be', 'B'], 'B < Be: the 2p electron of B is higher in energy and shielded by 2s².'], [['N', 'O'], 'O < N: the fourth 2p electron in O must pair, and pairing repulsion makes it easier to remove.'],
       [['Mg', 'Al'], 'Al < Mg: the 3p electron is removed more easily than a 3s electron.'], [['P', 'S'], 'S < P: pairing in 3p⁴.'], [['Zn', 'Ga'], 'Ga < Zn: the 4p electron sits outside a filled 3d¹⁰ 4s² core.']],
  ea: [[['F', 'Cl'], 'Cl > F: the small 2p shell of F suffers strong electron–electron repulsion.'], [['O', 'S'], 'S > O, for the same reason as Cl > F.'], [['C', 'N'], 'N barely binds an electron (half-filled 2p³); C does (it fills toward 2p³).']],
  en: [[['Al', 'Ga'], 'Ga > Al: poorly shielding 3d¹⁰ electrons raise Z_eff for Ga.']],
  rc: [[['Al', 'Ga'], 'Ga ≈ Al: the d-block contraction cancels the extra shell.']]
};
const MAIN = EL.filter(e => (e.b === 's' || e.b === 'p') && e.z <= 56 && e.s !== 'H');
const TRANS4 = EL.filter(e => e.z >= 21 && e.z <= 30);
function poolFor(k) {
  let base = GL === 1 ? EL.filter(e => e.z >= 3 && e.z <= 20 && (e.b === 's' || e.b === 'p')) : MAIN.concat(k === 'ie' || k === 'rc' ? TRANS4 : []);
  if (k === 'en') base = base.filter(e => e.g !== 18);
  if (k === 'ea') base = base.filter(e => e.ea !== null && e.ea >= 10);
  return base.filter(e => e[k] !== null && e[k] !== undefined);
}
function spaced(arr, k, gap) { const v = arr.map(e => e[k]).sort((a, b) => a - b); for (let i = 1; i < v.length; i++) if (v[i] - v[i - 1] < gap) return false; return true; }
function pickSet(k, n) {
  const pool = poolFor(k);
  for (let t = 0; t < 400; t++) {
    let cand;
    const mode = rnd(3);
    if (mode === 0) { const p = 2 + rnd(4); cand = pool.filter(e => e.p === p || e.p === p + 1 && rnd(3) === 0); }
    else if (mode === 1) { const g = pick([1, 2, 13, 14, 15, 16, 17]); const g2 = g === 1 ? 2 : g - 1; cand = pool.filter(e => e.g === g || e.g === g2); }
    else cand = pool;
    if (cand.length < n) continue;
    const set = shuffle(cand).slice(0, n);
    if (spaced(set, k, PROPS[k].gap)) return set;
  }
  return null;
}
function anomNotes(k, syms) { return (ANOM[k] || []).filter(([pair]) => pair.every(s => syms.includes(s))).map(a => a[1]); }
const valStr = (e, k) => fmt(e[k], PROPS[k].d) + (PROPS[k].unit ? ' ' + PROPS[k].unit : '');

function genRank() {
  const k = pick(GL === 1 ? ['ie', 'en', 'rc', 'rc'] : ['ie', 'ie', 'en', 'rc', 'rc', 'ea']); const P = PROPS[k];
  const set = pickSet(k, GL === 1 ? 3 : 4); if (!set) return genVsepr();
  const sorted = set.slice().sort((a, b) => a[k] - b[k]);
  const notes = anomNotes(k, set.map(e => e.s));
  return {id: 'rank-' + k + '-' + sorted.map(e => e.s).join(''), kind: 'order', track: 'gen', u: 'trends',
    q: 'Rank by ' + P.label + '.', lo: 'lowest', hi: 'highest', items: sorted.map(e => e.s + ' · ' + e.n), el: true,
    w: sorted.map(e => e.s + ' ' + valStr(e, k)).join(' < ') + '. ' + P.trend + (notes.length ? ' ' + notes.join(' ') : ''),
    x: P.trap, m: P.more, r: P.src, lv: GL};
}
function genDuel() {
  const k = pick(GL === 1 ? ['ie', 'en', 'rc'] : ['ie', 'en', 'rc', 'ea']); const P = PROPS[k];
  const set = pickSet(k, 2); if (!set) return genRank();
  const [a, b] = set; const big = a[k] > b[k] ? a : b;
  const notes = anomNotes(k, [a.s, b.s]);
  const verb = k === 'rc' ? 'is larger (covalent radius)' : k === 'ea' ? 'releases more energy when it gains an electron' : 'has the higher ' + P.label;
  return {id: 'duel-' + k + '-' + [a.s, b.s].sort().join(''), kind: 'duel', track: 'gen', u: 'trends', q: 'Which ' + verb + '?', pair: [a.s, b.s], a: big.s,
    w: a.s + ': ' + valStr(a, k) + '; ' + b.s + ': ' + valStr(b, k) + '. ' + P.trend + (notes.length ? ' ' + notes.join(' ') : ''), x: P.trap, m: P.more, r: P.src, lv: GL};
}
const CONF_EXC = ['Cr', 'Cu', 'Nb', 'Mo', 'Ru', 'Rh', 'Pd', 'Ag', 'Pt', 'Au', 'La', 'Ce', 'Gd'];
function genConfig() {
  const e = GL === 1 ? pick(EL.filter(x => x.z >= 3 && x.z <= 20)) : GL === 3 && rnd(3) ? BY[pick(CONF_EXC)] : rnd(5) === 0 ? BY[pick(CONF_EXC.slice(0, 2))] : pick(EL.filter(x => x.z >= 11 && x.z <= 86 && !(x.z > 57 && x.z < 72)));
  const exc = CONF_EXC.includes(e.s);
  return {id: 'conf-' + e.s, kind: 'tap', track: 'gen', u: 'atoms', q: 'Tap the element with this ground-state configuration:', big: confHTML(e.c), a: [e.s],
    w: e.n + ' (Z = ' + e.z + ') is ' + confHTML(e.c) + '. Count the valence electrons from the noble-gas core: period ' + e.p + ', ' + e.b + '-block.' + (exc ? ' This is one of the Aufbau exceptions: a half-filled or filled d (or f) subshell lowers the energy enough to borrow an s electron.' : ''),
    x: 'Counting off by one inside the d-block, or forgetting exceptions such as Cr, Cu, Nb, Mo, Ru, Rh, Pd, Ag, Pt and Au.', lv: GL,
    m: 'A ground-state configuration lists which subshells hold the electrons, filled in order of increasing energy (the Aufbau principle). The order follows the Madelung or (n + l) rule: subshells with a lower n + l fill first, and for ties the lower n wins, giving 1s, 2s, 2p, 3s, 3p, 4s, 3d, 4p, 5s, 4d, 5p, 6s, 4f, 5d, 6p. The periodic table is a map of this order: the s-block is two columns wide (one s orbital, two electrons), the p-block six, the d-block ten and the f-block fourteen. So you can read a configuration straight off the table: find the noble gas before the element, then count across the row through the blocks. For example, period 4 runs K and Ca (4s), Sc to Zn (3d), then Ga to Kr (4p). The bracket notation [Ar] simply abbreviates the filled core, because only the outer electrons matter for chemistry. The exceptions (Cr, Cu, Mo, Ag, Pd, Au and others) arise because the ns and (n−1)d energies are very close, so small effects such as exchange energy in a half-filled or filled d set can tip the balance.', r: ['Wikipedia: Electron configurations of the elements', 'https://en.wikipedia.org/wiki/Electron_configurations_of_the_elements_(data_page)']};
}
function genEstimate() {
  const e = pick(MAIN.concat(TRANS4).filter(x => x.ie));
  const nb = EL.filter(x => (x.p === e.p && Math.abs((x.g || 0) - (e.g || 0)) === 1 && !isF(x.z)) || (x.g === e.g && Math.abs(x.p - e.p) === 1 && !isF(x.z))).filter(x => x.ie);
  return {id: 'est-ie-' + e.s, kind: 'slider', track: 'gen', u: 'trends', q: 'Estimate the first ionization energy of ' + e.n + ' (' + e.s + ').', min: 300, max: 2500, step: 5, a: e.ie, tol: Math.max(40, Math.round(e.ie * 0.08)), unit: 'kJ/mol',
    w: e.s + ': ' + fmt(e.ie) + ' kJ/mol (NIST). Neighbours: ' + nb.map(x => x.s + ' ' + fmt(x.ie)).join(', ') + '. Anchor points worth remembering: Cs 376, Na 496, C 1086, N 1402, F 1681, He 2372 kJ/mol.',
    x: 'Forgetting the scale: alkali metals sit around 400–520, period 2 nonmetals 1000–1700 kJ/mol.', m: PROPS.ie.more, r: PROPS.ie.src, lv: GL};
}
// Slater's rules for an ns/np valence electron
const ORDER = ['1s', '2s', '2p', '3s', '3p', '4s', '3d', '4p', '5s', '4d', '5p'];
const CAP = {s: 2, p: 6, d: 10};
function fill(Z) { const o = {}; let r = Z; for (const sub of ORDER) { if (r <= 0) break; const n = Math.min(CAP[sub[1]], r); o[sub] = n; r -= n; } return o; }
function genSlater() {
  const e = pick(MAIN.filter(x => x.z <= 36));
  const f = fill(e.z); const subs = Object.keys(f); const last = subs[subs.length - 1]; const n = +last[0];
  let same = 0, inner = 0, deep = 0;
  for (const [sub, c] of Object.entries(f)) { const m = +sub[0]; if (m === n && (sub[1] === 's' || sub[1] === 'p')) same += c; else if (m === n - 1) inner += c; else deep += c; }
  same -= 1; const k1 = n === 1 ? 0.30 : 0.35;
  const S1 = same * k1 + inner * 0.85 + deep * 1.0; const Zeff = +(e.z - S1).toFixed(2);
  return {id: 'slater-' + e.s, kind: 'slider', track: 'gen', u: 'quantum', q: 'Use Slater\'s rules: what Z_eff does a ' + last + ' electron of ' + e.n + ' feel?', sub2: Object.entries(f).map(([s, c]) => s + sup(c)).join(' '),
    min: 0.5, max: 8, step: 0.05, a: Zeff, tol: 0.1, unit: '',
    w: 'S = ' + same + ' × ' + k1.toFixed(2) + ' (same n group)' + (inner ? ' + ' + inner + ' × 0.85 (n − 1 shell)' : '') + (deep ? ' + ' + deep + ' × 1.00 (n − 2 and below)' : '') + ' = ' + S1.toFixed(2) + '. Z_eff = ' + e.z + ' − ' + S1.toFixed(2) + ' = ' + Zeff.toFixed(2) + '.',
    x: 'Counting the electron itself in the shielding sum, or giving (n−1)d electrons a weight of 1.00 instead of 0.85 for an ns/np electron.', lv: GL,
    m: 'Slater\'s rules (1930) estimate how much of the nuclear charge an electron actually feels. Write the configuration in groups (1s)(2s,2p)(3s,3p)(3d)(4s,4p)... and sum the shielding constant S for the electron of interest: other electrons in the same group contribute 0.35 each (0.30 within 1s), electrons in the shell just below contribute 0.85, and electrons deeper still contribute 1.00. Z_eff = Z − S. The numbers encode a simple picture: electrons in the same shell are spread around the nucleus at a similar distance and screen each other only a little, while inner electrons lie mostly between the nucleus and the valence electron and screen almost completely. The result explains the main periodic trends in one number: Z_eff for the valence electron rises steadily across a period (Li 1.30, C 3.25, F 5.20), which is why atoms shrink and ionization energies rise, but barely changes down a group, where the growing shell size takes over.', r: ['Wikipedia: Slater\'s rules', 'https://en.wikipedia.org/wiki/Slater%27s_rules']};
}
function genOrbital() {
  if (GL === 3 || (GL === 2 && rnd(2) === 0)) {
    const [lab, core, sub] = pick(IONS);
    const subs = [['4s', sub['4s']], ['3d', sub['3d']], ['4p', 0]];
    return {id: 'orb-' + lab, kind: 'orbital', track: 'gen', u: 'atoms', label: lab, core, subs,
      w: lab + ' is ' + core + ' 3d' + sup(sub['3d']) + '. Transition-metal atoms lose their 4s electrons before 3d: in the ion the 3d orbitals lie below 4s. Hund: fill each d orbital singly, spins parallel, before pairing.',
      x: 'Removing 3d electrons first because 3d was "filled last", or pairing electrons before every orbital has one.', lv: GL,
      m: 'Why do transition metals lose 4s electrons first when 4s filled before 3d? The filling order describes neutral atoms built up one proton and one electron at a time. Once the metal is ionized, the higher effective nuclear charge stabilizes the 3d orbitals more than the more diffuse 4s, so in the cation the 3d set lies clearly below 4s, and every first-row transition-metal ion is simply [Ar] 3dⁿ. That is why Fe²⁺ is 3d⁶ and Fe³⁺ is 3d⁵, and why the colour, magnetism and redox chemistry of these ions are all discussed in terms of d electron counts. Hund\'s rule then says that degenerate orbitals (the five 3d) are first occupied singly with parallel spins. Electrons in different orbitals repel each other less, and parallel spins gain exchange energy, a quantum-mechanical stabilization that grows with the number of parallel pairs. Count unpaired electrons from the picture: d⁵ high spin has five, which is why Mn²⁺ and Fe³⁺ are so strongly paramagnetic.', r: ['Wikipedia: Electron configuration of ions', 'https://en.wikipedia.org/wiki/Electron_configuration#Ionization_of_the_transition_metals']};
  }
  const e = pick(EL.filter(x => x.z >= 5 && x.z <= (GL === 1 ? 18 : 36)));
  const p = parseConf(e.c); const core = p.core;
  const shells = core === '[He]' ? ['2s', '2p'] : core === '[Ne]' ? ['3s', '3p'] : ['4s', '3d', '4p'];
  const map = Object.fromEntries(p.subs); const subs = shells.map(s => [s, map[s] || 0]);
  const exc = ['Cr', 'Cu'].includes(e.s);
  return {id: 'orb-' + e.s, kind: 'orbital', track: 'gen', u: 'atoms', label: e.n + ' (' + e.s + ')', core, subs,
    w: e.s + ' is ' + confHTML(e.c) + '. Aufbau order, then Hund\'s rule: singly occupy degenerate orbitals with parallel spins before pairing.' + (exc ? ' ' + e.s + ' is an exception: one 4s electron moves to 3d to reach a ' + (e.s === 'Cr' ? 'half-filled' : 'filled') + ' d shell.' : ''),
    x: exc ? 'Writing the "regular" 4s² configuration.' : 'Pairing electrons in one orbital while a degenerate orbital is still empty.', lv: GL,
    m: 'Three rules build these diagrams. The Aufbau principle fills the lowest-energy subshell first. The Pauli exclusion principle allows at most two electrons per orbital, and only with opposite spins (one up arrow, one down). Hund\'s rule says that when several orbitals have the same energy, such as the three p orbitals of a subshell, electrons spread out one per orbital with parallel spins before any pairing happens. The reason is physical: two electrons in the same orbital occupy the same region of space and repel each other strongly, and parallel spins in different orbitals benefit from exchange energy, which keeps them apart on average. So carbon (2p²) has two unpaired electrons in separate p orbitals, nitrogen (2p³) has three, and only at oxygen (2p⁴) does the first pair appear. The diagram explains real properties: the number of unpaired electrons gives the magnetism (O atoms are paramagnetic), and the extra repulsion of that first pair is why oxygen\'s ionization energy is lower than nitrogen\'s.', r: ['Wikipedia: Hund\'s rule of maximum multiplicity', 'https://en.wikipedia.org/wiki/Hund%27s_rule_of_maximum_multiplicity']};
}
function genMO() {
  const homo = ['B₂', 'C₂', 'N₂', 'O₂', 'F₂', 'Li₂', 'Be₂'];
  const [lab, ne, ord, bo, up] = pick(GL === 3 ? DIATOMICS.filter(d => !homo.includes(d[0])) : DIATOMICS.filter(d => homo.includes(d[0])));
  return {id: 'mo-' + lab, kind: 'mo', track: 'gen', u: 'mo', label: lab, ne, ord, bo, up,
    w: lab + ' has ' + ne + ' valence electrons. ' + (ord === 'N' ? 'For B₂, C₂, N₂ and lighter (and isoelectronic species) s–p mixing pushes σ2p above π2p.' : 'For O₂ and F₂ the larger 2s–2p gap removes most s–p mixing, so σ2p lies below π2p.') + ' Bond order = (bonding − antibonding)/2 = ' + bo + '; ' + (up ? up + ' unpaired electron' + (up > 1 ? 's' : '') + ', paramagnetic.' : 'all electrons paired, diamagnetic.'),
    x: ord === 'N' ? 'Using the O₂ ordering for light diatomics: B₂ is paramagnetic only because its last two electrons occupy the degenerate π set.' : 'Drawing a Lewis structure for O₂ and concluding it is diamagnetic.', lv: GL,
    m: 'Molecular orbital theory combines atomic orbitals into orbitals that spread over the whole molecule. Two atomic orbitals in phase give a bonding MO, lower in energy, with electron density between the nuclei; out of phase they give an antibonding MO (marked *), higher in energy, with a node between the nuclei. For second-row diatomics the 2s orbitals give σ2s and σ*2s, and the 2p orbitals give one σ2p (end-on overlap) and two degenerate π2p (side-on), each with its antibonding partner. Filling follows the same rules as atoms: lowest first, Pauli, then Hund for the degenerate π sets. Bond order is half the difference between bonding and antibonding electrons, and it correlates with bond length and strength (N₂, bond order 3, is one of the strongest bonds known at 945 kJ/mol). The great success of the method is magnetism: the two electrons in the degenerate π* orbitals of O₂ are unpaired, which is why liquid oxygen sticks to the poles of a magnet, something no Lewis structure predicts.', r: ['Wikipedia: Molecular orbital diagram', 'https://en.wikipedia.org/wiki/Molecular_orbital_diagram']};
}
const EGEOM = {2: 'linear', 3: 'trigonal planar', 4: 'tetrahedral', 5: 'trigonal bipyramidal', 6: 'octahedral', 7: 'pentagonal bipyramidal'};
function genVsepr() {
  const [f, shape, sn, lp] = pick(VSEPR.filter(v => GL === 1 ? v[2] <= 4 : GL === 3 ? v[2] >= 5 : true));
  return {id: 'vsepr-' + f, kind: 'vsepr', track: 'gen', u: 'bonding', formula: f, a: shape,
    w: f + ': steric number ' + sn + ' (' + (sn - lp) + ' bonding domain' + (sn - lp > 1 ? 's' : '') + ', ' + lp + ' lone pair' + (lp === 1 ? '' : 's') + ') → ' + EGEOM[sn] + ' electron domains → ' + shape + ' molecular shape.' + (sn === 5 && lp ? ' In a trigonal bipyramid, lone pairs go equatorial, where they have only two 90° neighbours.' : '') + (sn === 6 && lp === 2 ? ' Two lone pairs sit trans to each other.' : ''),
    x: lp ? 'Naming the electron-domain geometry (' + EGEOM[sn] + ') instead of the shape of the atoms.' : 'Counting double bonds as two domains: a multiple bond is one domain.', lv: GL,
    m: 'VSEPR (valence-shell electron-pair repulsion) treats each region of electron density around the central atom, whether a single bond, a multiple bond or a lone pair, as a domain that pushes the others as far away as possible. The steric number is the count of domains: bonded atoms plus lone pairs. Work it out from the Lewis structure: count the valence electrons, connect the atoms, complete the octets of the outer atoms, and put any remaining electrons on the central atom as lone pairs. Two domains give linear, three trigonal planar, four tetrahedral, five trigonal bipyramidal and six octahedral arrangements. The molecular shape then describes only where the atoms are: four domains with one lone pair is trigonal pyramidal (NH₃), with two lone pairs bent (H₂O). Lone pairs are held by only one nucleus, so they spread out more than bonding pairs and squeeze the bond angles, from 109.5° in CH₄ to 107° in NH₃ and 104.5° in H₂O.', r: ['Wikipedia: VSEPR theory', 'https://en.wikipedia.org/wiki/VSEPR_theory']};
}
const GEN_GAMES = [genRank, genDuel, genConfig, genOrbital, genMO, genVsepr, genEstimate, genSlater];

// ================= content normalization =================
const norm = (c, track, u) => Object.assign({kind: c.t, track, u: c.u || u}, c);
let OL = 2; // organic level for the current block
const lvPick = (arr, idf) => { const l = atLevel(arr, OL, idf); return l.length ? pick(l) : null; };
const ORG_POOL = {
  names: () => { const R = lvPick(RXNS, r => 'rx-' + r[0]); if (!R) return null; const [id, rs, reag, ps, name, fam, w, x, wk] = R;
    const same = shuffle(RXNS.filter(r => r[5] === fam && r[0] !== id)).map(r => r[4]);
    const other = shuffle(RXNS.filter(r => r[5] !== fam)).map(r => r[4]);
    const opts = shuffle([name, ...same.concat(other).slice(0, 3)]);
    return {id: 'rx-' + id, kind: 'mc', track: 'org', u: 'names', q: 'Name this reaction.', rxn: [rs, reag, ps], o: opts, a: opts.indexOf(name), w, x, r: ['Wikipedia: ' + name, WK + wk]}; },
  predict: () => { const p = lvPick(PREDICT); if (!p) return null; const idx = shuffle([0, 1, 2, 3]);
    return Object.assign({kind: 'mc', track: 'org', u: 'predict', mol: true}, p, {o: idx.map(i => p.o[i]), a: idx.indexOf(p.a)}); },
  pka: () => { const p = lvPick(PKA, x => 'pka-' + x.id); if (!p) return null;
    return {id: 'pka-' + p.id, kind: 'order', track: 'org', u: 'pka', q: 'Rank by pKa (' + p.solv + ').', lo: 'most acidic', hi: 'least acidic', items: p.items.map(i => i[0]), smis: p.items.map(i => i[1]),
      w: p.items.map(i => i[0] + ' ' + i[2]).join(' < ') + '. ' + p.w, x: p.x, r: ['Bordwell / Evans pKa tables (Reich collection)', 'https://organicchemistrydata.org/hansreich/resources/pka/']}; },
  mech: () => { const m = lvPick(MECHS); if (!m) return null;
    return {id: m.id, kind: 'order', track: 'org', u: 'mech', q: 'Put the steps of the ' + m.name + ' in order.', lo: 'first', hi: 'last', items: m.items, w: m.w, x: m.x, r: ['Clayden, Organic Chemistry: mechanism chapters', 'https://en.wikipedia.org/wiki/' + encodeURIComponent(m.name.replace(/ /g, '_'))]}; },
  error: () => { const e = lvPick(ERRORS); if (!e) return null;
    return {id: e.id, kind: 'steps', track: 'org', u: 'error', q: 'Spot the error: ' + e.title, steps: e.steps, a: e.a, w: e.w, x: e.x, r: ['Clayden, Organic Chemistry', 'https://en.wikipedia.org/wiki/Special:Search?search=' + encodeURIComponent(e.title)]}; },
  reagents: () => { const g = lvPick(REAGENTS); if (!g) return null;
    return {id: g.id, kind: 'match', track: 'org', u: 'reagents', q: g.q, pairs: g.pairs, w: g.w, x: g.x, r: g.r || ['Wikipedia: Reagent guide', 'https://en.wikipedia.org/wiki/' + encodeURIComponent(g.pairs[0][0].split(/[ ,(]/)[0])]}; },
  phys: () => { const c = lvPick(ORG_MC); if (!c) return null; return Object.assign({kind: 'mc', track: 'org'}, c, {u: c.u || 'phys'}); },
  fg: () => { const g = pick(FGROUPS); const others = shuffle(FGROUPS.filter(x => x.name !== g.name)).slice(0, 3).map(x => x.name); const opts = shuffle([g.name, ...others]);
    return {id: 'fg-' + g.id, kind: 'mc', track: 'org', u: 'fg', lv: 1, q: 'Which functional group is highlighted by the name? Identify the group in this molecule: ' + g.mol + '.', smi: g.smi, o: opts, a: opts.indexOf(g.name), w: g.w, x: g.x, m: g.m, r: ['Wikipedia: ' + g.name, WK + encodeURIComponent(g.wk || g.name)]}; },
  basics: () => { const c = lvPick(ORG_BASICS); if (!c) return null; const it = Object.assign({kind: c.t || 'mc', track: 'org', u: 'basics'}, c);
    if (it.o) { const idx = shuffle(it.o.map((_, i) => i)); it.o = idx.map(i => c.o[i]); it.a = idx.indexOf(c.a); } return it; }
};
// Prefer items not seen yet
function fresh(make, tries = 8) { let it; for (let i = 0; i < tries; i++) { it = make(); if (!it) return null; if (!S.seen[it.id]) return it; } return it; }

function genBlock(n, L = lvNow('gen')) {
  GL = L;
  const concept = shuffle(atLevel(GEN_CARDS, L)).sort((a, b) => (S.seen[a.id] ? 1 : 0) - (S.seen[b.id] ? 1 : 0));
  const plan = shuffle(L === 1 ? [genDuel, genRank, genConfig, genOrbital, genVsepr, genDuel, genVsepr, genOrbital]
    : L === 3 ? [genRank, genSlater, genMO, genOrbital, genConfig, genVsepr, genEstimate, genMO]
    : [genRank, genDuel, pick([genOrbital, genMO]), pick([genVsepr, genConfig]), pick([genEstimate, genSlater, genMO, genOrbital]), genDuel, genRank, genVsepr]);
  const out = []; let ci = 0; const used = new Set();
  for (let i = 0; out.length < n; i++) {
    let it;
    if (i > 80) break;
    if (i % 2 === 1 && ci < concept.length) it = norm(concept[ci++], 'gen');
    else it = fresh(plan[i % plan.length]);
    if (used.has(it.id)) continue; used.add(it.id); out.push(it);
  }
  return out;
}
function orgBlock(n, L = lvNow('org')) {
  OL = L;
  const kinds = shuffle(L === 1 ? ['fg', 'basics', 'predict', 'basics', 'fg', 'pka', 'reagents', 'basics', 'mech', 'error', 'basics']
    : ['names', 'predict', 'pka', pick(['mech', 'error']), 'reagents', 'phys', 'names', pick(['error', 'mech']), 'predict']);
  const out = []; const used = new Set();
  for (let i = 0; out.length < n && i < 80; i++) { const it = fresh(ORG_POOL[kinds[i % kinds.length]]); if (!it || used.has(it.id)) continue; it.lv = it.lv || L; used.add(it.id); out.push(it); }
  return out;
}
function topicBlock(L = lvNow('topic')) {
  const order = atLevel(TOPICS, L, t => 'topic-' + t.id).sort((a, b) => (S.topicDone[a.id] || 0) - (S.topicDone[b.id] || 0));
  const t = pick(order.filter(x => (S.topicDone[x.id] || 0) === (S.topicDone[order[0].id] || 0)));
  return [{id: 'primer-' + t.id, kind: 'primer', track: 'topic', u: t.id, topic: t}, ...t.qs.map(q => norm(q, 'topic', t.id))];
}
function bioBlock(forceId, lv = lvNow('bio')) {
  const pool = atLevel(LESSONS, lv, l => 'bio-' + l.id);
  const L = forceId ? LESSONS.find(l => l.id === forceId) : (pool.find(l => !S.lessons[l.id]) || pick(pool));
  return [{id: 'lesson-' + L.id, kind: 'lesson', track: 'bio', u: L.id, lesson: L}, ...L.qs.map(q => norm(q, 'bio', L.id))];
}
function blockFor(track) {
  const L = LEN[S.len] || LEN.std;
  if (track === 'gen') return genBlock(L.gen);
  if (track === 'org') return orgBlock(L.org);
  if (track === 'topic') return topicBlock();
  return bioBlock();
}
const dueReviews = () => S.reviews.filter(r => r.due <= Date.now());

// ================= views =================
let view = 'home', sess = null;
const app = $('#app'), tabs = $('#tabs');
function setTabs() {
  if (view === 'session') { tabs.style.display = 'none'; return; }
  tabs.style.display = '';
  tabs.innerHTML = [['home', 'Play'], ['explore', 'Explore'], ['progress', 'Progress']].map(([k, l]) => `<button data-v="${k}" aria-current="${view === k}">${l}</button>`).join('');
}
tabs.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { view = b.dataset.v; render(); window.scrollTo(0, 0); } });
function render() { setTabs(); ({home: renderHome, explore: renderExplore, progress: renderProgress, session: renderItem, done: renderDone}[view])(); }
function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2200); }

function tile(track, extra = '') {
  const T = TR[track];
  return `<button class="tile t-${track}" data-track="${track}" ${extra}><span class="z">${T.z}</span><span class="sym">${T.sym}</span><span class="nm">${T.name}</span></button>`;
}
function levelRow(t) {
  return `<div class="lvrow"><span class="lvname"><span class="dot" style="background:${TR[t].col}"></span>${TR[t].name}</span><div class="seg" data-lt="${t}">${[1, 2, 3].map(l => `<button data-l="${l}" class="${lvNow(t) === l ? 'sel' : ''}">${LVN[l]}</button>`).join('')}</div></div>`;
}
function renderHome() {
  const pair = RHYTHM[S.rhythm % RHYTHM.length];
  const due = dueReviews().length;
  const nextPair = RHYTHM[(S.rhythm + 1) % RHYTHM.length];
  const paused = sess && view !== 'session' && sess.i < sess.items.length && !sess.over;
  const answeredN = paused ? sess.res.filter(r => r === true || r === false).length : 0;
  app.innerHTML = `
  <div class="stack">
    <div><h1>Valence</h1><p class="mute" style="margin:6px 0 0">${S.sessions ? 'Session ' + (S.sessions + 1) + '. Pick up where you left off.' : 'Fifteen minutes of chemistry, just for fun.'}</p></div>
    ${paused ? `<div class="panel resume"><h3>Session paused</h3><p class="small" style="margin:4px 0 10px">${sess.pair.map(t => TR[t].name).join(' + ')} · question ${sess.i + 1} of ${sess.items.length} · ${answeredN} answered</p>
      <div class="row"><button class="btn" id="resume">Resume</button><button class="btn ghost" id="endp">${answeredN ? 'End it and see the score' : 'Discard it'}</button></div></div>` : ''}
    <div class="tiles" id="pair">${tile(pair[0], 'tabindex="-1"')}${tile(pair[1], 'tabindex="-1"')}</div>
    <button class="btn big" id="go">${paused ? 'Start a new session' : 'Start session'}</button>
    <p class="small mute" style="margin-top:8px">${TR[pair[0]].name}: ${LVN[lvNow(pair[0])]} · ${TR[pair[1]].name}: ${LVN[lvNow(pair[1])]}. ${due ? due + ' review card' + (due > 1 ? 's' : '') + ' from earlier misses will warm you up first. ' : ''}After this: ${TR[nextPair[0]].name} + ${TR[nextPair[1]].name}.</p>
    <div><h2>Or play one track</h2><p class="small mute" style="margin:4px 0 10px">Free play does not move the rhythm forward.</p>
    <div class="tiles mini" id="free">${['gen', 'topic', 'org', 'bio'].map(t => tile(t, `aria-label="${TR[t].name}, ${LVN[lvNow(t)]}"`)).join('')}</div></div>
    <div class="panel stack" id="levels"><div><h2>Level</h2><p class="small mute" style="margin:4px 0 0">Light is first-year university (functional groups, the periodic table, the mole). Medium is solid undergraduate. Hard is graduate level. Each track keeps its own level.</p></div>
      ${['gen', 'topic', 'org', 'bio'].map(levelRow).join('')}</div>
    <div class="panel small"><b>${S.sessions}</b> session${S.sessions === 1 ? '' : 's'} played · <b>${Object.values(S.stats).reduce((a, s) => a + s.n, 0)}</b> questions answered · <b>${S.reviews.length}</b> review card${S.reviews.length === 1 ? '' : 's'} in the deck</div>
  </div>`;
  $('#pair').addEventListener('click', start);
  $('#go').addEventListener('click', start);
  $('#free').addEventListener('click', e => { const b = e.target.closest('[data-track]'); if (b) startFree(b.dataset.track); });
  $('#levels').addEventListener('click', e => { const b = e.target.closest('button[data-l]'); if (!b) return; const t = b.closest('[data-lt]').dataset.lt; S.lv = Object.assign({}, S.lv, {[t]: +b.dataset.l}); save(); renderHome(); toast(TR[t].name + ': ' + LVN[+b.dataset.l]); });
  if (paused) {
    $('#resume').addEventListener('click', () => enterSession());
    $('#endp').addEventListener('click', () => { if (answeredN) finish(true); else { sess = null; saveSess(); renderHome(); } });
  }
}
// ---- session lifecycle: pause, resume, back button ----
const SKEY = 'valence.sess';
function saveSess() { try { if (sess && !sess.over) localStorage.setItem(SKEY, JSON.stringify(sess)); else localStorage.removeItem(SKEY); } catch (e) {} }
try { const raw = localStorage.getItem(SKEY); if (raw) { const v = JSON.parse(raw); if (v && v.items && v.i < v.items.length) sess = v; } } catch (e) {}
function enterSession() {
  view = 'session'; saveSess();
  try { history.pushState({valence: 'session'}, ''); } catch (e) {}
  render(); window.scrollTo(0, 0);
}
function pauseSession() { if (sess && sess.reviewOnly) { sess.over = true; view = 'done'; render(); return; } saveSess(); view = 'home'; render(); window.scrollTo(0, 0); }
window.addEventListener('popstate', () => {
  if (view !== 'session' || !sess) return;
  if (sess.i > 0) { goTo(sess.i - 1); try { history.pushState({valence: 'session'}, ''); } catch (e) {} }
  else pauseSession();
});
document.addEventListener('keydown', e => {
  if (view !== 'session' || e.target.closest('textarea,input')) return;
  if (e.key === 'Escape') pauseSession();
  if (e.key === 'ArrowLeft' && e.altKey) goTo(sess.i - 1);
});
function start() {
  const pair = RHYTHM[S.rhythm % RHYTHM.length];
  const rev = dueReviews().slice(0, 4).map(r => Object.assign({}, r.item, {review: true}));
  const items = [...rev, ...blockFor(pair[0]), ...blockFor(pair[1])];
  sess = {items, i: 0, res: [], fb: [], pair, rhythm: true};
  enterSession();
}
function startFree(track) {
  const items = track === 'gen' ? genBlock(10) : track === 'org' ? orgBlock(9) : blockFor(track);
  sess = {items, i: 0, res: [], fb: [], pair: [track], rhythm: false};
  enterSession();
}

// ================= session runner =================
const graded = r => r === true || r === false;
function goTo(j) { if (!sess || j < 0 || j >= sess.items.length) return; sess.i = j; saveSess(); renderItem(); window.scrollTo(0, 0); }
function renderItem() {
  if (!sess) { view = 'home'; return render(); }
  sess.fb = sess.fb || [];
  const it = sess.items[sess.i];
  const bar = sess.items.map((x, j) => `<button class="${j === sess.i ? 'now' : sess.res[j] === false ? 'miss' : sess.res[j] === true || sess.res[j] === null ? 'done' : ''}" data-j="${j}" aria-label="Go to item ${j + 1}"></button>`).join('');
  const T = TR[it.track];
  const done = graded(sess.res[sess.i]);
  const ungraded = it.kind === 'primer' || it.kind === 'lesson';
  app.innerHTML = `<div class="top">
     <button class="x" id="back" aria-label="Previous question" ${sess.i === 0 ? 'disabled' : ''}>←</button>
     <div class="bar" id="bar">${bar}</div>
     <button class="x" id="fwd" aria-label="${done || ungraded ? 'Next' : 'Skip this question'}">${done || ungraded ? '→' : 'Skip'}</button>
     <button class="x" id="quit" aria-label="Leave the session">Exit</button></div>
   <div id="quitbox"></div>
   <div class="track-label"><span class="dot" style="background:${T.col}"></span>${it.review ? 'Review · ' : ''}${T.name} · ${LVN[lvOf(it, it.track === 'bio' && it.lesson ? 'bio-' + it.lesson.id : it.track === 'topic' && it.topic ? 'topic-' + it.topic.id : undefined)]}${UNIT_NAMES[it.track + ':' + it.u] ? ' · ' + esc(UNIT_NAMES[it.track + ':' + it.u]) : ''}<span style="margin-left:auto">${sess.i + 1} / ${sess.items.length}</span></div>
   <div id="body"></div><div id="fb"></div>`;
  $('#back').addEventListener('click', () => goTo(sess.i - 1));
  $('#fwd').addEventListener('click', next);
  $('#bar').addEventListener('click', e => { const b = e.target.closest('[data-j]'); if (b) goTo(+b.dataset.j); });
  $('#quit').addEventListener('click', () => {
    const box = $('#quitbox'); if (box.innerHTML) { box.innerHTML = ''; return; }
    const n = sess.res.filter(graded).length;
    box.innerHTML = `<div class="panel quit"><p style="margin:0 0 10px">Leave this session?</p><div class="row">
      <button class="btn" id="qpause">Pause and go home</button>${n ? '<button class="btn ghost" id="qend">End it and see the score</button>' : '<button class="btn ghost" id="qdrop">Discard it</button>'}<button class="btn ghost" id="qstay">Keep playing</button></div>
      <p class="small mute" style="margin:8px 0 0">A paused session waits on the home screen. You can also jump to any question with the bar at the top.</p></div>`;
    $('#qpause').addEventListener('click', pauseSession);
    $('#qstay').addEventListener('click', () => box.innerHTML = '');
    if ($('#qend')) $('#qend').addEventListener('click', () => finish(true));
    if ($('#qdrop')) $('#qdrop').addEventListener('click', () => { sess = null; saveSess(); view = 'home'; render(); });
  });
  const body = $('#body');
  if (done) return renderAnswered(it, body);
  (R[it.kind] || R.mc)(it, body, res => answered(it, res));
}
// An item answered earlier: show the question and its explanation again, without re-grading.
function renderAnswered(it, body) {
  const head = it.kind === 'vsepr' ? 'What is the molecular shape of ' + it.formula + '?' : it.kind === 'orbital' ? 'Fill the valence orbitals of ' + it.label + '.' : it.kind === 'mo' ? 'Fill the valence MO diagram of ' + it.label + '.' : it.q || '';
  const extra = it.rxn ? rxnHTML(it.rxn) : it.smi ? `<div style="max-width:220px;margin:0 auto 12px">${mol(it.smi, 260, 160)}</div>` : it.big ? `<div class="formula" style="font-size:26px">${it.big}</div>` : '';
  body.innerHTML = `<div class="q">${head}</div>${extra}<p class="small mute" style="margin:0">You answered this one already. Here is the explanation again.</p>`;
  showFeedback(it, sess.fb[sess.i] || {ok: sess.res[sess.i], yours: '(not recorded)', correct: '(see below)'}, true);
}
function next() { let j = sess.i + 1; if (j >= sess.items.length) { const open = sess.items.findIndex((x, k) => sess.res[k] === undefined && x.kind !== 'primer' && x.kind !== 'lesson'); if (open >= 0 && !sess.warned) { sess.warned = true; toast('You skipped some questions: tap them in the bar, or press Finish again'); renderItem(); return; } finish(false); } else goTo(j); }
function answered(it, res) {
  // res: {ok, yours, correct} ; for non-graded cards res.skip
  if (res.skip) { sess.res[sess.i] = null; if (it.kind === 'lesson') { S.lessons[it.lesson.id] = Date.now(); save(); } next(); return; }
  sess.res[sess.i] = res.ok; sess.fb = sess.fb || []; sess.fb[sess.i] = {ok: res.ok, yours: res.yours, correct: res.correct};
  const key = it.track + ':' + it.u; const st = S.stats[key] || (S.stats[key] = {n: 0, c: 0});
  st.n++; if (res.ok) st.c++;
  S.seen[it.id] = (S.seen[it.id] || 0) + 1;
  const ri = S.reviews.findIndex(r => r.id === it.id);
  if (!res.ok) {
    const item = Object.assign({}, it); delete item.review;
    if (ri >= 0) Object.assign(S.reviews[ri], {due: Date.now() + DAY * 0.8, iv: 1}); else S.reviews.push({id: it.id, item, due: Date.now() + DAY * 0.8, iv: 1});
  } else if (ri >= 0 && it.review) {
    const r = S.reviews[ri]; r.iv = r.iv * 2.5; r.due = Date.now() + r.iv * DAY;
    if (r.iv > 30) S.reviews.splice(ri, 1);
  }
  save(); saveSess();
  // the top-right button turns from Skip into Next
  const f = $('#fwd'); if (f) { f.textContent = '→'; f.setAttribute('aria-label', 'Next'); }
  showFeedback(it, res);
}
const moreOf = it => it.m || MORE[it.id] || '';
function showFeedback(it, res, revisit = false) {
  const fb = $('#fb');
  const more = moreOf(it);
  const body = `<dt>Why</dt><dd>${it.w}</dd>${more ? `<dt>More context</dt><dd class="more">${more}</dd>` : ''}${it.x ? `<dt>Common trap</dt><dd>${it.x}</dd>` : ''}${it.r ? `<dt>Read more</dt><dd><a href="${esc(it.r[1])}" target="_blank" rel="noopener">${esc(it.r[0])}</a></dd>` : ''}`;
  const last = sess.i === sess.items.length - 1;
  const nav = `<div class="actions">${sess.i > 0 ? '<button class="btn ghost" id="pv">← Back</button>' : ''}<button class="btn" id="nx">${last ? 'Finish' : 'Next'}</button></div>`;
  fb.innerHTML = res.ok
    ? `<div class="fb ok"><h3>Correct</h3><dl>${body}</dl>${flagBtn()}${nav}</div>`
    : `<div class="fb no"><h3>Not quite</h3><dl>
        <div class="cmp"><div><dt>Your answer</dt><dd>${res.yours}</dd></div><div><dt>Correct</dt><dd>${res.correct}</dd></div></div>
        ${body}</dl>
        <p class="small mute" style="margin:12px 0 0">This one comes back as a review card in a later session.</p>${flagBtn()}${nav}</div>`;
  $('#nx').addEventListener('click', next);
  if ($('#pv')) $('#pv').addEventListener('click', () => goTo(sess.i - 1));
  $('#flag').addEventListener('click', () => flagIt(it));
  if (!revisit) setTimeout(() => fb.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start'}), 60);
}
const flagBtn = () => `<button class="flag" id="flag">Something looks wrong? Flag it</button>`;
function flagIt(it) {
  const f = $('#flag'); const box = document.createElement('div');
  box.innerHTML = `<textarea id="fnote" rows="2" placeholder="What looks wrong? (optional)"></textarea><div class="row" style="margin-top:6px"><button class="btn ghost" id="fsave">Save flag</button></div>`;
  f.replaceWith(box);
  $('#fsave').addEventListener('click', () => {
    S.flags.push({id: it.id, q: (it.q || it.formula || it.label || '').replace(/<[^>]+>/g, ''), note: $('#fnote').value.slice(0, 500), at: Date.now()});
    save(); box.innerHTML = '<p class="small mute">Flagged. You can copy all flags from the Progress tab.</p>';
  });
}
function finish(early) {
  if (sess.reviewOnly) { sess.over = true; view = 'done'; render(); window.scrollTo(0, 0); return; }
  if (sess.rhythm && !early) { S.rhythm++; S.sessions++; }
  else if (!sess.rhythm && !early) S.sessions++;
  sess.items.forEach(it => { if (it.kind === 'primer' && !early) S.topicDone[it.topic.id] = (S.topicDone[it.topic.id] || 0) + 1; });
  const g = sess.res.filter(graded);
  S.history.push({at: Date.now(), pair: sess.pair, n: g.length, c: g.filter(Boolean).length});
  if (S.history.length > 200) S.history.shift();
  sess.over = true; saveSess();
  save(); view = 'done'; render(); window.scrollTo(0, 0);
}
function renderDone() {
  const byTrack = {};
  sess.items.forEach((it, j) => { const r = sess.res[j]; if (r !== true && r !== false) return; const b = byTrack[it.track] || (byTrack[it.track] = {n: 0, c: 0, miss: []}); b.n++; if (r) b.c++; else b.miss.push(UNIT_NAMES[it.track + ':' + it.u] || it.u); });
  const nextPair = RHYTHM[S.rhythm % RHYTHM.length];
  const tot = Object.values(byTrack).reduce((a, b) => [a[0] + b.c, a[1] + b.n], [0, 0]);
  const misses = sess.items.map((it, j) => sess.res[j] === false ? j : -1).filter(j => j >= 0);
  app.innerHTML = `<div class="stack"><h1>${tot[1] ? tot[0] + ' / ' + tot[1] : 'Done'}</h1>
   <p class="mute" style="margin:6px 0 0">${tot[1] && tot[0] === tot[1] ? 'Clean sweep.' : 'Every miss is now a review card for a later session.'} Sessions played: ${S.sessions}.</p>
   ${Object.entries(byTrack).map(([t, b]) => `<div class="panel"><div class="track-label" style="margin:0 0 4px"><span class="dot" style="background:${TR[t].col}"></span>${TR[t].name}</div><h2>${b.c} / ${b.n}</h2>${b.miss.length ? '<p class="small" style="margin:6px 0 0">To revisit: ' + [...new Set(b.miss)].map(esc).join(', ') + '</p>' : ''}</div>`).join('')}
   ${misses.length ? `<div class="panel"><h3>Read the explanations again</h3><div class="opts" id="rev" style="margin-top:10px">${misses.map(j => { const it = sess.items[j]; return `<button class="opt" data-j="${j}">${esc(String(it.q || it.formula || it.label || 'Question').replace(/<[^>]+>/g, '')).slice(0, 120)}</button>`; }).join('')}</div></div>` : ''}
   <p class="small mute">Next session: ${TR[nextPair[0]].name} + ${TR[nextPair[1]].name}.</p>
   <button class="btn big" id="home">Back to start</button></div>`;
  $('#home').addEventListener('click', () => { sess = null; saveSess(); view = 'home'; render(); });
  if ($('#rev')) $('#rev').addEventListener('click', e => { const b = e.target.closest('[data-j]'); if (!b) return; sess.over = false; sess.reviewOnly = true; view = 'session'; goTo(+b.dataset.j); });
}

// ================= structure drawing =================
let SD = null;
const dark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
function mol(smi, w = 220, h = 150) {
  const id = 'm' + Math.random().toString(36).slice(2);
  queueMicrotask(() => drawMol(id, smi, w, h));
  return `<div class="molbox"><svg class="mol" id="${id}" viewBox="0 0 ${w} ${h}" data-smiles="${esc(smi)}"></svg></div>`;
}
function drawMol(id, smi, w, h) {
  const el = document.getElementById(id); if (!el) return;
  try {
    if (!window.SmilesDrawer) throw 0;
    SD = SD || {};
    const key = w + 'x' + h;
    SD[key] = SD[key] || new SmilesDrawer.SmiDrawer({width: w, height: h, bondThickness: 1.1, fontSizeLarge: 11, fontSizeSmall: 7, padding: 8, compactDrawing: false});
    SD[key].draw(smi, el, 'light', null, () => { el.outerHTML = `<div class="mute small" style="padding:8px">${esc(smi)}</div>`; });
  } catch (e) { el.outerHTML = `<div class="small" style="padding:8px;color:#111;word-break:break-all">${esc(smi)}</div>`; }
}

// ================= renderers =================
const R = {};
const actions = (label = 'Check') => `<div class="actions"><button class="btn" id="chk" disabled>${label}</button></div>`;
const lockChk = () => { const c = $('#chk'); if (c) c.closest('.actions').remove(); };

R.mc = (it, body, done) => {
  const isMol = !!it.mol;
  const head = it.rxn ? rxnHTML(it.rxn) : it.smi ? `<div style="max-width:220px;margin:0 auto 12px">${mol(it.smi, 260, 160)}</div>` : '';
  body.innerHTML = `<div class="q">${it.q}</div>${head}<div class="opts ${isMol ? 'mol' : ''}">${it.o.map((o, i) => `<button class="opt" data-i="${i}">${isMol ? mol(o, 200, 140) : o}</button>`).join('')}</div>${actions()}`;
  let sel = -1;
  body.querySelector('.opts').addEventListener('click', e => { const b = e.target.closest('.opt'); if (!b || sel === -2) return; $$('.opt', body).forEach(x => x.classList.remove('sel')); b.classList.add('sel'); sel = +b.dataset.i; $('#chk').disabled = false; });
  $('#chk').addEventListener('click', () => {
    if (sel < 0) return; const s = sel; sel = -2; lockChk();
    const btns = $$('.opt', body); btns[it.a].classList.add('right'); if (s !== it.a) btns[s].classList.add('wrong');
    const lab = i => isMol ? 'Option ' + 'ABCD'[i] + ' (marked)' : it.o[i];
    done({ok: s === it.a, yours: isMol ? 'The structure marked in red' : lab(s), correct: isMol ? 'The structure marked in green' : lab(it.a)});
  });
};
function rxnHTML([rs, reag, ps]) {
  return `<div class="rxn"><div>${mol(rs, 220, 150).replace('molbox', 'molbox x0')}</div><div class="arr">${esc(reag)}<b>→</b></div><div>${mol(ps, 220, 150)}</div></div>`;
}

R.order = (it, body, done) => {
  let order = shuffle(it.items.map((_, i) => i));
  while (order.every((v, i) => v === i)) order = shuffle(order);
  body.innerHTML = `<div class="q">${it.q}</div><p class="small mute" style="margin:-6px 0 10px">Drag the handles, or use the arrows.</p><div class="ends"><span>↑ ${it.lo}</span></div><ul class="olist" id="ol"></ul><div class="ends"><span>↓ ${it.hi}</span></div>${actions()}`;
  const ol = $('#ol'); $('#chk').disabled = false;
  const draw = () => {
    ol.innerHTML = order.map((i, p) => `<li class="oitem" data-i="${i}"><span class="grip" aria-hidden="true">⠿</span>${it.smis ? `<span class="molbox" style="width:92px">${mol(it.smis[i], 150, 110)}</span>` : ''}<span class="lbl">${it.items[i]}</span><span class="mv"><button data-m="-1" aria-label="Move up" ${p === 0 ? 'disabled' : ''}>▲</button><button data-m="1" aria-label="Move down" ${p === order.length - 1 ? 'disabled' : ''}>▼</button></span></li>`).join('');
  };
  draw(); let locked = false;
  ol.addEventListener('click', e => { const b = e.target.closest('button[data-m]'); if (!b || locked) return; const li = b.closest('li'); const p = order.indexOf(+li.dataset.i); const q = p + +b.dataset.m; [order[p], order[q]] = [order[q], order[p]]; draw(); });
  // pointer drag
  let drag = null;
  ol.addEventListener('pointerdown', e => {
    const g = e.target.closest('.grip, .lbl'); if (!g || locked) return; const li = g.closest('li');
    e.preventDefault(); li.setPointerCapture(e.pointerId);
    const rects = $$('.oitem', ol).map(x => x.getBoundingClientRect());
    drag = {li, y0: e.clientY, from: order.indexOf(+li.dataset.i), rects, h: rects[0].height + 8};
    li.classList.add('drag');
  });
  ol.addEventListener('pointermove', e => {
    if (!drag) return; const dy = e.clientY - drag.y0; drag.li.style.transform = `translateY(${dy}px)`;
    const to = Math.max(0, Math.min(order.length - 1, drag.from + Math.round(dy / drag.h)));
    $$('.oitem', ol).forEach((x, p) => { if (x === drag.li) return; let s = 0; if (drag.from < to && p > drag.from && p <= to) s = -drag.h; if (drag.from > to && p < drag.from && p >= to) s = drag.h; x.style.transform = s ? `translateY(${s}px)` : ''; x.style.transition = 'transform .12s'; });
    drag.to = to;
  });
  const end = () => { if (!drag) return; const to = drag.to ?? drag.from; const v = order.splice(drag.from, 1)[0]; order.splice(to, 0, v); drag = null; draw(); };
  ol.addEventListener('pointerup', end); ol.addEventListener('pointercancel', end);
  $('#chk').addEventListener('click', () => {
    locked = true; lockChk(); const ok = order.every((v, i) => v === i);
    $$('.oitem', ol).forEach((li, p) => { li.classList.add(+li.dataset.i === p ? 'right' : 'wrong'); $('.mv', li).remove(); });
    const strip = s => s.replace(/ · .*/, '');
    done({ok, yours: order.map(i => strip(it.items[i])).join(' < '), correct: it.items.map(strip).join(' < ')});
  });
};

R.match = (it, body, done) => {
  const L = it.pairs.map((p, i) => i), Rr = shuffle(L);
  const COLS = ['#f0503e', '#2d62f0', '#13a36b', '#b26b00', '#8a3ffc'];
  body.innerHTML = `<div class="q">${it.q}</div><p class="small mute" style="margin:-6px 0 10px">Tap an item on the left, then its partner on the right.</p>
   <div class="match"><div class="col" id="ml">${L.map(i => `<button class="chip" data-l="${i}">${it.pairs[i][0]}</button>`).join('')}</div>
   <div class="col" id="mr">${Rr.map(i => `<button class="chip" data-r="${i}">${it.pairs[i][1]}</button>`).join('')}</div></div>${actions()}`;
  const link = {}; let cur = null, locked = false;
  const paint = () => {
    $$('[data-l]', body).forEach(b => { const i = +b.dataset.l; const k = link[i]; b.classList.toggle('sel', cur === i); if (k !== undefined) { b.dataset.k = Object.keys(link).indexOf(String(i)) + 1; b.style.setProperty('--kc', COLS[i % 5]); } else delete b.dataset.k; });
    $$('[data-r]', body).forEach(b => { const j = +b.dataset.r; const i = Object.keys(link).find(k => link[k] === j); if (i !== undefined) { b.dataset.k = Object.keys(link).indexOf(i) + 1; b.style.setProperty('--kc', COLS[+i % 5]); } else delete b.dataset.k; });
    $('#chk').disabled = Object.keys(link).length !== L.length;
  };
  body.querySelector('.match').addEventListener('click', e => {
    if (locked) return; const b = e.target.closest('.chip'); if (!b) return;
    if (b.dataset.l !== undefined) { const i = +b.dataset.l; if (link[i] !== undefined && cur !== i) { delete link[i]; cur = i; } else cur = cur === i ? null : i; }
    else if (cur !== null) { const j = +b.dataset.r; for (const k in link) if (link[k] === j) delete link[k]; link[cur] = j; cur = null; }
    paint();
  });
  $('#chk').addEventListener('click', () => {
    locked = true; lockChk(); let ok = true;
    $$('[data-l]', body).forEach(b => { const i = +b.dataset.l; const good = link[i] === i; if (!good) ok = false; b.classList.add(good ? 'right' : 'wrong'); });
    const yours = L.filter(i => link[i] !== i).map(i => it.pairs[i][0] + ' → ' + it.pairs[link[i]][1]).join('<br>');
    done({ok, yours, correct: it.pairs.map(p => p[0] + ' → ' + p[1]).join('<br>')});
  });
};

R.slider = (it, body, done) => {
  const mid = +(((it.min + it.max) / 2)).toFixed(3);
  const dec = (String(it.step).split('.')[1] || '').length;
  body.innerHTML = `<div class="q">${it.q}</div>${it.sub2 ? `<p class="mute" style="margin:-6px 0 8px">Configuration: ${it.sub2}</p>` : ''}<div class="readout" id="ro">${fmt(mid, dec)}${it.unit ? ' <span style="font-size:.4em">' + it.unit + '</span>' : ''}</div>
   <input type="range" id="rg" min="${it.min}" max="${it.max}" step="${it.step}" value="${mid}" aria-label="Your estimate"><div class="rng"><span>${fmt(it.min, dec)}</span><span>${fmt(it.max, dec)}</span></div>
   <div class="row" style="justify-content:center;margin-top:8px"><button class="btn ghost" data-n="-1">− ${it.step}</button><button class="btn ghost" data-n="1">+ ${it.step}</button></div>${actions()}`;
  const rg = $('#rg'), ro = $('#ro'); $('#chk').disabled = false;
  const upd = () => ro.innerHTML = fmt(+rg.value, dec) + (it.unit ? ' <span style="font-size:.4em">' + it.unit + '</span>' : '');
  rg.addEventListener('input', upd);
  $$('[data-n]', body).forEach(b => b.addEventListener('click', () => { rg.value = +rg.value + +b.dataset.n * it.step; upd(); }));
  $('#chk').addEventListener('click', () => {
    lockChk(); rg.disabled = true; $$('[data-n]', body).forEach(b => b.disabled = true);
    const v = +rg.value; const ok = Math.abs(v - it.a) <= it.tol + 1e-9;
    const u = it.unit ? ' ' + it.unit : '';
    done({ok, yours: fmt(v, dec) + u, correct: fmt(it.a, dec) + u + ' (±' + it.tol + ' accepted)'});
  });
};

R.steps = (it, body, done) => {
  body.innerHTML = `<div class="q">${it.q}</div><p class="small mute" style="margin:-6px 0 10px">One step contains a planted mistake. Tap it.</p><div class="opts">${it.steps.map((s, i) => `<button class="opt" data-i="${i}"><b>${i + 1}.</b> ${s}</button>`).join('')}</div>${actions()}`;
  let sel = -1;
  body.querySelector('.opts').addEventListener('click', e => { const b = e.target.closest('.opt'); if (!b || sel === -2) return; $$('.opt', body).forEach(x => x.classList.remove('sel')); b.classList.add('sel'); sel = +b.dataset.i; $('#chk').disabled = false; });
  $('#chk').addEventListener('click', () => { const s = sel; sel = -2; lockChk(); const b = $$('.opt', body); b[it.a].classList.add('right'); if (s !== it.a) b[s].classList.add('wrong');
    done({ok: s === it.a, yours: 'Step ' + (s + 1), correct: 'Step ' + (it.a + 1) + ': ' + it.steps[it.a]}); });
};

// ---- periodic table ----
function ptHTML(opts = {}) {
  const cells = [];
  for (const e of EL) {
    const {r, c} = pos(e);
    const hm = opts.heat ? opts.heat(e) : null;
    const off = opts.only && !opts.only.includes(e.s);
    cells.push(`<button class="cell b-${e.b} ${off ? 'off' : ''} ${opts.sel === e.s ? 'sel' : ''}" data-s="${e.s}" style="grid-row:${r + (r >= 9 ? 1 : 0)};grid-column:${c};${hm ? 'background:' + hm + ';color:#111' : ''}" aria-label="${e.n}" ${off ? 'tabindex="-1"' : ''}><span class="cz">${e.z}</span><span class="cs">${e.s}</span></button>`);
  }
  cells.push(`<div class="cell ph" style="grid-row:6;grid-column:3">57–71</div><div class="cell ph" style="grid-row:7;grid-column:3">89–103</div><div class="gap" style="grid-row:8"></div>`);
  return `<div class="ptwrap"><div class="pt">${cells.join('')}</div></div>`;
}
R.tap = (it, body, done) => {
  body.innerHTML = `<div class="q">${it.q}</div>${it.big ? `<div class="formula" style="font-size:26px">${it.big}</div>` : ''}${ptHTML({only: it.hi})}
   <div class="selbar"><span class="nm" id="seln">Tap an element</span></div>${actions()}`;
  let sel = null, locked = false;
  body.querySelector('.pt').addEventListener('click', e => {
    const b = e.target.closest('.cell[data-s]'); if (!b || locked || b.classList.contains('off')) return;
    $$('.cell.sel', body).forEach(x => x.classList.remove('sel')); b.classList.add('sel'); sel = b.dataset.s;
    const el = BY[sel]; $('#seln').textContent = el.n + ' (' + el.s + '), Z = ' + el.z; $('#chk').disabled = false;
  });
  $('#chk').addEventListener('click', () => {
    locked = true; lockChk(); const ok = it.a.includes(sel);
    $(`.cell[data-s="${sel}"]`, body).classList.add(ok ? 'right' : 'wrong');
    it.a.forEach(s => $(`.cell[data-s="${s}"]`, body).classList.add('right'));
    done({ok, yours: BY[sel].n + ' (' + sel + ')', correct: it.a.map(s => BY[s].n + ' (' + s + ')').join(' or ')});
  });
};
R.duel = (it, body, done) => {
  body.innerHTML = `<div class="q">${it.q}</div><div class="duel">${it.pair.map(s => `<button data-s="${s}"><span class="sym">${s}</span><span class="mute small">${BY[s].n}</span></button>`).join('')}</div>`;
  let locked = false;
  body.querySelector('.duel').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || locked) return; locked = true;
    const s = b.dataset.s; const ok = s === it.a;
    b.classList.add(ok ? 'right' : 'wrong'); if (!ok) $(`[data-s="${it.a}"]`, body).classList.add('right');
    done({ok, yours: BY[s].n, correct: BY[it.a].n});
  });
};

// ---- orbital boxes ----
const ARROWS = ['', '↑', '↓', '↑↓'];
function boxesHTML(n, state, pre) { return `<div class="boxes">${Array.from({length: n}, (_, k) => `<button class="box" data-b="${pre}-${k}" aria-label="orbital">${ARROWS[state[k] || 0]}</button>`).join('')}</div>`; }
const NORB = {s: 1, p: 3, d: 5};
const occ = st => st.reduce((a, v) => a + (v === 3 ? 2 : v ? 1 : 0), 0);
function hundOK(st, k) { // st per orbital (0 empty,1 up,2 down,3 pair), k expected electrons
  if (occ(st) !== k) return false; const m = st.length;
  const pairs = st.filter(v => v === 3).length, singles = st.filter(v => v === 1 || v === 2);
  if (pairs !== Math.max(0, k - m)) return false;
  return singles.every(v => v === singles[0]);
}
function idealHTML(k, m) { const a = Array(m).fill(0); let r = k; for (let i = 0; i < m && r; i++, r--) a[i] = 1; for (let i = 0; i < m && r; i++, r--) a[i] = 3; return a.map(v => `<span style="display:inline-block;width:20px;border:1.5px solid currentColor;margin-left:-1.5px;text-align:center;font-size:13px">${ARROWS[v] || '&nbsp;'}</span>`).join(''); }
R.orbital = (it, body, done) => {
  const st = {}; it.subs.forEach(([s]) => st[s] = Array(NORB[s[1]]).fill(0));
  const total = it.subs.reduce((a, s) => a + s[1], 0);
  body.innerHTML = `<div class="q">Fill the valence orbitals of ${it.label}.</div><p class="small mute" style="margin:-6px 0 12px">Core: ${it.core}. Tap a box to cycle empty → ↑ → ↓ → ↑↓.</p>
   <div class="orb" id="orb">${it.subs.slice().reverse().map(([s]) => `<div class="sub"><span class="sl">${s}</span>${boxesHTML(NORB[s[1]], st[s], s)}</div>`).join('')}</div>
   <p class="count" id="cnt"></p>${actions()}`;
  const cnt = () => { const n = Object.values(st).reduce((a, x) => a + occ(x), 0); $('#cnt').textContent = n + ' electron' + (n === 1 ? '' : 's') + ' placed · ' + it.label + ' has ' + total + ' beyond the core'; $('#chk').disabled = n === 0; };
  cnt(); let locked = false;
  $('#orb').addEventListener('click', e => { const b = e.target.closest('.box'); if (!b || locked) return; const [s, k] = b.dataset.b.split('-'); st[s][k] = (st[s][k] + 1) % 4; b.textContent = ARROWS[st[s][k]]; cnt(); });
  $('#chk').addEventListener('click', () => {
    locked = true; lockChk(); let ok = true;
    it.subs.forEach(([s, k]) => { const good = hundOK(st[s], k); if (!good) ok = false; $$(`[data-b^="${s}-"]`, body).forEach(b => b.classList.add(good ? 'right' : 'wrong')); });
    const desc = o => it.subs.map(([s]) => s + sup(occ(o[s]))).join(' ');
    done({ok, yours: desc(st), correct: it.subs.map(([s, k]) => `<div style="margin:4px 0;white-space:nowrap"><b style="display:inline-block;width:26px">${s}</b>${idealHTML(k, NORB[s[1]])}</div>`).join('')});
  });
};
// ---- MO diagram ----
R.mo = (it, body, done) => {
  const L = it.ord === 'N'
    ? [['σ*2p', 1, 1], ['π*2p', 2, 1], ['σ2p', 1, 0], ['π2p', 2, 0], ['σ*2s', 1, 1], ['σ2s', 1, 0]]
    : [['σ*2p', 1, 1], ['π*2p', 2, 1], ['π2p', 2, 0], ['σ2p', 1, 0], ['σ*2s', 1, 1], ['σ2s', 1, 0]];
  const st = L.map(l => Array(l[1]).fill(0));
  body.innerHTML = `<div class="q">Fill the valence MO diagram of ${it.label}, then give its bond order and magnetism.</div>
   <p class="small mute" style="margin:-6px 0 10px">${it.ne} valence electrons. Highest energy at the top. Tap a box to cycle empty → ↑ → ↓ → ↑↓.</p>
   <div class="mo" id="mo">${L.map((l, i) => `<div class="lev ${l[2] ? 'anti' : ''}"><span class="ll">${l[0]}</span>${boxesHTML(l[1], st[i], i)}</div>`).join('')}</div>
   <p class="count" id="cnt"></p>
   <p style="margin:12px 0 6px;font-weight:600">Bond order</p><div class="choices" id="bo">${[0, 0.5, 1, 1.5, 2, 2.5, 3].map(v => `<button data-v="${v}">${v}</button>`).join('')}</div>
   <p style="margin:12px 0 6px;font-weight:600">Magnetism</p><div class="choices" id="mg"><button data-v="dia">Diamagnetic</button><button data-v="para">Paramagnetic</button></div>${actions()}`;
  let bo = null, mg = null, locked = false;
  const upd = () => { const n = st.reduce((a, x) => a + occ(x), 0); $('#cnt').textContent = n + ' / ' + it.ne + ' electrons placed'; $('#chk').disabled = !(n && bo !== null && mg); };
  upd();
  $('#mo').addEventListener('click', e => { const b = e.target.closest('.box'); if (!b || locked) return; const [i, k] = b.dataset.b.split('-').map(Number); st[i][k] = (st[i][k] + 1) % 4; b.textContent = ARROWS[st[i][k]]; upd(); });
  const seg = (id, set) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (!b || locked) return; $$(id + ' button').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); set(b.dataset.v); upd(); });
  seg('#bo', v => bo = +v); seg('#mg', v => mg = v);
  $('#chk').addEventListener('click', () => {
    locked = true; lockChk();
    // expected occupancy, bottom-up
    const exp = Array(L.length).fill(0); let r = it.ne;
    for (let i = L.length - 1; i >= 0 && r > 0; i--) { const n = Math.min(r, L[i][1] * 2); exp[i] = n; r -= n; }
    let fillOK = true;
    L.forEach((l, i) => { const good = hundOK(st[i], exp[i]); if (!good) fillOK = false; $$(`[data-b^="${i}-"]`, body).forEach(b => b.classList.add(good ? 'right' : 'wrong')); });
    const okBo = bo === it.bo, okMg = mg === (it.up ? 'para' : 'dia');
    const yours = (fillOK ? 'Filling correct' : 'Filling incorrect') + '; bond order ' + bo + '; ' + (mg === 'para' ? 'paramagnetic' : 'diamagnetic');
    const correct = L.filter((l, i) => exp[i]).map((l, i2) => { const i = L.indexOf(l); return l[0] + sup(exp[i]); }).reverse().join(' ') + '; bond order ' + it.bo + '; ' + (it.up ? 'paramagnetic (' + it.up + ' unpaired)' : 'diamagnetic');
    done({ok: fillOK && okBo && okMg, yours, correct});
  });
};
// ---- VSEPR shapes ----
const SHAPES = (() => {
  const t = 1 / Math.sqrt(3); const T = [[t, t, t], [t, -t, -t], [-t, t, -t], [-t, -t, t]];
  const eq = (n, off = 0) => Array.from({length: n}, (_, i) => { const a = off + i * 2 * Math.PI / n; return [Math.cos(a), 0, Math.sin(a)]; });
  const ax = [[0, 1, 0], [0, -1, 0]];
  const tbpEq = eq(3, Math.PI / 2);
  const oct = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  return {
    'linear': {b: [[1, 0, 0], [-1, 0, 0]], l: []},
    'bent': {b: [[Math.sin(0.91), -Math.cos(0.91), 0], [-Math.sin(0.91), -Math.cos(0.91), 0]], l: [[0.5, 0.75, 0.4], [-0.5, 0.75, -0.4]]},
    'trigonal planar': {b: eq(3, Math.PI / 2).map(v => [v[0], v[2], 0]), l: []},
    'trigonal pyramidal': {b: T.slice(1).map(v => [v[0], v[1], v[2]]), l: [T[0]]},
    'tetrahedral': {b: T, l: []},
    'seesaw': {b: [...ax, tbpEq[1], tbpEq[2]], l: [tbpEq[0]]},
    'T-shaped': {b: [...ax, tbpEq[1]], l: [tbpEq[0], tbpEq[2]]},
    'trigonal bipyramidal': {b: [...ax, ...tbpEq], l: []},
    'square planar': {b: oct, l: ax},
    'square pyramidal': {b: [...oct, [0, 1, 0]], l: [[0, -1, 0]]},
    'octahedral': {b: [...oct, ...ax], l: []},
    'pentagonal bipyramidal': {b: [...ax, ...eq(5, Math.PI / 2)], l: []}
  };
})();
function shapeSVG(name) {
  const S0 = SHAPES[name]; const rx = 0.42, ry = -0.55;
  const rot = ([x, y, z]) => { let y1 = y * Math.cos(rx) - z * Math.sin(rx), z1 = y * Math.sin(rx) + z * Math.cos(rx); let x2 = x * Math.cos(ry) + z1 * Math.sin(ry), z2 = -x * Math.sin(ry) + z1 * Math.cos(ry); return [x2, y1, z2]; };
  const P = v => { const [x, y, z] = rot(v); return [50 + x * 34, 50 - y * 34, z]; };
  const items = [...S0.b.map(v => ({t: 'b', p: P(v)})), ...S0.l.map(v => ({t: 'l', p: P(v.map(c => c * 0.75))}))].sort((a, b) => a.p[2] - b.p[2]);
  let s = '';
  for (const o of items) {
    if (o.t === 'b') s += `<line x1="50" y1="50" x2="${o.p[0].toFixed(1)}" y2="${o.p[1].toFixed(1)}" stroke="currentColor" stroke-width="3"/><circle cx="${o.p[0].toFixed(1)}" cy="${o.p[1].toFixed(1)}" r="${(7 + o.p[2] * 1.6).toFixed(1)}" fill="#2d62f0" stroke="currentColor" stroke-width="1"/>`;
    else { const ang = Math.atan2(o.p[1] - 50, o.p[0] - 50) * 180 / Math.PI; const mx = (50 + o.p[0]) / 2, my = (50 + o.p[1]) / 2; s += `<ellipse cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" rx="13" ry="7" transform="rotate(${ang.toFixed(0)} ${mx.toFixed(1)} ${my.toFixed(1)})" fill="#f2ad00" opacity=".55"/>`; }
    if (o === items.find(i => i.p[2] >= 0) || false) {}
  }
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${s}<circle cx="50" cy="50" r="9" fill="#f0503e" stroke="currentColor" stroke-width="1"/></svg>`;
}
R.vsepr = (it, body, done) => {
  const names = Object.keys(SHAPES);
  body.innerHTML = `<div class="q">What is the molecular shape?</div><div class="formula">${it.formula}</div><p class="small mute" style="margin:-6px 0 10px;text-align:center">Blue: bonded atoms · yellow: lone pairs</p>
   <div class="shapes">${names.map(n => `<button class="shape" data-n="${n}">${shapeSVG(n)}<span>${n}</span></button>`).join('')}</div>${actions()}`;
  let sel = null, locked = false;
  body.querySelector('.shapes').addEventListener('click', e => { const b = e.target.closest('.shape'); if (!b || locked) return; $$('.shape', body).forEach(x => x.classList.remove('sel')); b.classList.add('sel'); sel = b.dataset.n; $('#chk').disabled = false; });
  $('#chk').addEventListener('click', () => { locked = true; lockChk(); const ok = sel === it.a; $(`[data-n="${sel}"]`, body).classList.add(ok ? 'right' : 'wrong'); $(`[data-n="${it.a}"]`, body).classList.add('right'); done({ok, yours: sel, correct: it.a}); });
};

// ---- primer and lesson cards (not graded) ----
R.primer = (it, body, done) => {
  const t = it.topic;
  body.innerHTML = `<span class="pill">${esc(t.area)}</span><h2 style="margin:10px 0 12px;font-size:30px">${t.name}</h2><div class="lesson">${t.primer}</div><div class="actions"><button class="btn" id="go">${t.qs.length} questions →</button></div>`;
  $('#go').addEventListener('click', () => done({skip: true}));
};
R.lesson = (it, body, done) => {
  const L = LESSONS.find(l => l.id === it.lesson.id) || it.lesson; const lv = lvOf(L, 'bio-' + L.id); const same = LESSONS.filter(l => lvOf(l, 'bio-' + l.id) === lv); const n = same.indexOf(L) + 1;
  body.innerHTML = `<span class="pill">${LVN[lv]} · lesson ${n} of ${same.length}</span><h2 style="margin:10px 0 12px;font-size:30px">${L.title}</h2><div class="lesson">${L.body}</div><div id="wdg"></div><div class="actions"><button class="btn" id="go">${L.qs.length} recall questions →</button></div>`;
  if (L.widget) WIDGETS[L.widget]($('#wdg'));
  $('#go').addEventListener('click', () => done({skip: true}));
};
const WIDGETS = {
  hh(host) {
    const A = [['His side chain', 6.0], ['Asp side chain', 3.9], ['Cys thiol', 8.3], ['Lys side chain', 10.5], ['Phosphate (pKa₂)', 6.8]];
    host.innerHTML = `<div class="widget"><h3>Try it: protonation versus pH</h3><div class="seg" id="hsa" style="margin:10px 0">${A.map((a, i) => `<button data-i="${i}" class="${i ? '' : 'sel'}">${a[0]}</button>`).join('')}</div>
      <div class="readout" id="hph" style="font-size:40px">pH 7.40</div><input type="range" id="hrg" min="0" max="14" step="0.05" value="7.4" aria-label="pH">
      <div class="meter" aria-hidden="true"><i id="hp" style="background:var(--s)"></i><i id="hd" style="background:var(--d)"></i></div>
      <div class="legend" style="margin-top:6px"><span id="hpl"></span><span id="hdl"></span></div></div>`;
    let ai = 0;
    const upd = () => { const ph = +$('#hrg').value, pk = A[ai][1]; const fp = 1 / (1 + 10 ** (ph - pk)); $('#hph').textContent = 'pH ' + ph.toFixed(2); $('#hp').style.width = (fp * 100) + '%'; $('#hd').style.width = ((1 - fp) * 100) + '%'; $('#hpl').textContent = 'Protonated ' + (fp * 100).toFixed(1) + '%'; $('#hdl').textContent = 'Deprotonated ' + ((1 - fp) * 100).toFixed(1) + '% · pKa ' + pk; };
    $('#hrg').addEventListener('input', upd);
    $('#hsa').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('#hsa button').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); ai = +b.dataset.i; upd(); });
    upd();
  },
  mm(host) {
    host.innerHTML = `<div class="widget"><h3>Try it: Michaelis–Menten with an inhibitor</h3>
      <div class="seg" id="mmt" style="margin:10px 0">${[['none', 'No inhibitor'], ['comp', 'Competitive'], ['unc', 'Uncompetitive'], ['non', 'Noncompetitive']].map(([k, l], i) => `<button data-k="${k}" class="${i ? '' : 'sel'}">${l}</button>`).join('')}</div>
      <label class="small">[I]/Kᵢ = <b id="mmiv">2</b></label><input type="range" id="mmi" min="0" max="5" step="0.1" value="2" aria-label="Inhibitor concentration over Ki">
      <div class="fig" id="mmf"><svg id="mms"></svg></div><p class="small" id="mmr" style="margin:6px 0 0"></p></div>`;
    let typ = 'none'; const s = $('#mms');
    const draw = () => {
      const W = s.clientWidth, H = s.clientHeight; if (!W) return; const a = +$('#mmi').value; $('#mmiv').textContent = a.toFixed(1);
      const Km = 1, V = 1; let Ka = Km, Va = V;
      if (typ === 'comp') Ka = Km * (1 + a); if (typ === 'unc') { Ka = Km / (1 + a); Va = V / (1 + a); } if (typ === 'non') Va = V / (1 + a);
      const X = x => 34 + x / 10 * (W - 44), Y = y => H - 24 - y * (H - 40);
      const path = (k, v) => Array.from({length: 101}, (_, i) => { const x = i / 10; return (i ? 'L' : 'M') + X(x).toFixed(1) + ' ' + Y(v * x / (k + x)).toFixed(1); }).join('');
      s.innerHTML = `<line x1="34" y1="${Y(0)}" x2="${W - 6}" y2="${Y(0)}" stroke="currentColor" opacity=".4"/><line x1="34" y1="${Y(0)}" x2="34" y2="10" stroke="currentColor" opacity=".4"/>
        <line x1="34" x2="${W - 6}" y1="${Y(1)}" y2="${Y(1)}" stroke="currentColor" stroke-dasharray="3 4" opacity=".35"/><text x="38" y="${Y(1) - 4}" font-size="12" fill="currentColor" opacity=".7">Vmax</text>
        <path d="${path(Km, V)}" fill="none" stroke="currentColor" stroke-width="2" opacity=".35"/>
        <path d="${path(Ka, Va)}" fill="none" stroke="var(--f)" stroke-width="3"/>
        <text x="${W - 8}" y="${H - 6}" font-size="12" text-anchor="end" fill="currentColor" opacity=".7">[S] / Km →</text><text x="4" y="16" font-size="12" fill="currentColor" opacity=".7">v</text>`;
      $('#mmr').textContent = typ === 'none' ? 'Grey and green coincide: Km = 1, Vmax = 1.' : `Apparent Km = ${Ka.toFixed(2)} · apparent Vmax = ${Va.toFixed(2)} (grey: no inhibitor)`;
    };
    $('#mmi').addEventListener('input', draw);
    $('#mmt').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('#mmt button').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); typ = b.dataset.k; draw(); });
    const mmro = new ResizeObserver(draw); mmro.observe(s);
  }
};

// ================= explore =================
let exProp = 'ie', exSel = 'C';
const HEAT = {ie: ['First ionization energy', 'kJ/mol'], en: ['Electronegativity (Pauling)', ''], rc: ['Covalent radius (Pyykkö)', 'pm'], ea: ['Electron affinity', 'kJ/mol'], none: ['Blocks', '']};
function heatColor(v, lo, hi) { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); const h = 220 - t * 210; return `hsl(${h.toFixed(0)} 80% ${(78 - t * 18).toFixed(0)}%)`; }
function renderExplore() {
  let heat = null, lo = 0, hi = 1;
  if (exProp !== 'none') { const vals = EL.filter(e => e.z <= 86 && e[exProp] !== null).map(e => e[exProp]); lo = Math.min(...vals); hi = Math.max(...vals); heat = e => e.z <= 86 && e[exProp] !== null ? heatColor(e[exProp], lo, hi) : null; }
  const e = BY[exSel];
  app.innerHTML = `<div class="stack"><div><h1>Explore</h1><p class="mute" style="margin:6px 0 0">Colour the table by a property and tap any element.</p></div>
   <div class="seg" id="hp">${Object.entries(HEAT).map(([k, v]) => `<button data-k="${k}" class="${k === exProp ? 'sel' : ''}">${v[0]}</button>`).join('')}</div>
   ${ptHTML({heat, sel: exSel})}
   ${heat ? `<div><div class="grad" style="background:linear-gradient(90deg,${[0, .25, .5, .75, 1].map(t => heatColor(lo + t * (hi - lo), lo, hi)).join(',')})"></div><div class="legend"><span>${fmt(lo, exProp === 'en' ? 2 : 0)} ${HEAT[exProp][1]}</span><span>${fmt(hi, exProp === 'en' ? 2 : 0)} ${HEAT[exProp][1]}</span></div><p class="small mute" style="margin:4px 0 0">Cells left in block colours have no reliable value (or Z > 86).</p></div>` : ''}
   <div class="panel"><div class="row" style="align-items:baseline;justify-content:space-between"><h2 style="font-size:32px">${e.s} <span style="font-size:20px;font-weight:600">${e.n}</span></h2><span class="mute">Z = ${e.z}</span></div>
   <dl class="info" style="margin-top:10px"><dt>Atomic mass</dt><dd>${e.m}</dd><dt>Configuration</dt><dd>${confHTML(e.c)}</dd><dt>Block, period, group</dt><dd>${e.b}, ${e.p}, ${e.g || '–'}</dd>
   <dt>IE₁ / IE₂</dt><dd>${e.ie ? fmt(e.ie) : '–'} / ${e.ie2 ? fmt(e.ie2) : '–'} kJ/mol</dd><dt>Electron affinity</dt><dd>${e.ea ? fmt(e.ea) + ' kJ/mol' : 'not bound (≤ 0)'}</dd>
   <dt>Pauling χ</dt><dd>${e.en ?? '–'}</dd><dt>Covalent radius</dt><dd>${e.rc ? e.rc + ' pm' : '–'}</dd></dl>
   <p class="small mute" style="margin:10px 0 0">Sources: NIST ASD ionization energies, Pyykkö 2009 radii, Pauling values (CRC), electron affinities as compiled in mendeleev.</p></div></div>`;
  $('#hp').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { exProp = b.dataset.k; renderExplore(); } });
  app.querySelector('.pt').addEventListener('click', ev => { const b = ev.target.closest('.cell[data-s]'); if (b) { exSel = b.dataset.s; const y = window.scrollY; renderExplore(); window.scrollTo(0, y); } });
}

// ================= progress =================
function renderProgress() {
  const unitTiles = (track, keys) => keys.map(([k, name]) => { const s = S.stats[track + ':' + k]; const p = s ? s.c / s.n : null;
    const col = p === null ? 'var(--card2)' : p >= 0.8 ? 'var(--ok)' : p >= 0.5 ? 'var(--p)' : 'var(--bad)';
    return `<div class="unit" style="border-left-color:${col}"><span>${esc(name)}</span><b>${s ? Math.round(p * 100) + '% of ' + s.n : 'Not played yet'}</b></div>`; }).join('');
  const lessons = [1, 2, 3].map(lv => { const ls = LESSONS.filter(l => lvOf(l, 'bio-' + l.id) === lv); return `<p class="small" style="margin:10px 0 4px;font-weight:600">${LVN[lv]}</p>` + ls.map((l, i) => `<button class="opt" data-l="${l.id}" style="display:flex;justify-content:space-between;gap:10px"><span>${i + 1}. ${l.title}</span><span>${S.lessons[l.id] ? '✓' : ''}</span></button>`).join(''); }).join('');
  app.innerHTML = `<div class="stack"><div><h1>Progress</h1><p class="mute" style="margin:6px 0 0">${S.sessions} sessions played. Tiles turn green from 80% correct.</p></div>
   <h2>${TR.gen.name}</h2><div class="units">${unitTiles('gen', Object.entries(GEN_UNITS))}</div>
   <h2>${TR.org.name}</h2><div class="units">${unitTiles('org', Object.entries(ORG_UNITS))}</div>
   <h2>Random topics</h2><div class="units">${unitTiles('topic', TOPICS.map(t => [t.id, t.name + ' (' + LVN[lvOf(t, 'topic-' + t.id)] + ')']))}</div>
   <h2>Biochemistry course</h2><p class="small mute" style="margin:0">Open any lesson to read it again or jump ahead.</p><div class="opts" id="ls">${lessons}</div>
   <div class="panel stack"><h2>Review deck</h2><p style="margin:0">${S.reviews.length} card${S.reviews.length === 1 ? '' : 's'}, ${dueReviews().length} due now. A miss comes back the next day; each correct review pushes it 2.5 times further out until it retires after a month.</p></div>
   <div class="panel stack"><h2>Flags</h2>${S.flags.length ? `<p style="margin:0">${S.flags.length} flagged question${S.flags.length > 1 ? 's' : ''}. Copy the list and paste it to Claude to get them fixed.</p><textarea rows="5" readonly id="fl">${esc(S.flags.map(f => '[' + f.id + '] ' + f.q + (f.note ? ' | note: ' + f.note : '')).join('\n'))}</textarea><div class="row"><button class="btn ghost" id="cp">Copy flags</button><button class="btn ghost" id="cf">Clear flags</button></div>` : '<p style="margin:0" class="mute">Nothing flagged. Use "Flag it" under any answer if something looks wrong.</p>'}</div>
   <div class="panel stack"><h2>Settings</h2><p class="small mute" style="margin:0">Session length</p><div class="seg" id="len">${Object.entries(LEN).map(([k, v]) => `<button data-k="${k}" class="${S.len === k ? 'sel' : ''}">${v.label}</button>`).join('')}</div>
   <p class="small mute" style="margin:0">${remote ? 'Progress syncs across your devices.' : 'Progress is saved in this browser.'}</p><div class="row"><button class="btn ghost" id="rs">Reset all progress</button></div><div id="rsc"></div></div></div>`;
  $('#ls').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (!b) return; sess = {items: bioBlock(b.dataset.l), i: 0, res: [], fb: [], pair: ['bio'], rhythm: false}; enterSession(); });
  $('#len').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.len = b.dataset.k; save(); renderProgress(); });
  if ($('#cp')) $('#cp').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#fl').value); toast('Copied'); } catch (e) { $('#fl').select(); toast('Select and copy the text'); } });
  if ($('#cf')) $('#cf').addEventListener('click', () => { S.flags = []; save(); renderProgress(); });
  $('#rs').addEventListener('click', () => { $('#rsc').innerHTML = `<p style="margin:8px 0">Erase sessions, stats, review cards and lesson progress?</p><div class="row"><button class="btn" id="rsy" style="background:var(--bad);border-color:var(--bad)">Erase everything</button><button class="btn ghost" id="rsn">Keep it</button></div>`;
    $('#rsy').addEventListener('click', () => { S = blank(); save(); renderProgress(); toast('Progress reset'); }); $('#rsn').addEventListener('click', () => $('#rsc').innerHTML = ''); });
}

window.__valence = {genBlock, orgBlock, topicBlock, bioBlock, GEN_GAMES, ORG_POOL, R, get sess() { return sess; }, set sess(v) { sess = v; }, setView(v) { view = v; render(); }};
render();
}
