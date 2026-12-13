/* Add recent/popular Minecraft YouTubers to the roster.
   Run: node altalk/scripts/add-mcyt.js
   Artwork: Minotar (Minecraft skin render). */
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const AV = path.join(ROOT, 'assets', 'img', 'avatars');
const OUT = path.join(ROOT, 'assets', 'js', 'mcyt.js');

const PEOPLE = [
  ['aphmau', 'Aphmau', 'Minecraft · Aphmau', 'Aphmau'],
  ['unspeakable', 'Unspeakable', 'Minecraft · YouTube', 'Unspeakable'],
  ['ssundee', 'SSundee', 'Minecraft · YouTube', 'SSundee'],
  ['lazarbeam', 'LazarBeam', 'Minecraft · YouTube', 'LazarBeam'],
  ['preston', 'PrestonPlayz', 'Minecraft · YouTube', 'PrestonPlayz'],
  ['brianna', 'BriannaPlayz', 'Minecraft · YouTube', 'BriannaPlayz'],
  ['dantdm', 'DanTDM', 'Minecraft · YouTube', 'DanTDM'],
  ['sparklez', 'CaptainSparklez', 'Minecraft · YouTube', 'CaptainSparklez'],
  ['skeppy', 'Skeppy', 'MunchyMC', 'Skeppy'],
  ['badboyhalo', 'BadBoyHalo', 'MunchyMC', 'BadBoyHalo'],
  ['nihachu', 'Nihachu', 'Dream SMP / QSMP', 'Nihachu'],
  ['karljacobs', 'Karl Jacobs', 'Dream SMP', 'KarlJacobs'],
  ['fundy', 'Fundy', 'Dream SMP', 'Fundy'],
  ['scar', 'GoodTimesWithScar', 'Hermitcraft / Life Series', 'GoodTimeWithScar'],
  ['etho', 'Etho', 'Hermitcraft / Life Series', 'Etho'],
  ['bdubs', 'BdoubleO100', 'Hermitcraft / Life Series', 'BdoubleO100'],
  ['rendog', 'Rendog', 'Hermitcraft / Life Series', 'Rendog'],
  ['impulse', 'ImpulseSV', 'Hermitcraft / Life Series', 'impulseSV'],
  ['tango', 'TangoTek', 'Hermitcraft / Life Series', 'TangoTek'],
  ['pearl', 'PearlescentMoon', 'Hermitcraft / Life Series', 'PearlescentMoon'],
  ['gemini', 'GeminiTay', 'Hermitcraft / Life Series', 'GeminiTay'],
  ['smallish', 'Smallishbeans', 'Hermitcraft / Life Series', 'Smallishbeans'],
  ['ldshadow', 'LDShadowLady', 'Empires / Life Series', 'LDShadowLady'],
  ['solidarity', 'SolidarityGaming', 'Empires / Life Series', 'SolidarityGaming'],
  ['smajor', 'Smajor1995', 'Empires / Life Series', 'Smajor1995'],
  ['grox', 'Grox', 'Minecraft · Verity', 'Grox'],
  ['froggydude', 'Froggydude', 'Minecraft · Verity', 'Froggydude'],
  ['lookout3d', 'Lookout3D', 'Minecraft · YouTube', 'Lookout3d'],
  ['mob', 'Mob', 'Minecraft · Verity', 'Mob'],
  ['twixxel', 'Twixxel', 'Minecraft · Verity', 'Twixxel']
];

const MC = { color: '#5A9E4B', soft: '#EDF7E8', short: 'MCYT' };

function svg(name) {
  const initial = name.slice(0, 1).toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${MC.color}"/><stop offset="1" stop-color="${MC.soft}"/></linearGradient></defs>
  <rect width="256" height="256" fill="url(#g)"/>
  <circle cx="128" cy="112" r="76" fill="rgba(255,255,255,.15)"/>
  <text x="128" y="154" text-anchor="middle" font-family="Arial, sans-serif" font-size="108" font-weight="700" fill="#fff" opacity=".94">${initial}</text>
  <text x="128" y="216" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" letter-spacing="3" fill="rgba(255,255,255,.78)">${MC.short}</text>
</svg>`;
}

async function fetchBuf(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0 Altalk MCYT builder' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (i === 2) throw e;
      await new Promise((r) => setTimeout(r, 400 + i * 700));
    }
  }
}

(async () => {
  await fs.mkdir(AV, { recursive: true });
  const seen = new Map();
  const entries = [];

  for (const [id, name, tag, skin] of PEOPLE) {
    let file = `mc_${id}.png`;
    let img = `assets/img/avatars/${file}`;
    try {
      const buf = await fetchBuf(`https://minotar.net/helm/${encodeURIComponent(skin)}/128.png`);
      const hash = crypto.createHash('sha256').update(buf).digest('hex');
      if (seen.has(hash)) throw new Error('same render as ' + seen.get(hash));
      seen.set(hash, id);
      await fs.writeFile(path.join(AV, file), buf);
      console.log('OK', id, skin, buf.length);
    } catch (e) {
      file = `mc_${id}.svg`;
      img = `assets/img/avatars/${file}`;
      await fs.writeFile(path.join(AV, file), svg(name));
      console.log('FALLBACK', id, skin, e.message);
    }
    entries.push({ id: `mc:${id}`, game: 'mc', name, tag, img });
  }

  const lines = entries.map((e) =>
    `  { id: '${e.id}', game: 'mc', name: '${e.name.replace(/'/g, "\\'")}', tag: '${e.tag.replace(/'/g, "\\'")}', img: '${e.img}' }`
  ).join(',\n');

  const out = `/* ============================================================
   Altalk · recent MCYT additions
   ${entries.length} creators: YouTube / MunchyMC / Dream SMP / QSMP /
   Hermitcraft / Life Series / Empires.
   Artwork: Minotar skin renders (mc-heads fallback absent).
   ============================================================ */
CHARACTERS.push(
${lines}
);
`;
  await fs.writeFile(OUT, out, 'utf8');
  console.log('WROTE', OUT, entries.length);
})().catch((e) => {
  console.error('FATAL', e.stack || e);
  process.exit(1);
});
