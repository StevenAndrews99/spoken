// Level design. getLevel(n) returns everything the game needs to run level n (1, 2, 3 ... forever).
// A level is a list of waves; each wave is a mix of zombie types and, sometimes, a boss.

const THEMES = [
  { name: 'Sunny Strait', skyTop: '#2fa4f2', sky: '#bdeeff', sea: '#17a9c9', foam: '#6fe3ea', road: '#8f93a8', light: '#ffffff', hill: '#63c75a' },
  { name: 'Sunset Span', skyTop: '#7a4bb8', sky: '#ffb36b', sea: '#c2528a', foam: '#ff9d86', road: '#9a7f98', light: '#ffe6cf', hill: '#8a4f9e' },
  { name: 'Moonlight Mile', skyTop: '#141a4a', sky: '#4a5fc0', sea: '#1c2f7c', foam: '#4d7fe0', road: '#666c9c', light: '#c3ccff', hill: '#2e3f8c' },
  { name: 'Frostbite Pass', skyTop: '#6fb6e8', sky: '#eefaff', sea: '#5fb4dc', foam: '#f4fdff', road: '#b4c3da', light: '#f4faff', hill: '#ffffff' },
];

const NAMES = ['First bite', 'Rush hour', 'Heavy traffic', 'Toll booth', 'Brain drain',
  'Red sky', 'Dinner time', 'Bumper to bumper', 'Last ferry', 'The big stink',
  'Night shift', 'Moon munchers', 'Wrong side', 'No exit', 'Graveyard run',
  'Cold feet', 'Black ice', 'Snack attack', 'Frozen dinner', 'End of the road'];

const ZOMBIES = {
  shambler: { hp: 1, speed: 2.3, bite: 1, size: 1.12, r: 0.5, coins: 0.5 },
  sprinter: { hp: 0.8, speed: 4.6, bite: 1, size: 1.02, r: 0.45, coins: 0.5 },
  chonk: { hp: 9, speed: 1.9, bite: 4, size: 1.9, r: 0.95, coins: 4 },
};

function getLevel(n) {
  const waveCount = Math.min(3 + Math.floor(n / 2), 7);
  const waves = [];
  for (let w = 0; w < waveCount; w++) {
    const size = Math.min(Math.round((18 + 14 * n) * (1 + 0.4 * w)), 340);
    const wave = { shambler: size, sprinter: 0, chonk: 0, boss: 0 };
    if (n >= 2 && w % 2 === 1) {              // every second wave has a fast pack in front
      wave.sprinter = Math.round(size * 0.3);
      wave.shambler -= wave.sprinter;
    }
    if (n >= 3 && w >= 1) wave.chonk = Math.min(1 + Math.floor((n + w) / 3), 10);
    if (n >= 2 && w === waveCount - 1) wave.boss = n % 5 === 0 ? 2 : 1;   // boss finale, twins every 5th
    waves.push(wave);
  }
  const tough = 1 + (n - 1) * 0.28 + Math.pow(n - 1, 2) * 0.012;
  return {
    n,
    name: NAMES[n - 1] || 'Overtime ' + (n - NAMES.length),
    theme: THEMES[Math.floor((n - 1) / 5) % THEMES.length],
    waves,
    zombieHp: tough,
    waveGrowth: 0.12 + 0.04 * Math.min(n, 10),   // each wave is tougher than the last, as the squad grows
    bossHp: Math.round(1000 * Math.pow(n, 1.5)),
    waveGap: 21,                              // seconds before the next wave comes regardless
    left: { hp: 1 + 2 * (n - 1), value: 1, spacing: Math.max(2.4, 3.4 - 0.08 * n), speed: 5, stock: Infinity },
    right: { hp: Math.round(200 + 170 * Math.pow(n, 1.1)), value: Math.min(8 + n, 99), spacing: 12, speed: 5, stock: 6 },
    reward: 40 + 15 * n,
  };
}
