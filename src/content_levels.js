// ---------- Difficulty levels: 1 light, 2 medium, 3 hard ----------
// Items without an entry here and without an lv field count as medium.
const LVMAP = {};
[
  // general chemistry, hard
  'g-tap-pd','g-tap-ce','g-tap-au','g-tap-hf','g-tap-ga','g-tap-xe','g-tap-pb','g-tap-mg','g-q-box','g-q-degen','g-t-gold',
  'g-m-b2h6','g-m-sio2','g-c-18e','g-c-jt','g-c-cof','g-ab-dil','g-ab-hsab','g-k-pre','g-r-frost','g-r-li','g-s-cscl',
  // organic, hard
  'rx-claisen','rx-cope','rx-mitsunobu','rx-cc','rx-bh','rx-birch','rx-curt','rx-pin','rx-ss','rx-hof','rx-appel','rx-fisch',
  'p-lda','p-luche','p-cup','p-snar','pka-k1','pka-k2','m-beck','m-rob','e-wittig','e-swern','e-hofel','rg-pg','rg-int',
  'o-baldwin','o-kie','o-ham','o-ch','o-wh4','o-menth',
  // random topics, hard
  'topic-nmr','topic-photo','topic-comp',
  // biochemistry, hard
  'bio-b8','bio-b9','bio-b10','bio-b11','bio-b12','bio-b13'
].forEach(id => LVMAP[id] = 3);
['pka-k4','m-sn1','e-sn1'].forEach(id => LVMAP[id] = 1);
const MORE = {}; // longer 'More context' paragraphs, keyed by question id
