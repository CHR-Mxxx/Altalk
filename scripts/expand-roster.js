/* Altalk roster expander: fetch artwork + write assets/js/roster.js */
const fs = require('fs/promises');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const AV = path.join(ROOT, 'assets', 'img', 'avatars');
const DRY = process.env.DRY === '1';

const META = {
  gi:      { name: '原神', short: 'GI', color: '#C9A063', header: '#A98548', soft: '#F8F2E7', source: 'Enka Network' },
  hsr:     { name: '崩坏：星穹铁道', short: 'HSR', color: '#8B7BF0', header: '#6C5AD6', soft: '#F1EFFE', source: 'StarRailRes' },
  fgo:     { name: 'Fate/Grand Order', short: 'FGO', color: '#4A5790', header: '#2E3A6E', soft: '#EEF0F7', source: 'Atlas Academy' },
  vocaloid:{ name: 'Vocaloid', short: 'VOCALOID', color: '#39C5BB', header: '#1E9E96', soft: '#E8FAF8', source: 'AniList / Kitsu' },
  mc:      { name: 'Minecraft YouTuber', short: 'MC', color: '#5A9E4B', header: '#3F7D34', soft: '#EDF7E8', source: 'mc-heads.net' },
  pjsk:    { name: 'Project SEKAI', short: 'PJSK', color: '#33CCBB', header: '#1FA99B', soft: '#E6FAF8', source: 'SEGA 官方素材' },
  anime:   { name: '热门番剧', short: 'ANIME', color: '#E45757', header: '#B93A3A', soft: '#FDEDED', source: 'AniList' }
};

const entries = [];
const jobs = [];

function extFor(url, fallback = '.jpg') {
  try {
    const e = path.extname(new URL(url).pathname).toLowerCase();
    if (e === '.jpeg') return '.jpg';
    if (['.png', '.jpg', '.webp', '.gif'].includes(e)) return e;
  } catch {}
  return fallback;
}

function add(game, id, name, tag, url, fileExt) {
  if (!url) return addPlaceholder(game, id, name, tag);
  const ext = fileExt || extFor(url);
  const file = `${game}_${id.replace(/[^a-z0-9]+/gi, '_')}${ext}`;
  const item = { game, id: `${game}:${id}`, name, tag, file, url, img: `assets/img/avatars/${file}` };
  entries.push(item);
  jobs.push(item);
  return item;
}

function addPlaceholder(game, id, name, tag) {
  const file = `${game}_${id.replace(/[^a-z0-9]+/gi, '_')}.svg`;
  const item = { game, id: `${game}:${id}`, name, tag, file, img: `assets/img/avatars/${file}`, placeholder: true };
  entries.push(item);
  return item;
}

function placeholderSVG(game, name) {
  const m = META[game] || META.anime;
  const initial = (name || '?').slice(0, 1).toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m.color}"/><stop offset="1" stop-color="${m.soft}"/></linearGradient></defs>
  <rect width="256" height="256" fill="url(#g)"/>
  <circle cx="128" cy="112" r="76" fill="rgba(255,255,255,.15)"/>
  <text x="128" y="154" text-anchor="middle" font-family="Arial, sans-serif" font-size="108" font-weight="700" fill="#fff" opacity=".94">${initial}</text>
  <text x="128" y="216" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" letter-spacing="3" fill="rgba(255,255,255,.78)">${m.short}</text>
</svg>`;
}

async function fetchBuf(url, timeout = 30000) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(timeout),
        headers: { 'user-agent': 'Mozilla/5.0 Altalk roster builder' }
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return { buf: Buffer.from(await r.arrayBuffer()), ct: r.headers.get('content-type') || '' };
    } catch (e) {
      lastErr = e;
      await new Promise((res) => setTimeout(res, 500 + attempt * 900));
    }
  }
  throw lastErr;
}

async function anilist(query, variables) {
  const r = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30000)
  });
  if (!r.ok) throw new Error(`AniList HTTP ${r.status}`);
  const j = await r.json();
  if (j.errors) throw new Error('AniList: ' + j.errors.map((e) => e.message).join('; '));
  return j.data;
}

async function kitsuCharacter(id) {
  const r = await fetch(`https://kitsu.io/api/edge/characters/${id}`, {
    signal: AbortSignal.timeout(20000),
    headers: { 'user-agent': 'Mozilla/5.0 Altalk roster builder' }
  });
  if (!r.ok) throw new Error(`Kitsu HTTP ${r.status}`);
  const j = await r.json();
  const a = j.data.attributes;
  const img = a.image && (a.image.medium || a.image.large || a.image.original);
  return { name: a.canonicalName, url: img || null };
}

async function atlasFace(query) {
  const url = 'https://api.atlasacademy.io/nice/JP/servant/search?name=' + encodeURIComponent(query);
  const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0 Altalk roster builder' } });
  if (!r.ok) throw new Error(`Atlas HTTP ${r.status}`);
  const list = await r.json();
  for (const s of Array.isArray(list) ? list : []) {
    const faces = s.extraAssets && s.extraAssets.faces && s.extraAssets.faces.ascension;
    if (!faces) continue;
    const face = faces['1'] || Object.values(faces)[0];
    if (face) return { name: s.name, url: face };
  }
  throw new Error('Atlas: no ascension face');
}

/* ---------------- Genshin ---------------- */
const GI = [
  ['ayato', '神里绫人', '稻妻 · 神里流'],
  ['itto', '荒泷一斗', '稻妻 · 荒泷派'],
  ['shenhe', '申鹤', '璃月 · 留云借风真君'],
  ['yelan', '夜兰', '璃月 · 总务司'],
  ['qiqi', '七七', '璃月 · 不卜庐'],
  ['yanfei', '烟绯', '璃月 · 烟绯'],
  ['xiangling', '香菱', '璃月 · 万民堂'],
  ['xingqiu', '行秋', '璃月 · 飞云商会'],
  ['chongyun', '重云', '璃月 · 驱邪世家'],
  ['beidou', '北斗', '璃月 · 南十字'],
  ['ningguang', '凝光', '璃月 · 七星'],
  ['baizhu', '白术', '璃月 · 不卜庐'],
  ['cyno', '赛诺', '须弥 · 大风纪官'],
  ['tighnari', '提纳里', '须弥 · 巡林员'],
  ['collei', '柯莱', '须弥 · 巡林员'],
  ['dehya', '迪希雅', '须弥 · 镀金旅团'],
  ['alhaitham', '艾尔海森', '须弥 · 教令院'],
  ['wanderer', '流浪者', '须弥'],
  ['layla', '莱依拉', '须弥'],
  ['kaveh', '卡维', '须弥'],
  ['lyney', '林尼', '枫丹'],
  ['lynette', '琳妮特', '枫丹'],
  ['wriothesley', '莱欧斯利', '枫丹 · 梅洛彼得堡'],
  ['clorinde', '克洛琳德', '枫丹'],
  ['sigewinne', '希格雯', '枫丹'],
  ['chiori', '千织', '枫丹'],
  ['xilonen', '希诺宁', '纳塔'],
  ['citlali', '茜特菈莉', '纳塔'],
  ['mualani', '玛拉妮', '纳塔'],
  ['kinich', '基尼奇', '纳塔'],
  ['chasca', '恰斯卡', '纳塔']
];
const GI_ENKA = {
  ayato: 'Ayato', itto: 'Itto', shenhe: 'Shenhe', yelan: 'Yelan', qiqi: 'Qiqi', yanfei: 'Yanfei',
  xiangling: 'Xiangling', xingqiu: 'Xingqiu', chongyun: 'Chongyun', beidou: 'Beidou', ningguang: 'Ningguang',
  baizhu: 'Baizhu', cyno: 'Cyno', tighnari: 'Tighnari', collei: 'Collei', dehya: 'Dehya',
  alhaitham: 'Alhatham', wanderer: 'Wanderer', layla: 'Layla', kaveh: 'Kaveh', lyney: 'Lyney',
  lynette: 'Lynette', wriothesley: 'Wriothesley', clorinde: 'Clorinde', sigewinne: 'Sigewinne',
  chiori: 'Chiori', xilonen: 'Xilonen', citlali: 'Citlali', mualani: 'Mualani', kinich: 'Kinich', chasca: 'Chasca'
};
for (const [id, name, tag] of GI) {
  add('gi', id, name, tag, `https://enka.network/ui/UI_AvatarIcon_${GI_ENKA[id]}.png`);
}

/* ---------------- Honkai: Star Rail ---------------- */
const HSR = [
  ['boothill', '波提欧', '星际和平公司', '1311'],
  ['yunli', '云璃', '仙舟「朱明」', '1312'],
  ['jiaoqiu', '椒丘', '仙舟「罗浮」', '1313'],
  ['jade', '翡翠', '星际和平公司', '1314'],
  ['feixiao', '飞霄', '仙舟「曜青」', '1315'],
  ['lingsha', '灵砂', '仙舟「罗浮」', '1316'],
  ['rappa', '乱破', '匹诺康尼', '1317'],
  ['sunday', '星期日', '匹诺康尼', '1318'],
  ['fugue', '忘归人', '星核猎手', '1319'],
  ['aglaea', '阿格莱雅', '翁法罗斯', '1401'],
  ['tribbie', '缇宝', '翁法罗斯', '1402'],
  ['mydei', '万敌', '翁法罗斯', '1403'],
  ['castorice', '遐蝶', '翁法罗斯', '1404']
];
for (const [id, name, tag, num] of HSR) {
  add('hsr', id, name, tag, `https://raw.githubusercontent.com/Mar-7th/StarRailRes/master/icon/avatar/${num}.png`);
}

/* ---------------- Fate/Grand Order ---------------- */
const FGO = [
  ['shuten', '酒吞童子', 'Assassin', 'Shuten'],
  ['raikou', '源赖光', 'Berserker', 'Raikou'],
  ['hokusai', '葛饰北斋', 'Foreigner', 'Hokusai'],
  ['artoria-alter', '阿尔托莉雅·Alter', 'Saber', 'Artoria Alter'],
  ['jeanne-alter', '贞德·Alter', 'Avenger', 'Jeanne Alter'],
  ['cu', '库·丘林', 'Lancer', 'Cu Chulainn'],
  ['emiya', '卫宫', 'Archer', 'EMIYA'],
  ['shiki', '两仪式', 'Saber', 'Shiki'],
  ['melusine', '美露莘', 'Lancer', 'Melusine'],
  ['barghest', '巴格斯特', 'Saber', 'Barghest'],
  ['kama', '伽摩', 'Assassin', 'Kama'],
  ['ashtart', '太空伊什塔尔', 'MoonCancer', 'Ashtart']
];

/* ---------------- Vocaloid ---------------- */
const VOCALOID = [
  ['miku', '初音未来', 'Vocaloid · Crypton'],
  ['rin', '镜音铃', 'Vocaloid · Crypton'],
  ['len', '镜音连', 'Vocaloid · Crypton'],
  ['luka', '巡音流歌', 'Vocaloid · Crypton'],
  ['kaito', 'KAITO', 'Vocaloid · Crypton'],
  ['meiko', 'MEIKO', 'Vocaloid · Crypton'],
  ['gumi', 'GUMI', 'Vocaloid · Internet'],
  ['ia', 'IA', 'Vocaloid · 1st Place'],
  ['yukari', '结月缘', 'Vocaloid · VocaTone'],
  ['teto', '重音特特', 'UTAU'],
  ['flower', 'v flower', 'Vocaloid · Gynoid'],
  ['gakupo', '神威乐步', 'Vocaloid · Internet'],
  ['luo', '洛天依', 'Vsinger'],
  ['yanhe', '言和', 'Vsinger'],
  ['ling', '乐正绫', 'Vsinger']
];
const VOCALOID_ANILIST = {
  miku: 7156, rin: 9272, len: 9274, luka: 19274, kaito: 10807, meiko: 14076,
  gumi: 83549, yukari: 127388, teto: 24552, gakupo: 22085
};
const VOCALOID_KITSU = { ia: 59424, flower: 18744, luo: 60848, ling: 60849 };

/* ---------------- Minecraft YouTuber ---------------- */
const MC = [
  ['dream', 'Dream', 'Dream SMP'],
  ['george', 'GeorgeNotFound', 'Dream SMP'],
  ['sapnap', 'Sapnap', 'Dream SMP'],
  ['techno', 'Technoblade', 'Dream SMP'],
  ['tommy', 'TommyInnit', 'Dream SMP'],
  ['wilbur', 'Wilbur Soot', 'Dream SMP'],
  ['philza', 'Philza', 'Dream SMP'],
  ['ranboo', 'Ranboo', 'Dream SMP'],
  ['tubbo', 'Tubbo', 'Dream SMP'],
  ['quackity', 'Quackity', 'Dream SMP'],
  ['mumbo', 'Mumbo Jumbo', 'Hermitcraft'],
  ['grian', 'Grian', 'Hermitcraft']
];
for (const [id, name, tag] of MC) {
  add('mc', id, name, tag, `https://mc-heads.net/avatar/${encodeURIComponent(name.replace(/\s+/g, ''))}/128`);
}

/* ---------------- Project SEKAI ---------------- */
const PJSK = [
  ['ichika', '星乃一歌', 'Leo/need', 'unite01', 'ichika'],
  ['saki', '天马咲希', 'Leo/need', 'unite01', 'saki'],
  ['honami', '望月穗波', 'Leo/need', 'unite01', 'honami'],
  ['shiho', '日野森志步', 'Leo/need', 'unite01', 'shiho'],
  ['minori', '花里实乃理', 'MORE MORE JUMP!', 'unite02', 'minori'],
  ['haruka', '桐谷遥', 'MORE MORE JUMP!', 'unite02', 'haruka'],
  ['airi', '桃井爱莉', 'MORE MORE JUMP!', 'unite02', 'airi'],
  ['shizuku', '日野森雫', 'MORE MORE JUMP!', 'unite02', 'shizuku'],
  ['kohane', '小豆泽心羽', 'Vivid BAD SQUAD', 'unite03', 'kohane'],
  ['an', '白石杏', 'Vivid BAD SQUAD', 'unite03', 'an'],
  ['akito', '东云彰人', 'Vivid BAD SQUAD', 'unite03', 'akito'],
  ['toya', '青柳冬弥', 'Vivid BAD SQUAD', 'unite03', 'toya'],
  ['tsukasa', '天马司', 'Wonderlands×Showtime', 'unite04', 'tsukasa'],
  ['emu', '凤笑梦', 'Wonderlands×Showtime', 'unite04', 'emu'],
  ['nene', '草薙宁宁', 'Wonderlands×Showtime', 'unite04', 'nene'],
  ['rui', '神代类', 'Wonderlands×Showtime', 'unite04', 'rui'],
  ['kanade', '宵崎奏', '25时，Nightcord', 'unite05', 'kanade'],
  ['mafuyu', '朝比奈真冬', '25时，Nightcord', 'unite05', 'mafuyu'],
  ['ena', '东云绘名', '25时，Nightcord', 'unite05', 'ena'],
  ['mizuki', '晓山瑞希', '25时，Nightcord', 'unite05', 'mizuki']
];
for (const [id, name, tag, unit, slug] of PJSK) {
  add('pjsk', id, name, tag, `https://pjsekai.sega.jp/assets/data/webp/character/${unit}/${slug}/now/img.png.webp`, '.webp');
}

/* ---------------- Anime ---------------- */
const ANIME = [
  {
    media: 101922, tag: '鬼灭之刃',
    items: [
      ['tanjiro', '灶门炭治郎', 'Tanjirou Kamado'],
      ['nezuko', '灶门祢豆子', 'Nezuko Kamado'],
      ['zenitsu', '我妻善逸', 'Zenitsu Agatsuma'],
      ['inosuke', '嘴平伊之助', 'Inosuke Hashibira'],
      ['giyu', '富冈义勇', 'Giyuu Tomioka'],
      ['shinobu', '蝴蝶忍', 'Shinobu Kochou'],
      ['rengoku', '炼狱杏寿郎', 'Kyoujurou Rengoku']
    ]
  },
  {
    media: 20, tag: '火影忍者',
    items: [
      ['naruto', '漩涡鸣人', 'Naruto Uzumaki'],
      ['sasuke', '宇智波佐助', 'Sasuke Uchiha'],
      ['sakura', '春野樱', 'Sakura Haruno'],
      ['kakashi', '旗木卡卡西', 'Kakashi Hatake'],
      ['itachi', '宇智波鼬', 'Itachi Uchiha'],
      ['hinata', '日向雏田', 'Hinata Hyuuga']
    ]
  },
  {
    media: 113415, tag: '咒术回战',
    items: [
      ['yuji', '虎杖悠仁', 'Yuuji Itadori'],
      ['megumi', '伏黑惠', 'Megumi Fushiguro'],
      ['nobara', '钉崎野蔷薇', 'Nobara Kugisaki'],
      ['gojo', '五条悟', 'Satoru Gojou'],
      ['sukuna', '两面宿傩', 'Sukuna']
    ]
  },
  {
    media: 21, tag: '海贼王',
    items: [
      ['luffy', '蒙奇·D·路飞', 'Luffy Monkey'],
      ['zoro', '罗罗诺亚·索隆', 'Zoro Roronoa'],
      ['nami', '娜美', 'Nami']
    ]
  },
  {
    media: 16498, tag: '进击的巨人',
    items: [
      ['eren', '艾伦·耶格尔', 'Eren Yeager'],
      ['mikasa', '三笠·阿克曼', 'Mikasa Ackerman'],
      ['levi', '利威尔·阿克曼', 'Levi']
    ]
  },
  {
    media: 127230, tag: '电锯人',
    items: [
      ['denji', '电次', 'Denji'],
      ['power', '帕瓦', 'Power'],
      ['makima', '玛奇玛', 'Makima']
    ]
  },
  {
    media: 140960, tag: '间谍过家家',
    items: [
      ['anya', '阿尼亚·福杰', 'Anya Forger'],
      ['yor', '约尔·福杰', 'Yor Forger'],
      ['loid', '洛伊德·福杰', 'Loid Forger']
    ]
  },
  {
    media: 154587, tag: '葬送的芙莉莲',
    items: [
      ['frieren', '芙莉莲', 'Frieren'],
      ['fern', '菲伦', 'Fern'],
      ['stark', '修塔尔克', 'Stark']
    ]
  }
];

function norm(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff]+/g, '');
}

async function resolveMeta() {
  if (DRY) {
    console.log('DRY: entries', entries.length);
    return;
  }

  // Genshin/HSR/MC/PJSK are direct URL entries; no metadata needed.

  // FGO faces
  for (const [id, name, tag, query] of FGO) {
    try {
      const face = await atlasFace(query);
      add('fgo', id, name, tag, face.url);
      console.log('FGO', id, '->', face.name);
    } catch (e) {
      addPlaceholder('fgo', id, name, tag);
      console.log('FGO FALLBACK', id, e.message);
    }
    await new Promise((r) => setTimeout(r, 180));
  }

  // Vocaloid: AniList IDs in one request
  const alIds = Object.entries(VOCALOID_ANILIST);
  const alFields = alIds.map(([key, id], i) => `c${i}: Character(id:${id}){id name{full native} image{large}}`).join('\n');
  let alData = {};
  try {
    alData = await anilist(`query { ${alFields} }`, {});
  } catch (e) {
    console.log('VOCALOID ANILIST ERROR', e.message);
  }
  const alMap = {};
  alIds.forEach(([key], i) => { alMap[key] = alData[`c${i}`]; });
  for (const [id, name, tag] of VOCALOID) {
    if (alMap[id] && alMap[id].image && alMap[id].image.large) {
      add('vocaloid', id, name, tag, alMap[id].image.large);
      console.log('VOCALOID', id, '->', alMap[id].name.full);
    } else if (VOCALOID_KITSU[id]) {
      try {
        const k = await kitsuCharacter(VOCALOID_KITSU[id]);
        if (k.url) add('vocaloid', id, name, tag, k.url);
        else addPlaceholder('vocaloid', id, name, tag);
        console.log('VOCALOID KITSU', id, '->', k.name);
      } catch (e) {
        addPlaceholder('vocaloid', id, name, tag);
        console.log('VOCALOID KITSU FALLBACK', id, e.message);
      }
    } else {
      addPlaceholder('vocaloid', id, name, tag);
      console.log('VOCALOID FALLBACK', id);
    }
  }

  // Anime media -> characters
  for (const group of ANIME) {
    let nodes = [];
    try {
      const data = await anilist(
        'query($id:Int){Media(id:$id,type:ANIME){id title{romaji} characters(perPage:25,sort:[ROLE,RELEVANCE]){nodes{id name{full native} image{large}}}}}',
        { id: group.media }
      );
      nodes = (data.Media && data.Media.characters && data.Media.characters.nodes) || [];
      console.log('ANIME', group.tag, '->', nodes.length, 'characters');
    } catch (e) {
      console.log('ANIME ERROR', group.tag, e.message);
    }
    for (const [id, name, alias] of group.items) {
      const node = nodes.find((n) => n.name && (norm(n.name.full) === norm(alias) || (n.name.native && norm(n.name.native) === norm(alias))));
      if (node && node.image && node.image.large) {
        add('anime', id, name, group.tag, node.image.large);
      } else {
        addPlaceholder('anime', id, name, group.tag);
        console.log('ANIME FALLBACK', group.tag, id, 'wanted', alias);
      }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

async function downloadAll() {
  await fs.mkdir(AV, { recursive: true });

  // Placeholders first (so every file exists even if downloads fail)
  for (const item of entries) {
    if (item.placeholder || item.url) continue;
  }

  let index = 0;
  let ok = 0;
  let fallback = 0;

  async function worker() {
    while (index < jobs.length) {
      const item = jobs[index++];
      if (!item.url) continue;
      try {
        const { buf, ct } = await fetchBuf(item.url);
        let out = item.file;
        // Keep the extension from the URL; if the response is clearly a different type, trust the URL.
        await fs.writeFile(path.join(AV, out), buf);
        item.img = `assets/img/avatars/${out}`;
        ok++;
        console.log('OK', item.id, buf.length, ct);
      } catch (e) {
        item.placeholder = true;
        item.file = item.file.replace(/\.[a-z]+$/i, '.svg');
        item.img = `assets/img/avatars/${item.file}`;
        await fs.writeFile(path.join(AV, item.file), placeholderSVG(item.game, item.name));
        fallback++;
        console.log('FALLBACK', item.id, e.message);
      }
    }
  }

  if (DRY) return;
  await Promise.all(Array.from({ length: 5 }, worker));

  // Any entry without URL
  for (const item of entries) {
    if (item.placeholder) {
      const file = item.file.endsWith('.svg') ? item.file : item.file.replace(/\.[a-z]+$/i, '.svg');
      item.file = file;
      item.img = `assets/img/avatars/${file}`;
      await fs.writeFile(path.join(AV, file), placeholderSVG(item.game, item.name));
    }
  }

  console.log(`DONE ok=${ok} fallback=${fallback} total=${entries.length}`);
}

function jsStr(s) {
  return "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

async function writeRoster() {
  const games = ['vocaloid', 'mc', 'pjsk', 'anime'].map((id) => {
    const m = META[id];
    return `  { id: ${jsStr(id)}, name: ${jsStr(m.name)}, short: ${jsStr(m.short)}, en: ${jsStr(m.name)}, color: ${jsStr(m.color)}, header: ${jsStr(m.header)}, soft: ${jsStr(m.soft)}, source: ${jsStr(m.source)}, status: 'ready' }`;
  }).join(',\n');

  const chars = entries.map((item) =>
    `  { id: ${jsStr(item.id)}, game: ${jsStr(item.game)}, name: ${jsStr(item.name)}, tag: ${jsStr(item.tag)}, img: ${jsStr(item.img)} }`
  ).join(',\n');

  const out = `/* ============================================================
   Altalk · expanded roster
   新增圈子：Vocaloid / Minecraft YouTuber / Project SEKAI / 热门番剧
   头像来源：Enka、StarRailRes、Atlas Academy、AniList、Kitsu、mc-heads、SEGA 官方素材
   部分角色使用首字占位图；版权归各作品与权利方所有。
   ============================================================ */
GAMES.push(
${games}
);

CHARACTERS.push(
${chars}
);
`;
  await fs.writeFile(path.join(ROOT, 'assets', 'js', 'roster.js'), out, 'utf8');
  console.log('WROTE roster.js', entries.length, 'characters');
}

(async () => {
  await resolveMeta();
  await downloadAll();
  await writeRoster();
})().catch((e) => {
  console.error('FATAL', e.stack || e);
  process.exit(1);
});
