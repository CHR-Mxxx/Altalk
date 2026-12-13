/* Download raw Minecraft skin textures for every MCYT entry, then compose
   flat 128px head renders (base face + hat overlay) with render_mc_heads.py.
   This fixes the flat/back-of-head renders from Minotar. */
const fs = require('fs/promises');
const path = require('path');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');
const TMP = path.join(os.tmpdir(), 'altalk-mc-heads');
const RAW = path.join(TMP, 'raw');
const MAP = path.join(TMP, 'map.json');

const starter = {
  dream: 'Dream', george: 'GeorgeNotFound', sapnap: 'Sapnap', techno: 'Technoblade',
  tommy: 'TommyInnit', wilbur: 'WilburSoot', philza: 'Philza', ranboo: 'Ranboo',
  tubbo: 'Tubbo', quackity: 'Quackity', mumbo: 'Mumbo', grian: 'Grian'
};

async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0 Altalk skin render' } });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) {
      if (i === 2) throw e;
      await new Promise((res) => setTimeout(res, 500 + i * 800));
    }
  }
}

async function getBuf(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(25000), headers: { 'user-agent': 'Mozilla/5.0 Altalk skin render' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (i === 2) throw e;
      await new Promise((res) => setTimeout(res, 500 + i * 900));
    }
  }
}

(async () => {
  await fs.mkdir(RAW, { recursive: true });
  const map = { ...starter };

  // Pull every skin username from add-mcyt.js, including newer additions.
  const src = await fs.readFile(path.join(__dirname, 'add-mcyt.js'), 'utf8');
  const re = /\['([^']+)',\s*'[^']*',\s*'[^']*',\s*'([^']+)'\]/g;
  for (const m of src.matchAll(re)) map[m[1]] = m[2];

  const out = [];
  for (const [id, name] of Object.entries(map)) {
    const buf = await getBuf(`https://minotar.net/skin/${encodeURIComponent(name)}`);
    if (buf.length < 200 || buf[0] !== 0x89) {
      console.log('BAD_SKIN', id, name);
      continue;
    }
    await fs.writeFile(path.join(RAW, `${id}.png`), buf);
    out.push({ id, name, uuid: '' });
    console.log('OK', id, name, buf.length);
    await new Promise((res) => setTimeout(res, 80));
  }
  await fs.writeFile(MAP, JSON.stringify(out, null, 2));
  console.log('MAP', MAP, 'count', out.length);
})().catch((e) => {
  console.error('FATAL', e.stack || e);
  process.exit(1);
});
