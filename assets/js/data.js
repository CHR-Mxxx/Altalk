/* ============================================================
   Altalk · preview data
   角色立绘来自公开资料站，仅用于同人工具预览。
   ============================================================ */

const GAMES = [
  {
    id: 'ba',
    name: '蔚蓝档案',
    short: 'BA',
    en: 'Blue Archive',
    color: '#F58BA7',
    header: '#E8799C',
    soft: '#FDF0F4',
    source: 'Kivo / BlueArcbox',
    status: 'ready'
  },
  {
    id: 'gi',
    name: '原神',
    short: 'GI',
    en: 'Genshin Impact',
    color: '#C9A063',
    header: '#A98548',
    soft: '#F8F2E7',
    source: 'Enka Network',
    status: 'ready'
  },
  {
    id: 'hsr',
    name: '崩坏：星穹铁道',
    short: 'HSR',
    en: 'Honkai: Star Rail',
    color: '#8B7BF0',
    header: '#6C5AD6',
    soft: '#F1EFFE',
    source: 'StarRailRes',
    status: 'ready'
  },
  {
    id: 'fgo',
    name: 'Fate/Grand Order',
    short: 'FGO',
    en: 'Fate/Grand Order',
    color: '#4A5790',
    header: '#2E3A6E',
    soft: '#EEF0F7',
    source: 'Atlas Academy',
    status: 'ready'
  },
  {
    id: 'ak',
    name: '明日方舟',
    short: 'AK',
    en: 'Arknights',
    color: '#5B6470',
    header: '#2B3038',
    soft: '#F0F2F4',
    source: 'Aceship',
    status: 'ready'
  }
];

const CHARACTERS = [
  /* ---------------- 蔚蓝档案 ---------------- */
  { id: 'ba:hoshino', game: 'ba', name: '星野', tag: '阿拜多斯 · 对策委员会', img: 'assets/img/avatars/ba_hoshino.webp' },
  { id: 'ba:shiroko', game: 'ba', name: '白子', tag: '阿拜多斯 · 对策委员会', img: 'assets/img/avatars/ba_shiroko.webp' },
  { id: 'ba:serika', game: 'ba', name: '芹香', tag: '阿拜多斯 · 对策委员会', img: 'assets/img/avatars/ba_serika.webp' },
  { id: 'ba:nonomi', game: 'ba', name: '野宫', tag: '阿拜多斯 · 对策委员会', img: 'assets/img/avatars/ba_nonomi.webp' },
  { id: 'ba:ayane', game: 'ba', name: '绫音', tag: '阿拜多斯 · 对策委员会', img: 'assets/img/avatars/ba_ayane.webp' },
  { id: 'ba:yuuka', game: 'ba', name: '优香', tag: '千年 · 研讨会', img: 'assets/img/avatars/ba_yuuka.webp' },
  { id: 'ba:hina', game: 'ba', name: '日奈', tag: '格黑娜 · 风纪委员会', img: 'assets/img/avatars/ba_hina.webp' },
  { id: 'ba:aris', game: 'ba', name: '爱丽丝', tag: '千年 · 游戏开发部', img: 'assets/img/avatars/ba_aris.webp' },
  { id: 'ba:aru', game: 'ba', name: '阿露', tag: '格黑娜 · 便利屋68', img: 'assets/img/avatars/ba_aru.webp' },
  { id: 'ba:koharu', game: 'ba', name: '小春', tag: '三一 · 补课部', img: 'assets/img/avatars/ba_koharu.webp' },
  { id: 'ba:mika', game: 'ba', name: '未花', tag: '三一 · 茶会', img: 'assets/img/avatars/ba_mika.webp' },
  { id: 'ba:azusa', game: 'ba', name: '梓', tag: '三一 · 补课部', img: 'assets/img/avatars/ba_azusa.webp' },
  { id: 'ba:hanako', game: 'ba', name: '花子', tag: '三一 · 补课部', img: 'assets/img/avatars/ba_hanako.webp' },
  { id: 'ba:mutsuki', game: 'ba', name: '睦月', tag: '格黑娜 · 便利屋68', img: 'assets/img/avatars/ba_mutsuki.webp' },
  { id: 'ba:haruka', game: 'ba', name: '遥香', tag: '格黑娜 · 便利屋68', img: 'assets/img/avatars/ba_haruka.webp' },
  { id: 'ba:kayoko', game: 'ba', name: '佳代子', tag: '格黑娜 · 便利屋68', img: 'assets/img/avatars/ba_kayoko.webp' },
  { id: 'ba:izuna', game: 'ba', name: '泉奈', tag: '百鬼夜行 · 忍术研究部', img: 'assets/img/avatars/ba_izuna.webp' },
  { id: 'ba:wakamo', game: 'ba', name: '若藻', tag: '百鬼夜行', img: 'assets/img/avatars/ba_wakamo.webp' },
  { id: 'ba:sena', game: 'ba', name: '濑名', tag: '格黑娜 · 急救医学部', img: 'assets/img/avatars/ba_sena.webp' },
  { id: 'ba:tokic', game: 'ba', name: '时', tag: '千年 · C&C', img: 'assets/img/avatars/ba_tokic.webp' },
  { id: 'ba:hifumi', game: 'ba', name: '日富美', tag: '三一 · 补课部', img: 'assets/img/avatars/ba_hifumi.webp' },

  /* ---------------- 原神 ---------------- */
  { id: 'gi:hutao', game: 'gi', name: '胡桃', tag: '璃月 · 往生堂', img: 'assets/img/avatars/gi_hutao.png' },
  { id: 'gi:ayaka', game: 'gi', name: '神里绫华', tag: '稻妻 · 神里流', img: 'assets/img/avatars/gi_ayaka.png' },
  { id: 'gi:raiden', game: 'gi', name: '雷电将军', tag: '稻妻 · 鸣神大社', img: 'assets/img/avatars/gi_raiden.png' },
  { id: 'gi:nahida', game: 'gi', name: '纳西妲', tag: '须弥 · 净善宫', img: 'assets/img/avatars/gi_nahida.png' },
  { id: 'gi:furina', game: 'gi', name: '芙宁娜', tag: '枫丹 · 沫芒宫', img: 'assets/img/avatars/gi_furina.png' },
  { id: 'gi:zhongli', game: 'gi', name: '钟离', tag: '璃月 · 往生堂', img: 'assets/img/avatars/gi_zhongli.png' },
  { id: 'gi:venti', game: 'gi', name: '温迪', tag: '蒙德 · 西风骑士团', img: 'assets/img/avatars/gi_venti.png' },
  { id: 'gi:klee', game: 'gi', name: '可莉', tag: '蒙德 · 西风骑士团', img: 'assets/img/avatars/gi_klee.png' },
  { id: 'gi:yoimiya', game: 'gi', name: '宵宫', tag: '稻妻 · 长野原烟花店', img: 'assets/img/avatars/gi_yoimiya.png' },
  { id: 'gi:yae', game: 'gi', name: '八重神子', tag: '稻妻 · 鸣神大社', img: 'assets/img/avatars/gi_yae.png' },
  { id: 'gi:keqing', game: 'gi', name: '刻晴', tag: '璃月 · 七星', img: 'assets/img/avatars/gi_keqing.png' },
  { id: 'gi:mona', game: 'gi', name: '莫娜', tag: '蒙德 · 占星术士', img: 'assets/img/avatars/gi_mona.png' },
  { id: 'gi:ganyu', game: 'gi', name: '甘雨', tag: '璃月 · 七星', img: 'assets/img/avatars/gi_ganyu.png' },
  { id: 'gi:kazuha', game: 'gi', name: '枫原万叶', tag: '稻妻 · 南十字船队', img: 'assets/img/avatars/gi_kazuha.png' },
  { id: 'gi:kokomi', game: 'gi', name: '珊瑚宫心海', tag: '稻妻 · 海祇岛', img: 'assets/img/avatars/gi_kokomi.png' },
  { id: 'gi:nilou', game: 'gi', name: '妮露', tag: '须弥 · 祖拜尔剧场', img: 'assets/img/avatars/gi_nilou.png' },
  { id: 'gi:navia', game: 'gi', name: '娜维娅', tag: '枫丹 · 刺玫会', img: 'assets/img/avatars/gi_navia.png' },
  { id: 'gi:arlecchino', game: 'gi', name: '阿蕾奇诺', tag: '枫丹 · 壁炉之家', img: 'assets/img/avatars/gi_arlecchino.png' },
  { id: 'gi:neuvillette', game: 'gi', name: '那维莱特', tag: '枫丹 · 沫芒宫', img: 'assets/img/avatars/gi_neuvillette.png' },
  { id: 'gi:mavuika', game: 'gi', name: '玛薇卡', tag: '纳塔 · 圣火', img: 'assets/img/avatars/gi_mavuika.png' },

  /* ---------------- 崩坏：星穹铁道 ---------------- */
  { id: 'hsr:march7', game: 'hsr', name: '三月七', tag: '星穹列车', img: 'assets/img/avatars/hsr_march7.png' },
  { id: 'hsr:danheng', game: 'hsr', name: '丹恒', tag: '星穹列车', img: 'assets/img/avatars/hsr_danheng.png' },
  { id: 'hsr:himeko', game: 'hsr', name: '姬子', tag: '星穹列车', img: 'assets/img/avatars/hsr_himeko.png' },
  { id: 'hsr:welt', game: 'hsr', name: '瓦尔特', tag: '星穹列车', img: 'assets/img/avatars/hsr_welt.png' },
  { id: 'hsr:kafka', game: 'hsr', name: '卡芙卡', tag: '星核猎手', img: 'assets/img/avatars/hsr_kafka.png' },
  { id: 'hsr:silverwolf', game: 'hsr', name: '银狼', tag: '星核猎手', img: 'assets/img/avatars/hsr_silverwolf.png' },
  { id: 'hsr:seele', game: 'hsr', name: '希儿', tag: '贝洛伯格', img: 'assets/img/avatars/hsr_seele.png' },
  { id: 'hsr:serval', game: 'hsr', name: '希露瓦', tag: '贝洛伯格', img: 'assets/img/avatars/hsr_serval.png' },
  { id: 'hsr:gepard', game: 'hsr', name: '杰帕德', tag: '贝洛伯格 · 银鬃铁卫', img: 'assets/img/avatars/hsr_gepard.png' },
  { id: 'hsr:pela', game: 'hsr', name: '佩拉', tag: '贝洛伯格 · 银鬃铁卫', img: 'assets/img/avatars/hsr_pela.png' },
  { id: 'hsr:clara', game: 'hsr', name: '克拉拉', tag: '贝洛伯格', img: 'assets/img/avatars/hsr_clara.png' },
  { id: 'hsr:topaz', game: 'hsr', name: '托帕', tag: '星际和平公司', img: 'assets/img/avatars/hsr_topaz.png' },
  { id: 'hsr:fuxuan', game: 'hsr', name: '符玄', tag: '仙舟「罗浮」', img: 'assets/img/avatars/hsr_fuxuan.png' },
  { id: 'hsr:bailu', game: 'hsr', name: '白露', tag: '仙舟「罗浮」', img: 'assets/img/avatars/hsr_bailu.png' },
  { id: 'hsr:jingyuan', game: 'hsr', name: '景元', tag: '仙舟「罗浮」', img: 'assets/img/avatars/hsr_jingyuan.png' },
  { id: 'hsr:blade', game: 'hsr', name: '刃', tag: '星核猎手', img: 'assets/img/avatars/hsr_blade.png' },
  { id: 'hsr:jingliu', game: 'hsr', name: '镜流', tag: '仙舟「罗浮」', img: 'assets/img/avatars/hsr_jingliu.png' },
  { id: 'hsr:danhengil', game: 'hsr', name: '丹恒·饮月', tag: '仙舟「罗浮」', img: 'assets/img/avatars/hsr_danhengil.png' },
  { id: 'hsr:ruanmei', game: 'hsr', name: '阮·梅', tag: '天才俱乐部', img: 'assets/img/avatars/hsr_ruanmei.png' },
  { id: 'hsr:aventurine', game: 'hsr', name: '砂金', tag: '星际和平公司', img: 'assets/img/avatars/hsr_aventurine.png' },
  { id: 'hsr:sparkle', game: 'hsr', name: '花火', tag: '假面愚者', img: 'assets/img/avatars/hsr_sparkle.png' },
  { id: 'hsr:blackswan', game: 'hsr', name: '黑天鹅', tag: '流光忆庭', img: 'assets/img/avatars/hsr_blackswan.png' },
  { id: 'hsr:robin', game: 'hsr', name: '知更鸟', tag: '匹诺康尼', img: 'assets/img/avatars/hsr_robin.png' },
  { id: 'hsr:firefly', game: 'hsr', name: '流萤', tag: '星核猎手', img: 'assets/img/avatars/hsr_firefly.png' },
  { id: 'hsr:acheron', game: 'hsr', name: '黄泉', tag: '巡海游侠', img: 'assets/img/avatars/hsr_acheron.png' },

  /* ---------------- Fate/Grand Order ---------------- */
  { id: 'fgo:artoria', game: 'fgo', name: '阿尔托莉雅', tag: 'Saber', img: 'assets/img/avatars/fgo_artoria.png' },
  { id: 'fgo:mash', game: 'fgo', name: '玛修', tag: 'Shielder', img: 'assets/img/avatars/fgo_mash.png' },
  { id: 'fgo:jeanne', game: 'fgo', name: '贞德', tag: 'Ruler', img: 'assets/img/avatars/fgo_jeanne.png' },
  { id: 'fgo:gilgamesh', game: 'fgo', name: '吉尔伽美什', tag: 'Archer', img: 'assets/img/avatars/fgo_gilgamesh.png' },
  { id: 'fgo:scathach', game: 'fgo', name: '斯卡哈', tag: 'Lancer', img: 'assets/img/avatars/fgo_scathach.png' },
  { id: 'fgo:illya', game: 'fgo', name: '伊莉雅', tag: 'Caster', img: 'assets/img/avatars/fgo_illya.png' },
  { id: 'fgo:tamamo', game: 'fgo', name: '玉藻前', tag: 'Caster', img: 'assets/img/avatars/fgo_tamamo.png' },
  { id: 'fgo:morgan', game: 'fgo', name: '摩根', tag: 'Berserker', img: 'assets/img/avatars/fgo_morgan.png' },
  { id: 'fgo:oberon', game: 'fgo', name: '奥伯龙', tag: 'Pretender', img: 'assets/img/avatars/fgo_oberon.png' },
  { id: 'fgo:musashi', game: 'fgo', name: '宫本武藏', tag: 'Saber', img: 'assets/img/avatars/fgo_musashi.png' },
  { id: 'fgo:ishtar', game: 'fgo', name: '伊什塔尔', tag: 'Archer', img: 'assets/img/avatars/fgo_ishtar.png' },
  { id: 'fgo:eresh', game: 'fgo', name: '艾蕾什基伽尔', tag: 'Lancer', img: 'assets/img/avatars/fgo_eresh.png' },
  { id: 'fgo:okita', game: 'fgo', name: '冲田总司', tag: 'Saber', img: 'assets/img/avatars/fgo_okita.png' },
  { id: 'fgo:nero', game: 'fgo', name: '尼禄', tag: 'Saber', img: 'assets/img/avatars/fgo_nero.png' },

  /* ---------------- 明日方舟 ---------------- */
  { id: 'ak:amiya', game: 'ak', name: '阿米娅', tag: '罗德岛', img: 'assets/img/avatars/ak_amiya.png' },
  { id: 'ak:kaltsit', game: 'ak', name: '凯尔希', tag: '罗德岛', img: 'assets/img/avatars/ak_kaltsit.png' },
  { id: 'ak:chen', game: 'ak', name: '陈', tag: '龙门近卫局', img: 'assets/img/avatars/ak_chen.png' },
  { id: 'ak:exusiai', game: 'ak', name: '能天使', tag: '企鹅物流', img: 'assets/img/avatars/ak_exusiai.png' },
  { id: 'ak:texas', game: 'ak', name: '德克萨斯', tag: '企鹅物流', img: 'assets/img/avatars/ak_texas.png' },
  { id: 'ak:lappland', game: 'ak', name: '拉普兰德', tag: '企鹅物流', img: 'assets/img/avatars/ak_lappland.png' },
  { id: 'ak:w', game: 'ak', name: 'W', tag: '巴别塔', img: 'assets/img/avatars/ak_w.png' },
  { id: 'ak:rosmontis', game: 'ak', name: '迷迭香', tag: '罗德岛', img: 'assets/img/avatars/ak_rosmontis.png' },
  { id: 'ak:skadi', game: 'ak', name: '斯卡蒂', tag: '深海猎人', img: 'assets/img/avatars/ak_skadi.png' },
  { id: 'ak:mudrock', game: 'ak', name: '泥岩', tag: '罗德岛', img: 'assets/img/avatars/ak_mudrock.png' },
  { id: 'ak:surtr', game: 'ak', name: '史尔特尔', tag: '罗德岛', img: 'assets/img/avatars/ak_surtr.png' },
  { id: 'ak:nian', game: 'ak', name: '年', tag: '岁', img: 'assets/img/avatars/ak_nian.png' },
  { id: 'ak:ling', game: 'ak', name: '令', tag: '岁', img: 'assets/img/avatars/ak_ling.png' }
];

/* ============================================================
   聊天种子
   ============================================================ */

const SEED_VERSION = 4;

const CHAT_SEED = [
  {
    id: 's-redmansion',
    char: 'th:045',
    title: '红魔馆停电应急群',
    owner: 'me',
    admins: ['th:044'],
    members: ['th:045', 'th:044', 'th:043', 'th:046', 'th:002'],
    pinned: false,
    unread: 0,
    time: '00:11',
    preview: '讲。先把今天这一页听完。',
    messages: [
      { id: 'rm1', from: 'system', kind: 'system', text: '我 创建了群聊，并邀请 蕾米莉亚、十六夜咲夜、帕秋莉、芙兰朵露、雾雨魔理沙 加入了群聊', time: '23:40' },
      { id: 'rm2', from: 'system', kind: 'system', text: '深夜，红魔馆的灯在同一秒熄灭。黑暗中，群聊的提示音显得格外响亮。', time: '23:40' },
      { id: 'rm3', from: 'th:045', text: '诸君，停电了。是谁允许红魔馆陷入黑暗的？', time: '23:41' },
      { id: 'rm4', from: 'th:044', text: '停电从三十秒前开始。走廊的蜡烛已经点好了，大小姐。', time: '23:41' },
      { id: 'rm5', from: 'th:043', text: '别急着点蜡烛——是主回路的魔力保险丝烧了。', time: '23:42' },
      { id: 'rm6', from: 'th:045', text: '果然有刺客动了手脚吗。', time: '23:42' },
      { id: 'rm7', from: 'th:043', text: '……先查书房。', time: '23:43' },
      { id: 'rm8', from: 'system', kind: 'system', text: '走廊尽头传来一声很响的“哎呀”，接着是书本落地的声音。', time: '23:43' },
      { id: 'rm9', from: 'th:002', text: '晚上好啊各位。图书馆那本《星图仪说明书》我先借来看看。', time: '23:44' },
      { id: 'rm10', from: 'th:044', text: '魔理沙小姐，书房门口的焦痕是怎么回事？', time: '23:44' },
      { id: 'rm11', from: 'th:002', text: '我只是把小型星图仪接上主回路试了一下，说明书上又没写不能接。', time: '23:45' },
      { id: 'rm12', from: 'th:043', text: '你拿走的不是说明书，是《星图仪安全手册》。封面上写着“勿接入主回路”。', time: '23:45' },
      { id: 'rm13', from: 'th:002', text: '那是魔导文！我又看不懂！', time: '23:46' },
      { id: 'rm14', from: 'th:043', text: '封面是通用语。', time: '23:46' },
      { id: 'rm15', from: 'th:046', text: '姐姐！地下室也黑了。我的灯灭了，故事也讲不下去了。', time: '23:47' },
      { id: 'rm16', from: 'th:045', text: '芙兰，你在做什么？', time: '23:47' },
      { id: 'rm17', from: 'th:044', text: '芙兰小姐今晚在给妖精女仆们讲睡前故事。', time: '23:48' },
      { id: 'rm18', from: 'th:046', text: '我讲到星星的时候，把翅膀上的水晶灯接过去了。大家说那样比较亮。', time: '23:48' },
      { id: 'rm19', from: 'th:043', text: '……查到了。一半是芙兰的水晶灯，一半是那只老鼠的星图仪。', time: '23:49' },
      { id: 'rm20', from: 'th:045', text: '原来如此，犯人已经明确了。', time: '23:49' },
      { id: 'rm21', from: 'th:002', text: '喂，别只盯着我啊！', time: '23:50' },
      { id: 'rm22', from: 'th:044', text: '备用蜡烛只够点二十根，主回路完全修复要等到明早。', time: '23:50' },
      { id: 'rm23', from: 'th:045', text: '那就先点蜡烛。本小姐亲自批准。', time: '23:51' },
      { id: 'rm24', from: 'th:002', text: '我有迷你八卦炉，可以照明！', time: '23:51' },
      { id: 'rm25', from: 'th:043', text: '不行。', time: '23:51' },
      { id: 'rm26', from: 'th:044', text: '不行。', time: '23:52' },
      { id: 'rm27', from: 'th:002', text: '你们倒是商量一下再回答啊！', time: '23:52' },
      { id: 'rm28', from: 'th:045', text: '咲夜，取蜡烛，再热几杯牛奶。今晚暂且不回卧室。', time: '23:53' },
      { id: 'rm29', from: 'th:044', text: '是。给魔理沙小姐也准备一杯吗？', time: '23:53' },
      { id: 'rm30', from: 'th:045', text: '多拿一杯。算她替本小姐找到了一件不无聊的乐子。', time: '23:54' },
      { id: 'rm31', from: 'th:002', text: '嘿，这还差不多。', time: '23:54' },
      { id: 'rm32', from: 'th:046', text: '姐姐，灯没了，书也念不下去。', time: '23:55' },
      { id: 'rm33', from: 'th:045', text: '哼。本小姐就勉为其难，替你把这一页念完。', time: '23:56' },
      { id: 'rm34', from: 'th:002', text: '吸血鬼大小姐还会念睡前故事？', time: '23:56' },
      { id: 'rm35', from: 'th:043', text: '安静听着。', time: '23:56' },
      { id: 'rm36', from: 'system', kind: 'system', text: '烛光里，蕾米莉亚用宣读判词的语调，念起“很久很久以前，在一片永远没有日出的土地上……”。', time: '23:58' },
      { id: 'rm37', from: 'th:046', text: '接下来呢？', time: '23:58' },
      { id: 'rm38', from: 'th:045', text: '接下来……下一段由帕秋莉念。', time: '23:59' },
      { id: 'rm39', from: 'th:043', text: '……我读这一页。', time: '23:59' },
      { id: 'rm40', from: 'th:002', text: '那我负责最后一页！', time: '23:59' },
      { id: 'rm41', from: 'th:043', text: '你先把书还回来。', time: '00:00' },
      { id: 'rm42', from: 'th:045', text: '魔理沙。明天抄写《图书馆借阅守则》三遍。', time: '00:01' },
      { id: 'rm43', from: 'th:043', text: '五十遍。', time: '00:01' },
      { id: 'rm44', from: 'th:002', text: '……我认输。', time: '00:02' },
      { id: 'rm45', from: 'system', kind: 'system', text: '停电持续到凌晨。第二天早上，咲夜在采购单上添了一行：备用蜡烛四十根、月光石保险丝一枚，以及新的睡前故事书一本。', time: '00:10' },
      { id: 'rm46', from: 'th:046', text: '姐姐，明晚还讲这个故事吗？', time: '00:11' },
      { id: 'rm47', from: 'th:045', text: '讲。先把今天这一页听完。', time: '00:11' }
    ]
  },
  {
    id: 's-hutao',
    char: 'gi:hutao',
    owner: 'me',
    admins: ['gi:zhongli'],
    pinned: true,
    unread: 2,
    time: '刚刚',
    preview: '三单，第二碑半价。',
    messages: [
      { id: 'h1', from: 'system', kind: 'system', text: '我 邀请 胡桃、钟离 加入了群聊', time: '12:20' },
      { id: 'h2', from: 'gi:hutao', text: '钟离客卿！往生堂这个月账本又对不上了！', time: '12:21' },
      { id: 'h3', from: 'gi:zhongli', text: '……胡堂主，账本是你拿去垫桌脚的。', time: '12:21' },
      { id: 'h4', from: 'gi:hutao', text: '那是为了让账本保持平整！', time: '12:22' },
      { id: 'h5', from: 'me', text: '所以今天要补几单？', time: '12:23' },
      { id: 'h6', from: 'gi:hutao', text: '三单，第二碑半价。', time: '12:23' },
      { id: 'h7', from: 'gi:hutao', kind: 'choice', options: ['先看看账本', '第二碑半价？'], time: '12:24' }
    ]
  },
  {
    id: 's-hoshino',
    char: 'ba:hoshino',
    owner: 'me',
    admins: ['ba:shiroko'],
    pinned: true,
    unread: 1,
    time: '12:28',
    preview: '那就出发吧，老师留守。',
    messages: [
      { id: 'o1', from: 'ba:hoshino', text: '紧急会议：便利店炸鸡打折。', time: '12:24' },
      { id: 'o2', from: 'ba:serika', text: '这算哪门子紧急会议啊！', time: '12:25' },
      { id: 'o3', from: 'ba:shiroko', text: '我算过了，骑车去能省 12 分钟。', time: '12:26' },
      { id: 'o4', from: 'ba:hoshino', text: '那就出发吧，老师留守。', time: '12:27' },
      { id: 'o5', from: 'me', text: '我为什么留守？', time: '12:28' }
    ]
  },
  {
    id: 's-march7',
    char: 'hsr:march7',
    owner: 'me',
    admins: ['hsr:himeko'],
    unread: 0,
    time: '12:05',
    preview: '不是我！',
    messages: [
      { id: 'm1', from: 'hsr:march7', text: '列车长说下一站是匹诺康尼！', time: '12:01' },
      { id: 'm2', from: 'hsr:danheng', text: '上次的行李还没收。', time: '12:02' },
      { id: 'm3', from: 'hsr:himeko', text: '谁再把咖啡洒在观景车厢，就负责擦一周。', time: '12:03' },
      { id: 'm4', from: 'hsr:march7', text: '不是我！', time: '12:04' },
      { id: 'm5', from: 'hsr:march7', kind: 'sticker', text: '🎉', time: '12:05' }
    ]
  },
  {
    id: 's-amiya',
    char: 'ak:amiya',
    owner: 'me',
    admins: ['ak:kaltsit'],
    unread: 3,
    time: '11:40',
    preview: '……我看起来这么需要监督吗？',
    messages: [
      { id: 'a1', from: 'ak:amiya', text: '博士，今天的作战会议改到三点。', time: '11:36' },
      { id: 'a2', from: 'ak:kaltsit', text: '另外，请博士先睡二十分钟。', time: '11:37' },
      { id: 'a3', from: 'ak:chen', text: '我监督。', time: '11:38' },
      { id: 'a4', from: 'me', text: '……我看起来这么需要监督吗？', time: '11:39' },
      { id: 'a5', from: 'system', kind: 'system', text: '我 已将 凯尔希 设为管理员', time: '11:40' }
    ]
  },
  {
    id: 's-mash',
    char: 'fgo:mash',
    owner: 'me',
    admins: ['fgo:mash'],
    unread: 0,
    time: '昨天',
    preview: '那就苹果炖菜！',
    messages: [
      { id: 'f1', from: 'fgo:mash', text: '前辈，晚饭想吃什么？', time: '18:02' },
      { id: 'f2', from: 'fgo:artoria', text: '若有炖菜，我可以帮忙。', time: '18:03' },
      { id: 'f3', from: 'fgo:jeanne', text: '我带了圣杯……不，是苹果。', time: '18:04' },
      { id: 'f4', from: 'me', text: '圣杯不能下锅。', time: '18:05' },
      { id: 'f5', from: 'fgo:mash', text: '那就苹果炖菜！', time: '18:05' }
    ]
  },
  {
    id: 's-furina',
    char: 'gi:furina',
    owner: 'me',
    admins: ['gi:neuvillette'],
    unread: 0,
    time: '昨天',
    preview: '……你到底是来喝茶还是来检查卫生的？',
    messages: [
      { id: 'u1', from: 'gi:furina', text: '今天的茶会，本大明星亲自出席。', time: '15:10' },
      { id: 'u2', from: 'gi:navia', text: '甜点是我带的，别抢。', time: '15:11' },
      { id: 'u3', from: 'gi:neuvillette', text: '请把水杯放回杯垫上。', time: '15:12' },
      { id: 'u4', from: 'gi:furina', text: '……你到底是来喝茶还是来检查卫生的？', time: '15:12' }
    ]
  },
  {
    id: 's-hina',
    char: 'ba:hina',
    owner: 'me',
    admins: ['ba:hina'],
    unread: 0,
    time: '周二',
    preview: '因为你们上周把风纪委员的牌子拆了。',
    messages: [
      { id: 'n1', from: 'ba:hina', text: '今日风纪检查，重点：便利屋。', time: '09:12' },
      { id: 'n2', from: 'ba:aru', text: '为什么是我们？', time: '09:13' },
      { id: 'n3', from: 'ba:mutsuki', text: '因为我们比较显眼？', time: '09:13' },
      { id: 'n4', from: 'ba:hina', text: '因为你们上周把风纪委员的牌子拆了。', time: '09:14' }
    ]
  },
  {
    id: 's-kafka',
    char: 'hsr:kafka',
    owner: 'me',
    admins: ['hsr:kafka'],
    unread: 0,
    time: '周二',
    preview: '刃，你的台词还是只有一个字。',
    messages: [
      { id: 'k1', from: 'hsr:kafka', text: '剧本更新了，各位看一下。', time: '22:40' },
      { id: 'k2', from: 'hsr:silverwolf', text: '我只看奖励关。', time: '22:41' },
      { id: 'k3', from: 'hsr:blade', text: '……', time: '22:42' },
      { id: 'k4', from: 'hsr:kafka', text: '刃，你的台词还是只有一个字。', time: '22:43' }
    ]
  },
  {
    id: 's-artoria',
    char: 'fgo:artoria',
    owner: 'me',
    admins: ['fgo:artoria'],
    unread: 0,
    time: '周一',
    preview: '……也就这个能入口。',
    messages: [
      { id: 'r1', from: 'fgo:gilgamesh', text: '杂种们，本王饿了。', time: '07:30' },
      { id: 'r2', from: 'fgo:artoria', text: '请排队。', time: '07:31' },
      { id: 'r3', from: 'fgo:musashi', text: '我带了乌冬面！', time: '07:32' },
      { id: 'r4', from: 'fgo:gilgamesh', text: '……也就这个能入口。', time: '07:33' }
    ]
  },
  {
    id: 's-ling',
    char: 'ak:ling',
    owner: 'me',
    admins: ['ak:nian'],
    unread: 0,
    time: '周一',
    preview: '你真无趣。',
    messages: [
      { id: 'l1', from: 'ak:ling', text: '老师，今日宜饮酒。', time: '11:20' },
      { id: 'l2', from: 'ak:nian', text: '宜放鞭炮。', time: '11:21' },
      { id: 'l3', from: 'ak:surtr', text: '宜烧厨房。', time: '11:22' },
      { id: 'l4', from: 'me', text: '不宜。', time: '11:23' },
      { id: 'l5', from: 'ak:ling', text: '你真无趣。', time: '11:24' }
    ]
  }
];


/* Altalk 是手动分镜编辑器：消息由用户以「我 / 角色 / 剧情卡」的身份写出来，
   不做自动回复。以后接 AI 时，再单独加生成模块。 */

const EMOJIS = ['🎀', '🌙', '✨', '🍰', '🎮', '☕', '🌸', '🎧', '🍡', '💫', '📚', '🐱', '🎆', '🧋', '🫧', '🎯', '🍩', '🌊', '🕊️', '💌', '🧸', '🪄'];

const STARTERS = ['在吗？', '今天过得怎么样？', '要不要一起出去走走？'];
