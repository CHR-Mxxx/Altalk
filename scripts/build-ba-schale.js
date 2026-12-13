/* eslint-disable */
/**
 * Build the Blue Archive roster from SchaleDB.
 *
 * Data:  https://github.com/lonqie/SchaleDB  (cn/students.json)
 * Images: https://schaledb.com/images/student/collection/{Id}.webp
 *
 * Output:
 *   altalk/assets/js/ba-schale.js       (window.BA_CHARACTERS / BA_SKIN_SETS)
 *   altalk/assets/img/avatars/ba_schale_{Id}.webp
 *
 * Variants are grouped by PathName prefix, e.g. hoshino_swimsuit -> hoshino.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const AVATARS = path.join(ROOT, 'assets', 'img', 'avatars');
const OUT_JS = path.join(ROOT, 'assets', 'js', 'ba-schale.js');
const DATA_URL = 'https://raw.githubusercontent.com/lonqie/SchaleDB/main/data/cn/students.json';
const IMAGE_BASE = 'https://schaledb.com/images/student';

const AI_IDS = new Set([
  'hoshino', 'shiroko', 'serika', 'nonomi', 'ayane', 'yuuka', 'hina', 'aris',
  'aru', 'koharu', 'mika', 'azusa', 'hanako', 'mutsuki', 'haruka', 'kayoko',
  'izuna', 'wakamo', 'sena', 'toki', 'hifumi',
]);

const SCHOOLS = {
  Abydos: '阿拜多斯', Gehenna: '格黑娜', Millennium: '千年', Trinity: '三一',
  Shanhaijing: '山海经', Hyakkiyako: '百鬼夜行', RedWinter: '红冬', SRT: 'SRT',
  Arius: '阿里乌斯', Tokiwadai: '常盘台', Valkyrie: '瓦尔基里',
  Highlander: '高地', WildHunt: '狂猎', Odyssey: '奥德赛', ETC: '其他',
  Sakugawa: '佐久川',
};

const CLUBS = {
  Kohshinjo68: '便利屋68', SPTF: '对策委员会', GourmetClub: '美食研究会',
  RemedialClass: '补课部', Fuuki: '风纪委员会', Countermeasure: '对策委员会',
  Veritas: '真理部', CleanNClearing: '清扫部', Meihuayuan: '梅花园',
  TrainingClub: '训练部', Justice: '正义实现委员会', NinpoKenkyubu: '忍术研究部',
  GameDev: '游戏开发部', RedwinterSecretary: '红冬秘书部',
  HoukagoDessert: '放学后甜点部', EmptyClub: '无所属', Shugyobu: '修行部',
  BookClub: '图书部', SisterHood: '修女会', RabbitPlatoon: '兔子小队',
  AriusSqud: '阿里乌斯小队', Onmyobu: '阴阳部', Engineer: '工程部',
  TheSeminar: '研讨会', Class227: '227班', KnightsHospitaller: '救护骑士团',
  TeaParty: '茶会', HotSpringsDepartment: '温泉部', TrinityVigilance: '三一自警团',
  BlackTortoisePromenade: '黑龟组', Genryumon: '玄武商会',
  KnowledgeLiberationFront: '知识解放战线', Hyakkayouran: '百花缭乱',
  MatsuriOffice: '节庆运营部', ShinySparkleSociety: '闪闪发光部',
  PublicPeaceBureau: '公安局', AbydosStudentCouncil: '阿拜多斯学生会',
  PandemoniumSociety: '万魔殿', Emergentology: '急救医学部', FoodService: '供给部',
  CentralControlCenter: '中央控制中心', OccultClub: '神秘学研究会',
  FreeTradeCartel: '自由交易联盟', NicomediasTroop: '尼科米迪亚部队',
  PublishingDepartment: '出版部', FoxSquad: '狐狸小队', DivingClub: '潜水部',
  Class183: '183班', AssemblyOfArts: '艺术联盟', anzenkyoku: '安全局',
  FreightLogisticsDepartment: '物流部', Endanbou: '演习部', LaborParty: '劳动党',
};

const SUFFIX = {
  swimsuit: '泳装', newyear: '新年', dress: '礼服', battle: '武装',
  battle_tank: '武装', battle_dealer: '武装', cycling: '骑行', terror: '恐怖',
  small: '小', bunnygirl: '邦妮', uniform: '制服', parttime: '打工',
  camp: '露营', track: '体操服', gym: '体操服', maid: '女仆', racing: '赛车',
  ride: '骑行', key: 'Key', kuroko: '黑子', school: '校服', casual: '便服',
  halloween: '万圣节', christmas: '圣诞', valentine: '情人节', idol: '偶像',
  track: '体操服', swim: '泳装', hotspring: '温泉', qipao: '旗袍',
  wedding: '婚纱', nurse: '护士', chef: '厨师', band: '乐队', sport: '运动',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadStudents() {
  const cache = path.join(ROOT, 'scripts', 'students.cn.json');
  if (fs.existsSync(cache)) return JSON.parse(fs.readFileSync(cache, 'utf8'));
  const res = await fetch(DATA_URL, { headers: { 'user-agent': 'Altalk/0.4 SchaleDB importer' } });
  if (!res.ok) throw new Error(`students.json HTTP ${res.status}`);
  const data = await res.json();
  fs.writeFileSync(cache, JSON.stringify(data));
  return data;
}

function baseKey(s) {
  return String(s.PathName || '').split('_')[0];
}

function baseName(name) {
  return String(name || '').replace(/[（(].*$/, '').trim();
}

function skinLabel(s, key) {
  const suffix = String(s.PathName || '').slice(key.length + 1);
  if (!suffix) return '默认';
  return SUFFIX[suffix] || (() => {
    const m = String(s.Name || '').match(/[（(](.+?)[）)]/);
    return m ? m[1].trim() : suffix.replace(/_/g, ' ');
  })();
}

function tagOf(s) {
  const school = SCHOOLS[s.School] || s.School || '基沃托斯';
  const club = CLUBS[s.Club] || s.Club || '';
  return club ? `${school} · ${club}` : school;
}

function imagePath(id) {
  return `assets/img/avatars/ba_schale_${id}.webp`;
}

async function downloadAvatar(id) {
  const rel = imagePath(id);
  const file = path.join(ROOT, rel);
  if (fs.existsSync(file) && fs.statSync(file).size > 200) return rel;
  for (const kind of ['collection', 'icon']) {
    const url = `${IMAGE_BASE}/${kind}/${id}.webp`;
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Altalk/0.4 SchaleDB importer' } });
      if (!r.ok) continue;
      const type = r.headers.get('content-type') || '';
      if (!type.includes('image')) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 200) continue;
      fs.writeFileSync(file, buf);
      await sleep(20);
      return rel;
    } catch (err) {
      // try icon / next id
    }
  }
  return '';
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

async function main() {
  const data = await loadStudents();
  const students = Object.values(data).sort((a, b) => (a.DefaultOrder ?? 0) - (b.DefaultOrder ?? 0));
  const groups = new Map();
  for (const s of students) {
    const key = baseKey(s);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }

  const entries = [];
  const pending = [];
  for (const [key, group] of groups) {
    const sorted = group.slice().sort((a, b) => {
      const ad = a.PathName === key ? 0 : 1;
      const bd = b.PathName === key ? 0 : 1;
      return ad - bd || (a.Id - b.Id);
    });
    const canonical = sorted[0];
    const name = canonical.PathName === key ? canonical.Name : baseName(canonical.Name);
    const skins = [];
    const seenLabels = new Set();
    for (const s of sorted) {
      let label = s.PathName === key ? '默认' : skinLabel(s, key);
      if (seenLabels.has(label)) continue;
      seenLabels.add(label);
      const sid = s.PathName === key ? 'default' : (s.PathName.slice(key.length + 1) || 'skin-' + s.Id);
      skins.push({
        id: sid,
        name: label,
        _id: s.Id,
        img: imagePath(s.Id),
      });
      pending.push(s.Id);
    }
    const entry = {
      id: 'ba:' + key,
      game: 'ba',
      name,
      tag: tagOf(canonical),
      img: imagePath(canonical.Id),
      ai: AI_IDS.has(key),
      _skins: skins,
      _baseId: canonical.Id,
    };
    entries.push(entry);
  }

  fs.mkdirSync(AVATARS, { recursive: true });
  const uniqueIds = [...new Set(pending)];
  let done = 0;
  const downloaded = new Map();
  await mapLimit(uniqueIds, 8, async (id) => {
    const rel = await downloadAvatar(id);
    downloaded.set(id, rel);
    done++;
    if (done % 25 === 0 || done === uniqueIds.length) {
      process.stdout.write(`  avatars ${done}/${uniqueIds.length}\n`);
    }
  });

  const skinSets = {};
  for (const entry of entries) {
    const canonicalRel = downloaded.get(entry._baseId) || '';
    entry.img = canonicalRel || '';
    const skins = entry._skins.map((s) => ({
      id: s.id,
      name: s.name,
      img: downloaded.get(s._id) || canonicalRel || '',
    }));
    delete entry._skins;
    delete entry._baseId;
    if (skins.length > 1) skinSets[entry.id] = skins;
  }

  entries.sort((a, b) => {
    const aiDif = Number(b.ai) - Number(a.ai);
    return aiDif || a.name.localeCompare(b.name, 'zh-CN');
  });

  const payload = {
    generatedAt: new Date().toISOString(),
    source: 'SchaleDB (cn)',
    characters: entries,
    skins: skinSets,
  };
  const js = `/* generated by scripts/build-ba-schale.js from SchaleDB; do not edit manually */\n` +
    `window.BA_CHARACTERS = ${JSON.stringify(entries, null, 2)};\n` +
    `window.BA_SKIN_SETS = ${JSON.stringify(skinSets, null, 2)};\n`;
  fs.writeFileSync(OUT_JS, js);
  fs.writeFileSync(path.join(ROOT, 'scripts', 'schale-summary.json'), JSON.stringify({
    base: entries.length,
    students: uniqueIds.length,
    ai: entries.filter((e) => e.ai).length,
    skins: Object.keys(skinSets).length,
    missingImages: uniqueIds.filter((id) => !downloaded.get(id)).length,
    generatedAt: payload.generatedAt,
  }, null, 2));
  console.log(JSON.stringify({
    base: entries.length,
    students: uniqueIds.length,
    ai: entries.filter((e) => e.ai).length,
    skins: Object.keys(skinSets).length,
    missingImages: uniqueIds.filter((id) => !downloaded.get(id)).length,
  }, null, 2));
}

main().catch((err) => {
  console.error(err.stack || err);
  process.exit(1);
});
