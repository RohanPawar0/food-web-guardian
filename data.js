// Game content: species, feeding links, levels and science notes.
// Kept separate from game.js so the science can be checked and edited without touching the logic.

// ---------- Species ----------
// base = normal population on the field; size = drawing width in px; speed = wandering speed
const SPECIES = {
  grass:       { name: 'Grass',            plural: 'grass',        sci: 'Family Poaceae',     role: 'Producer',                 level: 0,  base: 9, size: 54, speed: 0 },
  grasshopper: { name: 'Grasshopper',      plural: 'grasshoppers', sci: 'Suborder Caelifera', role: 'Primary consumer',         level: 1,  base: 6, size: 42, speed: 0.16 },
  rabbit:      { name: 'Rabbit',           plural: 'rabbits',      sci: 'Family Leporidae',   role: 'Primary consumer',         level: 1,  base: 4, size: 62, speed: 0.07 },
  frog:        { name: 'Frog',             plural: 'frogs',        sci: 'Order Anura',        role: 'Secondary consumer',       level: 2,  base: 4, size: 48, speed: 0.09 },
  snake:       { name: 'Snake',            plural: 'snakes',       sci: 'Suborder Serpentes', role: 'Secondary consumer',       level: 2,  base: 3, size: 72, speed: 0.035 },
  eagle:       { name: 'Eagle',            plural: 'eagles',       sci: 'Genus Aquila',       role: 'Tertiary consumer (apex)', level: 3,  base: 2, size: 88, speed: 0 },
  fungi:       { name: 'Fungi & Bacteria', plural: 'decomposers',  sci: 'Saprotrophs',        role: 'Decomposers',              level: -1, base: 3, size: 56, speed: 0 },
  // Not a living species: dead remains and leaf litter waiting to be decomposed
  detritus:    { name: 'Dead matter',      plural: 'dead matter',  sci: 'Detritus',           role: 'Detritus',                 level: -2, base: 0, size: 50, speed: 0 },
};
const LIVING = ['grass', 'grasshopper', 'rabbit', 'frog', 'snake', 'eagle', 'fungi'];

// Where each species lives on the field (fractions of width / height)
const ZONES = {
  grass:       { x: [0.04, 0.74], y: [0.80, 0.95] },
  grasshopper: { x: [0.04, 0.74], y: [0.70, 0.92] },
  rabbit:      { x: [0.32, 0.78], y: [0.56, 0.86] },
  frog:        { x: [0.05, 0.30], y: [0.60, 0.80] },
  snake:       { x: [0.34, 0.76], y: [0.62, 0.90] },
  eagle:       { x: [0.10, 0.90], y: [0.08, 0.28] },
  fungi:       { x: [0.83, 0.95], y: [0.84, 0.90] },
  detritus:    { x: [0.06, 0.76], y: [0.62, 0.93] },
};

// ---------- Feeding links (adjacency array): [food, consumer]. Energy flows food → consumer. ----------
const VALID_EDGES = [
  ['grass', 'grasshopper'],
  ['grass', 'rabbit'],
  ['grasshopper', 'frog'],
  ['frog', 'snake'],
  ['rabbit', 'snake'],
  ['rabbit', 'eagle'],
  ['snake', 'eagle'],
];

// What the consumer says when it accepts the food
const YES_LINES = {
  'grass>grasshopper': 'Yes! I chew on grass leaves.',
  'grass>rabbit':      'Yes, I graze on grass all day.',
  'grasshopper>frog':  'Yes! Grasshoppers are my prey.',
  'frog>snake':        'Yes, I hunt frogs.',
  'rabbit>snake':      'Yes, a rabbit is a good meal for me.',
  'rabbit>eagle':      'Yes! I hunt rabbits from the sky.',
  'snake>eagle':       'Yes, I prey on snakes.',
};

const POINTS = { valid: 10, reversed: -3, prediction: 30 };
const MAX_SCORE = VALID_EDGES.length * POINTS.valid + POINTS.prediction; // 100
const REVERSED_HINT = 'Arrows show the direction of energy flow: from food to consumer!';

// Food web map layout (% of the map box)
const MAP_POS = {
  grass: [50, 86], grasshopper: [22, 62], rabbit: [78, 62],
  frog: [20, 36], snake: [52, 36], eagle: [68, 11], fungi: [87, 86],
};

// Stage 2 prediction (exactly one correct option)
const OPTIONS = [
  { text: 'Frog and Rabbit populations increase → Grass decreases', correct: true },
  { text: 'Frog and Rabbit populations decrease → Grass increases', correct: false },
  { text: 'Only the Eagle is affected; the rest of the web stays the same', correct: false },
  { text: 'Grasshopper and Rabbit populations crash → Grass increases', correct: false },
];

// Decomposition steps (NCERT Class 12, Ecosystem)
const DECOMP_STEPS = ['Fragmentation', 'Leaching', 'Catabolism', 'Humification', 'Mineralisation'];
const DETRITUS_TO_CLEAR = 4;

// ---------- Levels ----------
// Levels 1–3 build the 7 feeding links (Stage 1), Level 4 is the nutrient cycle, Level 5 is the disturbance (Stage 2).
const LEVELS = [
  {
    title: 'The Producers', species: ['grass', 'grasshopper', 'rabbit'], links: ['grass>grasshopper', 'grass>rabbit'], note: 'producers',
    intro: 'Life in the grassland starts with <b>grass</b>, a producer that turns sunlight into food. Two herbivores have arrived.',
    objective: 'Find which animals eat the Grass',
  },
  {
    title: 'The Predators', species: ['frog', 'snake'], links: ['grasshopper>frog', 'frog>snake', 'rabbit>snake'], note: 'ten-percent',
    intro: 'Carnivores have entered the field. A <b>frog</b> and a <b>snake</b> feed on the animals below them, but only a small share of energy reaches them.',
    objective: 'Find who hunts whom',
  },
  {
    title: 'The Apex Predator', species: ['eagle'], links: ['rabbit>eagle', 'snake>eagle'], note: 'apex',
    intro: 'An <b>eagle</b> circles above. Nothing in this grassland hunts it, so it is the apex predator.',
    objective: 'Find what the Eagle hunts',
  },
  {
    title: 'The Recyclers', species: ['fungi'], links: [], note: 'detritus',
    intro: 'Every organism eventually dies. Its remains become <b>detritus</b>. Without <b>decomposers</b>, nutrients would stay locked in dead matter forever.',
    objective: `Carry dead matter to the Fungi & Bacteria on the log`,
  },
  {
    title: 'Disturbance Event', species: [], links: [], note: null,
    intro: 'You now control the ecosystem. Remove <b>a few</b>, <b>many</b> or <b>all</b> of any species and watch the populations respond. Then remove <b>all the Snakes</b> and predict the cascade.',
    objective: 'Remove all the Snakes and predict the cascade',
  },
];

// ---------- Science notes (unlock during play, collected in the Science Journal) ----------
const NOTES = {
  producers: {
    title: 'Producers capture the Sun\'s energy',
    short: 'Grass makes its own food by photosynthesis. Every other organism here depends on it.',
    html: 'Grass is a <b>producer</b> (first trophic level). It captures sunlight by photosynthesis and stores the energy as chemical energy in food. Plants capture only about <b>2–10% of the photosynthetically active radiation (PAR)</b> reaching them, yet this small share powers the entire ecosystem.',
  },
  herbivores: {
    title: 'Primary consumers',
    short: 'Herbivores eat producers directly, so they form the second trophic level.',
    html: '<b>Herbivores</b> such as grasshoppers and rabbits feed directly on producers. They are <b>primary consumers</b>, the second trophic level.',
  },
  'energy-flow': {
    title: 'Energy flows one way',
    short: 'Energy moves from food to consumer, never back. That is why every arrow points to the eater.',
    html: 'Energy flow is <b>unidirectional</b>: Sun → producers → herbivores → carnivores. It is never passed back to a lower level, which is why every arrow in a food web points <b>from the food to the consumer</b>.',
  },
  'ten-percent': {
    title: 'Lindeman\'s 10% law',
    short: 'Only about 10% of energy passes to the next level; the rest is lost as heat.',
    html: 'Only about <b>10%</b> of the energy at one trophic level reaches the next; the rest is used in respiration and lost as heat (Lindeman, 1942).<p class="formula">E<sub>n</sub> = E<sub>1</sub> × (0.1)<sup>n − 1</sup></p><div class="pyramid"><div class="p4">Tertiary · 10 kJ</div><div class="p3">Secondary · 100 kJ</div><div class="p2">Primary · 1,000 kJ</div><div class="p1">Producers · 10,000 kJ</div></div>',
  },
  'food-web': {
    title: 'Food chains join into a food web',
    short: 'The snake eats at two levels: a rabbit (2nd) and a frog (3rd).',
    html: 'Food chains in nature are interconnected into a <b>food web</b>. A species can occupy more than one trophic level: the snake is a <b>secondary consumer</b> when it eats a rabbit, but a <b>tertiary consumer</b> when it eats a frog that ate a grasshopper.',
  },
  apex: {
    title: 'The apex predator',
    short: 'So little energy reaches the top that food chains rarely exceed 4–5 levels.',
    html: 'The eagle is the <b>apex predator</b>: nothing in this web eats it. Because only ~10% of energy passes up each level, very little reaches the top, so food chains rarely have more than <b>4–5 trophic levels</b>. The pyramid of energy is <b>always upright</b>.',
  },
  detritus: {
    title: 'Detritus: where the dead go',
    short: 'Dead bodies, fallen leaves and wastes form detritus, the raw material for decomposition.',
    html: 'When organisms die, their bodies, together with fallen leaves, bark and faecal matter, form <b>detritus</b>. Detritus is the raw material for decomposition. Without decomposers it would simply pile up, and the nutrients inside it would never return to the soil.',
  },
  decomposition: {
    title: 'The five steps of decomposition',
    short: 'Fragmentation → Leaching → Catabolism → Humification → Mineralisation.',
    html: '<ol class="mini"><li><b>Fragmentation:</b> detritivores such as earthworms break detritus into small pieces.</li><li><b>Leaching:</b> water-soluble nutrients seep into the soil.</li><li><b>Catabolism:</b> bacterial and fungal enzymes break it into simple inorganic substances.</li><li><b>Humification:</b> a dark, nutrient-rich <b>humus</b> forms; it resists decay and breaks down very slowly.</li><li><b>Mineralisation:</b> humus is degraded further, releasing <b>inorganic nutrients</b> into the soil.</li></ol>',
  },
  'nutrient-cycling': {
    title: 'Energy flows, nutrients cycle',
    short: 'Minerals released by decomposers are taken up again by grass roots, again and again.',
    html: 'Energy enters as sunlight and leaves as heat, but <b>nutrients cycle</b>. Minerals released by decomposers (such as nitrogen and phosphorus) are absorbed again by grass roots, so the same nutrients are used over and over. Decomposition is <b>faster in warm, moist, oxygen-rich soil</b> and slower in cold or waterlogged soil.',
  },
  cascade: {
    title: 'Trophic cascade: predator release',
    short: 'Remove a predator and its prey increase, which then eat more of their own food.',
    html: 'Removing a predator <b>releases</b> its prey: their numbers rise, they eat more of their own food, and the effect ripples down the web. This is a <b>trophic cascade</b> (top-down control). The more individuals removed, the stronger the ripple.',
  },
  'bottom-up': {
    title: 'Bottom-up collapse',
    short: 'Damage at the base (producers or decomposers) slowly weakens every level above it.',
    html: 'Every level depends on producers, and producers depend on nutrients recycled by decomposers. Damage at the base spreads <b>upward</b> over time (bottom-up control): first the producers decline, then herbivores, then carnivores, and finally the apex predator.',
  },
};
const NOTE_ORDER = ['producers', 'herbivores', 'energy-flow', 'ten-percent', 'food-web', 'apex', 'detritus', 'decomposition', 'nutrient-cycling', 'cascade', 'bottom-up'];
