/* ============================================================
   Altalk · preview app
   纯原生 JS，无构建步骤。
   ============================================================ */
(function () {
  'use strict';

  const STORAGE_KEY = 'altalk.preview.v1';
  const AUTH_KEY = 'altalk.auth.v1';
  // 2 = 群主默认是“我”，角色只能做名义群主；旧数据加载时统一迁移过来。
  const OWNER_MODEL = 2;
  const ACCOUNTS_KEY = 'altalk.accounts.v1';
  const CHRS_URL = 'https://chrs.kai-dian.com/login';
  const DEMO_CODE = '123456';
  // Local CHRS integration. Override before this script if the ports change.
  const CHRS_FRONT = window.ALTALK_CHRS_FRONT || 'http://127.0.0.1:5173';
  const CHRS_API = window.ALTALK_CHRS_API || 'http://127.0.0.1:5050/api';
  const CHRS_CLIENT_ID = 'altalk';
  const OAUTH_STATE_KEY = 'altalk.oauth.state';
  const OAUTH_VERIFIER_KEY = 'altalk.oauth.verifier';
  const redirectUri = () => window.location.origin + window.location.pathname;

  // SchaleDB is the source of truth for Blue Archive. Drop the old hand-written
  // BA rows (including roster-more's placeholders) and merge the generated set.
  if (Array.isArray(window.BA_CHARACTERS) && window.BA_CHARACTERS.length) {
    const nonBa = CHARACTERS.filter((c) => c.game !== 'ba');
    CHARACTERS.length = 0;
    CHARACTERS.push(...nonBa, ...window.BA_CHARACTERS);
  }

  const GAME_MAP = Object.fromEntries(GAMES.map((g) => [g.id, g]));
  const CHAR_MAP = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));
  const TABS = [
    { id: 'private', icon: 'i-chat', label: '群聊' },
    { id: 'discover', icon: 'i-users', label: '联系人' },
    { id: 'friends', icon: 'i-user-plus', label: '好友' },
    { id: 'space', icon: 'i-compass', label: '空间' },
    { id: 'me', icon: 'i-user', label: '我' }
  ];

  const AI_CONFIG_KEY = 'altalk.ai.v1';
  const AI_DEFAULT_ENDPOINT = 'http://127.0.0.1:5190/api/chat';
  const AI_DEFAULT_BASE = 'https://api.deepseek.com';
  const AI_DEFAULT_MODEL = 'deepseek-chat';
  const AI_PRESETS = {
    deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' },
    'agnes-intl': { label: 'Agnes · 海外源（国际站）', baseUrl: 'https://apihub.agnes-ai.com/v1', model: 'agnes-2.5-flash' },
    'agnes-cn': { label: 'Agnes · 国内源（国内站）', baseUrl: 'https://api.agnes-ai.cn/v1', model: 'agnes-2.5-flash' },
    openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' }
  };

  // 旧版“聊天”里的一对一会话，现在变成群聊。成员和群名写在这里。
  const GROUP_META = {
    'gi:hutao': { title: '往生堂今天也很忙', members: ['gi:hutao', 'gi:zhongli'] },
    'ba:hoshino': { title: '阿拜多斯对策委员会', members: ['ba:hoshino', 'ba:shiroko', 'ba:serika'] },
    'hsr:march7': { title: '星穹列车值班群', members: ['hsr:march7', 'hsr:danheng', 'hsr:himeko'] },
    'ak:amiya': { title: '罗德岛调度', members: ['ak:amiya', 'ak:kaltsit', 'ak:chen'] },
    'fgo:mash': { title: '迦勒底休息室', members: ['fgo:mash', 'fgo:artoria', 'fgo:jeanne'] },
    'gi:furina': { title: '枫丹茶会', members: ['gi:furina', 'gi:neuvillette', 'gi:navia'] },
    'ba:hina': { title: '格黑娜风纪群', members: ['ba:hina', 'ba:aru', 'ba:mutsuki'] },
    'hsr:kafka': { title: '星核猎手', members: ['hsr:kafka', 'hsr:silverwolf', 'hsr:blade'] },
    'fgo:artoria': { title: '圆桌饭桌', members: ['fgo:artoria', 'fgo:gilgamesh', 'fgo:musashi'] },
    'ak:ling': { title: '岁岁平安', members: ['ak:ling', 'ak:nian', 'ak:surtr'] }
  };

  function defaultAiConfig() {
    return { endpoint: AI_DEFAULT_ENDPOINT, key: '', baseUrl: AI_DEFAULT_BASE, model: AI_DEFAULT_MODEL, keys: {} };
  }

  function normalizeAiBase(value) {
    return String(value || '').trim().replace(/\/+$/, '');
  }

  function aiKeyFor(baseUrl) {
    const key = normalizeAiBase(baseUrl);
    const keys = (state.ai && state.ai.keys) || {};
    return keys[key] || (state.ai && normalizeAiBase(state.ai.baseUrl) === key ? state.ai.key : '') || '';
  }

  function loadAiConfig() {
    try {
      const raw = JSON.parse(localStorage.getItem(AI_CONFIG_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return defaultAiConfig();
      const baseUrl = normalizeAiBase(raw.baseUrl) || AI_DEFAULT_BASE;
      const keys = {};
      if (raw.keys && typeof raw.keys === 'object') {
        Object.keys(raw.keys).forEach((k) => {
          if (typeof raw.keys[k] === 'string' && raw.keys[k]) keys[normalizeAiBase(k)] = raw.keys[k];
        });
      }
      if (raw.key) keys[baseUrl] = String(raw.key);
      return {
        endpoint: String(raw.endpoint || AI_DEFAULT_ENDPOINT).trim() || AI_DEFAULT_ENDPOINT,
        key: String(raw.key || ''),
        baseUrl,
        model: String(raw.model || AI_DEFAULT_MODEL).trim() || AI_DEFAULT_MODEL,
        keys
      };
    } catch (e) {
      return defaultAiConfig();
    }
  }

  function normalizeSession(s) {
    if (!s || typeof s !== 'object') return null;
    const meta = GROUP_META[s.char] || {};
    const kind = s.kind === 'private' ? 'private' : 'group';
    const members = (Array.isArray(s.members) && s.members.length ? s.members : meta.members || [s.char]).filter((id) => CHAR_MAP[id]);
    if (!members.length) return null;
    const session = {
      ...s,
      kind,
      char: CHAR_MAP[s.char] ? s.char : members[0],
      members,
      title: String(s.title || (kind === 'group' ? meta.title || CHAR_MAP[members[0]].name + '的群聊' : CHAR_MAP[members[0]].name)),
      messages: Array.isArray(s.messages) ? s.messages.map((m) => ({ ...m, from: m.from === 'them' ? members[0] : m.from })) : []
    };
    if (kind === 'private') {
      session.members = [session.char];
      session.owner = 'me';
      session.admins = [];
      session.title = CHAR_MAP[session.char] ? CHAR_MAP[session.char].name : session.title;
    } else {
      session.owner =
        session.owner === 'me' ? 'me' : CHAR_MAP[session.owner] && members.includes(session.owner) ? session.owner : 'me';
      session.admins = (Array.isArray(session.admins) ? session.admins : []).filter(
        (id) => id !== session.owner && CHAR_MAP[id] && members.includes(id)
      );
      session.hideRoleNotices = s.hideRoleNotices === true;
    }
    return session;
  }

  const seed = () => JSON.parse(JSON.stringify(CHAT_SEED)).map(normalizeSession).filter(Boolean);

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const esc = (v) =>
    String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const uid = () => Math.random().toString(36).slice(2, 9);
  const pad = (n) => String(n).padStart(2, '0');
  const nowTime = () => {
    const d = new Date();
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  };

  const state = {
    tab: 'private',
    filter: 'all',
    query: '',
    activeId: null,
    sessions: [],
    modal: null,
    pickerGame: 'all',
    pickerQuery: '',
    menu: null,
    drafts: {},
    mobileChat: false,
    themeFollow: true,
    showGameTag: true,
    speaker: 'me',
    profileName: '我',
    authUser: null,
    nameOverride: null,
    renameSync: true,
    renameSaving: false,
    renameError: '',
    ai: defaultAiConfig(),
    aiBusy: null,
    groupSelected: [],
    groupGame: 'all',
    groupQuery: '',
    groupName: '',
    groupError: '',
    groupAddSelected: [],
    groupAddGame: 'all',
    groupAddQuery: '',
    privateSection: 'groups',
    skins: {},
    seedVersion: 0,
    recording: null,
    replayInterval: 3000,
    videoSessionId: null,
    videoHead: 0,
    videoTail: 0,
    videoStyle: 'momotalk',
    editMsgId: null,
    deleteMsgId: null,
    editMsgText: '',
    editMsgError: '',
    groupRenameValue: '',
    groupRenameError: '',
    memberAddActor: 'me',
    memberAddSelected: [],
    memberAddGame: 'all',
    memberAddQuery: '',
    memberKickActor: 'me',
    memberKickTarget: '',
    infoId: null,
    uiStyle: 'momotalk',
    cards: {},
    cardRole: 'user',
    cardPending: [],
    cardLoaded: false,
    cardError: '',
    cardBrowseQuery: '',
    cardBrowseGame: 'all',
    cardTab: 'browse',
    cardCharId: null,
    cardEdit: null,
    cardEditError: '',
    cardEditBusy: false,
    cardReviewBusy: false,
    social: {
      loaded: false,
      loading: false,
      error: '',
      section: 'friends',
      overview: null,
      users: [],
      searchFor: '',
      searchBusy: false,
      searchError: '',
      activeFriendId: null,
      messages: [],
      messagesLoading: false,
      messagesError: '',
      messagesFor: null,
      messagesReq: 0,
      messagesFetching: false,
      draft: '',
      busy: false
    },
    space: {
      loaded: false,
      loading: false,
      error: '',
      filter: 'all',
      posts: [],
      total: 0,
      activePostId: null
    },
    publish: {
      title: '',
      body: '',
      cover: '',
      sourceNote: '',
      pickerOpen: false,
      pickerSessionId: null,
      pickerIds: [],
      attachSessionId: '',
      attachIds: [],
      busy: false,
      error: ''
    }
  };

  let socialPollTimer = null;
  let toastTimer = null;

  let refreshTimer = null;

  const authState = {
    mode: 'login',
    email: '',
    name: '',
    error: '',
    loading: false,
    codeSent: false,
    countdown: 0,
    chrsModal: false
  };
  let authCodeTimer = null;

  /* ---------------- persistence ---------------- */
  function save() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          sessions: state.sessions,
          activeId: state.activeId,
          tab: state.tab,
          filter: state.filter,
          themeFollow: state.themeFollow,
          showGameTag: state.showGameTag,
          profileName: state.profileName,
          nameOverride: state.nameOverride,
          skins: state.skins,
          seedVersion: state.seedVersion,
          ownerModel: OWNER_MODEL,
          uiStyle: state.uiStyle
        })
      );
    } catch (e) {
      /* ignore quota errors in preview */
    }
  }

  function load() {
    let data = null;
    try {
      data = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    } catch (e) {
      data = null;
    }
    if (data && Array.isArray(data.sessions) && data.sessions.length) {
      state.sessions = data.sessions.map(normalizeSession).filter(Boolean);
      state.activeId = data.activeId || null;
      state.tab = TABS.some((t) => t.id === data.tab) ? data.tab : 'private';
      state.filter = data.filter || 'all';
      state.themeFollow = data.themeFollow !== false;
      state.showGameTag = data.showGameTag !== false;
      state.profileName = String(data.profileName || '').trim() || '我';
      state.skins = data.skins && typeof data.skins === 'object' && !Array.isArray(data.skins) ? data.skins : {};
      const override = data.nameOverride;
      if (override && typeof override.name === 'string' && override.name.trim()) {
        state.nameOverride = { uuid: String(override.uuid || ''), name: override.name.trim().slice(0, 12) };
      }
      const oldSeedVersion = Number(data.seedVersion || 0);
      const currentSeedVersion = Number(typeof SEED_VERSION === 'number' ? SEED_VERSION : 1);
      if (oldSeedVersion !== currentSeedVersion) {
        const fresh = seed();
        if (oldSeedVersion >= 3) {
          // 3 → 4：只补充新增的种子群聊，已有会话和用户的修改都保留。
          const have = new Set(state.sessions.map((s) => s.id));
          const additions = fresh.filter((s) => !have.has(s.id));
          state.sessions = [...additions, ...state.sessions];
        } else {
          const customGroups = state.sessions.filter((s) => s.kind === 'group' && /^g-/.test(s.id));
          const privateChats = state.sessions.filter((s) => s.kind === 'private');
          state.sessions = [...fresh, ...customGroups, ...privateChats];
        }
        state.seedVersion = currentSeedVersion;
      } else {
        state.seedVersion = oldSeedVersion;
      }
    } else {
      state.sessions = seed();
      state.seedVersion = Number(typeof SEED_VERSION === 'number' ? SEED_VERSION : 1);
    }
    if (Number((data && data.ownerModel) || 0) < OWNER_MODEL) {
      state.sessions.forEach((s) => {
        if (!isGroup(s)) return;
        s.owner = 'me';
        s.admins = (s.admins || []).filter((id) => CHAR_MAP[id] && s.members.includes(id));
      });
    }
    if (!state.sessions.some((s) => s.id === state.activeId)) {
      state.activeId = state.sessions[0] ? state.sessions[0].id : null;
    }
    state.ai = loadAiConfig();
    state.uiStyle = data && data.uiStyle === 'altalk' ? 'altalk' : 'momotalk';
    const savedReplay = Number(localStorage.getItem('altalk.replay.v2'));
    if (savedReplay >= 300 && savedReplay <= 10000) state.replayInterval = savedReplay;
  }

  /* ---------------- chat UI style ---------------- */
  const UI_STYLE_NAMES = { momotalk: 'Momotalk', altalk: 'Altalk' };

  function applyUiStyle() {
    if (typeof document === 'undefined' || !document.body) return;
    document.body.dataset.ui = state.uiStyle === 'altalk' ? 'altalk' : 'momotalk';
  }

  function setUiStyle(style) {
    const next = style === 'altalk' ? 'altalk' : 'momotalk';
    if (state.uiStyle === next) return;
    state.uiStyle = next;
    save();
    applyUiStyle();
    renderAll();
    toast('已切换到「' + UI_STYLE_NAMES[next] + '」UI 风格');
  }

  /* ---------------- model helpers ---------------- */
  const activeSession = () => state.sessions.find((s) => s.id === state.activeId) || null;
  const isGroup = (s) => !!s && s.kind !== 'private';
  const sessionOfChar = (charId) => state.sessions.find((s) => s.kind === 'private' && s.char === charId) || null;
  const membersOf = (s) => {
    if (!s) return [];
    const ids = isGroup(s) ? (Array.isArray(s.members) && s.members.length ? s.members : [s.char]) : [s.char];
    return ids.map((id) => CHAR_MAP[id]).filter(Boolean);
  };
  const charOf = (s) => (s ? CHAR_MAP[s.char] || membersOf(s)[0] || null : null);
  const gameOf = (c) => (c ? GAME_MAP[c.game] || GAMES[0] : GAMES[0]);
  const totalUnread = () => state.sessions.reduce((n, s) => n + (s.unread || 0), 0);
  const isSpecialSpeaker = (sp) => sp === 'story' || sp === 'choice' || sp === 'system';
  const profileInitial = () => String(state.profileName || '').trim().slice(0, 1) || '我';
  const groupSessions = () => state.sessions.filter((s) => isGroup(s));
  const privateSessions = () => state.sessions.filter((s) => !isGroup(s));
  const senderOf = (m, s) => (m.from === 'me' ? null : CHAR_MAP[m.from] || charOf(s));
  const speakerChar = (s) => {
    const sp = String(state.speaker || 'me');
    if (sp.indexOf('char:') === 0) return CHAR_MAP[sp.slice(5)] || charOf(s);
    return charOf(s);
  };
  const groupMemberText = (s) => membersOf(s).map((c) => c.name).join('、');
  const groupPeopleCount = (s) => (s && isGroup(s) ? membersOf(s).length + 1 : 0);
  const meLabel = () => state.profileName || '我';
  const groupRole = (s, id) =>
    !s ? 'member' : id === 'me' ? 'creator' : s.owner === id ? 'owner' : s.admins.includes(id) ? 'admin' : 'member';
  const groupRoleLabel = (s, id) =>
    ({ owner: '名义群主', admin: '管理员', member: '成员', creator: '群主' }[groupRole(s, id)]);
  const groupRoleBadge = (s, id) => `<span class="role-badge ${groupRole(s, id)}">${groupRoleLabel(s, id)}</span>`;
  const nominalOwnerName = (s) => (s && s.owner && s.owner !== 'me' && CHAR_MAP[s.owner] ? CHAR_MAP[s.owner].name : '');
  const groupAdminsText = (s) => (s && s.admins.length ? s.admins.map((id) => CHAR_MAP[id] && CHAR_MAP[id].name).filter(Boolean).join('、') : '暂无');
  const groupRoleSummary = (s) => {
    const nominal = nominalOwnerName(s);
    return `群主 ${meLabel()}${nominal ? ` · 名义群主 ${nominal}` : ''}${s && s.admins.length ? ` · 管理员 ${groupAdminsText(s)}` : ''}`;
  };
  // 添加成员不限于群主：谁在发言就记在谁名下；踢人/改名/管理员始终记在“我”名下。
  const groupActorName = (s) => {
    const sp = String(state.speaker || 'me');
    const id = sp.indexOf('char:') === 0 ? sp.slice(5) : '';
    if (id && s && Array.isArray(s.members) && s.members.includes(id) && CHAR_MAP[id]) return CHAR_MAP[id].name;
    return meLabel();
  };
  const groupCanManage = (s) => !!s && isGroup(s);
  // 群主 / 管理员变更提示：可整体隐藏，消息本身仍保留在会话里。
  const ROLE_NOTICE_RE = /设为管理员|取消了 .{1,12} 的管理员|名义群主|群主收回/;
  // kind === 'system' 下分两类：手动发送的「旁白」与群事件 / 角色变动等「系统消息」。
  // 旧存档没有标记，用文字特征把历史群事件归为系统消息，其余保留为旁白。
  const SYSTEM_NOTICE_RE = /创建了群聊|邀请 .{1,80}加入了群聊|将群名从|设为了?管理员|取消了 .{1,12} 的管理员|设为名义群主|把群主收回给自己|拉进了群|踢出了群|AI 回复失败/;
  const isSystemNotice = (m) => {
    if (!m || m.kind !== 'system') return false;
    if (m.narration === true) return false;
    if (m.notice === true || m.roleNotice === true) return true;
    return SYSTEM_NOTICE_RE.test(m.text || '');
  };
  const isNarration = (m) => !!m && m.kind === 'system' && !isSystemNotice(m);
  const isRoleNotice = (m) => !!m && m.kind === 'system' && (m.roleNotice === true || ROLE_NOTICE_RE.test(m.text || ''));
  const roleNoticesHidden = (s) => !!(s && s.hideRoleNotices);
  const visibleMessagesOf = (s) => {
    if (!s || !Array.isArray(s.messages)) return [];
    return roleNoticesHidden(s) ? s.messages.filter((m) => !isRoleNotice(m)) : s.messages;
  };

  function insertSession(s) {
    const idx = state.sessions.findIndex((x) => !x.pinned);
    if (idx === -1) state.sessions.push(s);
    else state.sessions.splice(idx, 0, s);
  }

  function previewText(s) {
    const list = visibleMessagesOf(s);
    const last = list[list.length - 1];
    if (!last) return '开始新的对话';
    if (last.kind === 'sticker') return '[贴图] ' + last.text;
    if (last.kind === 'image') return '[图片]';
    if (last.kind === 'story') return '[羁绊剧情] ' + last.title;
    if (last.kind === 'choice') return '[回复选项]';
    if (last.kind === 'system') return last.text;
    return last.text || '';
  }

  /* ---------------- fragments ---------------- */
  function skinSets(c) {
    const sets = (window.BA_SKIN_SETS && window.BA_SKIN_SETS[c.id]) || [];
    return Array.isArray(sets) ? sets : [];
  }

  function skinFor(c) {
    const sets = skinSets(c);
    if (!sets.length) return { id: 'default', name: '默认', img: c.img || '' };
    return sets.find((s) => s.id === state.skins[c.id]) || sets[0];
  }

  function avatarHTML(c, cls, opts) {
    const g = gameOf(c);
    const o = opts || {};
    const currentSkin = skinFor(c);
    const img = (currentSkin && currentSkin.img) || c.img || '';
    const hasSkin = skinSets(c).length > 1;
    return `<span class="avatar ${cls || ''} ${g.id === 'pjsk' ? 'crop-top' : ''}" style="--gc:${g.color};--gc-soft:${g.soft};--gc-header:${g.header}" data-char="${esc(c.id)}" data-skin="${esc(currentSkin.id)}"${hasSkin ? ' data-has-skin="1"' : ''} title="${esc(c.name + (currentSkin.id !== 'default' ? ' · ' + currentSkin.name : ''))}">
      <span class="initial">${esc(c.name.slice(0, 1))}</span>
      ${img ? `<img src="${img}" alt="${esc(c.name)}" loading="lazy" draggable="false">` : ''}
      ${currentSkin.id !== 'default' ? `<span class="skin-mark">${esc(currentSkin.name.slice(0, 2))}</span>` : ''}
      ${o.dot ? `<span class="gdot" style="--gc:${g.color}"></span>` : ''}
      ${o.presence ? '<span class="presence"></span>' : ''}
    </span>`;
  }

  function gameLabel(g) {
    if (g.id === 'ba') return '蔚蓝';
    if (g.id === 'hsr') return '星铁';
    if (g.id === 'fgo') return 'FGO';
    if (g.id === 'ak') return '方舟';
    if (g.id === 'mc') return 'MC';
    if (g.id === 'pjsk') return 'PJSK';
    if (g.id === 'anime') return '番剧';
    if (g.id === 'vocaloid') return 'Vocaloid';
    if (g.id === 'th') return '东方';
    if (g.id === 'wine') return '酒诡';
    return g.name;
  }

  function icon(id, cls) {
    return `<svg class="icon ${cls || ''}"><use href="#${id}"/></svg>`;
  }

  /* ---------------- rail / tabbar ---------------- */
  function renderRail() {
    const unread = totalUnread();
    $('#rail').innerHTML = `
      <button class="rail-me" data-action="tab" data-tab="me" title="${esc(state.profileName)}" aria-label="我的">${esc(profileInitial())}</button>
      <div class="rail-sep"></div>
      <div class="rail-nav">
        ${TABS.map(
          (t) => `<button class="rail-btn ${state.tab === t.id ? 'active' : ''}" data-action="tab" data-tab="${t.id}" title="${t.label}" aria-label="${t.label}">
            ${icon(t.icon)}
            ${t.id === 'private' && unread ? `<span class="badge">${unread > 99 ? '99+' : unread}</span>` : ''}
          </button>`
        ).join('')}
      </div>
      <div class="rail-bottom">
        <button class="rail-btn" data-action="about" title="关于" aria-label="关于">${icon('i-settings')}</button>
      </div>`;
  }

  function renderTabbar() {
    const unread = totalUnread();
    $('#tabbar').innerHTML = `<div class="tabbar-inner">${TABS.map(
      (t) => `<button class="tab-item ${state.tab === t.id ? 'active' : ''}" data-action="tab" data-tab="${t.id}">
        ${icon(t.icon)}
        <span>${t.label}</span>
        ${t.id === 'private' && unread ? `<span class="badge">${unread > 99 ? '99+' : unread}</span>` : ''}
      </button>`
    ).join('')}</div>`;
  }

  /* ---------------- list pane ---------------- */
  function chipsHTML() {
    const all = `<button class="chip ${state.filter === 'all' ? 'active' : ''}" data-action="filter" data-game="all" style="--gc:#b9bfc9"><span class="dot"></span>全部</button>`;
    return (
      all +
      GAMES.map(
        (g) =>
          `<button class="chip ${state.filter === g.id ? 'active' : ''}" data-action="filter" data-game="${g.id}" style="--gc:${g.color}"><span class="dot"></span>${esc(gameLabel(g))}</button>`
      ).join('')
    );
  }

  function renderListPane() {
    const pane = $('#listPane');
    if (state.tab === 'private') {
      pane.innerHTML = `
        <div class="pane-head">
          <div class="pane-title-row">
            <h1 class="pane-title">群聊<span class="pane-count">${groupSessions().length} 个群</span></h1>
            <div class="pane-actions">
              <button class="icon-btn" data-action="new-chat" aria-label="新建群聊" title="新建群聊">${icon('i-plus')}</button>
            </div>
          </div>
          <label class="search">
            ${icon('i-search')}
            <input id="searchInput" type="text" placeholder="搜索群聊或消息" autocomplete="off" spellcheck="false">
            <kbd class="kbd">Ctrl K</kbd>
          </label>
          <div class="chips">${chipsHTML()}</div>
        </div>
        <div class="pane-scroll" id="paneScroll"></div>`;
    } else if (state.tab === 'discover') {
      pane.innerHTML = `
        <div class="pane-head">
          <div class="pane-title-row">
            <h1 class="pane-title">联系人<span class="pane-count">${CHARACTERS.length} 位角色</span></h1>
          </div>
          <label class="search">
            ${icon('i-search')}
            <input id="searchInput" type="text" placeholder="搜索角色、阵营或作品" autocomplete="off" spellcheck="false">
            <kbd class="kbd">Ctrl K</kbd>
          </label>
          <div class="chips">${chipsHTML()}</div>
        </div>
        <div class="pane-scroll" id="paneScroll"></div>`;
    } else if (state.tab === 'friends') {
      const counts = (state.social.overview && state.social.overview.counts) || {};
      pane.innerHTML = `
        <div class="pane-head">
          <div class="pane-title-row">
            <h1 class="pane-title">好友<span class="pane-count" id="socialCountText">${counts.friends || 0} 位好友 · ${counts.followers || 0} 粉丝</span></h1>
            <div class="pane-actions">
              <button class="icon-btn" data-action="social-refresh" aria-label="刷新好友" title="刷新好友">${icon('i-refresh')}</button>
            </div>
          </div>
          <label class="search">
            ${icon('i-search')}
            <input id="searchInput" type="text" placeholder="搜索 CHRS 用户（名字 / 邮箱 / UUID）" autocomplete="off" spellcheck="false">
            <kbd class="kbd">Ctrl K</kbd>
          </label>
          <div class="chips social-tabs" id="socialTabs">${socialSectionChipsHTML()}</div>
        </div>
        <div class="pane-scroll" id="paneScroll"></div>`;
    } else if (state.tab === 'space') {
      pane.innerHTML = `
        <div class="pane-head">
          <div class="pane-title-row">
            <h1 class="pane-title">空间<span class="pane-count" id="spaceCountText">${state.space.total || 0} 篇</span></h1>
            <div class="pane-actions">
              <button class="btn-publish" data-action="publish-post">${icon('i-plus')}<span>发布</span></button>
              <button class="icon-btn" data-action="space-refresh" aria-label="刷新空间" title="刷新空间">${icon('i-refresh')}</button>
            </div>
          </div>
          <label class="search">
            ${icon('i-search')}
            <input id="searchInput" type="text" placeholder="搜索空间内容或作者" autocomplete="off" spellcheck="false">
            <kbd class="kbd">Ctrl K</kbd>
          </label>
          <div class="chips">
            <button class="chip ${state.space.filter === 'all' ? 'active' : ''}" data-action="space-filter" data-filter="all" style="--gc:#b9bfc9"><span class="dot"></span>全部</button>
            <button class="chip ${state.space.filter === 'mine' ? 'active' : ''}" data-action="space-filter" data-filter="mine" style="--gc:#3b6ef6"><span class="dot"></span>我的</button>
          </div>
        </div>
        <div class="pane-scroll" id="paneScroll"></div>`;
    } else {
      pane.innerHTML = `
        <div class="pane-head">
          <div class="pane-title-row"><h1 class="pane-title">我</h1></div>
        </div>
        <div class="pane-scroll" id="paneScroll"></div>`;
    }

    bindSearch();
    renderListContent();
  }

  function bindSearch() {
    const input = $('#searchInput');
    if (!input) return;
    input.value = state.query;
    input.addEventListener('input', () => {
      state.query = input.value;
      renderListContent();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        state.query = '';
        input.value = '';
        renderListContent();
        input.blur();
      }
    });
  }

  function groupAvatarHTML(s, cls) {
    const members = membersOf(s).slice(0, 2);
    return `<span class="group-av ${cls || ''}">${members
      .map((c, i) => `<span class="group-face g${i}" style="--gc:${gameOf(c).color};--gc-soft:${gameOf(c).soft};--gc-header:${gameOf(c).header}">${avatarHTML(c, 'av-32')}</span>`)
      .join('')}</span>`;
  }

  function renderListContent() {
    const scroller = $('#paneScroll');
    if (!scroller) return;

    if (state.tab === 'private') {
      const q = state.query.trim().toLowerCase();
      const groups = groupSessions().filter((s) => {
        if (state.filter !== 'all' && !membersOf(s).some((c) => c.game === state.filter)) return false;
        if (!q) return true;
        return [s.title, s.preview, ...membersOf(s).map((c) => c.name), ...membersOf(s).flatMap((c) => [c.tag, gameOf(c).name])].some((v) =>
          String(v || '').toLowerCase().includes(q)
        );
      });

      if (!groups.length) {
        scroller.innerHTML = emptyListHTML('没有找到群聊', q ? '换个关键词，或者去联系人里搜一搜。' : '还没有群聊，点右上角新建一个群聊。');
        return;
      }

      let html = `<div class="group-label"><span class="gdot-mini" style="--gc:#8E7CF0"></span>群聊 · 无 AI<span class="count">${groups.length}</span></div>`;
      html += groups
        .map((s) => {
          const c = charOf(s);
          const g = gameOf(c);
          const last = s.messages[s.messages.length - 1];
          const sender = last ? senderOf(last, s) : null;
          const prefix = sender ? sender.name + '：' : '';
          const badge = s.unread && s.id !== state.activeId ? `<span class="badge">${s.unread > 99 ? '99+' : s.unread}</span>` : '';
          return `<button class="chat-row group-row ${s.id === state.activeId ? 'active' : ''}" data-action="open-chat" data-id="${s.id}" style="--gc:${g.color}">
            ${groupAvatarHTML(s)}
            <span class="row-main">
              <span class="row-top">
                <span class="row-name">${esc(s.title)}</span>
                <span class="row-time">${esc(s.time || '')}</span>
              </span>
              <span class="row-bot">
                <span class="row-preview">${esc(prefix + (s.preview || previewText(s)))}</span>
                ${badge}
              </span>
            </span>
          </button>`;
        })
        .join('');
      html += `<div class="contact-sub">共 ${groups.length} 个群聊，群聊里没有 AI，所有台词都手动选择身份发送。</div>`;
      scroller.innerHTML = html;
      return;
    }

    if (state.tab === 'discover') {
      const q = state.query.trim().toLowerCase();
      let html = '';
      GAMES.forEach((g) => {
        if (state.filter !== 'all' && state.filter !== g.id) return;
        const list = CHARACTERS.filter((c) => {
          if (c.game !== g.id) return false;
          if (!q) return true;
          return [c.name, c.tag, g.name, g.en, c.section].some((v) => String(v || '').toLowerCase().includes(q));
        });
        if (!list.length) return;
        const sections = new Map();
        list.forEach((c) => {
          const label = c.section || g.name;
          if (!sections.has(label)) sections.set(label, []);
          sections.get(label).push(c);
        });
        sections.forEach((items, label) => {
          html += `<div class="group-label" style="--gc:${g.color}"><span class="gdot-mini"></span>${esc(label)}<span class="count">${items.length}</span></div>`;
          html += items
            .map((c) => {
              const existing = sessionOfChar(c.id);
              const badge = existing && existing.unread ? `<span class="badge">${existing.unread > 99 ? '99+' : existing.unread}</span>` : '';
              const isAi = isAiAvailable(c);
              const tag = isAi ? '<span class="ai-tag">AI</span>' : '<span class="ai-tag soon">敬请期待</span>';
              return `<button class="contact-row ${isAi ? '' : 'is-soon'}" data-action="open-char" data-char="${c.id}">
                ${avatarHTML(c, 'sq av-40')}
                <span class="contact-main">
                  <span class="contact-name">${esc(c.name)}${tag}</span>
                  <span class="contact-tag">${esc(c.tag)}</span>
                </span>
                ${badge}
                <span class="add-mini" aria-hidden="true">${icon(isAi ? 'i-plus' : 'i-lock')}</span>
              </button>`;
            })
            .join('');
        });
      });

      if (!html) {
        scroller.innerHTML = emptyListHTML('没有找到联系人', '换个关键词，或切换游戏筛选。');
        return;
      }
      const aiCount = CHARACTERS.filter((c) => c.ai !== false).length;
      html += `<div class="contact-sub">${aiCount} 位角色可以 AI 私聊，其余 ${CHARACTERS.length - aiCount} 位敬请期待。群聊里没有 AI，所有台词都手动选择身份发送。</div>`;
      scroller.innerHTML = html;
      return;
    }
    if (state.tab === 'friends') {
      renderFriendsContent(scroller);
      return;
    }

    if (state.tab === 'space') {
      renderSpaceContent(scroller);
      return;
    }

    // me
    const auth = state.authUser || getAuth();
    const accountLabel = !auth ? '未登录' : auth.email || 'CHRS 账号';
    const providerBadge = auth ? '<span class="provider-badge">CHRS</span>' : '';
    const localBadge = state.nameOverride ? '<span class="provider-badge ghost">仅本地</span>' : '';
    scroller.innerHTML = `
      <button class="me-card" data-action="rename" title="点击修改名字">
        <span class="avatar av-52" style="--gc-soft:#FFE7EF;--gc-header:#A06A86">
          <span class="initial">${esc(profileInitial())}</span>
        </span>
        <span class="contact-main">
          <span class="me-name">${esc(state.profileName)}${providerBadge}${localBadge}</span>
          <span class="me-id">${esc(accountLabel)} · 点击修改名字</span>
        </span>
        <span class="add-mini" style="opacity:1;transform:none">${icon('i-edit')}</span>
      </button>
      <div class="me-stats">
        <div class="me-stat"><b>${GAMES.length}</b><span>个圈子</span></div>
        <div class="me-stat"><b>${CHARACTERS.length}</b><span>位角色</span></div>
        <div class="me-stat"><b>${state.sessions.length}</b><span>段对话</span></div>
      </div>
      <div class="section-gap"></div>
      <button class="settings-row" data-action="toggle-theme">
        <span class="settings-icon">${icon('i-spark')}</span>
        <span class="settings-label">跟随游戏配色</span>
        <span class="switch ${state.themeFollow ? 'on' : ''}" role="switch" aria-checked="${state.themeFollow}"></span>
      </button>
      <button class="settings-row" data-action="toggle-tag">
        <span class="settings-icon">${icon('i-book')}</span>
        <span class="settings-label">显示作品标签</span>
        <span class="switch ${state.showGameTag ? 'on' : ''}" role="switch" aria-checked="${state.showGameTag}"></span>
      </button>
      <div class="section-gap"></div>
      <label class="settings-row settings-range" for="replayIntervalSetting">
        <span class="settings-icon">${icon('i-play')}</span>
        <span class="settings-label">视频间隔</span>
        <input id="replayIntervalSetting" class="settings-input" type="number" min="300" max="10000" step="100"
          value="${state.replayInterval}" inputmode="numeric" aria-label="视频间隔毫秒">
        <span class="settings-unit">毫秒 / 条</span>
      </label>
      <div class="section-gap"></div>
      <div class="settings-row">
        <span class="settings-icon">${icon('i-user')}</span>
        <span class="settings-label">当前账号</span>
        <span class="settings-value account-value" title="${esc(accountLabel)}">${esc(accountLabel)}</span>
      </div>
      <div class="settings-row">
        <span class="settings-icon">${icon('i-lock')}</span>
        <span class="settings-label">身份权限</span>
        <span class="settings-value">${esc(roleLabel(state.cardRole))}</span>
      </div>
      <button class="settings-row" data-action="open-cards">
        <span class="settings-icon">${icon('i-book')}</span>
        <span class="settings-label">角色卡库${state.cardPending.length && isSuperAdmin() ? `（${state.cardPending.length} 条待审核）` : ''}</span>
        <span class="settings-value">${state.cardRole === 'super_admin' ? '可审核' : state.cardRole === 'admin' ? '可编辑' : '可查看'}</span>
        ${icon('i-chevron', 'chev')}
      </button>
      <button class="settings-row danger" data-action="logout">
        <span class="settings-icon">${icon('i-logout')}</span>
        <span class="settings-label">退出登录</span>
        ${icon('i-chevron', 'chev')}
      </button>
      <div class="section-gap"></div>
      <button class="settings-row" data-action="ai-settings">
        <span class="settings-icon">${icon('i-sparkles')}</span>
        <span class="settings-label">AI 接口</span>
        <span class="settings-value">${state.ai.key ? 'Key 已填' : '本机代理'}</span>
        ${icon('i-chevron', 'chev')}
      </button>
      <button class="settings-row" data-action="sources">
        <span class="settings-icon">${icon('i-gamepad')}</span>
        <span class="settings-label">游戏数据源</span>
        <span class="settings-value">${GAMES.length} 款</span>
        ${icon('i-chevron', 'chev')}
      </button>
      <button class="settings-row" data-action="about">
        <span class="settings-icon">${icon('i-info')}</span>
        <span class="settings-label">关于 Altalk</span>
        <span class="settings-value">0.9.6</span>
        ${icon('i-chevron', 'chev')}
      </button>
      <button class="settings-row danger" data-action="reset">
        <span class="settings-icon">${icon('i-refresh')}</span>
        <span class="settings-label">重置预览数据</span>
        ${icon('i-chevron', 'chev')}
      </button>
      <div class="contact-sub" style="padding-top:14px">账号、对话与设置只保存在本机浏览器，清除站点数据会一并删除。</div>`;
  }

  function emptyListHTML(title, sub) {
    return `<div class="chat-empty" style="padding:56px 24px;min-height:auto">
      <span style="width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:#F4F5F7;color:#9AA0A8">${icon('i-search')}</span>
      <h3>${esc(title)}</h3>
      <p>${esc(sub)}</p>
    </div>`;
  }

  /* ---------------- friends & space ---------------- */
  const CHRS_ORIGIN = CHRS_API.replace(/\/api\/?$/, '');
  const SOCIAL_PREFIX = '/altalk/social';

  function socialApi(path, options) {
    return cardApi(SOCIAL_PREFIX + path, options);
  }

  function socialUserAvatar(user, cls) {
    const initial = esc(((user && user.name) || '?').slice(0, 1));
    const img = user && user.avatar_path ? `<img src="${esc(CHRS_ORIGIN + '/storage/' + user.avatar_path)}" alt="" loading="lazy">` : '';
    return `<span class="avatar ${cls || 'av-40'} social-avatar"><span class="initial">${initial}</span>${img}</span>`;
  }

  function socialBadgeHTML(user) {
    if (!user || !user.badge) return '';
    const map = { contributor: 'Contributor', supporter: 'Contributor', super_admin: '总管理员', admin: '管理员' };
    const titles = { contributor: '爱发电 Contributor', supporter: '站长授予 Contributor', super_admin: 'Altalk 总管理员', admin: 'Altalk 管理员' };
    return `<span class="social-badge ${esc(user.badge)}" title="${esc(titles[user.badge] || '')}">${esc(map[user.badge] || user.badge)}</span>`;
  }

  function formatSocialTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
      return pad(d.getHours()) + ':' + pad(d.getMinutes());
    }
    if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`;
    return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
  }

  function excerptText(text, max) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max) + '…' : s;
  }

  function publishTextOf(m) {
    if (!m) return '';
    if (m.kind === 'choice' && Array.isArray(m.options)) return m.options.join(' / ');
    if (m.kind === 'story') return m.title || m.text || '';
    return m.text || '';
  }

  function socialSectionChipsHTML() {
    const c = (state.social.overview && state.social.overview.counts) || {};
    const items = [
      ['friends', '好友', c.friends],
      ['following', '关注', c.following],
      ['followers', '粉丝', c.followers],
      ['requests', '请求', c.incoming_requests]
    ];
    return items
      .map(
        ([id, label, n]) =>
          `<button class="chip ${state.social.section === id ? 'active' : ''}" data-action="social-section" data-section="${id}">${label}${
            n ? ` <span class="chip-count">${n}</span>` : ''
          }</button>`
      )
      .join('');
  }

  function ensureSocialLoaded() {
    if (!state.authUser) return;
    if (!state.social.loaded && !state.social.loading) loadSocialOverview();
  }

  function loadSocialOverview(silent, force) {
    if (!state.authUser) return Promise.resolve();
    if (state.social.loading && !force) return Promise.resolve();
    const reqId = (state.social.reqId = (state.social.reqId || 0) + 1);
    state.social.loading = true;
    if (!silent) {
      state.social.error = '';
      if (state.tab === 'friends') renderListContent();
    }
    return socialApi('/overview')
      .then((data) => {
        if (reqId !== state.social.reqId) return;
        state.social.overview = data;
        state.social.loaded = true;
        state.social.error = '';
      })
      .catch((err) => {
        if (reqId !== state.social.reqId) return;
        state.social.error = (err && err.message) || '好友加载失败';
      })
      .then(() => {
        if (reqId !== state.social.reqId) return;
        state.social.loading = false;
        refreshSocialViews();
      });
  }

  function refreshSocialViews() {
    if (state.tab === 'friends') {
      const counts = (state.social.overview && state.social.overview.counts) || {};
      const cnt = $('#socialCountText');
      if (cnt) cnt.textContent = `${counts.friends || 0} 位好友 · ${counts.followers || 0} 粉丝`;
      const tabs = $('#socialTabs');
      if (tabs) tabs.innerHTML = socialSectionChipsHTML();
      const sc = $('#paneScroll');
      const top = sc ? sc.scrollTop : 0;
      renderListContent();
      const sc2 = $('#paneScroll');
      if (sc2) sc2.scrollTop = top;
      if (!state.social.activeFriendId) renderDetail();
    } else if (state.tab === 'space') {
      const cnt = $('#spaceCountText');
      if (cnt) cnt.textContent = `${state.space.total || 0} 篇`;
      renderListContent();
      if (!state.space.activePostId) renderDetail();
    } else if (state.tab === 'me') {
      renderListContent();
    }
  }

  function loadSpace(silent, force) {
    if (!state.authUser) return Promise.resolve();
    if (state.space.loading && !force) return Promise.resolve();
    if (state.space.loaded && !force) return Promise.resolve();
    const reqId = (state.space.reqId = (state.space.reqId || 0) + 1);
    state.space.loading = true;
    state.space.error = '';
    if (state.tab === 'space') renderListContent();
    const query = state.space.filter === 'mine' ? '?per_page=50&mine=1' : '?per_page=50';
    return socialApi('/posts' + query)
      .then((data) => {
        if (reqId !== state.space.reqId) return;
        const posts = Array.isArray(data.posts) ? data.posts : [];
        state.space.posts = posts;
        state.space.total = Number(data.total || posts.length);
        state.space.loaded = true;
        state.space.error = '';
        if (state.space.activePostId && !posts.some((p) => p.id === state.space.activePostId)) {
          state.space.activePostId = null;
        }
      })
      .catch((err) => {
        if (reqId !== state.space.reqId) return;
        state.space.error = (err && err.message) || '空间加载失败';
      })
      .then(() => {
        if (reqId !== state.space.reqId) return;
        state.space.loading = false;
        if (state.tab === 'space') {
          const cnt = $('#spaceCountText');
          if (cnt) cnt.textContent = `${state.space.total || 0} 篇`;
          renderListContent();
          renderDetail();
        } else if (state.tab === 'me') {
          renderListContent();
        }
      });
  }

  function searchSocialUsers(q) {
    state.social.searchFor = q;
    state.social.searchBusy = true;
    state.social.searchError = '';
    renderListContent();
    return socialApi('/users?q=' + encodeURIComponent(q))
      .then((data) => {
        if (state.social.searchFor !== q) return;
        state.social.users = Array.isArray(data.users) ? data.users : [];
      })
      .catch((err) => {
        if (state.social.searchFor !== q) return;
        state.social.searchError = (err && err.message) || '搜索失败';
        state.social.users = [];
      })
      .then(() => {
        if (state.social.searchFor !== q) return;
        state.social.searchBusy = false;
        if (state.tab === 'friends' && state.query.trim() === q) renderListContent();
      });
  }

  function socialActionButtonsHTML(u, opts) {
    const o = opts || {};
    const following = o.following !== undefined ? o.following : !!u.is_following;
    const friend = o.friend !== undefined ? o.friend : !!u.is_friend;
    const incomingId = o.incomingId !== undefined ? o.incomingId : u.incoming_request_id;
    const outgoingId = o.outgoingId !== undefined ? o.outgoingId : u.outgoing_request_id;
    if (o.requestIncoming) {
      return `<button class="social-mini primary" data-action="accept-friend" data-id="${incomingId}">接受</button>
        <button class="social-mini" data-action="decline-friend" data-id="${incomingId}">拒绝</button>`;
    }
    const parts = [];
    if (friend) {
      parts.push(`<button class="social-mini primary" data-action="open-social-chat" data-id="${u.id}">${icon('i-chat')}<span>私信</span></button>`);
      parts.push(`<button class="social-mini" data-action="unfriend" data-id="${u.id}">删除好友</button>`);
    } else if (incomingId) {
      parts.push(`<button class="social-mini primary" data-action="accept-friend" data-id="${incomingId}">接受</button>`);
    } else if (outgoingId) {
      parts.push('<span class="social-mini ghost">已申请</span>');
    } else {
      parts.push(`<button class="social-mini primary" data-action="add-friend" data-id="${u.id}">${icon('i-user-plus')}<span>加好友</span></button>`);
    }
    if (!friend) {
      parts.push(
        `<button class="social-mini ${following ? 'ghost' : 'follow'}" data-action="toggle-follow" data-id="${u.id}" data-follow="${following ? '1' : '0'}">${
          following ? '已关注' : '关注'
        }</button>`
      );
    }
    return parts.join('');
  }

  function socialUserRowHTML(u, opts) {
    const friend = (opts && opts.friend) || u.is_friend;
    return `<div class="social-user-row">
      ${socialUserAvatar(u, 'av-40')}
      <div class="social-user-main">
        <div class="social-user-name">${esc(u.name || '用户')}${socialBadgeHTML(u)}</div>
        <div class="social-user-sub">${esc(u.uuid ? 'UUID ' + u.uuid : 'CHRS 用户')}${friend ? ' · 好友' : ''}</div>
      </div>
      <div class="social-user-actions">${socialActionButtonsHTML(u, opts)}</div>
    </div>`;
  }

  function socialFriendRowHTML(f) {
    const lm = f.last_message;
    const preview = lm ? (lm.from_me ? '我：' : '') + lm.body : '打个招呼吧';
    return `<div class="chat-row social-friend-row ${state.social.activeFriendId === f.id ? 'active' : ''}">
      <button class="social-friend-main" data-action="open-social-chat" data-id="${f.id}">
        ${socialUserAvatar(f, 'av-40')}
        <span class="row-main">
          <span class="row-top"><span class="row-name">${esc(f.name || '用户')}${socialBadgeHTML(f)}</span><span class="row-time">${esc(formatSocialTime(lm && lm.created_at))}</span></span>
          <span class="row-bot"><span class="row-preview">${esc(excerptText(preview, 40))}</span>${f.unread ? `<span class="badge">${f.unread > 99 ? '99+' : f.unread}</span>` : ''}</span>
        </span>
      </button>
      <button class="social-row-del" data-action="unfriend" data-id="${f.id}" title="删除好友" aria-label="删除好友">${icon('i-trash')}</button>
    </div>`;
  }

  function renderFriendsContent(scroller) {
    const q = state.query.trim();
    if (q) {
      if (state.social.searchFor !== q && !state.social.searchBusy) searchSocialUsers(q);
      if (state.social.searchBusy || state.social.searchFor !== q) {
        scroller.innerHTML = `<div class="social-loading">正在搜索 CHRS 用户…</div>`;
        return;
      }
      if (state.social.searchError) {
        scroller.innerHTML = emptyListHTML('搜索失败', state.social.searchError);
        return;
      }
      const users = state.social.users || [];
      if (!users.length) {
        scroller.innerHTML = emptyListHTML('没有找到用户', '换个名字、邮箱或 UUID 试试。');
        return;
      }
      scroller.innerHTML =
        `<div class="group-label"><span class="gdot-mini"></span>CHRS 用户<span class="count">${users.length}</span></div>` +
        users.map((u) => socialUserRowHTML(u)).join('') +
        `<div class="contact-sub">点击「加好友」发送请求，通过后即可私信。关注不需要对方同意。</div>`;
      return;
    }
    if (!state.authUser) {
      scroller.innerHTML = emptyListHTML('未登录', '请使用 CHRS 账号登录。');
      return;
    }
    ensureSocialLoaded();
    if (!state.social.loaded && state.social.loading) {
      scroller.innerHTML = `<div class="social-loading">正在加载好友…</div>`;
      return;
    }
    if (state.social.error) {
      scroller.innerHTML = `<div class="chat-empty social-error"><h3>好友加载失败</h3><p>${esc(state.social.error)}</p><button class="btn-new" data-action="social-refresh">${icon('i-refresh')}<span>重试</span></button></div>`;
      return;
    }
    const ov = state.social.overview;
    if (!ov) {
      scroller.innerHTML = `<div class="social-loading">正在加载好友…</div>`;
      return;
    }
    const section = state.social.section;
    if (section === 'friends') {
      const friends = Array.isArray(ov.friends) ? ov.friends : [];
      if (!friends.length) {
        scroller.innerHTML = emptyListHTML('还没有好友', '在上方搜索 CHRS 用户，发送好友请求；通过后就可以在这里私信。');
        return;
      }
      scroller.innerHTML =
        `<div class="group-label"><span class="gdot-mini"></span>好友<span class="count">${friends.length}</span></div>` +
        friends.map(socialFriendRowHTML).join('') +
        `<div class="contact-sub">点击好友即可进入私信。好友之间才能收发私信。</div>`;
      return;
    }
    if (section === 'following') {
      const list = Array.isArray(ov.following) ? ov.following : [];
      const friendIds = new Set((ov.friends || []).map((f) => f.id));
      if (!list.length) {
        scroller.innerHTML = emptyListHTML('还没有关注的人', '搜索用户并点击「关注」。');
        return;
      }
      scroller.innerHTML =
        `<div class="group-label"><span class="gdot-mini"></span>我关注的<span class="count">${list.length}</span></div>` +
        list.map((u) => socialUserRowHTML(u, { following: true, friend: friendIds.has(u.id) })).join('');
      return;
    }
    if (section === 'followers') {
      const list = Array.isArray(ov.followers) ? ov.followers : [];
      const followingIds = new Set((ov.following || []).map((f) => f.id));
      const friendIds = new Set((ov.friends || []).map((f) => f.id));
      if (!list.length) {
        scroller.innerHTML = emptyListHTML('还没有粉丝', '别人关注你后会出现在这里。');
        return;
      }
      scroller.innerHTML =
        `<div class="group-label"><span class="gdot-mini"></span>我的粉丝<span class="count">${list.length}</span></div>` +
        list.map((u) => socialUserRowHTML(u, { following: followingIds.has(u.id), friend: friendIds.has(u.id) })).join('');
      return;
    }
    const incoming = Array.isArray(ov.incoming_requests) ? ov.incoming_requests : [];
    const outgoing = Array.isArray(ov.outgoing_requests) ? ov.outgoing_requests : [];
    let html = `<div class="group-label"><span class="gdot-mini"></span>收到的好友请求<span class="count">${incoming.length}</span></div>`;
    html += incoming.length
      ? incoming.map((r) => socialUserRowHTML(r.user, { requestIncoming: true, incomingId: r.id, friend: false, following: false })).join('')
      : `<div class="social-empty-line">没有新的好友请求。</div>`;
    html += `<div class="group-label" style="margin-top:16px"><span class="gdot-mini"></span>我发出的请求<span class="count">${outgoing.length}</span></div>`;
    html += outgoing.length
      ? outgoing.map((r) => socialUserRowHTML(r.user, { friend: false, following: false, outgoingId: r.id })).join('')
      : `<div class="social-empty-line">还没有发出的好友请求。</div>`;
    scroller.innerHTML = html;
  }

  function spaceCardHTML(p) {
    const cover = p.cover
      ? `<span class="space-cover"><img src="${esc(p.cover)}" alt="" loading="lazy"></span>`
      : `<span class="space-cover placeholder"><b>${esc((p.title || '空').slice(0, 1))}</b><span>Altalk Space</span></span>`;
    const attachTag = attachmentOfPost(p) ? '<span class="tag-attach">含二创附件</span>' : '';
    return `<button class="space-card ${state.space.activePostId === p.id ? 'active' : ''}" data-action="open-post" data-id="${p.id}">
      ${cover}
      <span class="space-card-body">
        <span class="space-card-title">${esc(p.title || '无标题')}</span>
        <span class="space-card-excerpt">${esc(excerptText(p.body, 72))}</span>
        <span class="space-card-meta">${socialUserAvatar(p.author, 'av-24')}<span class="space-author-name">${esc((p.author && p.author.name) || '未知作者')}</span>${socialBadgeHTML(p.author)}<span class="dotsep">·</span><span>${esc(formatSocialTime(p.created_at))}</span>${attachTag}${p.is_mine ? '<span class="tag-mine">我的</span>' : ''}</span>
      </span>
    </button>`;
  }

  function renderSpaceContent(scroller) {
    if (!state.authUser) {
      scroller.innerHTML = emptyListHTML('未登录', '请使用 CHRS 账号登录。');
      return;
    }
    if (!state.space.loaded && !state.space.loading) loadSpace();
    if (state.space.loading && !state.space.posts.length) {
      scroller.innerHTML = `<div class="social-loading">正在加载空间…</div>`;
      return;
    }
    if (state.space.error && !state.space.posts.length) {
      scroller.innerHTML = `<div class="chat-empty social-error"><h3>空间加载失败</h3><p>${esc(state.space.error)}</p><button class="btn-new" data-action="space-refresh">${icon('i-refresh')}<span>重试</span></button></div>`;
      return;
    }
    const q = state.query.trim().toLowerCase();
    const posts = (state.space.posts || []).filter((p) => {
      if (!q) return true;
      return [p.title, p.body, p.source_note, p.attachment && p.attachment.title, p.author && p.author.name].some((v) =>
        String(v || '').toLowerCase().includes(q)
      );
    });
    if (!posts.length) {
      scroller.innerHTML = emptyListHTML(
        q ? '没有找到内容' : state.space.filter === 'mine' ? '还没有发布过内容' : '空间还没有内容',
        q ? '换个关键词试试。' : '点击右上角「发布」，写下第一篇内容，或从对话里选一段。'
      );
      return;
    }
    scroller.innerHTML =
      `<div class="group-label"><span class="gdot-mini"></span>${state.space.filter === 'mine' ? '我的发布' : '全部动态'}<span class="count">${posts.length}</span></div>` +
      posts.map(spaceCardHTML).join('') +
      `<div class="contact-sub">共 ${state.space.total || posts.length} 篇内容。点击卡片阅读全文。</div>`;
  }

  function socialEmptyDetailHTML(iconId, title, sub, extra) {
    return `<div class="detail-empty social-detail-empty">
      <span class="brand-mark social-empty-mark">${icon(iconId)}</span>
      <h2>${esc(title)}</h2>
      <p>${esc(sub)}</p>
      ${extra || ''}
    </div>`;
  }

  function activeSocialFriend() {
    const id = state.social.activeFriendId;
    if (!id) return null;
    const ov = state.social.overview;
    const fromOv = ov && Array.isArray(ov.friends) ? ov.friends.find((f) => f.id === id) : null;
    if (fromOv) return fromOv;
    if (state.social.messagesFor && state.social.messagesFor.id === id) return state.social.messagesFor;
    return { id, name: '好友', badge: null, avatar_path: null };
  }

  function socialMessagesHTML() {
    if (state.social.messagesLoading && !state.social.messages.length) return `<div class="social-loading">正在加载私信…</div>`;
    if (state.social.messagesError) return '';
    if (!state.social.messages.length) return `<div class="chat-empty social-chat-empty"><h3>还没有私信</h3><p>发条消息打个招呼吧。</p></div>`;
    return state.social.messages
      .map((m, i) => {
        const prev = state.social.messages[i - 1];
        const first = !prev || prev.from_me !== m.from_me;
        const user = activeSocialFriend();
        const from = m.from_me ? 'me' : 'them';
        const avatar = from === 'them' ? (first ? socialUserAvatar(user, 'av-36') : '<span class="msg-spacer"></span>') : '';
        return `<div class="msg ${from} ${first ? 'first' : ''}">
          ${avatar}
          <div class="msg-body">
            ${from === 'them' && first ? `<span class="msg-name">${esc((user && user.name) || '好友')}</span>` : ''}
            <div class="bubble"><p>${esc(m.body)}</p></div>
            ${first ? `<div class="msg-meta"><span>${esc(formatSocialTime(m.created_at))}</span></div>` : ''}
          </div>
        </div>`;
      })
      .join('');
  }

  function updateSocialMessagesBox(scrollBottom) {
    const box = $('#socialMessages');
    if (!box) return;
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    box.innerHTML = socialMessagesHTML();
    if (scrollBottom || nearBottom) box.scrollTop = box.scrollHeight;
  }

  function scrollSocialMessages() {
    window.setTimeout(() => {
      const box = $('#socialMessages');
      if (box) box.scrollTop = box.scrollHeight;
    }, 20);
  }

  function renderFriendsDetail() {
    const id = state.social.activeFriendId;
    if (!id) {
      return socialEmptyDetailHTML(
        'i-users',
        '和好友聊点什么',
        '在左侧搜索 CHRS 用户、添加好友。通过后点击好友，就可以在这里私信。',
        `<button class="btn-new" data-action="social-focus-search">${icon('i-search')}<span>搜索用户</span></button>`
      );
    }
    const user = activeSocialFriend();
    const sending = state.social.busy;
    return `<div class="chat-pane social-chat-pane">
      <header class="chat-head social-chat-head">
        <button class="back-btn" data-action="back" aria-label="返回">${icon('i-back')}</button>
        <div class="chat-id">
          ${socialUserAvatar(user, 'av-40')}
          <div class="chat-meta">
            <div class="chat-title"><span class="chat-title-text">${esc((user && user.name) || '好友')}</span>${socialBadgeHTML(user)}</div>
            <div class="chat-sub">CHRS 好友 · 私信</div>
          </div>
        </div>
        <div class="chat-actions">
          <button class="icon-btn" data-action="social-refresh-messages" title="刷新私信" aria-label="刷新私信">${icon('i-refresh')}</button>
        </div>
      </header>
      <div class="messages" id="socialMessages" aria-live="polite">${socialMessagesHTML()}</div>
      <div class="composer-wrap">
        <div class="composer">
          ${socialUserAvatar(user, 'av-36')}
          <div class="input-shell">
            <textarea id="socialComposerInput" rows="1" maxlength="2000" placeholder="给 ${esc((user && user.name) || '好友')} 发私信…" aria-label="私信输入框">${esc(state.social.draft)}</textarea>
          </div>
          <button class="send-btn" id="socialSendBtn" data-action="social-send" aria-label="发送" ${sending ? 'disabled' : ''}>${icon('i-send')}</button>
        </div>
        <div class="composer-hint">私信仅你和好友可见，保存在 CHRS 服务器。</div>
      </div>
    </div>`;
  }

  function renderSpaceDetail() {
    const id = state.space.activePostId;
    const post = id && (state.space.posts || []).find((p) => p.id === id);
    if (!post) {
      return socialEmptyDetailHTML(
        'i-compass',
        'Altalk 空间',
        '这里汇集所有 CHRS 用户发布的图文内容。点开左侧卡片阅读全文，也可以发布你自己的文字。',
        `<button class="btn-new" data-action="publish-post">${icon('i-plus')}<span>发布内容</span></button>`
      );
    }
    const cover = post.cover ? `<div class="space-article-cover"><img src="${esc(post.cover)}" alt=""></div>` : '';
    const paragraphs = String(post.body || '')
      .split(/\n+/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => `<p>${esc(x).replace(/\n/g, '<br>')}</p>`)
      .join('');
    const attachment = attachmentOfPost(post);
    const attachmentHTML = attachment
      ? `<div class="space-fanwork">
          <div class="space-fanwork-head"><span class="space-fanwork-label">${icon('i-quote')}<span>二创附件</span></span><span class="space-fanwork-count">${attachment.messages.length} 条消息 · 可上下滚动预览</span></div>
          <div class="space-fanwork-scroll"><canvas id="spaceAttachCanvas" class="fanwork-canvas" aria-label="二创附件预览"></canvas></div>
        </div>`
      : '';
    return `<div class="space-reader">
      <header class="space-reader-head">
        <button class="back-btn" data-action="back" aria-label="返回">${icon('i-back')}</button>
        <span class="space-reader-kicker">Altalk Space</span>
        <div class="space-reader-actions">
          ${post.is_mine ? `<button class="icon-btn" data-action="delete-post" data-id="${post.id}" title="删除这篇内容" aria-label="删除这篇内容">${icon('i-trash')}</button>` : ''}
        </div>
      </header>
      <div class="space-reader-scroll">
        <article class="space-article">
          ${cover}
          <h1>${esc(post.title || '无标题')}</h1>
          <div class="space-byline">
            ${socialUserAvatar(post.author, 'av-36')}
            <span class="space-byline-name">${esc((post.author && post.author.name) || '未知作者')}${socialBadgeHTML(post.author)}</span>
            <span class="dotsep">·</span><span>${esc(formatSocialTime(post.created_at))}</span>
            ${post.is_mine ? '<span class="tag-mine">我的</span>' : ''}
          </div>
          ${post.source_note ? `<div class="space-source">${icon('i-quote')}<span>${esc(post.source_note)}</span></div>` : ''}
          <div class="space-body">${paragraphs || '<p></p>'}</div>
        </article>
        ${attachmentHTML}
      </div>
    </div>`;
  }

  function defaultPublish() {
    return {
      title: '',
      body: '',
      cover: '',
      sourceNote: '',
      pickerOpen: false,
      pickerSessionId: state.activeId || (state.sessions[0] && state.sessions[0].id) || null,
      pickerIds: [],
      attachSessionId: '',
      attachIds: [],
      busy: false,
      error: ''
    };
  }

  function openPublishModal(seed) {
    const p = defaultPublish();
    if (seed && typeof seed === 'object') {
      if (seed.title) p.title = seed.title;
      if (seed.body) p.body = seed.body;
      if (seed.sourceNote) p.sourceNote = seed.sourceNote;
      if (seed.attachSessionId && state.sessions.some((s) => s.id === seed.attachSessionId)) {
        p.attachSessionId = seed.attachSessionId;
        p.pickerSessionId = seed.attachSessionId;
        if (Array.isArray(seed.attachIds)) p.attachIds = seed.attachIds.map(String);
      }
    }
    state.publish = p;
    state.modal = 'publish';
    renderOverlay();
    window.setTimeout(() => {
      const ta = $('#postBody');
      if (ta) ta.focus();
    }, 40);
  }

  const publishEligibleMessages = (s) =>
    (s && Array.isArray(s.messages) ? s.messages : [])
      .filter((m) => m.kind !== 'image' && m.kind !== 'sticker' && !isSystemNotice(m))
      .filter((m) => publishTextOf(m).trim());

  const publishSenderLabel = (m, s) => {
    if (!m) return '';
    if (m.kind === 'system') return isNarration(m) ? '旁白' : '系统消息';
    if (m.from === 'me') return meLabel();
    const sender = CHAR_MAP[m.from] || charOf(s);
    return sender ? sender.name : '消息';
  };

  function publishPickerHTML() {
    const p = state.publish;
    const sessions = state.sessions || [];
    if (!sessions.length) return '<div class="publish-picker"><div class="publish-hint">还没有本地对话，先写一些内容再来选。</div></div>';
    if (!sessions.some((s) => s.id === p.pickerSessionId)) p.pickerSessionId = sessions[0].id;
    const s = sessions.find((x) => x.id === p.pickerSessionId) || sessions[0];
    const picked = new Set(p.pickerIds.map(String));
    const rows = publishEligibleMessages(s);
    const options = sessions
      .map((x) => `<option value="${esc(x.id)}" ${x.id === s.id ? 'selected' : ''}>${esc(x.title || '未命名对话')}</option>`)
      .join('');
    return `<div class="publish-picker">
      <label class="publish-pick-source"><span>对话</span><select id="postPickSession" class="settings-input">${options}</select></label>
      <div class="publish-hint">默认选全部；取消勾选可只取片段。</div>
      <div class="publish-pick-list">
        ${
          rows.length
            ? rows
                .map((m) => {
                  const text = publishTextOf(m).trim();
                  return `<label class="publish-pick-row">
                    <input type="checkbox" data-publish-pick="${esc(m.id)}" ${picked.has(String(m.id)) ? 'checked' : ''}>
                    <span class="pick-sender">${esc(publishSenderLabel(m, s))}</span>
                    <span class="pick-text">${esc(excerptText(text, 80))}</span>
                  </label>`;
                })
                .join('')
            : '<div class="publish-hint">这段对话里还没有可发布的文字内容。</div>'
        }
      </div>
      <div class="publish-pick-actions"><span class="publish-hint" id="publishPickCount">已选 ${picked.size} 条</span><button type="button" class="publish-insert" data-action="publish-apply-attach">使用所选</button></div>
    </div>`;
  }

  function renderPublishModal() {
    const p = state.publish;
    return `<div class="overlay" data-action="overlay-close">
      <div class="modal publish-modal" role="dialog" aria-modal="true" aria-label="发布到空间">
        <div class="modal-head">
          <div>
            <div class="modal-title">发布到空间</div>
            <div class="modal-sub">写下你的内容，所有 CHRS 用户都可以在空间里看到</div>
          </div>
          <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
        </div>
        <div class="modal-body publish-body">
          <label class="publish-field"><span>标题（可选）</span><input id="postTitle" type="text" maxlength="120" value="${esc(p.title)}" placeholder="给这段内容起个标题" autocomplete="off"></label>
          <label class="publish-field"><span>正文</span><textarea id="postBody" rows="6" maxlength="20000" placeholder="写下你想说的…">${esc(p.body)}</textarea></label>
          <div class="publish-cover-row">
            <div class="publish-cover-preview ${p.cover ? 'has' : ''}">
              ${p.cover ? `<img src="${esc(p.cover)}" alt="">` : `<span class="publish-cover-empty">${icon('i-image')}<span>封面（可选）</span></span>`}
            </div>
            <div class="publish-cover-actions">
              <label class="publish-file-btn">${icon('i-image')}<span>${p.cover ? '更换封面' : '上传封面'}</span><input id="postCoverInput" type="file" accept="image/png,image/jpeg,image/webp" hidden></label>
              ${p.cover ? `<button type="button" class="publish-remove-cover" data-action="publish-remove-cover">移除封面</button>` : ''}
              <span class="publish-hint">支持 PNG / JPG / WebP，自动压缩。</span>
            </div>
          </div>
          <label class="publish-field"><span>来源备注（可选）</span><input id="postSourceNote" type="text" maxlength="200" value="${esc(p.sourceNote)}" placeholder="例如：来自群聊「往生堂今天也很忙」" autocomplete="off"></label>
          ${publishAttachmentFieldHTML()}
          ${p.error ? `<div class="publish-error">${esc(p.error)}</div>` : ''}
        </div>
        <div class="publish-actions">
          <button type="button" class="rename-cancel" data-action="close-modal">取消</button>
          <button type="button" class="rename-save" id="publishSubmit" data-action="publish-submit" ${p.busy ? 'disabled' : ''}>${p.busy ? '发布中…' : '发布'}</button>
        </div>
      </div>
    </div>`;
  }

  function applyPickedAttachment() {
    const p = state.publish;
    const s = state.sessions.find((x) => x.id === p.pickerSessionId);
    if (!s) return;
    const picked = new Set(p.pickerIds.map(String));
    const chosen = publishEligibleMessages(s).filter((m) => picked.has(String(m.id)));
    if (!chosen.length) {
      toast('至少选择一条消息');
      return;
    }
    p.attachSessionId = s.id;
    p.attachIds = chosen.map((m) => String(m.id));
    p.pickerOpen = false;
    p.pickerIds = [];
    p.error = '';
    renderOverlay();
    window.setTimeout(() => {
      const attach = document.querySelector('.publish-attach');
      if (attach && attach.scrollIntoView) attach.scrollIntoView({ block: 'nearest' });
    }, 30);
  }

  function compressCoverFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('请选择图片'));
      if (!/^image\//.test(file.type || '')) return reject(new Error('请选择图片文件'));
      if (file.size > 8 * 1024 * 1024) return reject(new Error('图片不能超过 8MB'));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 1280;
          const scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || 1) * scale));
          const h = Math.max(1, Math.round((img.height || 1) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          let url = canvas.toDataURL('image/jpeg', 0.82);
          if (url.length > 2400000) url = canvas.toDataURL('image/jpeg', 0.68);
          if (url.length > 2400000) {
            reject(new Error('图片太大，压缩后仍超过限制，请换一张。'));
            return;
          }
          resolve(url);
        };
        img.onerror = () => reject(new Error('图片解析失败'));
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- 空间二创附件（本地对话快照 + canvas 预览） ---------------- */
  const FANWORK_MAX_MESSAGES = 80;
  const FANWORK_FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Segoe UI", sans-serif';
  const FANWORK_MAX_CANVAS_HEIGHT = 30000;
  const fanworkImageCache = new Map();

  function attachmentOfPost(post) {
    const att = post && post.attachment;
    if (!att || typeof att !== 'object' || att.type !== 'fanwork' || !Array.isArray(att.messages)) return null;
    const messages = att.messages.filter((m) => m && typeof m.text === 'string' && m.text.trim());
    if (!messages.length) return null;
    return { type: 'fanwork', title: String(att.title || '未命名二创'), messages };
  }

  function fanworkAttachmentOfSession(s, ids) {
    if (!s) return null;
    const pickedIds = Array.isArray(ids) && ids.length ? new Set(ids.map(String)) : null;
    const messages = [];
    for (const m of visibleMessagesOf(s)) {
      if (pickedIds && !pickedIds.has(String(m.id))) continue;
      if (m.kind === 'image' || m.kind === 'sticker') continue;
      if (isSystemNotice(m)) continue;
      const text = publishTextOf(m).trim();
      if (!text) continue;
      if (isNarration(m)) {
        messages.push({ from: 'system', name: '', kind: 'narration', text: text.slice(0, 2000) });
      } else {
        const sender = senderOf(m, s);
        const mine = m.from === 'me';
        const row = {
          from: mine ? 'me' : 'them',
          name: mine ? meLabel() : (sender && sender.name) || '',
          kind: m.kind === 'story' || m.kind === 'choice' ? m.kind : 'text',
          text: text.slice(0, 2000)
        };
        if (sender && sender.id) row.char = sender.id;
        messages.push(row);
      }
      if (messages.length >= FANWORK_MAX_MESSAGES) break;
    }
    if (!messages.length) return null;
    return { type: 'fanwork', title: String(s.title || '未命名二创'), messages };
  }

  function fanworkAvatarSource(row) {
    if (!row || row.from === 'me') return '';
    const c = row.char ? CHAR_MAP[row.char] : null;
    if (!c) return '';
    const skin = skinFor(c);
    return (skin && skin.img) || c.img || '';
  }

  function loadFanworkImage(src) {
    if (!src) return Promise.resolve(null);
    if (fanworkImageCache.has(src)) return fanworkImageCache.get(src);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    fanworkImageCache.set(src, p);
    return p;
  }

  function wrapFanworkText(ctx, text, maxWidth) {
    const out = [];
    const paras = String(text || '')
      .replace(/\r/g, '')
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (!paras.length) paras.push('');
    for (const para of paras) {
      let line = '';
      for (const ch of Array.from(para)) {
        if (line && ctx.measureText(line + ch).width > maxWidth) {
          out.push(line);
          line = ch;
        } else {
          line += ch;
        }
      }
      out.push(line);
    }
    return out.length ? out : [''];
  }

  function fanworkRoundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  async function paintFanworkCanvas(canvas, attachment) {
    if (!canvas || !attachment || !attachment.messages.length) return;
    const token = String(Math.random());
    canvas.dataset.paintToken = token;
    const W = 720;
    const PAD = 28;
    const SCALE = 2;
    const msgs = attachment.messages;
    const totalMsgs = msgs.length;
    const measureCanvas = document.createElement('canvas');
    const mctx = measureCanvas.getContext('2d');
    const measured = msgs.map((row) => {
      const text = String(row.text || '');
      if (row.kind === 'narration' || row.kind === 'notice') {
        mctx.font = `400 19px ${FANWORK_FONT}`;
        const lines = wrapFanworkText(mctx, text, 520);
        return { kind: 'narration', lines, text, h: lines.length * 30 + 34 };
      }
      mctx.font = `400 19px ${FANWORK_FONT}`;
      const lines = wrapFanworkText(mctx, text, 400);
      const maxLine = Math.max(...lines.map((l) => mctx.measureText(l).width), 24);
      const bubbleW = Math.min(460, Math.max(72, Math.ceil(maxLine) + 34));
      const bubbleH = lines.length * 30 + 26;
      const rowH = Math.max(42, (row.from === 'me' ? 0 : 22) + bubbleH);
      return { kind: 'bubble', lines, text, bubbleW, bubbleH, rowH };
    });
    mctx.font = `700 26px ${FANWORK_FONT}`;
    const titleLines = wrapFanworkText(mctx, attachment.title || '未命名二创', W - PAD * 2);
    const headerH = 124 + Math.max(0, titleLines.length - 1) * 34;
    let totalH = headerH;
    for (const r of measured) totalH += r.kind === 'narration' ? r.h + 18 : r.rowH + 16;
    totalH += 46 + 12;
    const scale = Math.min(SCALE, Math.max(0.25, FANWORK_MAX_CANVAS_HEIGHT / totalH));
    const images = await Promise.all(msgs.map((row) => loadFanworkImage(fanworkAvatarSource(row))));
    if (canvas.dataset.paintToken !== token) return;
    canvas.width = Math.ceil(W * scale);
    canvas.height = Math.ceil(totalH * scale);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, W, totalH);
    bg.addColorStop(0, '#f8f1e5');
    bg.addColorStop(1, '#efe1ce');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, totalH);
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    // 头部：二创附件标签 + 标题 + 来源
    ctx.font = `600 15px ${FANWORK_FONT}`;
    const pillText = '二创附件';
    const pillW = Math.ceil(ctx.measureText(pillText).width) + 24;
    fanworkRoundRect(ctx, PAD, 20, pillW, 30, 15);
    ctx.fillStyle = '#f4e1cd';
    ctx.fill();
    ctx.fillStyle = '#8a5a2c';
    ctx.fillText(pillText, PAD + 12, 27);
    ctx.font = `700 26px ${FANWORK_FONT}`;
    ctx.fillStyle = '#2f2b26';
    titleLines.forEach((line, i) => ctx.fillText(line, PAD, 60 + i * 34));
    const metaY = 60 + titleLines.length * 34 + 4;
    ctx.font = `400 14px ${FANWORK_FONT}`;
    ctx.fillStyle = '#8b7e6e';
    ctx.fillText(`Altalk 二创 · ${totalMsgs} 条消息`, PAD, metaY);
    ctx.strokeStyle = '#e5d6c0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD, metaY + 16);
    ctx.lineTo(W - PAD, metaY + 16);
    ctx.stroke();

    let y = headerH;
    measured.forEach((r, i) => {
      const row = msgs[i];
      if (r.kind === 'narration') {
        const boxW = 540;
        const x = (W - boxW) / 2;
        fanworkRoundRect(ctx, x, y, boxW, r.h, 16);
        ctx.fillStyle = 'rgba(255,253,249,0.8)';
        ctx.fill();
        fanworkRoundRect(ctx, x + 14, y + 14, 4, r.h - 28, 2);
        ctx.fillStyle = '#c8935a';
        ctx.fill();
        ctx.fillStyle = '#6a5b48';
        ctx.font = `400 19px ${FANWORK_FONT}`;
        r.lines.forEach((line, li) => ctx.fillText(line, x + 28, y + 17 + li * 30));
        y += r.h + 18;
        return;
      }
      const mine = row.from === 'me';
      const ax = mine ? W - PAD - 40 : PAD;
      const ay = y;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ax + 20, ay + 20, 20, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      const img = images[i];
      if (img && img.width && img.height) {
        const s = Math.max(40 / img.width, 40 / img.height);
        ctx.drawImage(img, ax + 20 - (img.width * s) / 2, ay + 20 - (img.height * s) / 2, img.width * s, img.height * s);
      } else {
        ctx.fillStyle = mine ? '#e06987' : '#c7a97f';
        ctx.fillRect(ax, ay, 40, 40);
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 18px ${FANWORK_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const initial = Array.from(mine ? meLabel() : row.name || '二')[0] || '二';
        ctx.fillText(initial, ax + 20, ay + 21);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
      }
      ctx.restore();
      const bubbleX = mine ? W - PAD - 40 - 12 - r.bubbleW : PAD + 40 + 12;
      const bubbleY = y + (mine ? 0 : 22);
      if (!mine) {
        ctx.fillStyle = '#8a7d6d';
        ctx.font = `600 15px ${FANWORK_FONT}`;
        ctx.textBaseline = 'top';
        ctx.fillText(excerptText(row.name || '二创角色', 24), bubbleX + 2, y);
      }
      fanworkRoundRect(ctx, bubbleX, bubbleY, r.bubbleW, r.bubbleH, 18);
      ctx.fillStyle = mine ? '#e06987' : '#fffdf9';
      ctx.fill();
      if (!mine) {
        ctx.strokeStyle = '#e7dccb';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = mine ? '#ffffff' : '#2f2b26';
      ctx.font = `400 19px ${FANWORK_FONT}`;
      ctx.textBaseline = 'top';
      r.lines.forEach((line, li) => ctx.fillText(line, bubbleX + 17, bubbleY + 14 + li * 30));
      y += r.rowH + 16;
    });
    y += 4;
    ctx.fillStyle = '#9b8c7a';
    ctx.font = `400 14px ${FANWORK_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('— Altalk 二创 —', W / 2, y);
    ctx.textAlign = 'left';
  }

  function paintPublishAttachmentCanvas() {
    const canvas = $('#publishAttachCanvas');
    if (!canvas) return;
    const session = state.sessions.find((s) => s.id === state.publish.attachSessionId);
    const att = fanworkAttachmentOfSession(session, state.publish.attachIds);
    if (att) paintFanworkCanvas(canvas, att).catch(() => {});
  }

  function paintSpaceAttachmentCanvas() {
    const canvas = $('#spaceAttachCanvas');
    if (!canvas) return;
    const post = (state.space.posts || []).find((p) => p.id === state.space.activePostId);
    const att = attachmentOfPost(post);
    if (att) paintFanworkCanvas(canvas, att).catch(() => {});
  }

  function publishAttachmentFieldHTML() {
    const p = state.publish;
    const sessions = state.sessions || [];
    const current = sessions.find((s) => s.id === p.attachSessionId) || null;
    let preview = '';
    if (!p.pickerOpen && current) {
      const att = fanworkAttachmentOfSession(current, p.attachIds);
      const pickedCount = p.attachIds.length;
      const totalText = publishEligibleMessages(current).length;
      preview = att
        ? `<div class="publish-attach-preview"><canvas id="publishAttachCanvas" class="fanwork-canvas" aria-label="二创预览"></canvas></div>
           <div class="publish-attach-foot"><span>canvas 预览 · ${att.messages.length} 条${
             pickedCount && pickedCount < totalText ? `（已选 ${att.messages.length} / ${totalText}）` : ''
           }${!pickedCount && totalText > FANWORK_MAX_MESSAGES ? `（超过 ${FANWORK_MAX_MESSAGES} 条，只发布前 ${FANWORK_MAX_MESSAGES} 条）` : ''
           }</span><button type="button" class="publish-remove-attach" data-action="publish-remove-attach">移除附件</button></div>`
        : `<div class="publish-attach-empty">所选对话里没有可预览的文字。</div>`;
    }
    return `<div class="publish-attach">
      <div class="publish-attach-head">
        <div class="publish-attach-heading">
          <span class="publish-attach-title">二创附件</span>
          <span class="publish-hint">${current ? `当前：${esc(excerptText(current.title || '未命名对话', 28))}` : '选一段对话画成 canvas 附件，不写入正文（可选）'}</span>
        </div>
        <button type="button" class="publish-attach-pick ${p.pickerOpen ? 'active' : ''}" data-action="publish-picker-toggle">${icon('i-chat')}<span>${p.pickerOpen ? '收起' : current ? '更换' : '选择对话'}</span></button>
      </div>
      ${p.pickerOpen ? publishPickerHTML() : preview}
    </div>`;
  }

  async function onPostCoverChange(input) {
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const cover = await compressCoverFile(file);
      state.publish.cover = cover;
      state.publish.error = '';
      renderOverlay();
      toast('封面已添加');
    } catch (err) {
      toast((err && err.message) || '封面处理失败');
    }
  }

  async function submitPublish() {
    const p = state.publish;
    const body = p.body.trim();
    if (!body) {
      p.error = '正文不能为空。';
      renderOverlay();
      return;
    }
    const attachSession = p.attachSessionId ? state.sessions.find((s) => s.id === p.attachSessionId) : null;
    const attachment = p.attachSessionId ? fanworkAttachmentOfSession(attachSession, p.attachIds) : null;
    if (p.attachSessionId && !attachment) {
      p.error = '所选的二创对话里没有可发布的文字内容。';
      renderOverlay();
      return;
    }
    if (p.busy) return;
    p.busy = true;
    p.error = '';
    renderOverlay();
    try {
      const data = await socialApi('/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: p.title.trim(),
          body,
          cover: p.cover || null,
          source_note: p.sourceNote.trim() || null,
          attachment
        })
      });
      state.publish = defaultPublish();
      closeModal();
      toast('已发布到空间。');
      state.tab = 'space';
      state.query = '';
      state.mobileChat = false;
      state.space.filter = 'all';
      state.space.loaded = false;
      state.space.activePostId = data && data.post ? data.post.id : null;
      save();
      renderAll();
      loadSpace(false, true);
    } catch (err) {
      p.busy = false;
      p.error = (err && err.message) || '发布失败';
      renderOverlay();
    }
  }

  function openPublishFromMessage(msgId) {
    const s = activeSession();
    if (!s) {
      toast('先打开一段对话');
      return;
    }
    const m = (s.messages || []).find((x) => String(x.id) === String(msgId));
    if (!m) return;
    const text = publishTextOf(m).trim();
    if (!text || isSystemNotice(m)) {
      toast('这条消息没有可发布的文字');
      return;
    }
    openPublishModal({
      sourceNote: `来自${isGroup(s) ? '群聊' : 'AI 私聊'}「${s.title}」`,
      attachSessionId: s.id,
      attachIds: [String(m.id)]
    });
  }

  function openSocialChat(userId) {
    if (!userId) return;
    clearToast();
    state.tab = 'friends';
    state.query = '';
    state.social.activeFriendId = userId;
    state.social.messages = [];
    state.social.messagesError = '';
    state.social.messagesLoading = true;
    state.social.messagesFor = null;
    state.social.draft = '';
    state.mobileChat = true;
    state.menu = null;
    const ov = state.social.overview;
    if (ov && Array.isArray(ov.friends)) ov.friends.forEach((f) => (f.id === userId ? (f.unread = 0) : null));
    closeMenus();
    save();
    renderAll();
    fetchSocialMessages(userId, false);
  }

  function fetchSocialMessages(userId, silent) {
    if (!userId) return Promise.resolve();
    if (silent && state.social.messagesFetching) return Promise.resolve();
    if (!silent) {
      state.social.messagesLoading = true;
      state.social.messagesError = '';
    }
    const req = (state.social.messagesReq || 0) + 1;
    state.social.messagesReq = req;
    state.social.messagesFetching = true;
    return socialApi('/messages/' + userId)
      .then((data) => {
        if (req !== state.social.messagesReq) return;
        state.social.messagesFetching = false;
        if (state.social.activeFriendId !== userId) return;
        const next = Array.isArray(data.messages) ? data.messages : [];
        const changed = JSON.stringify(next) !== JSON.stringify(state.social.messages || []);
        state.social.messages = next;
        if (data.user) state.social.messagesFor = data.user;
        state.social.messagesError = '';
        state.social.messagesLoading = false;
        const ov = state.social.overview;
        if (ov && Array.isArray(ov.friends)) ov.friends.forEach((f) => (f.id === userId ? (f.unread = 0) : null));
        if (state.tab === 'friends' && state.social.activeFriendId === userId && changed) {
          if (silent) updateSocialMessagesBox(false);
          else {
            renderDetail();
            scrollSocialMessages();
          }
          renderListContent();
        }
      })
      .catch((err) => {
        if (req !== state.social.messagesReq) return;
        state.social.messagesLoading = false;
        state.social.messagesFetching = false;
        if (state.social.activeFriendId !== userId) return;
        if (!silent) {
          state.social.messagesError = (err && err.message) || '消息加载失败';
          renderDetail();
        }
      });
  }

  async function sendSocialMessage() {
    const id = state.social.activeFriendId;
    const input = $('#socialComposerInput');
    const text = String((input ? input.value : state.social.draft) || '').trim();
    if (!id || !text || state.social.busy) return;
    state.social.busy = true;
    state.social.draft = '';
    const btn = $('#socialSendBtn');
    if (btn) btn.disabled = true;
    try {
      const data = await socialApi('/messages/' + id, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: text })
      });
      if (state.social.activeFriendId === id) {
        state.social.messagesReq = (state.social.messagesReq || 0) + 1;
        state.social.messagesFetching = false;
        if (data && data.message) state.social.messages.push(data.message);
        const ov = state.social.overview;
        const fr = ov && Array.isArray(ov.friends) ? ov.friends.find((f) => f.id === id) : null;
        if (fr && data && data.message) fr.last_message = { body: data.message.body, from_me: true, created_at: data.message.created_at };
        renderDetail();
        scrollSocialMessages();
        const ni = $('#socialComposerInput');
        if (ni) ni.focus();
        renderListContent();
      }
    } catch (err) {
      state.social.draft = text;
      toast((err && err.message) || '发送失败');
      const ni = $('#socialComposerInput');
      if (ni) ni.value = text;
    } finally {
      state.social.busy = false;
      const b = $('#socialSendBtn');
      if (b) b.disabled = false;
    }
  }

  async function socialToggleFollow(userId, isFollowing) {
    if (!userId) return;
    try {
      const data = await socialApi(isFollowing ? '/unfollow' : '/follow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId })
      });
      toast(data && data.is_following ? '已关注。' : '已取消关注。');
    } catch (err) {
      toast((err && err.message) || '操作失败');
    }
    if (state.query.trim()) searchSocialUsers(state.query.trim());
    await loadSocialOverview(true, true);
  }

  async function socialAddFriend(userId) {
    if (!userId) return;
    try {
      const data = await socialApi('/friend-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId })
      });
      toast((data && data.message) || '好友请求已发送。');
    } catch (err) {
      toast((err && err.message) || '操作失败');
    }
    if (state.query.trim()) searchSocialUsers(state.query.trim());
    await loadSocialOverview(true, true);
  }

  async function socialRespondRequest(id, accept) {
    if (!id) return;
    try {
      const data = await socialApi('/friend-requests/' + id + (accept ? '/accept' : '/decline'), { method: 'POST' });
      toast((data && data.message) || (accept ? '已同意好友请求。' : '已拒绝好友请求。'));
    } catch (err) {
      toast((err && err.message) || '操作失败');
    }
    if (state.query.trim()) searchSocialUsers(state.query.trim());
    await loadSocialOverview(true, true);
  }

  async function socialRemoveFriend(userId) {
    if (!userId) return;
    if (!window.confirm('删除这位好友？私信记录会保留在服务器上。')) return;
    try {
      const data = await socialApi('/friends/' + userId + '/remove', { method: 'POST' });
      toast((data && data.message) || '已删除好友。');
      if (state.social.activeFriendId === userId) {
        state.social.activeFriendId = null;
        state.social.messages = [];
        state.social.messagesFor = null;
        state.mobileChat = false;
        renderAll();
      }
    } catch (err) {
      toast((err && err.message) || '操作失败');
    }
    if (state.query.trim()) searchSocialUsers(state.query.trim());
    await loadSocialOverview(true, true);
  }

  function openSpacePost(id) {
    const p = (state.space.posts || []).find((x) => x.id === id);
    if (!p) return;
    clearToast();
    state.space.activePostId = id;
    state.mobileChat = true;
    state.menu = null;
    closeMenus();
    renderAll();
    window.setTimeout(() => {
      const sc = $('.space-reader-scroll');
      if (sc) sc.scrollTop = 0;
    }, 20);
  }

  async function deleteSpacePost(id) {
    if (!id) return;
    if (!window.confirm('删除这篇空间内容？删除后无法恢复。')) return;
    try {
      await socialApi('/posts/' + id, { method: 'DELETE' });
      state.space.posts = (state.space.posts || []).filter((p) => p.id !== id);
      state.space.total = Math.max(0, (state.space.total || 1) - 1);
      if (state.space.activePostId === id) {
        state.space.activePostId = null;
        state.mobileChat = false;
      }
      toast('已删除。');
      renderAll();
      loadSpace(false, true);
    } catch (err) {
      toast((err && err.message) || '删除失败');
    }
  }

  function startSocialPolling() {
    stopSocialPolling();
    let tick = 0;
    socialPollTimer = window.setInterval(() => {
      if (!state.authUser || document.hidden) return;
      tick++;
      if (state.tab === 'friends') {
        const id = state.social.activeFriendId;
        if (id && !state.social.busy) fetchSocialMessages(id, true);
        if (tick % 4 === 0) loadSocialOverview(true, true);
      } else if (state.tab === 'space') {
        if (tick % 4 === 0) loadSpace(true, true);
      }
    }, 2000);
  }

  function stopSocialPolling() {
    if (socialPollTimer) {
      clearInterval(socialPollTimer);
      socialPollTimer = null;
    }
  }

  function resetSocialState() {
    stopSocialPolling();
    state.social = {
      loaded: false,
      loading: false,
      error: '',
      section: 'friends',
      overview: null,
      users: [],
      searchFor: '',
      searchBusy: false,
      searchError: '',
      activeFriendId: null,
      messages: [],
      messagesLoading: false,
      messagesError: '',
      messagesFor: null,
      messagesReq: 0,
      messagesFetching: false,
      draft: '',
      busy: false
    };
    state.space = { loaded: false, loading: false, error: '', filter: 'all', posts: [], total: 0, activePostId: null };
    state.publish = defaultPublish();
  }

  function handleSocialClick(action, el) {
    switch (action) {
      case 'social-refresh':
        if (state.tab === 'space') loadSpace(true, true);
        else loadSocialOverview(true, true);
        loadSpace(false, true);
        toast('已刷新');
        return true;
      case 'space-refresh':
        loadSpace(false, true);
        return true;
      case 'social-section':
        state.social.section = el.dataset.section === 'following' ? 'following' : el.dataset.section === 'followers' ? 'followers' : el.dataset.section === 'requests' ? 'requests' : 'friends';
        state.query = '';
        renderListPane();
        return true;
      case 'open-social-section': {
        closeMenus();
        state.tab = 'friends';
        state.query = '';
        state.social.section = el.dataset.section || 'friends';
        state.mobileChat = false;
        save();
        renderAll();
        loadSocialOverview(true, true);
        return true;
      }
      case 'space-filter': {
        state.space.filter = el.dataset.filter === 'mine' ? 'mine' : 'all';
        state.space.loaded = false;
        state.space.loading = false;
        state.query = '';
        renderListPane();
        loadSpace(false, true);
        return true;
      }
      case 'social-focus-search': {
        if (state.mobileChat) closeMobileChat();
        const inp = $('#searchInput');
        if (inp) {
          inp.focus();
          if (inp.scrollIntoView) inp.scrollIntoView({ block: 'nearest' });
        }
        return true;
      }
      case 'toggle-follow':
        socialToggleFollow(Number(el.dataset.id), el.dataset.follow === '1');
        return true;
      case 'add-friend':
        socialAddFriend(Number(el.dataset.id));
        return true;
      case 'accept-friend':
        socialRespondRequest(Number(el.dataset.id), true);
        return true;
      case 'decline-friend':
        socialRespondRequest(Number(el.dataset.id), false);
        return true;
      case 'unfriend':
        socialRemoveFriend(Number(el.dataset.id));
        return true;
      case 'open-social-chat':
        openSocialChat(Number(el.dataset.id));
        return true;
      case 'social-refresh-messages':
        if (state.social.activeFriendId) {
          state.social.messagesLoading = true;
          state.social.messagesError = '';
          renderDetail();
          fetchSocialMessages(state.social.activeFriendId, false);
        }
        return true;
      case 'social-send':
        sendSocialMessage();
        return true;
      case 'publish-post':
        openPublishModal();
        return true;
      case 'publish-picker-toggle':
        state.publish.pickerOpen = !state.publish.pickerOpen;
        if (state.publish.pickerOpen) {
          const p = state.publish;
          if (!p.pickerSessionId || !state.sessions.some((s) => s.id === p.pickerSessionId)) {
            p.pickerSessionId = p.attachSessionId || state.activeId || (state.sessions[0] && state.sessions[0].id) || null;
          }
          const session = state.sessions.find((s) => s.id === p.pickerSessionId);
          const eligible = publishEligibleMessages(session);
          p.pickerIds =
            p.pickerSessionId === p.attachSessionId && p.attachIds.length
              ? p.attachIds.map(String).filter((id) => eligible.some((m) => String(m.id) === id))
              : eligible.map((m) => String(m.id));
        }
        renderOverlay();
        return true;
      case 'publish-apply-attach':
        applyPickedAttachment();
        return true;
      case 'publish-submit':
        submitPublish();
        return true;
      case 'publish-remove-cover':
        state.publish.cover = '';
        renderOverlay();
        return true;
      case 'publish-remove-attach':
        state.publish.attachSessionId = '';
        state.publish.attachIds = [];
        state.publish.pickerIds = [];
        renderOverlay();
        return true;
      case 'open-post':
        openSpacePost(Number(el.dataset.id));
        return true;
      case 'delete-post':
        deleteSpacePost(Number(el.dataset.id));
        return true;
      case 'share-to-space':
        openPublishFromMessage(el.dataset.id);
        return true;
      default:
        return false;
    }
  }

  /* ---------------- detail ---------------- */
  function renderDetail() {
    const detail = $('#detailPane');
    const s = activeSession();

    if (state.tab === 'me') {
      detail.innerHTML = mePageHTML();
    } else if (state.tab === 'friends') {
      detail.innerHTML = renderFriendsDetail();
    } else if (state.tab === 'space') {
      detail.innerHTML = renderSpaceDetail();
      paintSpaceAttachmentCanvas();
    } else {
      const contacts = state.tab === 'discover';
      if (s && (contacts ? s.kind === 'private' : s.kind === 'group')) renderChat(s, detail);
      else detail.innerHTML = emptyDetailHTML(contacts ? 'contacts' : 'groups');
    }

    const open =
      state.mobileChat &&
      ((!!s && ((state.tab === 'private' && s.kind === 'group') || (state.tab === 'discover' && s.kind === 'private'))) ||
        (state.tab === 'friends' && !!state.social.activeFriendId) ||
        (state.tab === 'space' && !!state.space.activePostId));
    $('#app').classList.toggle('chat-open', !!open);
  }

  function emptyDetailHTML(mode) {
    const contacts = mode === 'contacts';
    return `<div class="detail-empty">
      <span class="brand-mark">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <defs>
            <linearGradient id="brandGrad2" x1="2" y1="0" x2="30" y2="32" gradientUnits="userSpaceOnUse">
              <stop stop-color="#FF8FB1"/><stop offset=".52" stop-color="#8E7CF0"/><stop offset="1" stop-color="#57B7FF"/>
            </linearGradient>
          </defs>
          <rect width="32" height="32" rx="10" fill="url(#brandGrad2)"/>
          <path d="M9 9.5h14a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6.2L12 26v-3.5H9a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3Z" fill="#fff"/>
          <circle cx="12.6" cy="16" r="1.35" fill="#8E7CF0"/>
          <circle cx="16.5" cy="16" r="1.35" fill="#8E7CF0"/>
          <circle cx="20.4" cy="16" r="1.35" fill="#8E7CF0"/>
        </svg>
      </span>
      <h2>${contacts ? '选择一位角色，开始 AI 私聊' : '还没有打开群聊'}</h2>
      <p>${contacts ? `左边是全部角色。点一位角色，${esc(aiPresetLabel(state.ai.baseUrl, state.ai.model))} 会按角色口吻回复；群聊里没有 AI。` : '左边是群聊列表。群聊里没有 AI，所有台词都由你选择身份发送。'}</p>
      ${contacts
        ? `<button class="btn-new" data-action="tab" data-tab="private">${icon('i-users')}<span>去群聊</span></button>`
        : `<button class="btn-new" data-action="new-chat">${icon('i-plus')}<span>新建群聊</span></button>`}
    </div>`;
  }

  /* ---------------- speaker / composer fragments ---------------- */
  function speakerAvatarHTML(sp, c) {
    if (typeof sp === 'string' && sp.indexOf('char:') === 0) return avatarHTML(CHAR_MAP[sp.slice(5)] || c, 'av-36');
    if (sp === 'char') return avatarHTML(c, 'av-36');
    if (sp === 'story') return `<span class="speaker-ico">${icon('i-book')}</span>`;
    if (sp === 'choice') return `<span class="speaker-ico">${icon('i-check')}</span>`;
    if (sp === 'system') return `<span class="speaker-ico">${icon('i-quote')}</span>`;
    return `<span class="avatar av-36" style="--gc-soft:#FFE7EF;--gc-header:#A06A86"><span class="initial">${esc(profileInitial())}</span></span>`;
  }

  function speakerPlaceholder(sp, c, s) {
    if (!isGroup(s)) return `和 ${c.name} 说点什么…`;
    if (sp === 'story') return '输入羁绊剧情标题';
    if (sp === 'choice') return '输入回复选项，用 / 分隔';
    if (sp === 'system') return '输入旁白内容（不显示发送者）';
    const picked = typeof sp === 'string' && sp.indexOf('char:') === 0 ? CHAR_MAP[sp.slice(5)] : null;
    if (picked) return `以 ${picked.name} 发送…`;
    return `以 ${state.profileName} 发送…`;
  }

  function speakerChipsHTML(s, c) {
    const me = `<button class="speaker-chip ${state.speaker === 'me' ? 'active' : ''}" data-action="speaker" data-speaker="me" title="以 ${esc(state.profileName)} 的身份发送">
      <span class="mini-ico me-ico">${icon('i-user')}</span>
      <span class="chip-label">${esc(state.profileName)}</span>
    </button>`;
    const members = membersOf(s)
      .map((m) => {
        const key = 'char:' + m.id;
        return `<button class="speaker-chip ${state.speaker === key ? 'active' : ''}" data-action="speaker" data-speaker="${key}" title="以 ${esc(m.name)} 的身份发送">
          ${avatarHTML(m, 'av-24')}
          <span class="chip-label">${esc(m.name)}</span>
        </button>`;
      })
      .join('');
    const special = (sp, ico, label, title) =>
      `<button class="speaker-chip is-special ${state.speaker === sp ? 'active' : ''}" data-action="speaker" data-speaker="${sp}" title="${title}">
        <span class="mini-ico">${icon(ico)}</span><span class="chip-label">${label}</span>
      </button>`;
    const manage = (act, ico, label, title) =>
      `<button class="speaker-chip is-special is-manage" data-action="${act}" title="${title}">
        <span class="mini-ico">${icon(ico)}</span><span class="chip-label">${label}</span>
      </button>`;
    return `${me}${members}<span class="speaker-sep"></span>${special('story', 'i-book', '羁绊', '羁绊剧情')}${special('choice', 'i-check', '回复', '回复选项')}${special('system', 'i-quote', '旁白', '旁白：发送不显示头像和名字的叙述')}<span class="speaker-sep"></span>${manage('group-member-add', 'i-user-plus', '加人', '成员加入：选择谁把谁拉进群')}${manage('group-member-kick', 'i-user-minus', '踢人', '成员删除：选择谁把谁踢出群')}`;
  }

  function renderChat(s, detail) {
    const c = charOf(s);
    const g = gameOf(c);
    const isG = isGroup(s);
    const gc = state.themeFollow ? g.color : '#3B6EF6';
    const gh = state.themeFollow ? g.header : '#2C5BE0';
    const gs = state.themeFollow ? g.soft : '#EBF1FF';
    const members = membersOf(s);

    const chatIdHTML = isG
      ? `${groupAvatarHTML(s, 'av-44')}
        <div class="chat-meta">
          <div class="chat-title"><span class="chat-title-text">${esc(s.title)}</span><button class="title-edit" data-action="rename-group" title="修改群名" aria-label="修改群名">${icon('i-edit')}</button><span class="mode-badge no-ai">群聊 · 无 AI</span></div>
          <div class="chat-sub">${groupPeopleCount(s)} 位成员 · ${esc(groupRoleSummary(s))}</div>
        </div>`
      : `${avatarHTML(c, 'av-38', { presence: true })}
        <div class="chat-meta">
          <div class="chat-title"><span class="chat-title-text">${esc(c.name)}</span>${state.showGameTag ? `<span class="game-chip">${esc(c.section || g.name)}</span>` : ''}<span class="mode-badge ai">AI</span></div>
          <div class="chat-sub">AI 私聊 · ${esc(c.tag)}</div>
        </div>`;

    const generating = !!(state.recording && state.recording.sessionId === s.id);
    const replayControl = `<div class="replay-box ${generating ? 'is-playing' : ''}">
      <input id="replayInterval" class="replay-interval" type="number" min="300" max="10000" step="100" value="${state.replayInterval}" title="每条消息的播放间隔（毫秒）" aria-label="播放间隔毫秒" ${generating ? 'disabled' : ''}>
      <button class="replay-btn ${generating ? 'active' : ''}" data-action="replay" title="${generating ? '取消生成视频' : '选择起止与风格，生成对话视频'}" aria-label="${generating ? '取消生成视频' : '生成对话视频'}">
        ${icon(generating ? 'i-stop' : 'i-play')}<span class="replay-label">${generating ? '取消' : '视频'}</span>
      </button>
    </div>`;

    detail.innerHTML = `
      <div class="chat-pane ${isG ? 'group-chat' : 'ai-chat'}" style="--gc:${gc};--gc-header:${gh};--gc-soft:${gs}">
        <header class="chat-head">
          <button class="back-btn" data-action="back" aria-label="返回">${icon('i-back')}</button>
          <div class="chat-id">${chatIdHTML}</div>
          <div class="chat-actions">
            ${isG ? `<button class="icon-btn group-add-btn" data-action="group-add" title="添加成员" aria-label="添加成员">${icon('i-plus')}</button>
            <button class="icon-btn group-info-btn" data-action="group-info" title="群成员与身份" aria-label="群成员与身份">${icon('i-users')}</button>` : ''}
            <button class="icon-btn ui-toggle-btn" data-action="ui-style" title="切换 UI 风格（当前：${UI_STYLE_NAMES[state.uiStyle]}）" aria-label="切换 UI 风格">${icon('i-spark')}<span class="ui-toggle-label">${UI_STYLE_NAMES[state.uiStyle]}</span></button>
            ${isG ? '' : `<button class="icon-btn card-head-btn" data-action="open-card" data-char="${esc(c.id)}" title="查看角色卡" aria-label="查看角色卡">${icon('i-book')}</button>`}
            ${replayControl}
            <button class="icon-btn export-btn" data-action="export" title="导出图片" aria-label="导出图片">${icon('i-download')}</button>
            <button class="icon-btn" data-action="chat-menu" title="更多" aria-label="更多">${icon('i-more')}</button>
          </div>
        </header>

        <div class="pop chat-menu-pop" id="chatMenu">
          ${isG ? `<button class="pop-item" data-action="group-add"><span class="pop-ico">${icon('i-plus')}</span>添加成员</button>
          <button class="pop-item" data-action="group-info"><span class="pop-ico">${icon('i-users')}</span>群成员与身份</button>
          <button class="pop-item" data-action="rename-group"><span class="pop-ico">${icon('i-edit')}</span>修改群名</button>` : ''}
          <div class="pop-style">
            <div class="pop-style-label">聊天 UI 风格</div>
            <div class="ui-switch" role="group" aria-label="切换聊天 UI 风格">
              <button type="button" class="ui-opt ${state.uiStyle === 'momotalk' ? 'active' : ''}" data-action="ui-style" data-style="momotalk" aria-pressed="${state.uiStyle === 'momotalk'}">Momotalk</button>
              <button type="button" class="ui-opt ${state.uiStyle === 'altalk' ? 'active' : ''}" data-action="ui-style" data-style="altalk" aria-pressed="${state.uiStyle === 'altalk'}">Altalk</button>
            </div>
          </div>
          ${isG
            ? `<button class="pop-item" data-action="open-cards"><span class="pop-ico">${icon('i-book')}</span>角色卡库</button>`
            : `<button class="pop-item" data-action="open-card" data-char="${esc(c.id)}"><span class="pop-ico">${icon('i-book')}</span>角色卡</button>`}
          <button class="pop-item danger" data-action="clear-chat"><span class="pop-ico">${icon('i-trash')}</span>清空聊天记录</button>
          <button class="pop-item danger" data-action="delete-chat"><span class="pop-ico">${icon('i-x')}</span>删除这段对话</button>
          ${isG ? '' : `<button class="pop-item" data-action="ai-settings"><span class="pop-ico">${icon('i-sparkles')}</span>AI 接口设置</button>`}
        </div>

        <div class="messages" id="messages" aria-live="polite"></div>

        <div class="composer-wrap">
          <div class="composer">
            <span class="composer-speaker" id="composerSpeaker">${
              isG ? speakerAvatarHTML(state.speaker, c) : avatarHTML(c, 'av-36')
            }</span>
            <div class="input-shell">
              <textarea id="composerInput" rows="1" maxlength="2000" placeholder="${esc(speakerPlaceholder(state.speaker, c, s))}" aria-label="消息输入框"></textarea>
              <button class="emoji-btn" data-action="toggle-menu" data-menu="emoji" aria-label="贴图">${icon('i-smile')}</button>
            </div>
            <button class="round-btn img-btn" data-action="image" aria-label="插入图片" title="插入图片">${icon('i-image')}</button>
            <button class="send-btn" id="sendBtn" data-action="send" aria-label="发送">${icon('i-send')}</button>
          </div>

          ${
            isG
              ? `<div class="speaker-row" aria-label="选择发送身份">${speakerChipsHTML(s, c)}</div>`
              : `<div class="ai-strip">
                  <span class="ai-orb">${icon('i-sparkles')}</span>
                  <span class="ai-strip-copy"><b>${esc(aiPresetLabel(state.ai.baseUrl, state.ai.model))}</b> 会以 ${esc(c.name)} 的口吻回复</span>
                  <button class="ai-settings-link" data-action="ai-settings">接口设置</button>
                </div>`
          }

          <div class="pop emoji-pop" id="emojiPop">
            <div class="emoji-grid">
              ${EMOJIS.map((e) => `<button class="emoji-cell" data-action="emoji" data-emoji="${e}">${e}</button>`).join('')}
            </div>
          </div>
        </div>
      </div>`;

    bindComposer(s);
    renderMessages();
  }

  /* ---------------- messages ---------------- */
  function renderMessages() {
    const s = activeSession();
    const box = $('#messages');
    if (!s || !box) return;
    const c = charOf(s);
    const g = gameOf(c);
    const isG = isGroup(s);

    if (!s.messages.length) {
      if (isG) {
        box.innerHTML = `<div class="chat-empty" style="min-height:100%;justify-content:center">
          ${groupAvatarHTML(s, 'av-64')}
          <h3>${esc(s.title)}</h3>
          <p>${esc(groupMemberText(s))}。这是一个没有 AI 的群聊，在下面切换身份，替任意一位成员说话。</p>
        </div>`;
      } else {
        box.innerHTML = `<div class="chat-empty" style="min-height:100%;justify-content:center">
          ${avatarHTML(c, 'av-64')}
          <h3>和 ${esc(c.name)} 开始 AI 私聊</h3>
          <p>${esc(c.section || g.name)} · ${esc(c.tag)}。${esc(aiPresetLabel(state.ai.baseUrl, state.ai.model))} 会以 ${esc(c.name)} 的口吻回复，对话只保存在本机。</p>
          <div class="starters">
            ${STARTERS.map((t) => `<button class="starter" data-action="starter" data-text="${esc(t)}">${esc(t)}</button>`).join('')}
          </div>
        </div>`;
      }
      return;
    }

    let html = `<div class="day"><span>今天</span></div>`;
    const generating = !!(state.recording && state.recording.sessionId === s.id);
    const hiddenCount = s.messages.length - visibleMessagesOf(s).length;
    const visibleMessages = visibleMessagesOf(s);
    if (generating) {
      const recInfo = state.recording;
      html += `<div class="replay-banner video-banner"><span class="replay-dot"></span>正在生成视频：${esc(videoStyleInfo(recInfo.styleId).name)} · 每 ${recInfo.interval}ms 一条 · <b id="videoProgressText">0%</b><span class="video-progress"><i id="videoProgressBar"></i></span></div>`;
    }
    let prev = null;
    for (const m of visibleMessages) {
      if (roleNoticesHidden(s) && isRoleNotice(m)) continue;
      if (m.kind === 'system') {
        const notice = isSystemNotice(m);
        html += `<div class="msg-system ${notice ? 'is-notice' : 'is-narration'}" data-msg-id="${esc(m.id)}">
          <div class="narration-card">
            <div class="narration-head">${icon(notice ? 'i-info' : 'i-quote')}<b>${notice ? '系统消息' : '旁白'}</b>${m.time ? `<em class="sys-time">${esc(m.time)}</em>` : ''}</div>
            <div class="narration-text">${esc(m.text)}</div>
            ${messageActionsHTML(m)}
          </div>
        </div>`;
        prev = null;
        continue;
      }
      const same =
        prev &&
        prev.from === m.from &&
        prev.kind !== 'choice' &&
        m.kind !== 'choice' &&
        prev.kind !== 'story' &&
        m.kind !== 'story';
      const first = !same;
      html += messageHTML(m, first, s);
      prev = m;
    }
    if (hiddenCount > 0 && !generating) {
      html += `<div class="notice-hidden-wrap"><button type="button" class="notice-hidden-chip" data-action="toggle-role-notices">${icon('i-eye')}已隐藏 ${hiddenCount} 条群主 / 管理员变更提示 · 显示</button></div>`;
    }
    if (state.aiBusy === s.id) {
      html += `<div class="msg them first typing-msg">
        ${avatarHTML(c, 'av-38')}
        <div class="msg-body"><span class="msg-name">${esc(c.name)}</span><div class="bubble typing-bubble"><span></span><span></span><span></span></div></div>
      </div>`;
    }

    box.innerHTML = html;
    const nodes = box.querySelectorAll('.msg');
    if (nodes.length) nodes[nodes.length - 1].classList.add('msg-in');
    requestAnimationFrame(() => {
      box.scrollTop = box.scrollHeight;
    });
  }

  function messageActionsHTML(m) {
    const narrationMsg = isNarration(m);
    const noticeMsg = isSystemNotice(m);
    const editable = m.kind !== 'sticker' && m.kind !== 'image' && m.kind !== 'system';
    const shareable = !m.roleNotice && !isSystemNotice(m) && m.kind !== 'sticker' && m.kind !== 'image' && String(publishTextOf(m) || '').trim();
    return `<div class="msg-actions">
      ${shareable ? `<button class="msg-share" data-action="share-to-space" data-id="${esc(m.id)}" title="发布到空间" aria-label="发布到空间">${icon('i-spark')}</button>` : ''}
      ${editable ? `<button class="msg-edit" data-action="edit-msg" data-id="${esc(m.id)}" title="修改这段文字" aria-label="修改文字">${icon('i-edit')}</button>` : ''}
      <button class="msg-delete" data-action="delete-msg" data-id="${esc(m.id)}" title="${narrationMsg ? '删除这条旁白' : noticeMsg ? '删除这条系统消息' : '删除这条消息'}" aria-label="${narrationMsg ? '删除旁白' : noticeMsg ? '删除系统消息' : '删除消息'}">${icon('i-trash')}</button>
    </div>`;
  }

  function messageHTML(m, first, s) {
    const from = m.from === 'me' ? 'me' : 'them';
    const sender = senderOf(m, s);
    const g = gameOf(sender || charOf(s));
    const avatar = from === 'them' ? (first ? avatarHTML(sender || charOf(s), 'av-38') : '<span class="msg-spacer"></span>') : '';
    const name = from === 'them' && first && sender ? `<span class="msg-name">${esc(sender.name)}</span>` : '';

    if (m.kind === 'sticker') {
      return `<div class="msg ${from} ${first ? 'first' : ''}">
        ${avatar}
        <div class="msg-body">${name}<div class="sticker-msg">${esc(m.text)}</div>${messageActionsHTML(m)}</div>
      </div>`;
    }

    if (m.kind === 'image') {
      return `<div class="msg ${from} ${first ? 'first' : ''}">
        ${avatar}
        <div class="msg-body">${name}
          <div class="media-card">
            <div class="media-ph" style="--gc-soft:${g.soft};--gc-header:${g.header}">
              ${icon('i-image')}<span>图片消息</span>
            </div>
          </div>
          ${messageActionsHTML(m)}
        </div>
      </div>`;
    }

    if (m.kind === 'story') {
      return `<div class="msg ${from} first" data-msg-id="${esc(m.id)}">
        ${avatar}
        <div class="msg-body">
          <div class="story-card">
            <div class="story-top">${icon('i-book')}羁绊剧情</div>
            <div class="story-body">
              <div class="story-title">${esc(m.title || '未命名剧情')}</div>
              <div class="story-sub">${esc(m.sub || g.name)}</div>
              <button class="story-btn" data-action="soon" data-title="剧情播放器">观看剧情</button>
            </div>
          </div>
          ${messageActionsHTML(m)}
        </div>
      </div>`;
    }

    if (m.kind === 'choice') {
      const opts = m.options || [];
      return `<div class="msg me first">
        <div class="msg-body">
          <div class="choice-card">
            <div class="choice-head">${icon('i-check')}回复选项</div>
            ${opts
              .map((o) => {
                const picked = m.picked === o;
                const disabled = !!m.picked;
                return `<button class="choice-opt ${picked ? 'picked' : ''}" data-action="pick-option" data-msg="${m.id}" data-opt="${esc(o)}" ${disabled ? 'disabled' : ''}>${esc(o)}</button>`;
              })
              .join('')}
          </div>
          ${messageActionsHTML(m)}
        </div>
      </div>`;
    }

    return `<div class="msg ${from} ${first ? 'first' : ''}" data-msg-id="${esc(m.id)}">
      ${avatar}
      <div class="msg-body">${name}<div class="bubble">${esc(m.text)}</div>${messageActionsHTML(m)}
      </div>
    </div>`;
  }

  /* ---------------- composer ---------------- */
  function bindComposer(s) {
    const input = $('#composerInput');
    if (!input) return;
    const c = charOf(s);
    input.value = state.drafts[s.id] || '';
    input.placeholder = speakerPlaceholder(state.speaker, c, s);
    autosize(input);
    input.addEventListener('input', () => {
      state.drafts[s.id] = input.value;
      autosize(input);
      updateSendState();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        sendText(input.value);
      }
    });
    input.addEventListener('compositionstart', () => {
      input.dataset.composing = '1';
    });
    input.addEventListener('compositionend', () => {
      delete input.dataset.composing;
    });
    updateSendState();
  }

  function autosize(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 118) + 'px';
  }

  function updateSendState() {
    const input = $('#composerInput');
    const btn = $('#sendBtn');
    if (!input || !btn) return;
    const s = activeSession();
    const group = isGroup(s);
    btn.disabled = group ? !isSpecialSpeaker(state.speaker) && !input.value.trim() : !input.value.trim();
  }

  function setSpeaker(sp) {
    const s = activeSession();
    if (!s || !isGroup(s)) {
      state.speaker = 'me';
      return;
    }
    if (!(sp === 'me' || sp === 'story' || sp === 'choice' || sp === 'system' || sp.indexOf('char:') === 0)) return;
    state.speaker = sp;
    const c = speakerChar(s);
    $$('.speaker-chip').forEach((chip) => chip.classList.toggle('active', chip.dataset.speaker === sp));
    const holder = $('#composerSpeaker');
    if (holder) holder.innerHTML = speakerAvatarHTML(sp, c);
    const input = $('#composerInput');
    if (input) {
      input.placeholder = speakerPlaceholder(sp, c, s);
      input.focus();
    }
    updateSendState();
  }

  function sendText(text) {
    const s = activeSession();
    if (!s) return;
    closeMenus();
    if (state.recording) stopReplay(true);
    const group = isGroup(s);
    const c = charOf(s);
    const sp = group ? state.speaker : 'me';
    const t = String(text || '').trim();
    if (!t && !isSpecialSpeaker(sp)) return;

    const base = { id: 'm' + uid(), time: nowTime() };
    let msg = null;
    const pickedChar = typeof sp === 'string' && sp.indexOf('char:') === 0 ? CHAR_MAP[sp.slice(5)] || c : null;
    if (group && pickedChar) {
      msg = { ...base, from: pickedChar.id, kind: 'text', text: t };
    } else if (group && sp === 'story') {
      msg = { ...base, from: membersOf(s)[0].id, kind: 'story', title: t || '和' + c.name + '的羁绊剧情', sub: c.tag };
    } else if (group && sp === 'choice') {
      const options = t
        ? t.split(/[\/\n]/).map((x) => x.trim()).filter(Boolean)
        : ['好呀，一起去吧', '下次一定', '让我再想想吧'];
      msg = { ...base, from: 'me', kind: 'choice', options: options.length ? options : ['好呀，一起去吧'] };
    } else if (group && sp === 'system') {
      msg = { ...base, from: 'system', kind: 'system', narration: true, text: t || '已读' };
    } else {
      msg = { ...base, from: 'me', kind: 'text', text: t };
    }

    s.messages.push(msg);
    s.preview = previewText(s);
    s.time = '刚刚';
    s.unread = 0;
    state.drafts[s.id] = '';

    const input = $('#composerInput');
    if (input) {
      input.value = '';
      autosize(input);
      updateSendState();
    }
    save();
    renderMessages();
    updateChatRow(s);
    if (!group && msg.kind === 'text') askAiReply(s);
  }

  function insertImage() {
    const s = activeSession();
    if (!s) return;
    closeMenus();
    const group = isGroup(s);
    const picked = group && typeof state.speaker === 'string' && state.speaker.indexOf('char:') === 0 ? CHAR_MAP[state.speaker.slice(5)] : null;
    const from = picked ? picked.id : 'me';
    s.messages.push({ id: 'm' + uid(), from: from, kind: 'image', time: nowTime() });
    s.preview = previewText(s);
    s.time = '刚刚';
    save();
    renderMessages();
    updateChatRow(s);
  }

  function pickOption(msgId, opt) {
    const s = activeSession();
    if (!s) return;
    const m = s.messages.find((x) => x.id === msgId);
    if (!m || m.picked) return;
    m.picked = opt;
    s.messages.push({ id: 'm' + uid(), from: 'me', kind: 'text', text: opt, time: nowTime() });
    s.preview = opt;
    s.time = '刚刚';
    save();
    renderMessages();
    updateChatRow(s);
  }

  function sendEmoji(emoji) {
    const s = activeSession();
    if (!s) return;
    closeMenus();
    const group = isGroup(s);
    const picked = group && typeof state.speaker === 'string' && state.speaker.indexOf('char:') === 0 ? CHAR_MAP[state.speaker.slice(5)] : null;
    const from = picked ? picked.id : 'me';
    s.messages.push({ id: 'm' + uid(), from: from, kind: 'sticker', text: emoji, time: nowTime() });
    s.preview = '[贴图] ' + emoji;
    s.time = '刚刚';
    save();
    renderMessages();
    updateChatRow(s);
  }

  /* ---------------- character cards ---------------- */
  const ROLE_LABELS = { user: '普通用户', admin: '管理员', super_admin: '总管理员' };
  const isAdmin = () => state.cardRole === 'admin' || state.cardRole === 'super_admin';
  const isSuperAdmin = () => state.cardRole === 'super_admin';
  const roleLabel = (role) => ROLE_LABELS[role] || ROLE_LABELS.user;

  function cardFor(id) {
    if (!id) return null;
    if (state.cards && state.cards[id]) return state.cards[id];
    const staticCards = window.ALTALK_CARDS || {};
    return staticCards[id] || null;
  }

  function cardHasEnoughData(card) {
    if (!card) return false;
    const basic = card.basic || {};
    const identity = String(basic.identity || '').trim();
    const bio = String(basic.bio || '').trim();
    const personality = String(card.personality || '').trim();
    const lines = Array.isArray(card.lines)
      ? card.lines.filter((l) => l && String(l.topic || '').trim() && String(l.line || '').trim().length >= 4)
      : [];
    return !!(identity && bio && personality.length >= 20 && lines.length >= 1);
  }

  function isAiAvailable(c) {
    return !!(c && cardHasEnoughData(cardFor(c.id)));
  }

  const CARD_RULES = `【角色卡守则】
1. 角色信息不更改。
2. 角色性格不篡改。
3. 特定话题保留语句优先，不自主发挥。
4. 人物关系可穿插在人物举例子的时候，但也不要一直提人物关系；只有极小的概率，在部分日常回答或与人物关系相关的问题中才用到。
5. 不要过于死板：可以改变角色信息、性格、人物关系的表达，也可以把特定语句中的部分词换成同义词，但不要改变原意。`;

  function pendingRevisionOf(id) {
    return (state.cardPending || []).find((r) => r.char_id === id && r.status === 'pending') || null;
  }

  function cloneCardData(src) {
    const basic = (src && src.basic) || {};
    return {
      basic: {
        aliases: Array.isArray(basic.aliases) ? basic.aliases.slice() : [],
        identity: basic.identity || '',
        affiliation: basic.affiliation || '',
        debut: basic.debut || '',
        bio: basic.bio || ''
      },
      personality: (src && src.personality) || '',
      relationships: Array.isArray(src && src.relationships)
        ? src.relationships.map((r) => ({
            target: (r && r.target) || '',
            name: (r && r.name) || '',
            relation: (r && r.relation) || '',
            note: (r && r.note) || ''
          }))
        : [],
      lines: Array.isArray(src && src.lines)
        ? src.lines.map((l) => ({
            topic: (l && l.topic) || '',
            keywords: Array.isArray(l && l.keywords) ? l.keywords.slice() : [],
            line: (l && l.line) || ''
          }))
        : []
    };
  }

  function normalizeCardForSave(data) {
    const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
    return {
      basic: {
        aliases: (data.basic.aliases || []).map((a) => clean(a, 40)).filter(Boolean).slice(0, 12),
        identity: clean(data.basic.identity, 120),
        affiliation: clean(data.basic.affiliation, 120),
        debut: clean(data.basic.debut, 160),
        bio: clean(data.basic.bio, 600)
      },
      personality: clean(data.personality, 800),
      relationships: (data.relationships || [])
        .map((r) => ({
          target: clean(r.target, 80),
          name: clean(r.name, 80),
          relation: clean(r.relation, 80),
          note: clean(r.note, 300)
        }))
        .filter((r) => (r.target || r.name) && r.relation)
        .slice(0, 12),
      lines: (data.lines || [])
        .map((l) => ({
          topic: clean(l.topic, 80),
          keywords: (l.keywords || []).map((k) => clean(k, 30)).filter(Boolean).slice(0, 8),
          line: clean(l.line, 400)
        }))
        .filter((l) => l.topic && l.line)
        .slice(0, 12)
    };
  }

  function validateCardDraft(data) {
    const norm = normalizeCardForSave(data);
    if (!norm.personality) return '请填写角色性格。';
    if (!norm.lines.length) return '请至少添加一条有效的保留语句（话题与语句都要填写）。';
    return '';
  }

  function buildCardPrompt(card) {
    if (!card) return '';
    const basic = card.basic || {};
    const parts = [];
    if (basic.identity) parts.push('身份：' + basic.identity);
    if (basic.affiliation) parts.push('所属：' + basic.affiliation);
    if (basic.bio) parts.push('背景：' + basic.bio);
    if (card.personality) parts.push('性格与说话风格：' + card.personality);
    const relationships = Array.isArray(card.relationships)
      ? card.relationships.filter((r) => r && (r.target || r.name) && r.relation).slice(0, 12)
      : [];
    if (relationships.length) {
      parts.push('【人物关系】以下关系只在相关话题或合适的举例中自然提及，不要反复主动强调：');
      relationships.forEach((r, i) => {
        const target = CHAR_MAP[r.target];
        const name = (target && target.name) || r.name || r.target;
        parts.push(`${i + 1}. ${name}｜${r.relation}${r.note ? '｜' + r.note : ''}`);
      });
    }
    if (Array.isArray(card.lines) && card.lines.length) {
      parts.push('以下是这个角色在特定话题下的“保留语句”。当对话涉及对应话题或关键词时，自然地说出这条保留语句（可融入语境、不必逐字照抄，也不要无缘无故主动列出）：');
      card.lines.forEach((l, i) => {
        parts.push(`${i + 1}. 话题「${l.topic}」｜关键词：${(l.keywords || []).join('、') || '无'}｜保留语句：${l.line}`);
      });
    }
    return parts.length ? '【角色卡】\n' + parts.join('\n') : '';
  }

  async function cardApi(path, options = {}) {
    let auth = state.authUser || getAuth();
    if (!auth) throw new Error('请先使用 CHRS 账号登录。');
    const send = (a) =>
      fetch(CHRS_API + path, {
        ...options,
        headers: {
          Accept: 'application/json',
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers || {}),
          Authorization: 'Bearer ' + a.access_token
        }
      });
    let res = await send(auth);
    if (res.status === 401 && auth.refresh_token) {
      try {
        const next = await refreshAuth(auth);
        state.authUser = next;
        if (next.altalk_role) state.cardRole = next.altalk_role;
        scheduleRefresh(next);
        res = await send(next);
      } catch (e) {
        /* fall through to the error response */
      }
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error((data && (data.message || data.error_description)) || '请求失败（' + res.status + '）');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function loadCards() {
    const auth = state.authUser || getAuth();
    if (!auth || !auth.access_token) return;
    state.cardError = '';
    try {
      const data = await cardApi('/altalk/cards');
      if (Array.isArray(data.cards)) {
        const merged = {};
        data.cards.forEach((row) => {
          if (row && row.char_id && row.data) merged[row.char_id] = row.data;
        });
        state.cards = merged;
      }
      state.cardPending = Array.isArray(data.pending) ? data.pending : [];
      if (data.role) {
        state.cardRole = data.role;
        const cur = state.authUser || getAuth();
        if (cur && cur.altalk_role !== data.role) {
          const next = { ...cur, altalk_role: data.role };
          state.authUser = next;
          setAuth(next);
        }
      }
      state.cardLoaded = true;
    } catch (e) {
      state.cardLoaded = true;
      state.cardError = (e && e.message) || '无法连接 CHRS，当前显示内置角色卡。';
    }
    if (state.modal === 'cards' || state.modal === 'card' || state.modal === 'card-edit') renderOverlay();
    if (state.tab === 'me') renderDetail();
  }

  function openCards(tab) {
    state.modal = 'cards';
    state.cardTab = tab === 'review' && isSuperAdmin() ? 'review' : 'browse';
    state.cardBrowseQuery = '';
    state.cardBrowseGame = 'all';
    state.menu = null;
    renderOverlay();
    loadCards();
  }

  function openCard(id) {
    const c = CHAR_MAP[id];
    if (!c) return;
    state.modal = 'card';
    state.cardCharId = id;
    state.menu = null;
    renderOverlay();
  }

  function openCardEdit(id) {
    const c = CHAR_MAP[id];
    if (!c) return;
    if (!isAdmin()) {
      toast('只有管理员可以修改角色卡');
      return;
    }
    const pending = pendingRevisionOf(id);
    const source = pending ? pending.data : cardFor(id);
    state.cardEdit = { char_id: id, data: cloneCardData(source) };
    state.cardEditError = '';
    state.modal = 'card-edit';
    state.menu = null;
    renderOverlay();
  }

  function closeCardEdit() {
    const id = state.cardEdit && state.cardEdit.char_id;
    state.cardEdit = null;
    state.cardEditError = '';
    if (id) {
      state.modal = 'card';
      state.cardCharId = id;
      renderOverlay();
    } else {
      closeModal();
    }
  }

  async function saveCardRevision() {
    if (!state.cardEdit || state.cardEditBusy) return;
    const edit = state.cardEdit;
    const err = validateCardDraft(edit.data);
    if (err) {
      state.cardEditError = err;
      renderOverlay();
      return;
    }
    state.cardEditBusy = true;
    state.cardEditError = '';
    renderOverlay();
    try {
      const res = await cardApi('/altalk/cards/revisions', {
        method: 'POST',
        body: JSON.stringify({ char_id: edit.char_id, data: normalizeCardForSave(edit.data) })
      });
      if (res.revision) {
        state.cardPending = state.cardPending.filter(
          (r) => r.id !== res.revision.id && !(r.char_id === res.revision.char_id && r.status === 'pending')
        );
        state.cardPending.push(res.revision);
      }
      state.cardEditBusy = false;
      state.modal = 'card';
      state.cardCharId = edit.char_id;
      state.cardEdit = null;
      renderOverlay();
      toast(res.message || '已提交审核，等待总管理员批准');
    } catch (e) {
      state.cardEditBusy = false;
      state.cardEditError = (e && e.message) || '提交失败，请稍后再试。';
      renderOverlay();
    }
  }

  async function approveCardRevision(id) {
    if (!isSuperAdmin() || state.cardReviewBusy) return;
    state.cardReviewBusy = true;
    renderOverlay();
    try {
      const res = await cardApi('/altalk/cards/revisions/' + id + '/approve', { method: 'POST', body: '{}' });
      if (res.card && res.card.char_id) state.cards[res.card.char_id] = res.card.data;
      state.cardPending = state.cardPending.filter((r) => r.id !== id);
      toast(res.message || '已通过，角色卡已更新');
    } catch (e) {
      toast((e && e.message) || '审核失败');
    }
    state.cardReviewBusy = false;
    renderOverlay();
  }

  async function rejectCardRevision(id) {
    if (!isSuperAdmin() || state.cardReviewBusy) return;
    state.cardReviewBusy = true;
    renderOverlay();
    try {
      const res = await cardApi('/altalk/cards/revisions/' + id + '/reject', { method: 'POST', body: '{}' });
      state.cardPending = state.cardPending.filter((r) => r.id !== id);
      toast(res.message || '已驳回');
    } catch (e) {
      toast((e && e.message) || '驳回失败');
    }
    state.cardReviewBusy = false;
    renderOverlay();
  }

  /* ---------------- AI private chat ---------------- */
  function isMinecraftYoutuber(c) {
    // 36 个 Minecraft 角色里，24 位 YouTuber 没有 section，12 位模组生物/人带 section='模组生物/人'
    return !!(c && c.game === 'mc' && !c.section);
  }

  function buildSystemPrompt(c) {
    const g = gameOf(c);
    let prompt = `你在 Altalk 里扮演《${c.section || g.name}》的角色「${c.name}」。角色资料：${c.tag}。请始终用第一人称、符合角色性格和说话习惯地回复，像即时聊天一样自然简短（通常 1-3 句），不要使用 Markdown，不要解释你是 AI，也不要复述用户的整句话。`;
    const cardText = buildCardPrompt(cardFor(c.id));
    if (cardText) prompt += '\n\n' + cardText + '\n\n' + CARD_RULES;
    if (isMinecraftYoutuber(c)) {
      prompt += '\n\n【语言要求】请始终只用英文（English）回复，不要出现任何中文。无论用户用中文还是英文提问、无论角色卡资料是中文，都要用自然的英文表达；角色卡里的中文保留语句请先翻译成英文再自然使用。';
    }
    return prompt;
  }

  async function askAiReply(s) {
    if (!s || isGroup(s) || state.aiBusy) return;
    const cfg = state.ai;
    if (!cfg || !cfg.endpoint) {
      toast('还没有配置 AI 接口');
      openAiSettings();
      return;
    }
    const c = charOf(s);
    if (!c) return;
    state.aiBusy = s.id;
    save();
    renderMessages();

    const history = s.messages
      .filter((m) => m.kind === 'text' && m.text && (m.from === 'me' || CHAR_MAP[m.from]))
      .slice(-16)
      .map((m) => ({ role: m.from === 'me' ? 'user' : 'assistant', content: m.text }));

    const payload = {
      model: cfg.model || AI_DEFAULT_MODEL,
      baseUrl: cfg.baseUrl || AI_DEFAULT_BASE,
      messages: [{ role: 'system', content: buildSystemPrompt(c) }, ...history],
      temperature: 0.9,
      max_tokens: 420,
      stream: false,
      character: { id: c.id, name: c.name, game: c.game, tag: c.tag }
    };
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 50000);

    try {
      const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
      if (cfg.key) headers.Authorization = 'Bearer ' + cfg.key;
      const res = await fetch(cfg.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      let data = {};
      try {
        data = await res.json();
      } catch (e) {
        /* non-JSON error */
      }
      if (!res.ok) {
        const detail = (data && (data.message || data.error_description || data.error)) || 'HTTP ' + res.status;
        throw new Error(detail);
      }
      const reply = String(
        data.reply ||
          (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) ||
          data.content ||
          ''
      ).trim();
      if (!reply) throw new Error('接口返回了空内容');
      s.messages.push({ id: 'm' + uid(), from: c.id, kind: 'text', text: reply, time: nowTime() });
      s.preview = reply;
      s.time = '刚刚';
      s.unread = 0;
    } catch (e) {
      const message = e && e.name === 'AbortError' ? '请求超时' : e && e.message ? e.message : '请稍后重试';
      s.messages.push({
        id: 'm' + uid(),
        from: 'system',
        kind: 'system',
        notice: true,
        text: 'AI 回复失败：' + message + '（可在「我 → AI 接口」里检查配置）',
        time: nowTime()
      });
      toast('AI 回复失败，请检查接口配置');
    } finally {
      window.clearTimeout(timeout);
      if (state.aiBusy === s.id) state.aiBusy = null;
      save();
      if (state.activeId === s.id) renderMessages();
      updateChatRow(s);
    }
  }

  let aiKeyDrafts = {};

  function aiPresetLabel(baseUrl, model) {
    const preset = AI_PRESETS[aiPresetFor(baseUrl, model)];
    if (preset) return preset.label;
    const byBase = Object.values(AI_PRESETS).find((p) => p.baseUrl === normalizeAiBase(baseUrl));
    return byBase ? byBase.label : '自定义接口';
  }

  function saveAiConfig(next) {
    const baseUrl = normalizeAiBase(next.baseUrl) || AI_DEFAULT_BASE;
    const key = String(next.key || '');
    const keys = {};
    Object.keys((state.ai && state.ai.keys) || {}).forEach((k) => {
      if (state.ai.keys[k]) keys[normalizeAiBase(k)] = state.ai.keys[k];
    });
    Object.keys(aiKeyDrafts || {}).forEach((k) => {
      if (aiKeyDrafts[k]) keys[normalizeAiBase(k)] = aiKeyDrafts[k];
    });
    if (key) keys[baseUrl] = key;
    else delete keys[baseUrl];
    state.ai = {
      endpoint: String(next.endpoint || AI_DEFAULT_ENDPOINT).trim() || AI_DEFAULT_ENDPOINT,
      key,
      baseUrl,
      model: String(next.model || AI_DEFAULT_MODEL).trim() || AI_DEFAULT_MODEL,
      keys
    };
    try {
      localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(state.ai));
    } catch (e) {
      /* ignore */
    }
  }

  function aiPresetFor(baseUrl, model) {
    const base = normalizeAiBase(baseUrl);
    const match = Object.entries(AI_PRESETS).find(([, p]) => p.baseUrl === base && p.model === model);
    return match ? match[0] : 'custom';
  }

  function applyAiPreset(preset) {
    const p = AI_PRESETS[preset];
    if (!p) return;
    const base = $('#aiBaseUrl');
    const model = $('#aiModel');
    const key = $('#aiKey');
    if (base && key) {
      const oldBase = normalizeAiBase(base.value);
      if (oldBase) aiKeyDrafts[oldBase] = key.value.trim();
      base.value = p.baseUrl;
      if (model) model.value = p.model;
      key.value = aiKeyDrafts[p.baseUrl] || aiKeyFor(p.baseUrl) || '';
    } else {
      if (base) base.value = p.baseUrl;
      if (model) model.value = p.model;
    }
  }

  function openAiSettings() {
    state.modal = 'ai';
    aiKeyDrafts = {};
    Object.keys(state.ai.keys || {}).forEach((k) => {
      aiKeyDrafts[normalizeAiBase(k)] = state.ai.keys[k];
    });
    if (state.ai.key) aiKeyDrafts[normalizeAiBase(state.ai.baseUrl)] = state.ai.key;
    renderOverlay();
    window.setTimeout(() => {
      const preset = $('#aiPreset');
      if (preset) {
        preset.value = aiPresetFor(state.ai.baseUrl, state.ai.model);
        preset.addEventListener('change', () => applyAiPreset(preset.value));
      }
      const input = $('#aiBaseUrl');
      if (input) input.focus();
    }, 40);
  }

  function saveAiSettings() {
    const endpoint = $('#aiEndpoint');
    const key = $('#aiKey');
    const baseUrl = $('#aiBaseUrl');
    const model = $('#aiModel');
    const endpointValue = endpoint ? endpoint.value.trim() : '';
    const baseValue = baseUrl ? baseUrl.value.trim() : '';
    const err = $('#aiError');
    if (!endpointValue) {
      if (err) {
        err.textContent = '请填写接口地址。';
        err.hidden = false;
      }
      return;
    }
    if (!/^https?:\/\//i.test(baseValue)) {
      if (err) {
        err.textContent = '上游地址需要以 http:// 或 https:// 开头。';
        err.hidden = false;
      }
      return;
    }
    const keyValue = key ? key.value.trim() : '';
    aiKeyDrafts[normalizeAiBase(baseValue)] = keyValue;
    saveAiConfig({
      endpoint: endpointValue,
      key: keyValue,
      baseUrl: baseValue,
      model: model ? model.value.trim() : AI_DEFAULT_MODEL
    });
    closeModal();
    toast('AI 接口已保存');
    renderAll();
  }

  /* ---------------- group chat ---------------- */
  function openGroup() {
    state.privateSection = 'groups';
    state.modal = 'group';
    state.groupSelected = [];
    state.groupGame = 'all';
    state.groupQuery = '';
    state.groupName = '';
    state.groupError = '';
    renderListPane();
    renderOverlay();
    window.setTimeout(() => {
      const input = $('#groupName');
      if (input) input.focus();
    }, 40);
  }

  function renderGroupTabs() {
    const tabs = $('#groupTabs');
    if (!tabs) return;
    tabs.innerHTML =
      `<button class="picker-tab ${state.groupGame === 'all' ? 'active' : ''}" data-action="group-game" data-game="all" style="--gc:#b9bfc9"><span class="dot"></span>全部</button>` +
      GAMES.map(
        (g) =>
          `<button class="picker-tab ${state.groupGame === g.id ? 'active' : ''}" data-action="group-game" data-game="${g.id}" style="--gc:${g.color}" title="${esc(g.name)}"><span class="dot"></span>${esc(gameLabel(g))}</button>`
      ).join('');
  }

  function renderGroupGrid() {
    const grid = $('#groupGrid');
    if (!grid) return;
    const q = state.groupQuery.trim().toLowerCase();
    const list = CHARACTERS.filter((c) => {
      if (state.groupGame !== 'all' && c.game !== state.groupGame) return false;
      if (!q) return true;
      const g = GAME_MAP[c.game];
      return [c.name, c.tag, g.name, g.en].some((v) => String(v).toLowerCase().includes(q));
    });
    if (!list.length) {
      grid.innerHTML = `<div class="picker-empty" style="grid-column:1/-1">没有找到角色，换个关键词试试。</div>`;
    } else {
      grid.innerHTML = list
        .map((c) => {
          const checked = state.groupSelected.includes(c.id);
          return `<button class="pick-item group-pick ${checked ? 'checked' : ''}" data-action="group-pick" data-char="${c.id}" aria-pressed="${checked}">
            ${avatarHTML(c, '')}
            <span class="pick-name">${esc(c.name)}</span>
            <span class="pick-tag">${esc(gameLabel(gameOf(c)))}</span>
            ${checked ? `<span class="pick-check">${icon('i-check')}</span>` : ''}
          </button>`;
        })
        .join('');
    }
    updateGroupModal();
  }

  function updateGroupModal() {
    const count = state.groupSelected.length;
    const countEl = $('#groupCount');
    if (countEl) countEl.textContent = count ? `已选 ${count} 位` : '至少选择 2 位角色';
    const create = $('#groupCreate');
    if (create) create.disabled = count < 2;
    const name = $('#groupName');
    if (name && state.groupName !== name.value) state.groupName = name.value;
    const err = $('#groupError');
    if (err) {
      err.hidden = !state.groupError;
      err.textContent = state.groupError || '';
    }
  }

  function toggleGroupPick(charId) {
    if (!CHAR_MAP[charId]) return;
    const index = state.groupSelected.indexOf(charId);
    if (index === -1) state.groupSelected.push(charId);
    else state.groupSelected.splice(index, 1);
    state.groupError = '';
    renderGroupGrid();
  }

  function createGroup() {
    if (state.groupSelected.length < 2) {
      state.groupError = '群聊至少需要 2 位角色。';
      updateGroupModal();
      return;
    }
    const members = state.groupSelected.slice();
    const first = CHAR_MAP[members[0]];
    const nameInput = $('#groupName');
    const title = String((nameInput && nameInput.value) || state.groupName || '').trim().slice(0, 24) || `${first.name}的群聊`;
    const id = 'g-' + uid();
    const session = {
      id,
      kind: 'group',
      char: first.id,
      members,
      owner: 'me',
      admins: [],
      title,
      pinned: false,
      unread: 0,
      time: '刚刚',
      preview: '群聊已创建',
      messages: [
        { id: 'm' + uid(), from: 'system', kind: 'system', notice: true, text: `${meLabel()} 创建了群聊「${title}」`, time: nowTime() }
      ]
    };
    state.sessions.unshift(session);
    state.activeId = id;
    state.infoId = id;
    state.tab = 'private';
    state.mobileChat = true;
    state.speaker = 'me';
    closeModal();
    save();
    renderAll();
    toast('群聊已创建');
  }

  /* ---------------- group roles / member management ---------------- */
  function openGroupInfo() {
    const s = activeSession();
    if (!s || !isGroup(s)) return;
    stopReplay(true);
    state.infoId = s.id;
    state.modal = 'group-info';
    renderOverlay();
  }

  function openGroupRename() {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return;
    stopReplay(true);
    state.infoId = s.id;
    state.groupRenameValue = s.title;
    state.groupRenameError = '';
    state.modal = 'group-rename';
    renderOverlay();
  }

  function saveGroupName() {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return;
    const input = $('#groupRenameInput');
    const value = String((input && input.value) || state.groupRenameValue || '').trim().slice(0, 24);
    if (!value) {
      state.groupRenameError = '群名不能为空。';
      const err = $('#groupRenameError');
      if (err) {
        err.hidden = false;
        err.textContent = state.groupRenameError;
      }
      return;
    }
    if (value !== s.title) {
      const old = s.title;
      s.title = value;
      s.messages.push({ id: 'm' + uid(), from: 'system', kind: 'system', notice: true, text: `${meLabel()} 将群名从「${old}」改为「${value}」`, time: nowTime() });
      s.time = '刚刚';
      s.preview = previewText(s);
    }
    state.groupRenameError = '';
    closeModal();
    save();
    renderAll();
    toast('群名已保存');
  }

  function toggleGroupAdmin(charId) {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    const c = CHAR_MAP[charId];
    if (!s || !c || !isGroup(s) || !groupCanManage(s)) return;
    if (s.owner === charId) {
      toast('先取消名义群主，再设为管理员。');
      return;
    }
    const isAdmin = s.admins.includes(charId);
    if (isAdmin) s.admins = s.admins.filter((id) => id !== charId);
    else s.admins.push(charId);
    s.messages.push({
      id: 'm' + uid(),
      from: 'system',
      kind: 'system',
      roleNotice: true,
      text: isAdmin ? `${meLabel()} 取消了 ${c.name} 的管理员` : `${meLabel()} 将 ${c.name} 设为管理员`,
      time: nowTime()
    });
    s.time = '刚刚';
    s.preview = previewText(s);
    save();
    renderAll();
    renderOverlay();
    toast(isAdmin ? `已取消 ${c.name} 的管理员` : `已将 ${c.name} 设为管理员`);
  }

  function kickGroupMember(charId) {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    const c = CHAR_MAP[charId];
    if (!s || !c || !isGroup(s) || !groupCanManage(s)) return;
    if (s.members.length <= 1) {
      toast('群聊至少保留一位成员。');
      return;
    }
    if (!window.confirm(`将 ${c.name} 踢出群聊？这会生成一条群提示，且无法撤销。`)) return;
    s.members = s.members.filter((id) => id !== charId);
    s.admins = s.admins.filter((id) => id !== charId);
    if (s.owner === charId) s.owner = 'me';
    if (s.char === charId) s.char = s.members[0];
    if (state.speaker === 'char:' + charId) state.speaker = 'me';
    s.messages.push({
      id: 'm' + uid(),
      from: 'system',
      kind: 'system',
      notice: true,
      text: `${meLabel()} 将 ${c.name} 踢出了群`,
      time: nowTime()
    });
    s.time = '刚刚';
    s.preview = previewText(s);
    save();
    renderAll();
    renderOverlay();
    toast(`${c.name} 已被踢出群聊`);
  }

  // 名义群主：只改称呼，踢人/改名/管理员权限一直在“我”手里。
  function setGroupOwner(charId) {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    const c = CHAR_MAP[charId];
    if (!s || !c || !isGroup(s) || !groupCanManage(s)) return;
    const back = s.owner === charId;
    s.owner = back ? 'me' : charId;
    if (!back) s.admins = s.admins.filter((id) => id !== charId);
    s.messages.push({
      id: 'm' + uid(),
      from: 'system',
      kind: 'system',
      roleNotice: true,
      text: back ? `${meLabel()} 把群主收回给自己` : `${meLabel()} 将 ${c.name} 设为名义群主`,
      time: nowTime()
    });
    s.time = '刚刚';
    s.preview = previewText(s);
    save();
    renderAll();
    renderOverlay();
    toast(back ? '群主已回到你这里' : `${c.name} 现在是名义群主，踢人权限仍在你这里`);
  }

  // 隐藏 / 显示群主、管理员的变更提示：只影响显示，消息永远保留在会话数据里。
  function toggleRoleNotices() {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return;
    s.hideRoleNotices = !s.hideRoleNotices;
    s.preview = previewText(s);
    save();
    renderAll();
    renderOverlay();
    toast(s.hideRoleNotices ? '已隐藏群主 / 管理员变更提示（消息未删除）' : '已显示群主 / 管理员变更提示');
  }

  /* ---------------- group member adding ---------------- */
  function groupAddCandidates() {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return [];
    const have = new Set(s.members);
    const q = state.groupAddQuery.trim().toLowerCase();
    return CHARACTERS.filter((c) => {
      if (have.has(c.id)) return false;
      if (state.groupAddGame !== 'all' && c.game !== state.groupAddGame) return false;
      if (!q) return true;
      const g = GAME_MAP[c.game];
      return (
        c.name.toLowerCase().includes(q) ||
        (c.tag || '').toLowerCase().includes(q) ||
        (c.section || '').toLowerCase().includes(q) ||
        (g ? g.name.toLowerCase().includes(q) : false)
      );
    });
  }

  function openGroupAdd() {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s) || !groupCanManage(s)) return;
    state.infoId = s.id;
    state.groupAddSelected = [];
    state.groupAddQuery = '';
    state.groupAddGame = 'all';
    state.modal = 'group-add';
    closeMenus();
    renderOverlay();
    const input = document.getElementById('addSearch');
    if (input) {
      input.focus();
      input.select();
    }
  }

  function renderGroupAddTabs() {
    const host = $('#addTabs');
    if (!host) return;
    host.innerHTML =
      `<button class="picker-tab ${state.groupAddGame === 'all' ? 'active' : ''}" data-action="add-game" data-game="all" style="--gc:#b9bfc9"><span class="dot"></span>全部</button>` +
      GAMES.map(
        (g) =>
          `<button class="picker-tab ${state.groupAddGame === g.id ? 'active' : ''}" data-action="add-game" data-game="${g.id}" style="--gc:${g.color}" title="${esc(g.name)}"><span class="dot"></span>${esc(gameLabel(g))}</button>`
      ).join('');
  }

  function renderGroupAddGrid() {
    const host = $('#addGrid');
    if (!host) return;
    const list = groupAddCandidates();
    if (!list.length) {
      host.innerHTML = `<div class="picker-empty">没有更多可添加的角色</div>`;
      return;
    }
    host.innerHTML = list
      .map((c) => {
        const g = gameOf(c);
        const picked = state.groupAddSelected.includes(c.id);
        return `<button type="button" class="pick-item add-item ${picked ? 'checked' : ''}" data-action="add-pick" data-char="${c.id}" aria-pressed="${picked ? 'true' : 'false'}">
          <span class="pick-check" style="${picked ? '' : 'display:none'}">${icon('i-check')}</span>
          ${avatarHTML(c, '')}
          <span class="pick-name">${esc(c.name)}</span>
          <span class="pick-tag">${esc(c.section || gameLabel(g))}</span>
        </button>`;
      })
      .join('');
  }

  function updateGroupAddModal() {
    const count = state.groupAddSelected.length;
    const cnt = $('#addCount');
    if (cnt) cnt.textContent = count ? `已选 ${count} 位` : '选择要添加的角色';
    const btn = $('#addConfirm');
    if (btn) {
      btn.disabled = count === 0;
      btn.textContent = count ? `添加 ${count} 位` : '添加';
    }
  }

  function toggleGroupAddPick(charId) {
    const i = state.groupAddSelected.indexOf(charId);
    if (i >= 0) state.groupAddSelected.splice(i, 1);
    else state.groupAddSelected.push(charId);
    const el = document.querySelector(`#addGrid .add-item[data-char="${charId}"]`);
    if (el) {
      const on = state.groupAddSelected.includes(charId);
      el.classList.toggle('checked', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
      const chk = el.querySelector('.pick-check');
      if (chk) chk.style.display = on ? '' : 'none';
    }
    updateGroupAddModal();
  }

  function confirmGroupAdd() {
    const ids = state.groupAddSelected.slice();
    if (!ids.length) return;
    closeModal();
    addGroupMembers(ids);
  }

  function addGroupMembers(ids) {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s) || !groupCanManage(s)) return;
    const have = new Set(s.members);
    const fresh = ids.filter((id) => CHAR_MAP[id] && !have.has(id));
    if (!fresh.length) {
      toast('这些角色已经在群里了。');
      return;
    }
    s.members = s.members.concat(fresh);
    const names = fresh.map((id) => CHAR_MAP[id].name).join('、');
    s.messages.push({
      id: 'm' + uid(),
      from: 'system',
      kind: 'system',
      notice: true,
      text: `${groupActorName(s)} 将 ${names} 拉进了群`,
      time: nowTime()
    });
    s.time = '刚刚';
    s.preview = previewText(s);
    save();
    renderAll();
    toast(`已将 ${names} 拉进群`);
  }

  /* ---------------- member join / kick through narration ---------------- */
  function memberActorChip(a, kind) {
    const active = kind === 'add' ? state.memberAddActor === a.id : state.memberKickActor === a.id;
    const action = kind === 'add' ? 'member-add-actor' : 'member-kick-actor';
    const av =
      a.id === 'me'
        ? `<span class="avatar av-24" style="--gc-soft:#FFE7EF;--gc-header:#A06A86"><span class="initial">${esc(profileInitial())}</span></span>`
        : avatarHTML(a.char, 'av-24');
    return `<button type="button" class="actor-chip ${active ? 'active' : ''}" data-action="${action}" data-id="${esc(a.id)}" aria-pressed="${active ? 'true' : 'false'}" title="${esc(a.name)} · ${esc(a.roleLabel)}">
      ${av}<span class="actor-chip-copy"><b>${esc(a.name)}</b><small>${esc(a.roleLabel)}</small></span>
    </button>`;
  }

  function memberAddActorOptions(s) {
    return [{ id: 'me', name: meLabel(), roleLabel: '群主' }].concat(
      membersOf(s).map((c) => ({ id: c.id, name: c.name, roleLabel: groupRoleLabel(s, c.id), char: c }))
    );
  }

  function memberKickActorOptions(s) {
    const list = [{ id: 'me', name: meLabel(), roleLabel: '群主' }];
    if (s.owner && s.owner !== 'me' && s.members.includes(s.owner) && CHAR_MAP[s.owner]) {
      list.push({ id: s.owner, name: CHAR_MAP[s.owner].name, roleLabel: '名义群主', char: CHAR_MAP[s.owner] });
    }
    s.admins.forEach((id) => {
      if (id === s.owner || !s.members.includes(id) || !CHAR_MAP[id]) return;
      list.push({ id, name: CHAR_MAP[id].name, roleLabel: '管理员', char: CHAR_MAP[id] });
    });
    return list;
  }

  function actorNameOf(id) {
    if (id && id !== 'me' && CHAR_MAP[id]) return CHAR_MAP[id].name;
    return meLabel();
  }

  function openMemberAdd() {
    const s = activeSession();
    if (!s || !isGroup(s)) return;
    stopReplay(true);
    closeMenus();
    state.infoId = s.id;
    state.memberAddSelected = [];
    state.memberAddGame = 'all';
    state.memberAddQuery = '';
    const sp = String(state.speaker || '');
    state.memberAddActor = sp.indexOf('char:') === 0 && s.members.includes(sp.slice(5)) ? sp.slice(5) : 'me';
    state.modal = 'member-add';
    renderOverlay();
  }

  function renderMemberAddActors() {
    const host = $('#memberAddActors');
    if (!host) return;
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return;
    host.innerHTML = memberAddActorOptions(s).map((a) => memberActorChip(a, 'add')).join('');
  }

  function memberAddCandidates() {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return [];
    const have = new Set(s.members);
    const q = state.memberAddQuery.trim().toLowerCase();
    return CHARACTERS.filter((c) => {
      if (have.has(c.id)) return false;
      if (state.memberAddGame !== 'all' && c.game !== state.memberAddGame) return false;
      if (!q) return true;
      const g = GAME_MAP[c.game];
      return (
        c.name.toLowerCase().includes(q) ||
        (c.tag || '').toLowerCase().includes(q) ||
        (c.section || '').toLowerCase().includes(q) ||
        (g ? g.name.toLowerCase().includes(q) : false)
      );
    });
  }

  function renderMemberAddTabs() {
    const host = $('#memberAddTabs');
    if (!host) return;
    host.innerHTML =
      `<button class="picker-tab ${state.memberAddGame === 'all' ? 'active' : ''}" data-action="member-add-game" data-game="all" style="--gc:#b9bfc9"><span class="dot"></span>全部</button>` +
      GAMES.map(
        (g) =>
          `<button class="picker-tab ${state.memberAddGame === g.id ? 'active' : ''}" data-action="member-add-game" data-game="${g.id}" style="--gc:${g.color}" title="${esc(g.name)}"><span class="dot"></span>${esc(gameLabel(g))}</button>`
      ).join('');
  }

  function renderMemberAddGrid() {
    const host = $('#memberAddGrid');
    if (!host) return;
    const list = memberAddCandidates();
    if (!list.length) {
      host.innerHTML = `<div class="picker-empty">没有更多可加入的角色</div>`;
      updateMemberAddModal();
      return;
    }
    host.innerHTML = list
      .map((c) => {
        const g = gameOf(c);
        const picked = state.memberAddSelected.includes(c.id);
        return `<button type="button" class="pick-item add-item ${picked ? 'checked' : ''}" data-action="member-add-pick" data-char="${c.id}" aria-pressed="${picked ? 'true' : 'false'}">
          <span class="pick-check" style="${picked ? '' : 'display:none'}">${icon('i-check')}</span>
          ${avatarHTML(c, '')}
          <span class="pick-name">${esc(c.name)}</span>
          <span class="pick-tag">${esc(c.section || gameLabel(g))}</span>
        </button>`;
      })
      .join('');
    updateMemberAddModal();
  }

  function updateMemberAddModal() {
    const count = state.memberAddSelected.length;
    const cnt = $('#memberAddCount');
    if (cnt) cnt.textContent = count ? `已选 ${count} 位` : '选择要拉进群的角色';
    const btn = $('#memberAddConfirm');
    if (btn) {
      btn.disabled = count === 0;
      btn.textContent = count ? `加入 ${count} 位` : '加入';
    }
  }

  function toggleMemberAddPick(charId) {
    const i = state.memberAddSelected.indexOf(charId);
    if (i >= 0) state.memberAddSelected.splice(i, 1);
    else state.memberAddSelected.push(charId);
    const el = document.querySelector(`#memberAddGrid .add-item[data-char="${charId}"]`);
    if (el) {
      const on = state.memberAddSelected.includes(charId);
      el.classList.toggle('checked', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
      const chk = el.querySelector('.pick-check');
      if (chk) chk.style.display = on ? '' : 'none';
    }
    updateMemberAddModal();
  }

  function confirmMemberAdd() {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return;
    const ids = state.memberAddSelected.slice();
    const actorId = state.memberAddActor;
    if (!ids.length) return;
    if (actorId !== 'me' && !s.members.includes(actorId)) {
      toast('操作者已经不在群里了，请重新选择。');
      return;
    }
    const have = new Set(s.members);
    const fresh = ids.filter((id) => CHAR_MAP[id] && !have.has(id));
    if (!fresh.length) {
      toast('这些角色已经在群里了。');
      return;
    }
    const actorName = actorNameOf(actorId);
    const names = fresh.map((id) => CHAR_MAP[id].name).join('、');
    s.members = s.members.concat(fresh);
    s.messages.push({
      id: 'm' + uid(),
      from: 'system',
      kind: 'system',
      notice: true,
      text: `${actorName} 将 ${names} 拉进了群`,
      time: nowTime()
    });
    s.time = '刚刚';
    s.preview = previewText(s);
    closeModal();
    save();
    renderAll();
    toast(`${actorName} 将 ${names} 拉进了群`);
  }

  function openMemberKick() {
    const s = activeSession();
    if (!s || !isGroup(s)) return;
    stopReplay(true);
    closeMenus();
    state.infoId = s.id;
    state.memberKickTarget = '';
    const opts = memberKickActorOptions(s);
    const sp = String(state.speaker || '');
    const cur = sp.indexOf('char:') === 0 ? sp.slice(5) : '';
    state.memberKickActor = opts.some((a) => a.id === cur) ? cur : 'me';
    state.modal = 'member-kick';
    renderOverlay();
  }

  function renderMemberKickActors() {
    const host = $('#memberKickActors');
    if (!host) return;
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return;
    host.innerHTML = memberKickActorOptions(s).map((a) => memberActorChip(a, 'kick')).join('');
  }

  function memberKickCandidates() {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return [];
    return membersOf(s).filter((c) => c.id !== state.memberKickActor);
  }

  function renderMemberKickGrid() {
    const host = $('#memberKickGrid');
    if (!host) return;
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return;
    const list = memberKickCandidates();
    if (!list.length) {
      host.innerHTML = `<div class="picker-empty" style="grid-column:1/-1">没有可以踢出的成员</div>`;
      updateMemberKickModal();
      return;
    }
    host.innerHTML = list
      .map((c) => {
        const picked = state.memberKickTarget === c.id;
        return `<button type="button" class="pick-item member-kick-item ${picked ? 'checked' : ''}" data-action="member-kick-target" data-char="${c.id}" aria-pressed="${picked ? 'true' : 'false'}">
          <span class="pick-check" style="${picked ? '' : 'display:none'}">${icon('i-check')}</span>
          ${avatarHTML(c, '')}
          <span class="pick-name">${esc(c.name)}</span>
          <span class="pick-tag">${esc(groupRoleLabel(s, c.id))}</span>
        </button>`;
      })
      .join('');
    updateMemberKickModal();
  }

  function updateMemberKickModal() {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return;
    const cnt = $('#memberKickCount');
    const btn = $('#memberKickConfirm');
    const tooFew = s.members.length <= 1;
    const target = CHAR_MAP[state.memberKickTarget];
    if (cnt) cnt.textContent = tooFew ? '群聊至少保留一位成员' : target ? `将踢出 ${target.name}` : '选择要踢出的成员';
    if (btn) {
      btn.disabled = tooFew || !target;
      btn.textContent = target && !tooFew ? `踢出 ${target.name}` : '踢出';
    }
  }

  function confirmMemberKick() {
    const s = state.sessions.find((x) => x.id === state.infoId) || activeSession();
    if (!s || !isGroup(s)) return;
    const targetId = state.memberKickTarget;
    const c = CHAR_MAP[targetId];
    const actorId = state.memberKickActor;
    if (!c || !s.members.includes(targetId)) return;
    if (s.members.length <= 1) {
      toast('群聊至少保留一位成员。');
      return;
    }
    const allowed = memberKickActorOptions(s).some((a) => a.id === actorId);
    if (!allowed) {
      toast('操作者已经不具备踢人身份，请重新选择。');
      return;
    }
    if (actorId === targetId) {
      toast('不能把自己踢出群。');
      return;
    }
    const actorName = actorNameOf(actorId);
    s.members = s.members.filter((id) => id !== targetId);
    s.admins = s.admins.filter((id) => id !== targetId);
    if (s.owner === targetId) s.owner = 'me';
    if (s.char === targetId) s.char = s.members[0];
    if (state.speaker === 'char:' + targetId) state.speaker = 'me';
    s.messages.push({
      id: 'm' + uid(),
      from: 'system',
      kind: 'system',
      notice: true,
      text: `${actorName} 将 ${c.name} 踢出了群`,
      time: nowTime()
    });
    s.time = '刚刚';
    s.preview = previewText(s);
    closeModal();
    save();
    renderAll();
    toast(`${actorName} 将 ${c.name} 踢出了群`);
  }

  /* ---------------- message editing / replay ---------------- */
  function messageDeleteSummary(m) {
    if (m.kind === 'story') return `羁绊剧情：${m.title || '未命名剧情'}`;
    if (m.kind === 'choice') return `回复选项：${(m.options || []).join(' / ')}`;
    if (m.kind === 'image') return '图片消息';
    if (m.kind === 'sticker') return `贴图：${m.text}`;
    return m.text || '这条消息';
  }

  function openDeleteMessage(id) {
    const s = activeSession();
    const m = s && s.messages.find((x) => x.id === id);
    if (!s || !m) return;
    stopReplay(true);
    state.deleteMsgId = id;
    state.modal = 'delete-msg';
    renderOverlay();
  }

  function confirmDeleteMessage() {
    const s = activeSession();
    if (!s) return;
    const idx = s.messages.findIndex((x) => x.id === state.deleteMsgId);
    if (idx < 0) {
      closeModal();
      return;
    }
    s.messages.splice(idx, 1);
    s.preview = previewText(s);
    s.time = '刚刚';
    state.deleteMsgId = null;
    closeModal();
    save();
    renderMessages();
    updateChatRow(s);
    toast('消息已删除');
  }

  function editMessage(id) {
    const s = activeSession();
    const m = s && s.messages.find((x) => x.id === id);
    if (!s || !m) return;
    if (m.kind === 'sticker' || m.kind === 'image' || m.kind === 'system') {
      toast('这条消息不支持直接改文字。');
      return;
    }
    stopReplay(true);
    state.editMsgId = id;
    state.editMsgText =
      m.kind === 'story' ? m.title || '' : m.kind === 'choice' ? (m.options || []).join('\n') : m.text || '';
    state.editMsgError = '';
    state.modal = 'edit-msg';
    renderOverlay();
  }

  function saveMessageEdit() {
    const s = activeSession();
    const m = s && s.messages.find((x) => x.id === state.editMsgId);
    if (!s || !m) return;
    const input = $('#editMsgInput');
    const value = String((input && input.value) || state.editMsgText || '').trim();
    if (!value) {
      state.editMsgError = '文字不能为空。';
      const err = $('#editMsgError');
      if (err) {
        err.hidden = false;
        err.textContent = state.editMsgError;
      }
      return;
    }
    if (m.kind === 'story') m.title = value;
    else if (m.kind === 'choice') {
      const options = value
        .split(/[\/\n]/)
        .map((x) => x.trim())
        .filter(Boolean)
        .slice(0, 8);
      if (options.length < 2) {
        state.editMsgError = '回复选项至少保留 2 个，每行一个。';
        const err = $('#editMsgError');
        if (err) {
          err.hidden = false;
          err.textContent = state.editMsgError;
        }
        return;
      }
      m.options = options;
      if (m.picked && !options.includes(m.picked)) delete m.picked;
    } else m.text = value;
    m.edited = true;
    s.preview = previewText(s);
    state.editMsgError = '';
    closeModal();
    save();
    renderMessages();
    updateChatRow(s);
    toast('文字已修改');
  }

  /* ---------------- conversation video: range + UI style + MM:SS playback ---------------- */
  const RECORD_ENDPOINT = 'http://127.0.0.1:5190/api/record';
  const RECORD_W = 1080;
  const RECORD_H = 1350;
  const VIDEO_STYLE_KEY = 'altalk.video.style.v1';
  const VIDEO_UI_FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
  const VIDEO_CHAT_FONT = '"Blueaka", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif';
  const VIDEO_STYLES = [
    { id: 'momotalk', name: 'Momotalk', desc: '游戏原版 · 深色学生气泡 · 蓝色己方气泡' },
    { id: 'altalk', name: 'Altalk', desc: '奶油纸感 · 白底气泡 · 渐变己方气泡' }
  ];
  const recordImages = new Map();

  function recordImage(src) {
    if (!src) return Promise.resolve(null);
    if (recordImages.has(src)) return recordImages.get(src);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    recordImages.set(src, p);
    return p;
  }

  function videoStyleInfo(id) {
    return VIDEO_STYLES.find((x) => x.id === id) || VIDEO_STYLES[0];
  }

  function recordRoundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function recordWrap(ctx, text, maxWidth) {
    const chars = Array.from(String(text || ''));
    const lines = [];
    let line = '';
    for (const ch of chars) {
      if (ch === '\n') {
        lines.push(line);
        line = '';
        continue;
      }
      const next = line + ch;
      if (line && ctx.measureText(next).width > maxWidth) {
        lines.push(line);
        line = ch;
      } else {
        line = next;
      }
    }
    if (line || !lines.length) lines.push(line);
    return lines;
  }

  function videoShade(hex, amount) {
    const raw = String(hex || '#3B6EF6').replace('#', '');
    const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw.padEnd(6, '0').slice(0, 6);
    const n = parseInt(full, 16);
    let r = (n >> 16) & 255;
    let g = (n >> 8) & 255;
    let b = n & 255;
    const t = amount < 0 ? 0 : 255;
    const p = Math.min(1, Math.abs(amount));
    r = Math.round(r + (t - r) * p);
    g = Math.round(g + (t - g) * p);
    b = Math.round(b + (t - b) * p);
    return `rgb(${r},${g},${b})`;
  }

  const videoEase = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);

  function videoTheme(styleId, g) {
    const accent = g.color || '#3B6EF6';
    if (styleId === 'altalk') {
      return {
        id: 'altalk',
        name: 'Altalk',
        fontChat: VIDEO_UI_FONT,
        accent,
        accentDeep: videoShade(accent, -0.28),
        accentSoft: g.soft || videoShade(accent, 0.84),
        bg: ['#FBF6EC', '#F1E7D7'],
        areaTop: 222,
        headerH: 222
      };
    }
    return {
      id: 'momotalk',
      name: 'Momotalk',
      fontChat: VIDEO_CHAT_FONT,
      accent,
      accentDeep: videoShade(accent, -0.2),
      accentSoft: g.soft || videoShade(accent, 0.86),
      bg: ['#F5F8FB', '#EEF4FA'],
      areaTop: 168,
      headerH: 168
    };
  }

  function videoLayoutBlock(ctx, s, m, prev, theme, g) {
    const kind = m.kind || 'text';
    const fromMe = m.from === 'me';
    const sender = fromMe ? null : senderOf(m, s) || charOf(s);
    const first = !prev || prev.from !== m.from || kind === 'choice' || kind === 'story' || prev.kind === 'choice' || prev.kind === 'story';
    const showName = first && !fromMe && !!sender;
    const nameH = showName ? 34 : 0;
    const base = { m, kind, fromMe, sender, first, showName, nameH, notice: isSystemNotice(m) };

    if (kind === 'system') {
      ctx.font = `28px ${theme.fontChat}`;
      const lines = recordWrap(ctx, m.text || '', 760);
      const textW = Math.max(...lines.map((l) => ctx.measureText(l).width), 10);
      if (theme.id === 'altalk') {
        const cardW = Math.min(900, Math.max(380, textW + 76));
        const h = 26 + 34 + 10 + lines.length * 42 + 24;
        return { ...base, h, cardW, lines, time: m.time || '' };
      }
      const cardW = Math.min(880, Math.max(240, textW + 72));
      const h = 24 + 30 + lines.length * 42 + 24;
      return { ...base, h, cardW, lines, time: m.time || '' };
    }
    if (kind === 'story') {
      ctx.font = `bold 31px ${theme.fontChat}`;
      const titleLines = recordWrap(ctx, m.title || '羁绊剧情', 760);
      ctx.font = `22px ${theme.fontChat}`;
      const subLines = recordWrap(ctx, m.sub || g.name || '', 760);
      const h = 28 + 32 + 14 + titleLines.length * 44 + 8 + subLines.length * 30 + 24;
      return { ...base, h, titleLines, subLines };
    }
    if (kind === 'choice') {
      const options = (Array.isArray(m.options) ? m.options : []).slice(0, 12).map((o) => String(o || ''));
      ctx.font = `26px ${theme.fontChat}`;
      const rows = options.map((o) => ({ lines: recordWrap(ctx, o, 700), h: 0 }));
      rows.forEach((r) => { r.h = Math.max(54, r.lines.length * 34 + 20); });
      const h = 28 + 32 + 14 + rows.reduce((n, r) => n + r.h + 10, 0) + 16;
      return { ...base, h, rows };
    }
    if (kind === 'sticker') {
      const emoji = m.text || '🙂';
      ctx.font = `86px "Segoe UI Emoji", ${theme.fontChat}`;
      const emojiW = Math.min(600, Math.max(96, ctx.measureText(emoji).width + 12));
      return { ...base, h: nameH + 122, emoji, emojiW };
    }
    if (kind === 'image') {
      return { ...base, h: nameH + 260, cardW: 430, cardH: 260 };
    }
    ctx.font = `28px ${theme.fontChat}`;
    const lines = recordWrap(ctx, m.text || '', 620);
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width), 40);
    const bw = Math.min(672, Math.max(150, textW + 52));
    const bh = lines.length * 42 + 28;
    return { ...base, h: nameH + bh, bw, bh, lines };
  }

  function videoDrawAvatar(ctx, img, x, y, size, radius, color, initial) {
    ctx.save();
    if (radius >= size / 2) {
      ctx.beginPath();
      ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
      ctx.closePath();
    } else {
      recordRoundRect(ctx, x, y, size, size, radius);
    }
    ctx.clip();
    if (img && img.naturalWidth) {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const sx = (img.naturalWidth - side) / 2;
      const sy = (img.naturalHeight - side) / 2;
      ctx.drawImage(img, sx, sy, side, side, x, y, size, size);
    } else {
      ctx.fillStyle = color || '#94A3B8';
      ctx.fillRect(x, y, size, size);
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.round(size * 0.4)}px ${VIDEO_UI_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initial || '?', x + size / 2, y + size / 2 + 2);
    }
    ctx.restore();
  }

  function videoBuildModel(ctx, s, picked, styleId, interval) {
    const g = gameOf(charOf(s));
    const theme = videoTheme(styleId, g);
    const W = RECORD_W;
    const H = RECORD_H;
    const areaTop = theme.areaTop;
    const areaBottom = H - 92;
    const areaH = areaBottom - areaTop;
    const blocks = [];
    let prev = null;
    for (const m of picked) {
      blocks.push(videoLayoutBlock(ctx, s, m, prev, theme, g));
      prev = m.kind === 'system' ? null : m;
    }
    let y = 0;
    blocks.forEach((b, i) => {
      const gap = i === 0 ? 16 : b.kind === 'system' || blocks[i - 1].kind === 'system' ? 34 : b.first ? 26 : 12;
      y += gap;
      b.y = y;
      y += b.h;
      b.scrollTarget = Math.max(0, b.y + b.h + 36 - areaH);
    });
    const totalContent = y + 40;
    const fadeMs = Math.max(120, Math.min(240, interval * 0.5));
    const scrollMs = Math.max(120, Math.min(320, interval * 0.45));
    const leadIn = 450;
    blocks.forEach((b, i) => { b.appear = leadIn + i * interval; });
    const totalMs = leadIn + blocks.length * interval + 350;
    const headChar = isGroup(s) ? membersOf(s)[0] : charOf(s);
    const title = s.title || (charOf(s) ? charOf(s).name : '对话');
    const sub = isGroup(s)
      ? `群聊 · ${membersOf(s).length + 1} 位成员 · 无 AI`
      : `${charOf(s) ? charOf(s).name : ''} · AI 私聊`;

    const base = document.createElement('canvas');
    base.width = W;
    base.height = H;
    const bctx = base.getContext('2d');
    videoDrawChrome(bctx, { s, g, theme, headChar, title, sub, styleId });

    return {
      s, g, theme, styleId, blocks, interval, fadeMs, scrollMs, leadIn, totalMs,
      areaTop, areaBottom, areaH, totalContent, base, title, sub
    };
  }

  function videoDrawChrome(ctx, model) {
    const W = RECORD_W;
    const H = RECORD_H;
    const { g, theme, headChar, title, sub } = model;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, theme.bg[0]);
    bg.addColorStop(1, theme.bg[1]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    if (theme.id === 'altalk') {
      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.arc(1010, -40, 360, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.09;
      ctx.beginPath();
      ctx.arc(40, H - 40, 280, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(120,95,65,.12)';
      for (let yy = 250; yy < H - 110; yy += 46) {
        for (let xx = 34; xx < W; xx += 46) {
          ctx.beginPath();
          ctx.arc(xx, yy, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      ctx.save();
      ctx.shadowColor = 'rgba(80,55,25,.20)';
      ctx.shadowBlur = 38;
      ctx.shadowOffsetY = 14;
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      recordRoundRect(ctx, 44, 38, 992, 152, 38);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(120,95,65,.12)';
      ctx.lineWidth = 1.5;
      recordRoundRect(ctx, 44, 38, 992, 152, 38);
      ctx.stroke();

      ctx.fillStyle = g.color;
      recordRoundRect(ctx, 76, 70, 10, 88, 5);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      recordRoundRect(ctx, 100, 70, 92, 92, 30);
      ctx.fill();
      if (headChar) videoDrawAvatar(ctx, headChar._videoImg, 104, 74, 84, 24, g.color, headChar.name.slice(0, 1));

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#2B241C';
      ctx.font = `bold 34px ${VIDEO_UI_FONT}`;
      ctx.fillText(title, 214, 100);
      ctx.fillStyle = '#8B7A68';
      ctx.font = `21px ${VIDEO_UI_FONT}`;
      ctx.fillText(sub, 214, 136);

      ctx.fillStyle = theme.accentSoft;
      recordRoundRect(ctx, 868, 86, 126, 46, 23);
      ctx.fill();
      ctx.fillStyle = theme.accentDeep;
      ctx.font = `bold 20px ${VIDEO_UI_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('Altalk', 931, 116);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#A08B76';
      ctx.font = `18px ${VIDEO_UI_FONT}`;
      ctx.fillText('Altalk', W / 2, H - 34);
      ctx.fillStyle = g.color;
      ctx.beginPath();
      ctx.arc(W / 2 - 104, H - 40, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(W / 2 + 104, H - 40, 5, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.fillRect(0, 0, W, theme.headerH);
    ctx.fillStyle = g.color;
    ctx.fillRect(0, 0, W, 8);
    ctx.strokeStyle = '#E2EAF3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, theme.headerH);
    ctx.lineTo(W, theme.headerH);
    ctx.stroke();

    if (headChar) videoDrawAvatar(ctx, headChar._videoImg, 40, 46, 76, 38, g.color, headChar.name.slice(0, 1));
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#111827';
    ctx.font = `bold 34px ${VIDEO_UI_FONT}`;
    ctx.fillText(title, 136, 82);
    ctx.fillStyle = '#64748B';
    ctx.font = `20px ${VIDEO_UI_FONT}`;
    ctx.fillText(sub, 136, 118);
    ctx.fillStyle = '#B6C2D2';
    [978, 1002, 1026].forEach((x) => {
      ctx.beginPath();
      ctx.arc(x, 86, 5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94A3B8';
    ctx.font = `18px ${VIDEO_UI_FONT}`;
    ctx.fillText('Altalk · Momotalk', W / 2, H - 34);
    ctx.fillStyle = g.color;
    ctx.fillRect(W / 2 + 116, H - 44, 8, 8);
  }

  function videoDrawBlock(ctx, model, b) {
    const W = RECORD_W;
    const { theme, s, g } = model;
    ctx.textBaseline = 'alphabetic';

    if (b.kind === 'system') {
      const x = (W - b.cardW) / 2;
      const isNotice = !!b.notice;
      if (theme.id === 'altalk') {
        ctx.save();
        ctx.shadowColor = isNotice ? 'rgba(60,80,100,.12)' : 'rgba(120,85,35,.16)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 8;
        ctx.fillStyle = isNotice ? '#F7F9FB' : '#FFFDF7';
        recordRoundRect(ctx, x, 0, b.cardW, b.h, 26);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = isNotice ? '#DCE3EA' : '#E7D7BD';
        ctx.lineWidth = 2;
        recordRoundRect(ctx, x, 0, b.cardW, b.h, 26);
        ctx.stroke();
        ctx.fillStyle = isNotice ? '#9AA7B4' : g.color;
        recordRoundRect(ctx, x + 30, 28, 6, 26, 3);
        ctx.fill();
        ctx.font = `bold 22px ${VIDEO_UI_FONT}`;
        ctx.textAlign = 'left';
        ctx.fillStyle = isNotice ? '#6F7E8D' : theme.accentDeep;
        ctx.fillText(isNotice ? '系统消息' : '旁白', x + 46, 48);
        if (b.time) {
          ctx.textAlign = 'right';
          ctx.font = `20px ${VIDEO_UI_FONT}`;
          ctx.fillStyle = isNotice ? '#93A0AD' : '#B08A5A';
          ctx.fillText(b.time, x + b.cardW - 30, 48);
        }
        ctx.textAlign = 'left';
        ctx.font = `28px ${theme.fontChat}`;
        ctx.fillStyle = isNotice ? '#4B5866' : '#4A3A26';
        b.lines.forEach((line, i) => ctx.fillText(line, x + 32, 96 + i * 42));
      } else if (isNotice) {
        ctx.fillStyle = '#E1E7EC';
        recordRoundRect(ctx, x, 0, b.cardW, b.h, 20);
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.font = `bold 20px ${VIDEO_UI_FONT}`;
        ctx.fillStyle = '#7A8794';
        ctx.fillText('系统消息', x + 28, 44);
        if (b.time) {
          ctx.textAlign = 'right';
          ctx.font = `18px ${VIDEO_UI_FONT}`;
          ctx.fillStyle = '#8E9AA7';
          ctx.fillText(b.time, x + b.cardW - 26, 44);
        }
        ctx.textAlign = 'center';
        ctx.font = `28px ${theme.fontChat}`;
        ctx.fillStyle = '#2A323E';
        b.lines.forEach((line, i) => ctx.fillText(line, W / 2, 86 + i * 42));
      } else {
        ctx.fillStyle = '#FFF8EA';
        recordRoundRect(ctx, x, 0, b.cardW, b.h, 20);
        ctx.fill();
        ctx.strokeStyle = '#EAD5AF';
        ctx.lineWidth = 2;
        recordRoundRect(ctx, x, 0, b.cardW, b.h, 20);
        ctx.stroke();
        ctx.fillStyle = '#D9A441';
        recordRoundRect(ctx, x + 24, 26, 5, 24, 2.5);
        ctx.fill();
        ctx.textAlign = 'left';
        ctx.font = `bold 20px ${VIDEO_UI_FONT}`;
        ctx.fillStyle = '#A97B18';
        ctx.fillText('旁白', x + 40, 44);
        if (b.time) {
          ctx.textAlign = 'right';
          ctx.font = `18px ${VIDEO_UI_FONT}`;
          ctx.fillStyle = '#B08A5A';
          ctx.fillText(b.time, x + b.cardW - 26, 44);
        }
        ctx.textAlign = 'left';
        ctx.font = `28px ${theme.fontChat}`;
        ctx.fillStyle = '#4A3A26';
        b.lines.forEach((line, i) => ctx.fillText(line, x + 32, 86 + i * 42));
      }
      return;
    }

    if (b.kind === 'story') {
      const x = 110;
      const w = W - 220;
      ctx.save();
      ctx.shadowColor = theme.id === 'altalk' ? 'rgba(80,55,25,.16)' : 'rgba(20,30,50,.08)';
      ctx.shadowBlur = theme.id === 'altalk' ? 28 : 16;
      ctx.shadowOffsetY = theme.id === 'altalk' ? 10 : 6;
      ctx.fillStyle = '#FFFFFF';
      recordRoundRect(ctx, x, 0, w, b.h, theme.id === 'altalk' ? 30 : 22);
      ctx.fill();
      ctx.restore();
      if (theme.id === 'altalk') {
        ctx.fillStyle = g.color;
        recordRoundRect(ctx, x + 28, 26, 8, 28, 4);
        ctx.fill();
      }
      ctx.strokeStyle = theme.id === 'altalk' ? 'rgba(120,95,65,.12)' : '#DCE5F0';
      ctx.lineWidth = 2;
      recordRoundRect(ctx, x, 0, w, b.h, theme.id === 'altalk' ? 30 : 22);
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.font = `bold 22px ${VIDEO_UI_FONT}`;
      ctx.fillStyle = theme.id === 'altalk' ? theme.accentDeep : '#3B6EF6';
      ctx.fillText('羁绊剧情', x + (theme.id === 'altalk' ? 48 : 30), 50);
      ctx.fillStyle = theme.id === 'altalk' ? '#2B241C' : '#1F2937';
      ctx.font = `bold 31px ${theme.fontChat}`;
      const titleTop = 28 + 32 + 14;
      b.titleLines.forEach((line, i) => ctx.fillText(line, x + 30, titleTop + 31 + i * 44));
      ctx.fillStyle = '#8B7A68';
      if (theme.id !== 'altalk') ctx.fillStyle = '#64748B';
      ctx.font = `22px ${theme.fontChat}`;
      const subTop = titleTop + b.titleLines.length * 44 + 8;
      b.subLines.forEach((line, i) => ctx.fillText(line, x + 30, subTop + 23 + i * 30));
      return;
    }

    if (b.kind === 'choice') {
      const x = 110;
      const w = W - 220;
      ctx.save();
      ctx.shadowColor = theme.id === 'altalk' ? 'rgba(80,55,25,.16)' : 'rgba(20,30,50,.08)';
      ctx.shadowBlur = theme.id === 'altalk' ? 28 : 16;
      ctx.shadowOffsetY = theme.id === 'altalk' ? 10 : 6;
      ctx.fillStyle = '#FFFFFF';
      recordRoundRect(ctx, x, 0, w, b.h, theme.id === 'altalk' ? 30 : 22);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = theme.id === 'altalk' ? 'rgba(120,95,65,.12)' : '#DCE5F0';
      ctx.lineWidth = 2;
      recordRoundRect(ctx, x, 0, w, b.h, theme.id === 'altalk' ? 30 : 22);
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillStyle = theme.id === 'altalk' ? theme.accentDeep : '#3B6EF6';
      ctx.font = `bold 22px ${VIDEO_UI_FONT}`;
      ctx.fillText('回复选项', x + 30, 50);
      let cy = 28 + 32 + 14;
      b.rows.forEach((row) => {
        ctx.fillStyle = theme.id === 'altalk' ? theme.accentSoft : '#F1F5FB';
        recordRoundRect(ctx, x + 26, cy, w - 52, row.h, theme.id === 'altalk' ? 22 : 18);
        ctx.fill();
        ctx.fillStyle = theme.id === 'altalk' ? '#2B241C' : '#334155';
        ctx.font = `26px ${theme.fontChat}`;
        row.lines.forEach((line, i) => ctx.fillText(line, x + 46, cy + 34 + i * 34));
        cy += row.h + 10;
      });
      return;
    }

    if (b.showName && b.sender) {
      ctx.textAlign = 'left';
      ctx.font = `bold 22px ${VIDEO_UI_FONT}`;
      ctx.fillStyle = theme.id === 'altalk' ? theme.accentDeep : '#64748B';
      ctx.fillText(b.sender.name, 122, 24);
    }
    const top = b.nameH;

    if (b.kind === 'sticker') {
      ctx.textAlign = 'left';
      ctx.font = `86px "Segoe UI Emoji", ${theme.fontChat}`;
      const ex = b.fromMe ? W - 40 - b.emojiW : 122;
      ctx.fillText(b.emoji, ex, top + 88);
      return;
    }

    if (b.kind === 'image') {
      const bx = b.fromMe ? W - 40 - b.cardW : 122;
      ctx.save();
      if (theme.id === 'altalk') {
        ctx.shadowColor = 'rgba(80,55,25,.14)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 9;
        ctx.fillStyle = '#FFFFFF';
      } else {
        ctx.fillStyle = '#E7EEF8';
      }
      recordRoundRect(ctx, bx, top, b.cardW, b.cardH, 26);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = theme.accentSoft;
      recordRoundRect(ctx, bx + b.cardW / 2 - 62, top + 70, 124, 84, 18);
      ctx.fill();
      ctx.strokeStyle = theme.id === 'altalk' ? theme.accentDeep : '#9DB2CC';
      ctx.lineWidth = 4;
      recordRoundRect(ctx, bx + b.cardW / 2 - 40, top + 96, 80, 40, 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bx + b.cardW / 2 + 24, top + 82, 7, 0, Math.PI * 2);
      ctx.fillStyle = theme.id === 'altalk' ? theme.accentDeep : '#9DB2CC';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = `bold 24px ${VIDEO_UI_FONT}`;
      ctx.fillStyle = theme.id === 'altalk' ? '#8B7A68' : '#64748B';
      ctx.fillText('图片消息', bx + b.cardW / 2, top + 200);
      return;
    }

    const bx = b.fromMe ? W - 40 - b.bw : 122;
    if (theme.id === 'altalk') {
      ctx.save();
      if (b.fromMe) {
        const grad = ctx.createLinearGradient(bx, top, bx + b.bw, top + b.bh);
        grad.addColorStop(0, g.color);
        grad.addColorStop(1, theme.accentDeep);
        ctx.shadowColor = 'rgba(80,55,25,.26)';
        ctx.shadowBlur = 26;
        ctx.shadowOffsetY = 11;
        ctx.fillStyle = grad;
        recordRoundRect(ctx, bx, top, b.bw, b.bh, 28);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.shadowColor = 'rgba(80,55,25,.15)';
        ctx.shadowBlur = 28;
        ctx.shadowOffsetY = 10;
        ctx.fillStyle = '#FFFFFF';
        recordRoundRect(ctx, bx, top, b.bw, b.bh, 28);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = 'rgba(120,95,65,.10)';
        ctx.lineWidth = 1.5;
        recordRoundRect(ctx, bx, top, b.bw, b.bh, 28);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = b.fromMe ? '#4A8AC6' : '#4B5A6F';
      recordRoundRect(ctx, bx, top, b.bw, b.bh, 22);
      ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.font = `28px ${theme.fontChat}`;
    ctx.fillStyle = theme.id === 'altalk' && !b.fromMe ? '#2B241C' : '#FFFFFF';
    b.lines.forEach((line, i) => ctx.fillText(line, bx + 26, top + 40 + i * 42));

    if (!b.fromMe && b.first && b.sender) {
      const avatarX = 40;
      if (theme.id === 'altalk') {
        ctx.fillStyle = '#FFFFFF';
        recordRoundRect(ctx, avatarX - 4, top - 4, 72, 72, 23);
        ctx.fill();
        videoDrawAvatar(ctx, b.sender._videoImg, avatarX, top, 64, 19, g.color, b.sender.name.slice(0, 1));
      } else {
        videoDrawAvatar(ctx, b.sender._videoImg, avatarX, top, 64, 32, g.color, b.sender.name.slice(0, 1));
      }
    }
  }

  function videoDrawFrame(ctx, model, t) {
    const W = RECORD_W;
    ctx.drawImage(model.base, 0, 0);
    const blocks = model.blocks;
    let k = -1;
    for (let i = 0; i < blocks.length; i += 1) if (t >= blocks[i].appear) k = i;
    if (k < 0) return;
    const prevScroll = k > 0 ? blocks[k - 1].scrollTarget : 0;
    const curScroll = blocks[k].scrollTarget;
    const scroll = prevScroll + (curScroll - prevScroll) * videoEase((t - blocks[k].appear) / model.scrollMs);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, model.areaTop, W, model.areaH);
    ctx.clip();
    for (let i = 0; i <= k; i += 1) {
      const b = blocks[i];
      const fade = i === k ? videoEase((t - b.appear) / model.fadeMs) : 1;
      if (fade <= 0) continue;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(0, model.areaTop + b.y - scroll + (i === k ? (1 - fade) * 10 : 0));
      videoDrawBlock(ctx, model, b);
      ctx.restore();
    }
    ctx.restore();
  }

  async function saveRecording(blob, s, styleId) {
    const title = String((isGroup(s) ? s.title : charOf(s) && charOf(s).name) || 'Altalk').slice(0, 30);
    const suffix = styleId === 'altalk' ? 'Altalk' : 'Momotalk';
    const filename = `Altalk-${title}-${suffix}`;
    try {
      const res = await fetch(`${RECORD_ENDPOINT}?name=${encodeURIComponent(filename)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'video/webm' },
        body: blob
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      toast(`视频已保存到桌面：${data.path}`);
    } catch (err) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filename}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast('视频已下载；保存到桌面需要先启动 Altalk 代理（5190）。');
    }
  }

  function videoSelection(s) {
    if (!s) return null;
    const vis = visibleMessagesOf(s);
    if (!vis.length) return { s, vis, head: 0, tail: 0, picked: [] };
    let head = Math.max(0, Math.min(vis.length - 1, Number(state.videoHead) || 0));
    let tail = Math.max(0, Math.min(vis.length - 1, Number(state.videoTail) || 0));
    if (tail < head) tail = head;
    return { s, vis, head, tail, picked: vis.slice(head, tail + 1) };
  }

  function videoDurationMs(count, interval) {
    return 450 + count * interval + 350;
  }

  function videoMessageLabel(s, m, idx) {
    const sender = senderOf(m, s);
    let body = '';
    if (m.kind === 'system') body = `${isSystemNotice(m) ? '系统消息' : '旁白'} · ${m.text || ''}`;
    else if (m.kind === 'story') body = `羁绊剧情 · ${m.title || ''}`;
    else if (m.kind === 'choice') body = `回复选项 · ${(Array.isArray(m.options) ? m.options : []).join(' / ')}`;
    else if (m.kind === 'sticker') body = `贴图 · ${m.text || ''}`;
    else if (m.kind === 'image') body = '图片消息';
    else body = m.from === 'me' ? `我 · ${m.text || ''}` : `${sender ? sender.name : ''} · ${m.text || ''}`;
    body = String(body).replace(/\s+/g, ' ').trim();
    if (body.length > 34) body = body.slice(0, 34) + '…';
    return `${idx + 1}. ${body}`;
  }

  function updateVideoSummaryDom() {
    const sel = state.videoSessionId ? state.sessions.find((x) => x.id === state.videoSessionId) : activeSession();
    if (!sel) return;
    const pickedInfo = videoSelection(sel);
    const summary = $('#videoSummary');
    if (summary) {
      summary.textContent = `共 ${pickedInfo.picked.length} 条 · 预计 ${(videoDurationMs(pickedInfo.picked.length, state.replayInterval) / 1000).toFixed(1)} 秒`;
    }
    const estimate = $('#videoEstimate');
    if (estimate) estimate.textContent = `第 ${pickedInfo.head + 1}–${pickedInfo.tail + 1} 条 / 共 ${pickedInfo.vis.length} 条`;
    const headSel = $('#videoHead');
    const tailSel = $('#videoTail');
    if (headSel) headSel.value = String(pickedInfo.head);
    if (tailSel) tailSel.value = String(pickedInfo.tail);
  }

  function onVideoRangeInput(t) {
    const sel = state.videoSessionId ? state.sessions.find((x) => x.id === state.videoSessionId) : null;
    if (!sel) return;
    const vis = visibleMessagesOf(sel);
    if (!vis.length) return;
    if (t.id === 'videoHead') {
      state.videoHead = Math.max(0, Math.min(vis.length - 1, Number(t.value) || 0));
      if (state.videoTail < state.videoHead) state.videoTail = state.videoHead;
    } else if (t.id === 'videoTail') {
      state.videoTail = Math.max(0, Math.min(vis.length - 1, Number(t.value) || 0));
      if (state.videoHead > state.videoTail) state.videoHead = state.videoTail;
    }
    updateVideoSummaryDom();
  }

  function openVideoDialog(s) {
    if (!s) return;
    const vis = visibleMessagesOf(s);
    if (!vis.length) {
      toast('当前对话还没有内容，无法生成视频。');
      return;
    }
    state.videoSessionId = s.id;
    state.videoHead = 0;
    state.videoTail = vis.length - 1;
    let saved = 'momotalk';
    try {
      saved = localStorage.getItem(VIDEO_STYLE_KEY) || 'momotalk';
    } catch (e) {
      /* ignore */
    }
    state.videoStyle = saved === 'altalk' ? 'altalk' : 'momotalk';
    state.modal = 'video';
    renderOverlay();
  }

  function videoFinishGeneration(rec) {
    if (state.recording !== rec || rec.cancelled) return;
    videoDrawFrame(rec.ctx, rec.model, rec.totalMs);
    state.recording = null;
    if (rec.raf) cancelAnimationFrame(rec.raf);
    try {
      if (rec.recorder && rec.recorder.state !== 'inactive') rec.recorder.stop();
    } catch (e) {
      /* ignore */
    }
    const cur = activeSession();
    if (cur) renderChat(cur, $('#detailPane'));
    toast('视频生成完成，正在保存…');
  }

  function stopVideoGeneration(redraw, silent) {
    const rec = state.recording;
    if (!rec) {
      if (redraw) {
        const cur = activeSession();
        if (cur) renderChat(cur, $('#detailPane'));
      }
      return;
    }
    rec.cancelled = true;
    state.recording = null;
    if (rec.raf) cancelAnimationFrame(rec.raf);
    if (rec.offline) {
      try {
        if (rec.encoder && rec.encoder.state !== 'closed') rec.encoder.close();
      } catch (e) {
        /* ignore */
      }
    } else {
      try {
        if (rec.recorder && rec.recorder.state !== 'inactive') rec.recorder.stop();
      } catch (e) {
        /* ignore */
      }
    }
    if (redraw) {
      const cur = activeSession();
      if (cur) renderChat(cur, $('#detailPane'));
    }
    if (!silent) toast('已取消生成视频。');
  }

  function stopReplay(redraw) {
    stopVideoGeneration(redraw, true);
  }

  function setVideoProgress(rec, pct) {
    const value = Math.max(0, Math.min(100, Math.round(pct)));
    if (value === rec.lastPct) return;
    rec.lastPct = value;
    const txt = document.getElementById('videoProgressText');
    if (txt) txt.textContent = `${value}%`;
    const bar = document.getElementById('videoProgressBar');
    if (bar) bar.style.width = `${value}%`;
  }

  async function pickOfflineVideoConfig() {
    if (typeof window.VideoEncoder !== 'function' || typeof window.VideoFrame !== 'function') return null;
    if (!window.WebMMuxer || !window.WebMMuxer.Muxer || !window.WebMMuxer.ArrayBufferTarget) return null;
    const candidates = [
      { codec: 'vp09.00.10.08', mux: 'V_VP9' },
      { codec: 'vp8', mux: 'V_VP8' }
    ];
    for (const c of candidates) {
      try {
        if (typeof VideoEncoder.isConfigSupported === 'function') {
          const res = await VideoEncoder.isConfigSupported({
            codec: c.codec,
            width: RECORD_W,
            height: RECORD_H,
            bitrate: 4500000,
            framerate: 30
          });
          if (!res || !res.supported) continue;
        }
        return c;
      } catch (e) {
        /* try next codec */
      }
    }
    return null;
  }

  /* 离线逐帧编码：不等待真实时间，直接按虚拟时间绘制每一帧并交给 VideoEncoder。
     返回 'done' | 'cancelled' | 'fallback'（fallback 时回退到 MediaRecorder 实时录制）。 */
  async function runOfflineVideo(rec) {
    const fps = 30;
    const cfg = await pickOfflineVideoConfig();
    if (rec.cancelled || state.recording !== rec) return 'cancelled';
    if (!cfg) return 'fallback';
    const frameCount = Math.max(1, Math.ceil(rec.totalMs / (1000 / fps)));
    rec.fps = fps;
    rec.frameCount = frameCount;
    let target = null;
    let muxer = null;
    let encoder = null;
    let failed = null;
    try {
      target = new window.WebMMuxer.ArrayBufferTarget();
      muxer = new window.WebMMuxer.Muxer({
        target,
        video: { codec: cfg.mux, width: RECORD_W, height: RECORD_H, frameRate: fps },
        firstTimestampBehavior: 'offset'
      });
      encoder = new VideoEncoder({
        output: (chunk, meta) => {
          try {
            muxer.addVideoChunk(chunk, meta);
          } catch (e) {
            failed = failed || e;
          }
        },
        error: (e) => {
          failed = failed || e;
        }
      });
      encoder.configure({
        codec: cfg.codec,
        width: RECORD_W,
        height: RECORD_H,
        bitrate: 4500000,
        framerate: fps
      });
      rec.encoder = encoder;
      const frameMs = 1000 / fps;
      for (let i = 0; i < frameCount; i += 1) {
        if (rec.cancelled || state.recording !== rec) return 'cancelled';
        if (failed) throw failed;
        const t = Math.min(rec.totalMs, i * frameMs);
        videoDrawFrame(rec.ctx, rec.model, t);
        const frame = new VideoFrame(rec.canvas, {
          timestamp: Math.round((i * 1000000) / fps),
          duration: Math.round(1000000 / fps)
        });
        try {
          encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
        } finally {
          frame.close();
        }
        while (encoder.encodeQueueSize > 6) {
          if (rec.cancelled || state.recording !== rec) return 'cancelled';
          if (failed) throw failed;
          await new Promise((r) => setTimeout(r, 0));
        }
        rec.framesDone = i + 1;
        if ((i + 1) % 10 === 0 || i === frameCount - 1) {
          setVideoProgress(rec, ((i + 1) / frameCount) * 99);
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      await encoder.flush();
      if (failed) throw failed;
      if (rec.cancelled || state.recording !== rec) return 'cancelled';
      encoder.close();
      encoder = null;
      muxer.finalize();
      const blob = new Blob([target.buffer], { type: 'video/webm' });
      state.recording = null;
      const cur = activeSession();
      if (cur) renderChat(cur, $('#detailPane'));
      toast('视频生成完成，正在保存…');
      if (blob.size) saveRecording(blob, rec.session, rec.styleId);
      return 'done';
    } catch (err) {
      if (rec.cancelled || state.recording !== rec) return 'cancelled';
      console.warn('[Altalk] 离线视频编码失败，改用实时录制：', err);
      return 'fallback';
    } finally {
      try {
        if (encoder && encoder.state !== 'closed') encoder.close();
      } catch (e) {
        /* ignore */
      }
      rec.encoder = null;
    }
  }

  async function startVideoGeneration() {
    const s = state.videoSessionId ? state.sessions.find((x) => x.id === state.videoSessionId) : activeSession();
    if (!s) return;
    if (state.recording) {
      toast('已经有一个视频在生成中。');
      return;
    }
    const realtimeOk = !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
    const offlineOk = !!(
      typeof window.VideoEncoder === 'function' &&
      typeof window.VideoFrame === 'function' &&
      window.WebMMuxer &&
      window.WebMMuxer.Muxer
    );
    if (!realtimeOk && !offlineOk) {
      toast('当前浏览器不支持生成视频。');
      return;
    }
    const selection = videoSelection(s);
    if (!selection.picked.length) {
      toast('至少要选择一条消息。');
      return;
    }
    const interval = state.replayInterval;
    const styleId = state.videoStyle === 'altalk' ? 'altalk' : 'momotalk';
    state.activeId = s.id;
    closeModal();
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
    } catch (e) {
      /* ignore */
    }
    const headChar = isGroup(s) ? membersOf(s)[0] : charOf(s);
    const people = [headChar, ...membersOf(s), ...selection.picked.map((m) => senderOf(m, s))].filter(Boolean);
    await Promise.all([...new Set(people)].map(async (c) => { c._videoImg = await recordImage(c.img); }));
    if (headChar) headChar._videoImg = await recordImage(headChar.img);

    const canvas = document.createElement('canvas');
    canvas.width = RECORD_W;
    canvas.height = RECORD_H;
    const ctx = canvas.getContext('2d');
    const model = videoBuildModel(ctx, s, selection.picked, styleId, interval);

    const startedToast = `开始生成视频：${videoStyleInfo(styleId).name} · ${selection.picked.length} 条 · 约 ${(model.totalMs / 1000).toFixed(1)} 秒`;
    if (offlineOk) {
      const rec = {
        session: s,
        sessionId: s.id,
        styleId,
        interval,
        totalMs: model.totalMs,
        startAt: performance.now(),
        canvas,
        ctx,
        model,
        offline: true,
        encoder: null,
        frameCount: 0,
        framesDone: 0,
        raf: 0,
        cancelled: false,
        lastPct: -1
      };
      state.recording = rec;
      renderChat(s, $('#detailPane'));
      toast(startedToast);
      const result = await runOfflineVideo(rec);
      if (result !== 'fallback') return;
      if (state.recording === rec) state.recording = null;
      renderChat(s, $('#detailPane'));
    }
    if (!realtimeOk) {
      toast('当前浏览器不支持生成视频。');
      return;
    }

    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((x) =>
      window.MediaRecorder.isTypeSupported(x)
    ) || 'video/webm';
    const chunks = [];
    let stream;
    let recorder;
    try {
      stream = canvas.captureStream(30);
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4500000 });
    } catch (err) {
      toast('无法开始生成视频：' + err.message);
      return;
    }
    const rec = {
      session: s,
      sessionId: s.id,
      styleId,
      interval,
      totalMs: model.totalMs,
      startAt: performance.now(),
      canvas,
      ctx,
      model,
      stream,
      recorder,
      chunks,
      raf: 0,
      cancelled: false,
      lastPct: -1
    };
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      try {
        stream.getTracks().forEach((t) => t.stop());
      } catch (e) {
        /* ignore */
      }
      if (rec.cancelled) return;
      const blob = new Blob(chunks, { type: 'video/webm' });
      if (blob.size) saveRecording(blob, rec.session, rec.styleId);
    };
    state.recording = rec;
    recorder.start(1000);
    renderChat(s, $('#detailPane'));
    toast(startedToast);
    const loop = (now) => {
      if (state.recording !== rec) return;
      const elapsed = Math.min(rec.totalMs, now - rec.startAt);
      videoDrawFrame(ctx, model, elapsed);
      const pct = Math.floor((elapsed / rec.totalMs) * 100);
      if (pct !== rec.lastPct) {
        rec.lastPct = pct;
        const txt = $('#videoProgressText');
        if (txt) txt.textContent = `${pct}%`;
        const bar = $('#videoProgressBar');
        if (bar) bar.style.width = `${pct}%`;
      }
      if (now - rec.startAt >= rec.totalMs + 150) {
        videoFinishGeneration(rec);
        return;
      }
      rec.raf = requestAnimationFrame(loop);
    };
    rec.raf = requestAnimationFrame(loop);
  }

  function applyReplayInterval(raw, source) {
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 300 || value > 10000) return false;
    state.replayInterval = Math.round(value);
    try {
      localStorage.setItem('altalk.replay.v2', String(state.replayInterval));
    } catch (e) {
      /* ignore */
    }
    document.querySelectorAll('#replayInterval, #replayIntervalSetting, #videoInterval').forEach((el) => {
      if (el !== source) el.value = String(state.replayInterval);
    });
    if (state.modal === 'video') updateVideoSummaryDom();
    return true;
  }

  function toggleReplay() {
    if (state.recording) {
      stopVideoGeneration(true, false);
      return;
    }
    const s = activeSession();
    if (!s) return;
    openVideoDialog(s);
  }

  /* ---------------- row update ---------------- */
  function updateChatRow(s) {
    const row = document.querySelector(`.chat-row[data-id="${s.id}"]`);
    if (!row) return;
    const preview = row.querySelector('.row-preview');
    if (preview) preview.textContent = s.preview || previewText(s);
    const time = row.querySelector('.row-time');
    if (time) {
      time.innerHTML = (s.pinned ? icon('i-pin') : '') + esc(s.time || '');
    }
    const bot = row.querySelector('.row-bot');
    let badge = row.querySelector('.badge');
    if (s.unread > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'badge';
        bot.appendChild(badge);
      }
      badge.textContent = s.unread > 99 ? '99+' : String(s.unread);
    } else if (badge) {
      badge.remove();
    }
  }

  /* ---------------- navigation ---------------- */
  function setTab(tab) {
    clearToast();
    if (!TABS.some((t) => t.id === tab)) return;
    if (state.recording) stopReplay(false);
    state.tab = tab;
    state.query = '';
    state.mobileChat = false;
    closeMenus();
    save();
    renderAll();
    if (tab === 'friends' && state.authUser) loadSocialOverview(true, true);
    else if (tab === 'space' && state.authUser) loadSpace(false, true);
  }

  function openChat(id, keepTab) {
    const s = state.sessions.find((x) => x.id === id);
    if (!s) return;
    clearToast();
    if (state.recording) stopReplay(false);
    state.activeId = id;
    state.infoId = s.kind === 'group' ? s.id : null;
    state.speaker = 'me';
    state.tab = s.kind === 'private' ? 'discover' : 'private';
    state.mobileChat = true;
    state.menu = null;
    s.unread = 0;
    save();
    renderAll();
  }

  function openChar(charId, keepTab) {
    let s = sessionOfChar(charId);
    if (!s) {
      const c = CHAR_MAP[charId];
      if (!c) return;
      if (!isAiAvailable(c)) {
        toast(`${c.name} 的角色卡数据还不够，暂未接入 AI。`);
        return;
      }
      s = {
        id: 's-' + uid(),
        kind: 'private',
        char: charId,
        members: [charId],
        title: c.name,
        pinned: false,
        unread: 0,
        time: '刚刚',
        preview: '开始新的对话',
        messages: []
      };
      insertSession(s);
    }
    state.tab = 'discover';
    openChat(s.id, true);
  }

  function closeMobileChat() {
    if (state.recording) stopReplay(true);
    state.mobileChat = false;
    $('#app').classList.remove('chat-open');
  }

  /* ---------------- modals ---------------- */
  function openPicker() {
    state.modal = 'picker';
    state.pickerGame = state.filter === 'all' ? 'all' : state.filter;
    state.pickerQuery = '';
    renderOverlay();
    setTimeout(() => $('#pickerSearch') && $('#pickerSearch').focus(), 40);
  }

  function openAbout() {
    state.modal = 'about';
    renderOverlay();
  }

  function closeModal() {
    state.modal = null;
    state.pickerQuery = '';
    state.cardEdit = null;
    state.cardEditError = '';
    state.cardEditBusy = false;
    $('#overlayRoot').innerHTML = '';
  }

  function onCardFieldInput(t) {
    if (!state.cardEdit || !state.cardEdit.data) return;
    const d = state.cardEdit.data;
    const field = t.dataset.cardField;
    if (field === 'aliases') {
      d.basic.aliases = t.value.split(/[,，、\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 12);
      return;
    }
    if (field === 'personality') {
      d.personality = t.value;
      return;
    }
    if (d.basic && Object.prototype.hasOwnProperty.call(d.basic, field)) d.basic[field] = t.value;
  }

  function onCardLineInput(t) {
    if (!state.cardEdit || !state.cardEdit.data) return;
    const line = state.cardEdit.data.lines[Number(t.dataset.index)];
    if (!line) return;
    const field = t.dataset.cardLine;
    if (field === 'keywords') {
      line.keywords = t.value.split(/[,，、\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 8);
      return;
    }
    if (field === 'topic' || field === 'line') line[field] = t.value;
  }

  function onCardRelationInput(t) {
    if (!state.cardEdit || !state.cardEdit.data) return;
    const rel = (state.cardEdit.data.relationships || [])[Number(t.dataset.index)];
    if (!rel) return;
    const field = t.dataset.cardRel;
    if (field === 'target') {
      rel.target = t.value || '';
      const target = CHAR_MAP[rel.target];
      rel.name = target ? target.name : '';
      return;
    }
    if (field === 'relation' || field === 'note') rel[field] = t.value;
  }

  function cardSectionsHTML(data, opts) {
    const o = opts || {};
    const b = (data && data.basic) || {};
    const lines = Array.isArray(data && data.lines) ? data.lines : [];
    const relationships = Array.isArray(data && data.relationships)
      ? data.relationships.filter((r) => r && (r.target || r.name) && r.relation).slice(0, 12)
      : [];
    const aliases = Array.isArray(b.aliases) ? b.aliases.filter(Boolean) : [];
    const meta = [];
    if (aliases.length) {
      meta.push(`<div class="card-meta-row"><span>别名</span><p>${aliases.map((a) => `<em class="card-alias">${esc(a)}</em>`).join('')}</p></div>`);
    }
    if (b.identity) meta.push(`<div class="card-meta-row"><span>身份</span><p>${esc(b.identity)}</p></div>`);
    if (b.affiliation) meta.push(`<div class="card-meta-row"><span>所属</span><p>${esc(b.affiliation)}</p></div>`);
    if (b.debut) meta.push(`<div class="card-meta-row"><span>初登场</span><p>${esc(b.debut)}</p></div>`);
    if (b.bio) meta.push(`<div class="card-meta-row card-meta-bio"><span>简介</span><p>${esc(b.bio)}</p></div>`);
    const lineHTML = lines.length
      ? lines
          .map(
            (l) => `<div class="card-line${o.compact ? ' is-compact' : ''}">
              <div class="card-line-topic"><b>话题</b><span>${esc(l.topic || '—')}</span>${
                Array.isArray(l.keywords) && l.keywords.length
                  ? `<span class="card-keywords">${l.keywords.map((k) => `<em>${esc(k)}</em>`).join('')}</span>`
                  : ''
              }</div>
              <div class="card-line-text">${esc(l.line || '—')}</div>
            </div>`
          )
          .join('')
      : `<div class="card-empty-inline">还没有填写保留语句。</div>`;
    return `
      <section class="card-section">
        <h4>基本信息</h4>
        ${
          meta.length
            ? `<div class="card-meta">${meta.join('')}</div>`
            : `<div class="card-empty-inline">还没有填写基本信息。</div>`
        }
      </section>
      <section class="card-section card-relations-section">
        <h4>人物关系<em>${relationships.length} 条</em></h4>
        ${
          relationships.length
            ? `<div class="card-relations">${relationships
                .map((r) => {
                  const target = CHAR_MAP[r.target];
                  const name = (target && target.name) || r.name || r.target || '未知角色';
                  const inner = `<span class="card-relation-copy"><span class="card-relation-top"><b>${esc(name)}</b><span class="card-relation-rel">${esc(r.relation)}</span></span>${
                    r.note ? `<span class="card-relation-note">${esc(r.note)}</span>` : ''
                  }</span>`;
                  return target
                    ? `<button type="button" class="card-relation" data-action="open-card" data-char="${esc(r.target)}">${avatarHTML(target, 'av-32')}${inner}<span class="card-relation-jump">查看</span></button>`
                    : `<div class="card-relation is-static">${inner}</div>`;
                })
                .join('')}</div>`
            : `<div class="card-empty-inline">还没有填写人物关系。</div>`
        }
      </section>
      <section class="card-section">
        <h4>角色性格</h4>
        <p class="card-personality">${esc((data && data.personality) || '—')}</p>
      </section>
      <section class="card-section">
        <h4>特定话题保留语句<em>${lines.length} 条</em></h4>
        <div class="card-lines">${lineHTML}</div>
      </section>`;
  }

  function cardGameChipsHTML() {
    const counts = {};
    GAMES.forEach((g) => {
      counts[g.id] = 0;
    });
    let total = 0;
    CHARACTERS.forEach((c) => {
      total++;
      if (counts[c.game] !== undefined) counts[c.game]++;
    });
    const chip = (id, label, n) =>
      `<button type="button" class="card-game-chip${state.cardBrowseGame === id ? ' active' : ''}" data-action="card-game" data-game="${esc(id)}">${esc(label)}<em>${n}</em></button>`;
    const games = GAMES.filter((g) => counts[g.id] > 0).map((g) => chip(g.id, g.short || g.name, counts[g.id]));
    return chip('all', '全部', total) + games.join('');
  }

  function renderCardGrid() {
    const box = $('#cardGrid');
    if (!box) return;
    const q = state.cardBrowseQuery.trim().toLowerCase();
    const all = CHARACTERS.filter((c) => state.cardBrowseGame === 'all' || c.game === state.cardBrowseGame);
    const matched = all.filter((c) => {
      if (!q) return true;
      const card = cardFor(c.id);
      const relText = ((card && card.relationships) || [])
        .map((r) => [r.name, r.relation, r.target && CHAR_MAP[r.target] ? CHAR_MAP[r.target].name : ''].filter(Boolean).join(' '))
        .join(' ');
      const txt = [c.name, c.tag, c.id, c.section, card && card.basic && card.basic.identity, ...((card && card.basic && card.basic.aliases) || []), relText]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return txt.includes(q);
    });
    const shown = matched.slice(0, 120);
    if (!shown.length) {
      box.innerHTML = `<div class="card-empty">没有找到匹配的角色，试试搜索别名或切换游戏。</div>`;
    } else {
      box.innerHTML = shown
        .map((c) => {
          const card = cardFor(c.id);
          const pend = pendingRevisionOf(c.id);
          return `<button type="button" class="card-tile${card ? '' : ' is-empty'}" data-action="open-card" data-char="${esc(c.id)}">
            ${avatarHTML(c, 'av-40')}
            <span class="card-tile-copy"><b>${esc(c.name)}</b><small>${esc(c.tag || '')}</small></span>
            <span class="card-tile-side">${pend ? '<i class="pending-dot" title="有待审核的修改"></i>' : ''}${
              card ? icon('i-book') : '<em>暂无卡片</em>'
            }</span>
          </button>`;
        })
        .join('');
      if (matched.length > shown.length) {
        box.insertAdjacentHTML('beforeend', `<div class="card-more">还有 ${matched.length - shown.length} 位角色未显示，输入关键词缩小范围。</div>`);
      }
    }
    const count = $('#cardGridCount');
    if (count) count.textContent = `共 ${matched.length} 位角色${q ? '（已按关键词筛选）' : ''}`;
  }

  function renderReviewListHTML() {
    const list = state.cardPending;
    if (!list.length) {
      return `<div class="card-review-empty">${icon('i-check')}<b>没有待审核的修改</b><span>管理员提交的新角色卡或修改会出现在这里，由总管理员批准后上线。</span></div>`;
    }
    return `<div class="review-list">${list
      .map((r) => {
        const c = CHAR_MAP[r.char_id];
        if (!c) return '';
        const when = r.created_at ? new Date(r.created_at).toLocaleString('zh-CN', { hour12: false }) : '';
        const submitter = r.submitted_by_name || r.submitted_by_email || '管理员 #' + r.submitted_by;
        return `<article class="review-card">
          <div class="review-head">
            ${avatarHTML(c, 'av-44')}
            <div class="review-title"><b>${esc(c.name)}</b><small>${esc(c.tag || '')} · 提交人 ${esc(submitter)}${when ? ' · ' + esc(when) : ''}</small></div>
            <span class="review-badge">待审核</span>
          </div>
          ${r.note ? `<div class="review-note">提交说明：${esc(r.note)}</div>` : ''}
          <div class="review-sections">${cardSectionsHTML(r.data, { compact: true })}</div>
          <div class="review-actions">
            <button type="button" class="mini-btn" data-action="open-card" data-char="${esc(r.char_id)}">预览已发布卡片</button>
            <span class="review-spacer"></span>
            <button type="button" class="mini-btn danger" data-action="card-reject" data-id="${r.id}" ${state.cardReviewBusy ? 'disabled' : ''}>驳回</button>
            <button type="button" class="rename-save" data-action="card-approve" data-id="${r.id}" ${state.cardReviewBusy ? 'disabled' : ''}>通过并发布</button>
          </div>
        </article>`;
      })
      .join('')}</div>`;
  }

  function renderCardsModalHTML() {
    const role = state.cardRole || 'user';
    const isSuper = role === 'super_admin';
    const tab = isSuper ? state.cardTab : 'browse';
    const charTotal = CHARACTERS.length;
    const pendingCount = state.cardPending.length;
    const body =
      tab === 'review'
        ? renderReviewListHTML()
        : `<label class="modal-search card-search">${icon('i-search')}<input id="cardSearch" type="text" value="${esc(state.cardBrowseQuery)}" placeholder="搜索角色名、别名、身份或作品" autocomplete="off" spellcheck="false"></label>
           <div class="card-game-chips" id="cardGames">${cardGameChipsHTML()}</div>
           <div class="card-grid-head"><span id="cardGridCount"></span>${
             state.cardError ? `<span class="card-error-note">${esc(state.cardError)}</span>` : ''
           }</div>
           <div class="card-grid" id="cardGrid"></div>`;
    return `
      <div class="overlay" data-action="overlay-close">
        <div class="modal card-modal" role="dialog" aria-modal="true" aria-label="角色卡库">
          <div class="modal-head">
            <div>
              <div class="modal-title">角色卡库</div>
              <div class="modal-sub">${charTotal} 位角色 · 当前身份：${esc(roleLabel(role))}</div>
            </div>
            <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
          </div>
          <div class="card-toolbar">
            ${
              isSuper
                ? `<div class="card-tabs" role="tablist">
                    <button type="button" class="card-tab${tab === 'browse' ? ' active' : ''}" data-action="card-tab" data-tab="browse" role="tab" aria-selected="${tab === 'browse'}">角色卡<em>${charTotal}</em></button>
                    <button type="button" class="card-tab${tab === 'review' ? ' active' : ''}" data-action="card-tab" data-tab="review" role="tab" aria-selected="${tab === 'review'}">待审核${pendingCount ? `<em class="is-alert">${pendingCount}</em>` : '<em>0</em>'}</button>
                  </div>`
                : `<div class="card-role-note">${icon('i-info')}${isAdmin() ? '管理员可以编辑并上传角色卡，由总管理员批准后生效。' : '普通用户可以查看角色卡；管理员可以编辑并上传，总管理员负责批准。'}</div>`
            }
          </div>
          <div class="modal-body card-modal-body">${body}</div>
        </div>
      </div>`;
  }

  function renderCardViewHTML() {
    const c = CHAR_MAP[state.cardCharId];
    if (!c) return '';
    const card = cardFor(c.id);
    const pending = pendingRevisionOf(c.id);
    const g = gameOf(c);
    return `
      <div class="overlay" data-action="overlay-close">
        <div class="modal card-view-modal" role="dialog" aria-modal="true" aria-label="${esc(c.name)} 的角色卡">
          <div class="modal-head">
            <div>
              <div class="modal-title">角色卡 · ${esc(c.name)}</div>
              <div class="modal-sub">角色基本信息、人物关系、性格与特定话题的保留语句</div>
            </div>
            <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
          </div>
          <div class="modal-body card-view-body">
            <div class="card-view-top">
              ${avatarHTML(c, 'av-64')}
              <div class="card-view-id">
                <div class="card-view-name"><b>${esc(c.name)}</b><span class="game-pill" style="--gc:${g.color};--gc-soft:${g.soft}">${esc(g.name)}</span>${
                  isAiAvailable(c) ? '<span class="mode-badge ai">AI 可用</span>' : '<span class="mode-badge no-ai">敬请期待</span>'
                }</div>
                <div class="card-view-tag">${esc(c.tag || '')}</div>
              </div>
            </div>
            ${
              pending
                ? `<div class="card-pending-note">${icon('i-info')}有一份修改正在等待总管理员审核（提交人：${esc(
                    pending.submitted_by_name || '管理员'
                  )}）。下面显示的是当前已发布的版本。</div>`
                : ''
            }
            ${state.cardError ? `<div class="card-pending-note error">${icon('i-info')}${esc(state.cardError)}</div>` : ''}
            <div class="card-view-sections">${card ? cardSectionsHTML(card) : '<div class="card-empty">这个角色还没有角色卡。</div>'}</div>
          </div>
          <div class="card-view-actions">
            <button type="button" class="rename-cancel" data-action="open-cards">角色卡库</button>
            ${
              isAdmin()
                ? `<button type="button" class="rename-save" data-action="edit-card" data-char="${esc(c.id)}">${
                    pending ? '继续编辑待审核内容' : '编辑角色卡'
                  }</button>`
                : ''
            }
          </div>
        </div>
      </div>`;
  }

  function renderCardEditHTML() {
    const edit = state.cardEdit;
    if (!edit) return '';
    const c = CHAR_MAP[edit.char_id] || { name: edit.char_id, tag: '' };
    const d = edit.data || {};
    const b = d.basic || {};
    const lines = Array.isArray(d.lines) ? d.lines : [];
    const relationships = Array.isArray(d.relationships) ? d.relationships : [];
    const sortedChars = CHARACTERS.slice().sort(
      (a, b2) => String(a.game).localeCompare(String(b2.game)) || String(a.name).localeCompare(String(b2.name), 'zh-CN')
    );
    const relRows = relationships
      .map((r, i) => {
        const selected = r.target || '';
        const known = selected && CHAR_MAP[selected];
        const opts =
          `<option value="">选择角色…</option>` +
          (selected && !known ? `<option value="${esc(selected)}" selected>${esc(r.name || selected)}</option>` : '') +
          sortedChars
            .map((c) => `<option value="${esc(c.id)}"${c.id === selected ? ' selected' : ''}>${esc(c.name)} · ${esc(gameOf(c).short || c.game)}</option>`)
            .join('');
        return `<div class="card-rel-edit">
          <div class="card-rel-edit-head">
            <span><b>人物关系 ${i + 1}</b></span>
            <button type="button" class="mini-btn danger" data-action="card-remove-rel" data-index="${i}">移除</button>
          </div>
          <div class="card-edit-grid">
            <label class="card-field"><span>关联角色</span><select data-card-rel="target" data-index="${i}">${opts}</select></label>
            <label class="card-field"><span>关系 <em>必填</em></span><input type="text" data-card-rel="relation" data-index="${i}" value="${esc(
              r.relation || ''
            )}" maxlength="80" placeholder="例如：同伴 / 师徒 / 宿敌"></label>
          </div>
          <label class="card-field"><span>关系说明 <em>可选</em></span><textarea rows="2" data-card-rel="note" data-index="${i}" maxlength="300" placeholder="补充两人之间的具体关系">${esc(
            r.note || ''
          )}</textarea></label>
        </div>`;
      })
      .join('');
    const lineRows = lines
      .map(
        (l, i) => `<div class="card-line-edit">
          <div class="card-line-edit-head">
            <span><b>保留语句 ${i + 1}</b></span>
            <button type="button" class="mini-btn danger" data-action="card-remove-line" data-index="${i}">移除</button>
          </div>
          <div class="card-edit-grid">
            <label class="card-field"><span>话题 / 场景</span><input type="text" data-card-line="topic" data-index="${i}" value="${esc(
              l.topic || ''
            )}" maxlength="80" placeholder="例如：被问起今天做什么"></label>
            <label class="card-field"><span>关键词 <em>逗号分隔</em></span><input type="text" data-card-line="keywords" data-index="${i}" value="${esc(
              (l.keywords || []).join('，')
            )}" maxlength="120" placeholder="例如：日常，邀约"></label>
          </div>
          <label class="card-field"><span>保留语句</span><textarea rows="2" data-card-line="line" data-index="${i}" maxlength="400" placeholder="遇到这个场景时，角色会说的代表性台词">${esc(
            l.line || ''
          )}</textarea></label>
        </div>`
      )
      .join('');
    return `
      <div class="overlay" data-action="overlay-close">
        <div class="modal card-edit-modal" role="dialog" aria-modal="true" aria-label="编辑角色卡">
          <div class="modal-head">
            <div>
              <div class="modal-title">编辑角色卡 · ${esc(c.name)}</div>
              <div class="modal-sub">提交后由总管理员批准；批准后才会更新线上角色卡，并用于 AI 对话。</div>
            </div>
            <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
          </div>
          <div class="modal-body card-edit-body">
            <section class="card-edit-section">
              <h4>基本信息</h4>
              <label class="card-field"><span>别名 <em>逗号分隔，最多 12 个</em></span><input type="text" data-card-field="aliases" value="${esc(
                (b.aliases || []).join('，')
              )}" maxlength="240" placeholder="例如：灵梦，红白"></label>
              <div class="card-edit-grid">
                <label class="card-field"><span>身份</span><input type="text" data-card-field="identity" value="${esc(
                  b.identity || ''
                )}" maxlength="120" placeholder="例如：博丽神社的巫女"></label>
                <label class="card-field"><span>所属 / 阵营</span><input type="text" data-card-field="affiliation" value="${esc(
                  b.affiliation || ''
                )}" maxlength="120" placeholder="例如：博丽神社"></label>
              </div>
              <label class="card-field"><span>初登场 / 出处</span><input type="text" data-card-field="debut" value="${esc(
                b.debut || ''
              )}" maxlength="160" placeholder="例如：《东方红魔乡》"></label>
              <label class="card-field"><span>基本信息简介</span><textarea rows="3" maxlength="600" data-card-field="bio" placeholder="简要介绍角色的基本信息">${esc(
                b.bio || ''
              )}</textarea></label>
            </section>
            <section class="card-edit-section">
              <h4>角色性格</h4>
              <label class="card-field"><span>性格与说话方式 <em>必填</em></span><textarea rows="4" maxlength="800" data-card-field="personality" placeholder="描述角色的性格、语气与说话习惯">${esc(
                d.personality || ''
              )}</textarea></label>
            </section>
            <section class="card-edit-section">
              <div class="card-edit-section-head">
                <h4>人物关系 <em>最多 12 条</em></h4>
                <button type="button" class="mini-btn card-add-line-btn" data-action="card-add-rel">${icon('i-plus')}添加关系</button>
              </div>
              <div class="card-edit-rels">${
                relRows || `<div class="card-empty-inline">还没有填写人物关系，点右上角「添加关系」。</div>`
              }</div>
            </section>
            <section class="card-edit-section">
              <div class="card-edit-section-head">
                <h4>特定话题保留语句 <em>最多 12 条，至少 1 条</em></h4>
                <button type="button" class="mini-btn card-add-line-btn" data-action="card-add-line">${icon('i-plus')}添加一条</button>
              </div>
              <div class="card-edit-lines">${
                lineRows || `<div class="card-empty-inline">还没有保留语句，点右上角「添加一条」。</div>`
              }</div>
            </section>
            ${
              state.cardEditError
                ? `<div class="card-edit-error" role="alert">${icon('i-info')}${esc(state.cardEditError)}</div>`
                : ''
            }
          </div>
          <div class="card-edit-actions">
            <button type="button" class="rename-cancel" data-action="close-card-edit">取消</button>
            <button type="button" class="rename-save" data-action="save-card" ${state.cardEditBusy ? 'disabled' : ''}>${
              state.cardEditBusy ? '提交中…' : '提交审核'
            }</button>
          </div>
        </div>
      </div>`;
  }

  function renderOverlay() {
    const root = $('#overlayRoot');
    if (!state.modal) {
      root.innerHTML = '';
      return;
    }
    if (state.modal === 'publish') {
      root.innerHTML = renderPublishModal();
      paintPublishAttachmentCanvas();
      return;
    }
    if (state.modal === 'cards') {
      root.innerHTML = renderCardsModalHTML();
      renderCardGrid();
      return;
    }
    if (state.modal === 'card') {
      if (!CHAR_MAP[state.cardCharId]) {
        closeModal();
        return;
      }
      root.innerHTML = renderCardViewHTML();
      return;
    }
    if (state.modal === 'card-edit') {
      if (!state.cardEdit) {
        closeModal();
        return;
      }
      root.innerHTML = renderCardEditHTML();
      return;
    }
    if (state.modal === 'picker') {
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal" role="dialog" aria-modal="true" aria-label="新建对话">
            <div class="modal-head">
              <div>
                <div class="modal-title">新建对话</div>
                <div class="modal-sub">从 ${CHARACTERS.length} 位角色中选择一位</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <label class="modal-search">
              ${icon('i-search')}
              <input id="pickerSearch" type="text" placeholder="搜索角色、阵营或作品" autocomplete="off" spellcheck="false">
            </label>
            <div class="picker-tabs" id="pickerTabs"></div>
            <div class="modal-body"><div class="picker-grid" id="pickerGrid"></div></div>
          </div>
        </div>`;
      renderPickerTabs();
      renderPickerGrid();
      const input = $('#pickerSearch');
      if (input) {
        input.value = state.pickerQuery;
        input.addEventListener('input', () => {
          state.pickerQuery = input.value;
          renderPickerGrid();
        });
      }
      return;
    }

    if (state.modal === 'video') {
      const vs = state.videoSessionId ? state.sessions.find((x) => x.id === state.videoSessionId) : activeSession();
      const info = videoSelection(vs);
      if (!vs || !info || !info.vis.length) {
        closeModal();
        return;
      }
      const totalMs = videoDurationMs(info.picked.length, state.replayInterval);
      const styleList = VIDEO_STYLES.map((st) => `
        <button type="button" class="video-style ${state.videoStyle === st.id ? 'active' : ''}" data-action="video-style" data-style="${st.id}" aria-pressed="${state.videoStyle === st.id}">
          <span class="video-style-thumb ${st.id}">
            <i class="vst-head"></i>
            <i class="vst-bubble them"></i>
            <i class="vst-bubble me"></i>
            <i class="vst-bubble them short"></i>
          </span>
          <span class="video-style-copy"><strong>${st.name}</strong><small>${st.desc}</small></span>
          <span class="video-style-check">${icon('i-check')}</span>
        </button>`).join('');
      const options = info.vis.map((m, i) => `<option value="${i}">${esc(videoMessageLabel(vs, m, i))}</option>`).join('');
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal video-modal" role="dialog" aria-modal="true" aria-label="生成对话视频">
            <div class="modal-head">
              <div>
                <div class="modal-title">生成对话视频</div>
                <div class="modal-sub">${isGroup(vs) ? '群聊' : 'AI 私聊'} · ${esc(vs.title || '')} · 从上到下逐条淡入播放</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <div class="modal-body video-body">
              <div class="video-section">
                <div class="video-label">选择对话范围 <em id="videoEstimate">第 ${info.head + 1}–${info.tail + 1} 条 / 共 ${info.vis.length} 条</em></div>
                <div class="video-range-grid">
                  <label class="video-range" for="videoHead">
                    <span>开头</span>
                    <select id="videoHead" class="settings-input video-select">${options}</select>
                  </label>
                  <label class="video-range" for="videoTail">
                    <span>结尾</span>
                    <select id="videoTail" class="settings-input video-select">${options}</select>
                  </label>
                </div>
                <div class="video-range-hint">只播放所选开头到结尾之间的消息，范围外的内容不会出现在视频里。</div>
              </div>
              <div class="video-section">
                <div class="video-label">视频 UI 风格</div>
                <div class="video-style-list">${styleList}</div>
              </div>
              <div class="video-section">
                <div class="video-label">播放节奏</div>
                <div class="video-speed-row">
                  ${icon('i-play')}
                  <input id="videoInterval" class="settings-input" type="number" min="300" max="10000" step="100" value="${state.replayInterval}" inputmode="numeric" aria-label="每条消息的毫秒数">
                  <span>毫秒 / 条</span>
                </div>
                <div class="video-range-hint" id="videoSummary">共 ${info.picked.length} 条 · 预计 ${(totalMs / 1000).toFixed(1)} 秒</div>
              </div>
            </div>
            <div class="video-actions">
              <button type="button" class="rename-cancel" data-action="close-modal">取消</button>
              <button type="button" class="video-go" id="videoGenerate" data-action="video-generate">${icon('i-play')}生成视频</button>
            </div>
          </div>
        </div>`;
      const headSel = $('#videoHead');
      const tailSel = $('#videoTail');
      if (headSel) headSel.value = String(info.head);
      if (tailSel) tailSel.value = String(info.tail);
      return;
    }

    if (state.modal === 'rename') {
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal small rename-modal" role="dialog" aria-modal="true" aria-label="修改名字">
            <div class="modal-head">
              <div>
                <div class="modal-title">修改名字</div>
                <div class="modal-sub">Altalk 里显示的名字</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <div class="modal-body rename-body">
              <label class="rename-field" for="renameInput">
                <span>名字</span>
                <input id="renameInput" type="text" maxlength="12" value="${esc(state.profileName)}" autocomplete="off" spellcheck="false" placeholder="输入名字">
              </label>
              <div class="rename-modes" role="group" aria-label="保存方式">
                <button type="button" class="rename-mode ${state.renameSync ? 'active' : ''}" data-action="rename-mode" data-sync="1" aria-pressed="${state.renameSync}">
                  <span class="mode-check">${icon('i-check')}</span>
                  <span class="mode-copy"><strong>同步到 CHRS</strong><small>同时更新 CHRS 账号名</small></span>
                </button>
                <button type="button" class="rename-mode ${state.renameSync ? '' : 'active'}" data-action="rename-mode" data-sync="0" aria-pressed="${!state.renameSync}">
                  <span class="mode-check">${icon('i-check')}</span>
                  <span class="mode-copy"><strong>仅本地</strong><small>只改这台浏览器</small></span>
                </button>
              </div>
              <div class="rename-hint" id="renameModeHint"></div>
              <div class="rename-error" id="renameError" hidden></div>
            </div>
            <div class="rename-actions">
              <button type="button" class="rename-cancel" data-action="close-modal">取消</button>
              <button type="button" class="rename-save" id="renameSave" data-action="rename-save">保存并同步</button>
            </div>
          </div>
        </div>`;
      const input = $('#renameInput');
      if (input) {
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            saveRename();
          }
        });
      }
      updateRenameMode();
      return;
    }

    if (state.modal === 'group-info') {
      const info = state.sessions.find((x) => x.id === state.infoId) || activeSession();
      if (!info || !isGroup(info)) {
        closeModal();
        return;
      }
      const people = membersOf(info);
      const manage = groupCanManage(info);
      const rows = people
        .map((m) => {
          const role = groupRole(info, m.id);
          const ownerBtn = `<button type="button" class="mini-btn" data-action="make-owner" data-id="${esc(m.id)}">${
            role === 'owner' ? '取消名义群主' : '设为群主'
          }</button>`;
          const adminBtn =
            role === 'owner'
              ? ''
              : `<button type="button" class="mini-btn" data-action="toggle-admin" data-id="${esc(m.id)}">${
                  role === 'admin' ? '取消管理员' : '设为管理员'
                }</button>`;
          return `<div class="member-row">
            ${avatarHTML(m, 'av-36')}
            <div class="member-copy"><b>${esc(m.name)}</b><small>${esc(m.tag)}</small></div>
            ${groupRoleBadge(info, m.id)}
            ${
              manage
                ? `<div class="member-actions">${ownerBtn}${adminBtn}<button type="button" class="mini-btn danger" data-action="kick-member" data-id="${esc(m.id)}">踢出群聊</button></div>`
                : ''
            }
          </div>`;
        })
        .join('');
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal group-info-modal" role="dialog" aria-modal="true" aria-label="群成员与身份">
            <div class="modal-head">
              <div>
                <div class="modal-title">群成员与身份</div>
                <div class="modal-sub">${esc(info.title)} · ${groupPeopleCount(info)} 位成员</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <div class="modal-body member-body">
              <div class="member-row me-row">
                <span class="avatar av-36 me-avatar"><span class="initial">${esc(profileInitial())}</span></span>
                <div class="member-copy"><b>${esc(state.profileName)}</b><small>你 · 群主 · 踢人权限</small></div>
                <span class="role-badge creator">群主</span>
              </div>
              ${rows}
              <div class="member-note">${icon('i-info')}群主默认是「${esc(
                state.profileName
              )}」，踢人、改名、设置管理员的权限都在你这里；角色只能做名义群主。添加成员不限制身份，系统提示会记在当前发言的角色名下。所有操作只生成带时间的群提示，不会发给 AI。</div>
              <button type="button" class="notice-toggle${info.hideRoleNotices ? '' : ' is-on'}" data-action="toggle-role-notices" aria-pressed="${info.hideRoleNotices ? 'true' : 'false'}">
                <span class="notice-toggle-copy">
                  <b>在群里隐藏群主 / 管理员变更提示</b>
                  <small>${info.hideRoleNotices ? '当前已隐藏，聊天里只留一个“显示”入口；消息没有删除。' : '当前会显示“设为管理员 / 设为名义群主”这类系统提示，关闭后仅隐藏、不删除。'}</small>
                </span>
                <span class="switch ${info.hideRoleNotices ? 'on' : ''}" aria-hidden="true"></span>
              </button>
            </div>
            <div class="group-info-actions">
              <button type="button" class="rename-cancel" data-action="rename-group">修改群名</button>
              <button type="button" class="rename-save" data-action="close-modal">完成</button>
            </div>
            <div class="group-add-strip">
              <button type="button" class="group-add-open" data-action="group-add">${icon('i-plus')}添加成员<span>谁都可以加</span></button>
            </div>
          </div>
        </div>`;
      return;
    }

    if (state.modal === 'group-rename') {
      const info = state.sessions.find((x) => x.id === state.infoId) || activeSession();
      if (!info || !isGroup(info)) {
        closeModal();
        return;
      }
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal small rename-modal" role="dialog" aria-modal="true" aria-label="修改群名">
            <div class="modal-head">
              <div>
                <div class="modal-title">修改群名</div>
                <div class="modal-sub">当前：${esc(info.title)}</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <div class="modal-body rename-body">
              <label class="rename-field" for="groupRenameInput">
                <span>群聊名称</span>
                <input id="groupRenameInput" type="text" maxlength="24" value="${esc(state.groupRenameValue)}" autocomplete="off" spellcheck="false" placeholder="输入群聊名称">
              </label>
              <div class="rename-hint">改名后会生成一条系统提示，原有对话不受影响。</div>
              <div class="rename-error" id="groupRenameError" hidden></div>
            </div>
            <div class="rename-actions">
              <button type="button" class="rename-cancel" data-action="close-modal">取消</button>
              <button type="button" class="rename-save" data-action="save-group-name">保存群名</button>
            </div>
          </div>
        </div>`;
      const input = $('#groupRenameInput');
      if (input) {
        input.focus();
        input.select();
        input.addEventListener('input', () => {
          state.groupRenameValue = input.value;
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            saveGroupName();
          }
        });
      }
      return;
    }

    if (state.modal === 'group-add') {
      const info = state.sessions.find((x) => x.id === state.infoId) || activeSession();
      if (!info || !isGroup(info)) {
        closeModal();
        return;
      }
      const count = state.groupAddSelected.length;
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal group-add-modal" role="dialog" aria-modal="true" aria-label="添加成员">
            <div class="modal-head">
              <div>
                <div class="modal-title">添加成员</div>
                <div class="modal-sub">把角色拉进「${esc(info.title)}」，会生成一条带时间的群提示</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <label class="modal-search">
              ${icon('i-search')}
              <input id="addSearch" type="text" placeholder="搜索角色、阵营或作品" autocomplete="off" spellcheck="false" value="${esc(state.groupAddQuery)}">
            </label>
            <div class="picker-tabs" id="addTabs"></div>
            <div class="modal-body group-body"><div class="picker-grid" id="addGrid"></div></div>
            <div class="group-foot">
              <span class="group-count" id="addCount"></span>
              <div class="group-foot-actions">
                <button type="button" class="rename-cancel" data-action="close-modal">取消</button>
                <button type="button" class="group-create" id="addConfirm" data-action="confirm-group-add" ${count ? '' : 'disabled'}>${count ? `添加 ${count} 位` : '添加'}</button>
              </div>
            </div>
          </div>
        </div>`;
      renderGroupAddTabs();
      renderGroupAddGrid();
      updateGroupAddModal();
      const search = $('#addSearch');
      if (search) {
        search.addEventListener('input', () => {
          state.groupAddQuery = search.value;
          renderGroupAddGrid();
        });
      }
      return;
    }

    if (state.modal === 'member-add') {
      const info = state.sessions.find((x) => x.id === state.infoId) || activeSession();
      if (!info || !isGroup(info)) {
        closeModal();
        return;
      }
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal group-add-modal member-modal" role="dialog" aria-modal="true" aria-label="成员加入">
            <div class="modal-head">
              <div>
                <div class="modal-title">成员加入</div>
                <div class="modal-sub">选择谁把谁拉进「${esc(info.title)}」；确认后成员会真正加入，并生成一条带时间的系统消息</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <div class="member-actor-block">
              <div class="member-actor-label">谁来拉人 <span>我，或群里的任意成员</span></div>
              <div class="actor-chips" id="memberAddActors"></div>
            </div>
            <label class="modal-search">
              ${icon('i-search')}
              <input id="memberAddSearch" type="text" placeholder="搜索角色、阵营或作品" autocomplete="off" spellcheck="false" value="${esc(state.memberAddQuery)}">
            </label>
            <div class="picker-tabs" id="memberAddTabs"></div>
            <div class="modal-body group-body"><div class="picker-grid" id="memberAddGrid"></div></div>
            <div class="group-foot">
              <span class="group-count" id="memberAddCount"></span>
              <div class="group-foot-actions">
                <button type="button" class="rename-cancel" data-action="close-modal">取消</button>
                <button type="button" class="group-create" id="memberAddConfirm" data-action="confirm-member-add" disabled>加入</button>
              </div>
            </div>
          </div>
        </div>`;
      renderMemberAddActors();
      renderMemberAddTabs();
      renderMemberAddGrid();
      updateMemberAddModal();
      const search = $('#memberAddSearch');
      if (search) {
        search.addEventListener('input', () => {
          state.memberAddQuery = search.value;
          renderMemberAddGrid();
        });
      }
      return;
    }

    if (state.modal === 'member-kick') {
      const info = state.sessions.find((x) => x.id === state.infoId) || activeSession();
      if (!info || !isGroup(info)) {
        closeModal();
        return;
      }
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal group-add-modal member-modal" role="dialog" aria-modal="true" aria-label="成员删除">
            <div class="modal-head">
              <div>
                <div class="modal-title">成员删除</div>
                <div class="modal-sub">选择谁把谁踢出「${esc(info.title)}」；确认后成员会被移出群聊，并生成一条带时间的系统消息</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <div class="member-actor-block">
              <div class="member-actor-label">谁来踢出 <span>我、名义群主或管理员</span></div>
              <div class="actor-chips" id="memberKickActors"></div>
            </div>
            <div class="modal-body group-body">
              <div class="member-kick-hint">${icon('i-info')}被踢出的成员会从群成员里移除；它发过的消息仍会保留在聊天记录里。</div>
              <div class="picker-grid" id="memberKickGrid"></div>
            </div>
            <div class="group-foot">
              <span class="group-count" id="memberKickCount"></span>
              <div class="group-foot-actions">
                <button type="button" class="rename-cancel" data-action="close-modal">取消</button>
                <button type="button" class="group-create is-danger" id="memberKickConfirm" data-action="confirm-member-kick" disabled>踢出</button>
              </div>
            </div>
          </div>
        </div>`;
      renderMemberKickActors();
      renderMemberKickGrid();
      updateMemberKickModal();
      return;
    }

    if (state.modal === 'delete-msg') {
      const session = activeSession();
      const message = session && session.messages.find((m) => m.id === state.deleteMsgId);
      if (!session || !message) {
        closeModal();
        return;
      }
      const isStory = message.kind === 'story';
      const isChoice = message.kind === 'choice';
      const isSystem = message.kind === 'system';
      const isNarrationMsg = isNarration(message);
      const isNoticeMsg = isSystemNotice(message);
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal small danger-modal" role="dialog" aria-modal="true" aria-label="删除消息确认">
            <div class="danger-head">
              <div class="danger-icon">${icon('i-trash')}</div>
              <div>
                <div class="modal-title">${isStory ? '删除这段羁绊剧情？' : isChoice ? '删除这条回复选项？' : isNarrationMsg ? '删除这条旁白？' : isNoticeMsg ? '删除这条系统消息？' : '删除这条消息？'}</div>
                <div class="modal-sub">删除后无法恢复，也不会影响其他消息。</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <div class="danger-preview">${esc(messageDeleteSummary(message))}</div>
            <div class="danger-hint">${isStory ? '羁绊卡片会从对话里移除，角色本身不会删除。' : isChoice ? '这条回复选项会从对话里移除，已经选过的回复不受影响。' : isNarrationMsg ? '旁白只是对话里的文字，删除它不会删除角色、成员或群聊设置。' : isNoticeMsg ? '系统消息只是对话里的记录，删除它不会撤销成员变动或群聊设置。' : '这条消息会从对话里移除，角色和聊天记录仍然保留。'}</div>
            <div class="rename-actions danger-actions">
              <button type="button" class="rename-cancel" data-action="close-modal">取消</button>
              <button type="button" class="danger-confirm" data-action="confirm-delete-msg">删除</button>
            </div>
          </div>
        </div>`;
      const cancel = root.querySelector('.danger-actions .rename-cancel');
      if (cancel) cancel.focus();
      return;
    }

    if (state.modal === 'edit-msg') {
      const session = activeSession();
      const message = session && session.messages.find((m) => m.id === state.editMsgId);
      if (!session || !message) {
        closeModal();
        return;
      }
      const story = message.kind === 'story';
      const choice = message.kind === 'choice';
      const sender = senderOf(message, session);
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal small edit-msg-modal" role="dialog" aria-modal="true" aria-label="修改对话文字">
            <div class="modal-head">
              <div>
                <div class="modal-title">${story ? '修改剧情文字' : choice ? '修改回复选项' : '修改对话文字'}</div>
                <div class="modal-sub">${esc(sender ? sender.name : state.profileName)}${message.time ? ' · ' + esc(message.time) : ''} · 只改文字，不改发送者和时间</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <div class="modal-body rename-body">
              <label class="rename-field" for="editMsgInput">
                <span>${story ? '剧情标题' : choice ? '回复选项（每行一个）' : '消息内容'}</span>
                <textarea id="editMsgInput" rows="5" maxlength="800" placeholder="输入新的文字">${esc(state.editMsgText)}</textarea>
              </label>
              <div class="rename-hint">${choice ? '每行一个选项，至少保留 2 个；保存后原选项会被替换。' : '这是二创工具，文字可以随时改；保存后对话里的原文会被替换。'}</div>
              <div class="rename-error" id="editMsgError" hidden>${esc(state.editMsgError)}</div>
            </div>
            <div class="rename-actions">
              <button type="button" class="rename-cancel" data-action="close-modal">取消</button>
              <button type="button" class="rename-save" data-action="save-edit">保存文字</button>
            </div>
          </div>
        </div>`;
      const input = $('#editMsgInput');
      if (input) {
        input.focus();
        input.select();
        input.addEventListener('input', () => {
          state.editMsgText = input.value;
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            saveMessageEdit();
          }
        });
      }
      return;
    }

    if (state.modal === 'group') {
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal group-modal" role="dialog" aria-modal="true" aria-label="新建群聊">
            <div class="modal-head">
              <div>
                <div class="modal-title">新建群聊</div>
                <div class="modal-sub">选择至少 2 位角色。群聊里没有 AI，所有台词都手动发送。</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <label class="modal-search">
              ${icon('i-search')}
              <input id="groupSearch" type="text" placeholder="搜索角色、阵营或作品" autocomplete="off" spellcheck="false">
            </label>
            <div class="picker-tabs" id="groupTabs"></div>
            <div class="modal-body group-body">
              <label class="group-name-field" for="groupName">
                <span>群聊名称 <em>可留空</em></span>
                <input id="groupName" type="text" maxlength="24" placeholder="例如：往生堂今晚吃什么" autocomplete="off" spellcheck="false" value="${esc(state.groupName)}">
              </label>
              <div class="picker-grid" id="groupGrid"></div>
            </div>
            <div class="group-foot">
              <span class="group-count" id="groupCount"></span>
              <div class="group-foot-actions">
                <span class="group-error" id="groupError" hidden></span>
                <button type="button" class="rename-cancel" data-action="close-modal">取消</button>
                <button type="button" class="group-create" id="groupCreate" data-action="group-create">创建群聊</button>
              </div>
            </div>
          </div>
        </div>`;
      renderGroupTabs();
      const search = $('#groupSearch');
      if (search) {
        search.value = state.groupQuery;
        search.addEventListener('input', () => {
          state.groupQuery = search.value;
          renderGroupGrid();
        });
      }
      const name = $('#groupName');
      if (name) {
        name.addEventListener('input', () => {
          state.groupName = name.value;
        });
        name.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            createGroup();
          }
        });
      }
      renderGroupGrid();
      return;
    }

    if (state.modal === 'ai') {
      root.innerHTML = `
        <div class="overlay" data-action="overlay-close">
          <div class="modal small ai-modal" role="dialog" aria-modal="true" aria-label="AI 接口设置">
            <div class="modal-head">
              <div>
                <div class="modal-title">AI 接口</div>
                <div class="modal-sub">私聊回复走这个接口。群聊永远不会调用 AI。</div>
              </div>
              <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
            </div>
            <div class="modal-body ai-body">
              <label class="rename-field" for="aiPreset">
                <span>服务商</span>
                <select id="aiPreset">
                  <option value="deepseek">DeepSeek</option>
                  <option value="agnes-intl">Agnes · 海外源（国际站）</option>
                  <option value="agnes-cn">Agnes · 国内源（国内站）</option>
                  <option value="openai">OpenAI</option>
                  <option value="custom">自定义</option>
                </select>
              </label>
              <label class="rename-field" for="aiEndpoint">
                <span>本地代理地址</span>
                <input id="aiEndpoint" type="url" value="${esc(state.ai.endpoint)}" placeholder="${esc(AI_DEFAULT_ENDPOINT)}" autocomplete="off" spellcheck="false">
              </label>
              <div class="ai-hint">默认走 <code>127.0.0.1:5190</code> 的本地代理；部署到别的机器时改成你自己的代理地址。</div>
              <label class="rename-field" for="aiBaseUrl">
                <span>上游 API 地址 <em>OpenAI 兼容</em></span>
                <input id="aiBaseUrl" type="url" value="${esc(state.ai.baseUrl)}" placeholder="https://api.deepseek.com" autocomplete="off" spellcheck="false">
              </label>
              <div class="ai-hint">Agnes 分两个来源：<b>海外源（国际站）</b> <code>https://apihub.agnes-ai.com/v1</code>，<b>国内源（国内站）</b> <code>https://api.agnes-ai.cn/v1</code>，模型如 <code>agnes-2.5-flash</code>。两站的账号与 Key 不互通，切换来源时会自动填入该来源此前保存的 Key。</div>
              <label class="rename-field" for="aiKey">
                <span>API Key <em>可选，按来源分别保存，建议放在代理里</em></span>
                <input id="aiKey" type="password" value="${esc(state.ai.key)}" placeholder="不填则使用代理端配置的 Key" autocomplete="off" spellcheck="false">
              </label>
              <label class="rename-field" for="aiModel">
                <span>模型</span>
                <input id="aiModel" type="text" value="${esc(state.ai.model)}" placeholder="deepseek-chat" autocomplete="off" spellcheck="false">
              </label>
              <div class="rename-error" id="aiError" hidden></div>
            </div>
            <div class="rename-actions">
              <button type="button" class="rename-cancel" data-action="close-modal">取消</button>
              <button type="button" class="rename-save" data-action="ai-save">保存接口</button>
            </div>
          </div>
        </div>`;
      return;
    }

    // about
    root.innerHTML = `
      <div class="overlay" data-action="overlay-close">
        <div class="modal small" role="dialog" aria-modal="true" aria-label="关于 Altalk">
          <div class="modal-head">
            <div>
              <div class="modal-title">关于 Altalk</div>
              <div class="modal-sub">Preview 0.9.6</div>
            </div>
            <button class="modal-close" data-action="close-modal" aria-label="关闭">${icon('i-x')}</button>
          </div>
          <div class="modal-body about-body">
            <p>Altalk 是一个多作品角色聊天与剧情创作工具。先选角色，再写对话，最后导出成可以分享的图或视频。</p>
            <p>当前版本是 <b>0.9.6 预览版</b>，已经把多作品角色库、群聊、AI 私聊与 MomoTalk 风格编辑跑通了</p>
            <ul class="about-list">
              ${GAMES.map((g) => `<li style="--gc:${g.color}"><span class="swatch"></span>${esc(g.name)}<b>${esc(g.source)}</b></li>`).join('')}
            </ul>
            <div class="disclaimer">角色形象、名称与相关设定版权归各作品及权利方所有。本项目为非官方同人工具，仅供学习交流，禁止商业使用。立绘与数据来自公开资料站，若权利方有异议会立即下架。</div>
          </div>
        </div>
      </div>`;
  }

  function renderPickerTabs() {
    const tabs = $('#pickerTabs');
    if (!tabs) return;
    tabs.innerHTML =
      `<button class="picker-tab ${state.pickerGame === 'all' ? 'active' : ''}" data-action="picker-game" data-game="all" style="--gc:#b9bfc9"><span class="dot"></span>全部</button>` +
      GAMES.map(
        (g) =>
          `<button class="picker-tab ${state.pickerGame === g.id ? 'active' : ''}" data-action="picker-game" data-game="${g.id}" style="--gc:${g.color}" title="${esc(g.name)}"><span class="dot"></span>${esc(gameLabel(g))}</button>`
      ).join('');
  }

  function renderPickerGrid() {
    const grid = $('#pickerGrid');
    if (!grid) return;
    const q = state.pickerQuery.trim().toLowerCase();
    const list = CHARACTERS.filter((c) => {
      if (state.pickerGame !== 'all' && c.game !== state.pickerGame) return false;
      if (!q) return true;
      const g = GAME_MAP[c.game];
      return [c.name, c.tag, g.name, g.en].some((v) => String(v).toLowerCase().includes(q));
    });
    if (!list.length) {
      grid.innerHTML = `<div class="picker-empty" style="grid-column:1/-1">没有找到角色，换个关键词试试。</div>`;
      return;
    }
    grid.innerHTML = list
      .map((c) => {
        const existing = !!sessionOfChar(c.id);
        return `<button class="pick-item" data-action="pick-char" data-char="${c.id}">
          ${existing ? '<span class="pick-existing" title="已有对话"></span>' : ''}
          ${avatarHTML(c, '')}
          <span class="pick-name">${esc(c.name)}</span>
          <span class="pick-tag">${esc(c.tag)}</span>
        </button>`;
      })
      .join('');
  }

  /* ---------------- menus / toast ---------------- */
  function closeMenus() {
    state.menu = null;
    $$('.pop.open').forEach((el) => el.classList.remove('open'));
  }

  function toggleMenu(name) {
    const wasOpen = state.menu === name;
    closeMenus();
    if (wasOpen) return;
    state.menu = name;
    const map = { emoji: '#emojiPop', chat: '#chatMenu' };
    const el = $(map[name]);
    if (el) el.classList.add('open');
  }

  function clearToast() {
    const root = $('#toastRoot');
    if (root) root.innerHTML = '';
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }

  function toast(msg) {
    const root = $('#toastRoot');
    root.innerHTML = '';
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    root.appendChild(el);
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      el.style.transition = 'opacity .2s ease';
      el.style.opacity = '0';
      window.setTimeout(() => el.remove(), 240);
    }, 2200);
  }

  /* ---------------- pages ---------------- */
  function discoverPageHTML() {
    return `<div class="page-pane"><div class="page-inner">
      <span class="kicker">Roadmap</span>
      <h2>从一句梗，到一条 em>可播放的剧情</em></h2>
      <p class="lede">Altalk 不想只做一个截图工具。写、演、导出会是同一条流水线：角色库负责「谁」，编辑器负责「说什么」，播放器与导出负责「怎么被看到」。</p>
      <div class="steps">
        <div class="step"><b><i>1</i>·</b><p>多游戏角色库、差分头像、贴图与羁绊剧情卡，像聊天一样把分镜写出来。</p></div>
        <div class="step"><b><i>2</i>·</b><p>按时间轴回放：打字、停顿、选项、转场，让对话自己动起来。</p></div>
        <div class="step"><b><i>3</i>导出</b><p>长图、切分图、竖屏视频与 GIF，适配动态、小红书与短视频平台。</p></div>
      </div>
      <div class="hr"></div>
      <p class="sub-title">已接入的数据源</p>
      <div class="source-grid">
        ${GAMES.map(
          (g) => `<div class="source-card">
            <span class="source-swatch" style="--gc:${g.color}">${esc(g.short)}</span>
            <span class="source-meta"><b>${esc(g.name)}</b><span>${esc(g.source)}</span></span>
          </div>`
        ).join('')}
      </div>
      <div class="hr"></div>
      <p class="sub-title">接下来</p>
      <div class="about-block">
        <p><b>M1 · 可编辑</b>：拖拽排序、插入、分组打断、撤销重做、多项目管理。</p>
        <p><b>M2 · 可分享</b>：PNG 长图 / 切分、工程文件导入导出、只读播放页。</p>
        <p><b>M3 · 可动</b>：时间轴播放器、视频 / GIF 导出、BGM 与音效。</p>
        <p><b>M4 · 可扩展</b>：AI 剧本工坊、更多游戏数据包、桌面与移动端打包。</p>
      </div>
      <div class="version-row"><span class="version-dot"></span>Preview 0.9.6 · 仅本地保存</div>
    </div></div>`;
  }

  function mePageHTML() {
    const ov = state.social.overview;
    const sc = (ov && ov.counts) || {};
    return `<div class="page-pane"><div class="page-inner">
      <span class="kicker">About</span>
      <h2>一个创作者，<em>多个世界</em></h2>
      <p class="lede">Altalk 把不同作品里的角色放进同一个聊天壳里。你不需要在几个 App 之间来回切换——在这里，你可以是任何身份，写下他们的对话。</p>
      <div class="me-social-card">
        <div class="me-social-head"><b>社交</b><span>好友、粉丝与空间</span></div>
        <div class="me-social-grid">
          <button type="button" data-action="open-social-section" data-section="friends"><b>${sc.friends || 0}</b><span>好友</span></button>
          <button type="button" data-action="open-social-section" data-section="followers"><b>${sc.followers || 0}</b><span>粉丝</span></button>
          <button type="button" data-action="tab" data-tab="space"><b>${state.space.total || 0}</b><span>空间内容</span></button>
        </div>
        <div class="me-social-links">
          <button type="button" data-action="open-social-section" data-section="friends">打开好友${icon('i-chevron')}</button>
          <button type="button" data-action="tab" data-tab="space">打开空间${icon('i-chevron')}</button>
        </div>
      </div>
      <div class="steps">
        <div class="step"><b><i>${GAMES.length}</i>个圈子</b><p>蔚蓝档案、原神、星穹铁道、FGO、明日方舟、Vocaloid、MC、PJSK、热门番剧、东方Project 与酒鬼女神的酒诡。</p></div>
        <div class="step"><b><i>${CHARACTERS.length}</i>位角色</b><p>统一的名字、阵营与立绘索引，搜索和筛选跨作品生效。</p></div>
        <div class="step"><b><i>0</i>条上传</b><p>对话只存在本机浏览器；好友与空间内容会同步到 CHRS 服务器。</p></div>
      </div>
      <div class="hr"></div>
      <p class="sub-title">数据与素材</p>
      <div class="about-block">
        <p>立绘与角色数据来自公开资料站：Kivo / BlueArcbox（蔚蓝档案）、Enka Network（原神）、StarRailRes（星穹铁道）、Atlas Academy（FGO）、Aceship（明日方舟）、AniList / Kitsu（Vocaloid 与番剧）、SEGA 官方素材（PJSK）、mc-heads / Minotar（MC）。</p>
        <p>角色形象、名称与相关设定版权归各作品及权利方所有。Altalk 是非官方同人工具，仅供学习交流，禁止商业使用。</p>
        <p>当前是 <b>0.9.6 预览版</b>，数据与交互仍会调整。清除浏览器站点数据会一并删除本地对话。</p>
      </div>
      <div class="pill-row">
        <span class="pill">Vanilla JS</span>
        <span class="pill">No build step</span>
        <span class="pill">Local-first</span>
        <span class="pill">Blueaka</span>
      </div>
      <div class="version-row"><span class="version-dot"></span>Altalk Preview 0.9.6 · 2026.12</div>
    </div></div>`;
  }

  /* ---------------- auth ---------------- */
  function authLogo() {
    return `<span class="brand-mark"><svg viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="10" fill="url(#authBrandGrad)"/>
      <path d="M9 9.5h14a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6.2L12 26v-3.5H9a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3Z" fill="#fff"/>
      <circle cx="12.6" cy="16" r="1.35" fill="#8E7CF0"/>
      <circle cx="16.5" cy="16" r="1.35" fill="#8E7CF0"/>
      <circle cx="20.4" cy="16" r="1.35" fill="#8E7CF0"/>
    </svg></span>`;
  }

  function loginFields() {
    return `
      <label class="auth-field">
        <span class="auth-label">邮箱</span>
        <span class="auth-input">${icon('i-mail')}<input id="loginEmail" name="email" type="email" value="${esc(authState.email)}" placeholder="you@example.com" autocomplete="email" spellcheck="false"></span>
      </label>
      <label class="auth-field">
        <span class="auth-label">密码</span>
        <span class="auth-input">${icon('i-lock')}<input id="loginPassword" name="password" type="password" placeholder="输入密码" autocomplete="current-password"><button class="auth-eye" type="button" data-auth="eye" data-target="loginPassword" aria-label="显示密码">${icon('i-eye')}</button></span>
      </label>
      <div class="auth-row">
        <label class="auth-check"><input type="checkbox" name="remember" checked><span>保持登录</span></label>
        <button class="auth-link" type="button" data-auth="forgot">忘记密码？</button>
      </div>
      <button class="auth-submit" type="submit" id="authSubmit" data-label="登录"><span class="auth-submit-label">登录</span>${icon('i-arrow-right')}</button>`;
  }

  function registerFields() {
    return `
      <label class="auth-field">
        <span class="auth-label">昵称</span>
        <span class="auth-input">${icon('i-user')}<input id="regName" name="name" type="text" value="${esc(authState.name)}" placeholder="别人怎么称呼你" autocomplete="nickname" maxlength="20"></span>
      </label>
      <label class="auth-field">
        <span class="auth-label">邮箱</span>
        <span class="auth-input">${icon('i-mail')}<input id="regEmail" name="email" type="email" value="${esc(authState.email)}" placeholder="you@example.com" autocomplete="email" spellcheck="false"></span>
      </label>
      <label class="auth-field">
        <span class="auth-label">邮箱验证码</span>
        <span class="auth-code-row">
          <span class="auth-input">${icon('i-mail')}<input id="regCode" name="code" type="text" inputmode="numeric" maxlength="6" placeholder="6 位验证码" autocomplete="one-time-code"></span>
          <button class="auth-code-btn" type="button" data-auth="send-code" id="sendCodeBtn">发送验证码</button>
        </span>
      </label>
      <div class="auth-code-hint" id="codeHint" hidden>演示验证码：<b>${DEMO_CODE}</b>（正式版会发送到邮箱）</div>
      <label class="auth-field">
        <span class="auth-label">密码</span>
        <span class="auth-input">${icon('i-lock')}<input id="regPassword" name="password" type="password" placeholder="至少 8 位，包含字母和数字" autocomplete="new-password"><button class="auth-eye" type="button" data-auth="eye" data-target="regPassword" aria-label="显示密码">${icon('i-eye')}</button></span>
      </label>
      <div class="auth-rules" id="pwRules">
        <span class="auth-rule" data-rule="len">至少 8 位</span>
        <span class="auth-rule" data-rule="mix">包含字母和数字</span>
      </div>
      <label class="auth-field" style="margin-top:13px">
        <span class="auth-label">确认密码</span>
        <span class="auth-input">${icon('i-lock')}<input id="regConfirm" name="confirm" type="password" placeholder="再输入一次密码" autocomplete="new-password"><button class="auth-eye" type="button" data-auth="eye" data-target="regConfirm" aria-label="显示密码">${icon('i-eye')}</button></span>
      </label>
      <label class="auth-agree"><input type="checkbox" name="agree"><span>我已阅读并同意 <a href="#" data-auth="terms">使用条款</a> 和 <a href="#" data-auth="privacy">隐私政策</a></span></label>
      <button class="auth-submit" type="submit" id="authSubmit" data-label="创建账号"><span class="auth-submit-label">创建账号</span>${icon('i-arrow-right')}</button>`;
  }

  function chrsModalHTML() {
    return `<div class="auth-overlay" data-auth="close-chrs">
      <div class="auth-dialog" role="dialog" aria-modal="true" aria-label="使用 CHRS 账号登录">
        <div class="auth-dialog-head">
          <span class="chrs-mark">C</span>
          <div>
            <h3>使用 CHRS 账号</h3>
            <div class="auth-dialog-sub">chrs.kai-dian.com</div>
          </div>
          <button class="auth-dialog-close" type="button" data-auth="close-chrs" aria-label="关闭">${icon('i-x')}</button>
        </div>
        <p>Altalk 会读取你在 CHRS 的昵称与头像，用来建立本地档案，不会获取你的密码。</p>
        <div class="auth-dialog-note">CHRS 目前没有开放 OAuth 授权接口。这个预览版用「演示账号」模拟登录结果；要真正打通，需要 CHRS 提供授权入口或回调地址。</div>
        <div class="auth-dialog-actions">
          <button class="auth-submit" type="button" data-auth="chrs-demo"><span class="auth-submit-label">用演示账号继续</span>${icon('i-arrow-right')}</button>
          <button class="auth-secondary" type="button" data-auth="chrs-go">${icon('i-external')}前往 CHRS 登录</button>
        </div>
      </div>
    </div>`;
  }

  function renderAuth() {
    const root = $('#authRoot');
    if (!root) return;
    const faces = ['ba:hoshino', 'gi:hutao', 'hsr:march7', 'fgo:mash', 'ak:amiya']
      .map((id, i) => {
        const c = CHAR_MAP[id];
        if (!c) return '';
        const g = GAME_MAP[c.game];
        const rot = [-6, 4, -3, 5, -4][i] || 0;
        return `<span class="auth-face" style="--gc:${g.color};transform:rotate(${rot}deg)" title="${esc(g.name)} · ${esc(c.name)}"><img src="${c.img}" alt="${esc(c.name)}" draggable="false"></span>`;
      })
      .join('');
    const more = Math.max(0, CHARACTERS.length - 5);
    const buttonLabel = authState.loading ? '正在连接 CHRS…' : '使用 CHRS 账号登录';
    root.innerHTML = `
      <div class="auth-page">
        <svg class="auth-defs" width="0" height="0" aria-hidden="true">
          <defs>
            <linearGradient id="authBrandGrad" x1="2" y1="0" x2="30" y2="32" gradientUnits="userSpaceOnUse">
              <stop stop-color="#FF8FB1"/><stop offset=".52" stop-color="#8E7CF0"/><stop offset="1" stop-color="#57B7FF"/>
            </linearGradient>
          </defs>
        </svg>

        <aside class="auth-visual">
          <div class="auth-glow g1"></div>
          <div class="auth-glow g2"></div>
          <div class="auth-glow g3"></div>
          <div class="auth-brand">
            ${authLogo()}
            <div class="auth-brand-copy"><span class="auth-brand-name">Altalk</span><span class="auth-brand-sub">多游戏剧情聊天</span></div>
            <span class="auth-brand-tag">Preview</span>
          </div>
          <div class="auth-hero">
            <span class="auth-kicker">Multi-game story studio</span>
            <h1>多个世界，<br><em>一个对话框。</em></h1>
            <p>从蔚蓝档案到 Vocaloid、番剧与创作者，选一个角色，写下只属于你们的对话。</p>
            <div class="auth-collage">
              ${faces}
              <span class="auth-face auth-face-more">+${more}<small>位角色</small></span>
            </div>
            <div class="auth-features">
              <span class="auth-feature">${GAMES.length} 个圈子</span>
              <span class="auth-feature">${CHARACTERS.length} 位角色</span>
              <span class="auth-feature">手动分镜</span>
              <span class="auth-feature">本地优先</span>
            </div>
            <div class="auth-quote">「老师，今天也一起偷懒吧。」<span>— 星野 · 阿拜多斯</span></div>
          </div>
          <div class="auth-visual-foot"><span>非官方同人工具</span><span>Preview 0.9.6</span></div>
        </aside>

        <main class="auth-panel">
          <div class="auth-mobile-brand">${authLogo()}<span>Altalk</span><span class="auth-brand-tag">Preview</span></div>
          <div class="auth-card auth-card-chrs">
            <div class="auth-chrs-head">
              <span class="chrs-mark chrs-mark-lg">C</span>
              <span class="auth-chrs-kicker">CHRS OAuth</span>
            </div>
            <h2 class="auth-title">用 CHRS 账号继续</h2>
            <p class="auth-sub">Altalk 通过 CHRS 授权登录。只会读取你的昵称、头像和邮箱，不会接触密码。</p>
            <div class="auth-error" id="authError" ${authState.error ? '' : 'hidden'}>${esc(authState.error)}</div>
            <button class="auth-chrs auth-chrs-primary" type="button" data-auth="chrs-login" id="authSubmit" data-label="使用 CHRS 账号登录" ${authState.loading ? 'disabled' : ''}>
              <span class="chrs-mark">C</span>
              <span class="auth-submit-label">${buttonLabel}</span>
              ${icon('i-external', 'ext')}
            </button>
            <div class="auth-chrs-meta">${icon('i-lock')}<span>授权完成后自动回到 Altalk</span><span class="auth-dot"></span><span>OAuth 2.0 · PKCE</span></div>
            <p class="auth-terms">继续即表示你同意 <a href="#" data-auth="terms">使用条款</a> 和 <a href="#" data-auth="privacy">隐私政策</a>。<br>预览版：对话仅保存在本机；CHRS 授权用于确认身份。</p>
          </div>
        </main>
      </div>`;
  }

  function showAuth(message) {
    document.body.classList.add('auth-mode');
    authState.loading = false;
    authState.error = message || '';
    authState.chrsModal = false;
    stopAuthCodeTimer();
    renderAuth();
  }

  function startApp(user) {
    state.authUser = user || getAuth();
    state.cardRole = (state.authUser && state.authUser.altalk_role) || 'user';
    applyUiStyle();
    const override = state.nameOverride;
    if (override && override.name && (!state.authUser || !override.uuid || override.uuid === state.authUser.uuid)) {
      state.profileName = override.name;
    } else {
      if (override) state.nameOverride = null;
      if (state.authUser && state.authUser.name) state.profileName = state.authUser.name;
    }
    document.body.classList.remove('auth-mode');
    const root = $('#authRoot');
    if (root) root.innerHTML = '';
    save();
    renderAll();
    window.setTimeout(() => {
      const box = $('#messages');
      if (box) box.scrollTop = box.scrollHeight;
    }, 30);
    scheduleRefresh(state.authUser);
    loadCards();
    loadSocialOverview(true, true);
    loadSpace(false, true);
    startSocialPolling();
  }

  function scheduleRefresh(auth) {
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    if (!auth || !auth.refresh_token || !auth.expires_at) return;
    const delay = Math.max(30000, Number(auth.expires_at) - Date.now() - 60000);
    refreshTimer = window.setTimeout(async () => {
      const current = state.authUser || getAuth();
      if (!current) return;
      try {
        const next = await refreshAuth(current);
        state.authUser = next;
        if (next.altalk_role) state.cardRole = next.altalk_role;
        if (next.name && !state.nameOverride) state.profileName = next.name;
        scheduleRefresh(next);
      } catch (e) {
        /* keep the current session; the next reload retries or asks for login */
      }
    }, delay);
  }

  function completeAuth(auth) {
    setAuth(auth);
    state.authUser = auth;
    state.tab = 'private';
    state.mobileChat = false;
    state.menu = null;
    authState.chrsModal = false;
    stopAuthCodeTimer();
    startApp(auth);
    toast('欢迎，' + auth.name);
  }

  function getAuth() {
    try {
      const raw = localStorage.getItem(AUTH_KEY) || sessionStorage.getItem(AUTH_KEY);
      const u = JSON.parse(raw || 'null');
      if (!u || u.provider !== 'chrs' || !u.access_token) return null;
      if (u.expires_at && Date.now() >= Number(u.expires_at)) {
        // Access token expired: keep the session if the refresh token is still valid.
        if (u.refresh_token && u.refresh_expires_at && Date.now() < Number(u.refresh_expires_at)) return u;
        clearAuth();
        return null;
      }
      return u;
    } catch (e) {
      return null;
    }
  }

  function setAuth(auth) {
    localStorage.setItem(AUTH_KEY, JSON.stringify({ ...auth, provider: 'chrs', at: Date.now() }));
    sessionStorage.removeItem(AUTH_KEY);
  }

  /* ---------------- CHRS OAuth client ---------------- */
  function base64url(bytes) {
    let binary = '';
    bytes.forEach((b) => {
      binary += String.fromCharCode(b);
    });
    return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function randomString(byteLength) {
    const bytes = new Uint8Array(byteLength || 32);
    window.crypto.getRandomValues(bytes);
    return base64url(bytes);
  }

  async function sha256Base64url(value) {
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return base64url(new Uint8Array(digest));
  }

  async function beginChrsLogin() {
    if (authState.loading) return;
    authState.error = '';
    if (!window.crypto || !window.crypto.subtle || !window.crypto.getRandomValues) {
      setAuthError('当前浏览器不支持安全登录，请换用新版浏览器。');
      return;
    }
    setAuthLoading(true, '正在跳转 CHRS…');
    try {
      const verifier = randomString(32);
      const challenge = await sha256Base64url(verifier);
      const oauthState = randomString(16);
      sessionStorage.setItem(OAUTH_STATE_KEY, oauthState);
      sessionStorage.setItem(OAUTH_VERIFIER_KEY, verifier);
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: CHRS_CLIENT_ID,
        redirect_uri: redirectUri(),
        state: oauthState,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        scope: 'profile email'
      });
      window.location.assign(CHRS_FRONT + '/oauth/authorize?' + params.toString());
    } catch (e) {
      setAuthLoading(false);
      setAuthError('无法发起 CHRS 登录：' + (e && e.message ? e.message : '未知错误'));
    }
  }

  async function exchangeCode(code, verifier) {
    const res = await fetch(CHRS_API + '/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: CHRS_CLIENT_ID,
        code,
        redirect_uri: redirectUri(),
        code_verifier: verifier
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error_description || data.message || 'CHRS 令牌交换失败。');
    }
    return data;
  }

  async function refreshAuth(auth) {
    if (!auth || !auth.refresh_token) throw new Error('没有可用的刷新令牌。');
    const res = await fetch(CHRS_API + '/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        client_id: CHRS_CLIENT_ID,
        refresh_token: auth.refresh_token
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error_description || data.message || 'CHRS 登录已过期。');
    }
    const info = await fetchChrsUser(data.access_token);
    const next = {
      ...auth,
      name: info.name || auth.name,
      email: info.email || auth.email,
      uuid: info.uuid || info.sub || auth.uuid,
      avatar_url: info.avatar_url || '',
      access_token: data.access_token,
      refresh_token: data.refresh_token || auth.refresh_token,
      expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      refresh_expires_at: Date.now() + (Number(data.refresh_expires_in) || 0) * 1000,
      altalk_role: info.altalk_role || auth.altalk_role || 'user'
    };
    setAuth(next);
    return next;
  }

  function revokeAuth(auth) {
    const token = auth && (auth.refresh_token || auth.access_token);
    if (!token) return;
    try {
      fetch(CHRS_API + '/oauth/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          client_id: CHRS_CLIENT_ID,
          token,
          token_type_hint: auth.refresh_token ? 'refresh_token' : 'access_token'
        }),
        keepalive: true
      }).catch(() => {});
    } catch (e) {
      /* local logout must still work if CHRS is unreachable */
    }
  }

  async function fetchChrsUser(accessToken) {
    const res = await fetch(CHRS_API + '/oauth/userinfo', {
      headers: { Authorization: 'Bearer ' + accessToken, Accept: 'application/json' }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error_description || data.message || '无法读取 CHRS 用户信息。');
    }
    return data;
  }

  function cleanupOAuthUrl() {
    const url = new URL(window.location.href);
    ['code', 'state', 'error', 'error_description', 'auth'].forEach((key) => url.searchParams.delete(key));
    const query = url.searchParams.toString();
    window.history.replaceState({}, document.title, url.pathname + (query ? '?' + query : ''));
  }

  async function handleOAuthCallback() {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const error = params.get('error');
    if (!code && !error) return false;

    showAuth();
    setAuthLoading(true, '正在完成 CHRS 登录…');

    if (error) {
      cleanupOAuthUrl();
      showAuth(error === 'access_denied' ? '你取消了 CHRS 授权，随时可以重试。' : 'CHRS 授权失败：' + (params.get('error_description') || error));
      return true;
    }

    const expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
    const verifier = sessionStorage.getItem(OAUTH_VERIFIER_KEY);
    if (!expectedState || expectedState !== params.get('state') || !verifier) {
      cleanupOAuthUrl();
      showAuth('登录会话已过期，请重新点击 CHRS 登录。');
      return true;
    }

    try {
      const token = await exchangeCode(code, verifier);
      const info = await fetchChrsUser(token.access_token);
      sessionStorage.removeItem(OAUTH_STATE_KEY);
      sessionStorage.removeItem(OAUTH_VERIFIER_KEY);
      cleanupOAuthUrl();
      completeAuth({
        provider: 'chrs',
        name: info.name || 'CHRS 用户',
        email: info.email || '',
        uuid: info.uuid || info.sub || '',
        avatar_url: info.avatar_url || '',
        access_token: token.access_token,
        refresh_token: token.refresh_token || '',
        expires_at: Date.now() + (Number(token.expires_in) || 3600) * 1000,
        refresh_expires_at: Date.now() + (Number(token.refresh_expires_in) || 0) * 1000,
        altalk_role: info.altalk_role || 'user'
      });
    } catch (e) {
      cleanupOAuthUrl();
      showAuth((e && e.message) || 'CHRS 登录失败，请重试。');
    }
    return true;
  }

  function clearAuth() {
    localStorage.removeItem(AUTH_KEY);
    sessionStorage.removeItem(AUTH_KEY);
  }

  function getAccounts() {
    try {
      const list = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function saveAccounts(list) {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
  }

  const validEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  async function hashPassword(pw) {
    try {
      if (window.crypto && window.crypto.subtle) {
        const data = new TextEncoder().encode('altalk:' + pw);
        const buf = await window.crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (e) {
      /* fall through */
    }
    let h = 5381;
    for (let i = 0; i < pw.length; i += 1) h = ((h << 5) + h + pw.charCodeAt(i)) >>> 0;
    return 'f' + h.toString(16);
  }

  function setAuthError(msg) {
    authState.error = msg || '';
    const el = $('#authError');
    if (el) {
      el.textContent = authState.error;
      el.hidden = !authState.error;
    }
  }

  function setAuthLoading(loading, label) {
    authState.loading = loading;
    const btn = $('#authSubmit');
    if (!btn) return;
    btn.disabled = loading;
    const text = btn.querySelector('.auth-submit-label');
    if (text) text.textContent = loading ? label : btn.dataset.label || '继续';
  }

  function updateCodeUI() {
    const btn = $('#sendCodeBtn');
    if (!btn) return;
    if (authState.countdown > 0) {
      btn.disabled = true;
      btn.textContent = '重新发送 ' + authState.countdown + 's';
    } else {
      btn.disabled = false;
      btn.textContent = authState.codeSent ? '重新发送' : '发送验证码';
    }
    const hint = $('#codeHint');
    if (hint) hint.hidden = !authState.codeSent;
  }

  function updatePasswordRules() {
    const input = $('#regPassword');
    if (!input) return;
    const v = input.value;
    const set = (rule, ok) => {
      const el = document.querySelector(`[data-rule="${rule}"]`);
      if (el) el.classList.toggle('pass', ok);
    };
    set('len', v.length >= 8);
    set('mix', /[A-Za-z]/.test(v) && /\d/.test(v));
  }

  function stopAuthCodeTimer() {
    if (authCodeTimer) {
      window.clearInterval(authCodeTimer);
      authCodeTimer = null;
    }
  }

  function sendAuthCode() {
    const emailInput = $('#authForm [name="email"]');
    const email = emailInput ? emailInput.value.trim() : '';
    if (!validEmail(email)) {
      setAuthError('请先填写有效的邮箱地址。');
      if (emailInput) emailInput.focus();
      return;
    }
    authState.email = email;
    authState.codeSent = true;
    authState.countdown = 60;
    updateCodeUI();
    const hint = $('#codeHint');
    if (hint) hint.hidden = false;
    const code = $('#regCode');
    if (code) code.focus();
    toast('验证码已发送（演示：' + DEMO_CODE + '）');
    stopAuthCodeTimer();
    authCodeTimer = window.setInterval(() => {
      authState.countdown -= 1;
      if (authState.countdown <= 0) {
        authState.countdown = 0;
        stopAuthCodeTimer();
      }
      updateCodeUI();
    }, 1000);
  }

  function syncAuthFields() {
    const email = document.querySelector('#authForm [name="email"]');
    if (email) authState.email = email.value.trim();
    const name = document.querySelector('#authForm [name="name"]');
    if (name) authState.name = name.value.trim();
  }

  async function doLogin(fd) {
    const email = String(fd.get('email') || '').trim().toLowerCase();
    const password = String(fd.get('password') || '');
    if (!validEmail(email)) return setAuthError('请输入有效的邮箱地址。');
    if (!password) return setAuthError('请输入密码。');
    setAuthError('');
    setAuthLoading(true, '登录中…');
    await new Promise((r) => window.setTimeout(r, 420));
    const accounts = getAccounts();
    const acc = accounts.find((a) => a.email === email);
    if (!acc) {
      setAuthLoading(false);
      return setAuthError('这个邮箱还没有注册，先创建一个账号吧。');
    }
    const hash = await hashPassword(password);
    if (hash !== acc.hash) {
      setAuthLoading(false);
      return setAuthError('密码不正确，请重试。');
    }
    setAuthLoading(false);
    completeAuth({ id: acc.id, name: acc.name, email: acc.email, provider: 'email' }, !!fd.get('remember'));
  }

  async function doRegister(fd) {
    const name = String(fd.get('name') || '').trim();
    const email = String(fd.get('email') || '').trim().toLowerCase();
    const code = String(fd.get('code') || '').trim();
    const password = String(fd.get('password') || '');
    const confirm = String(fd.get('confirm') || '');
    const agree = fd.get('agree');

    if (name.length < 1) return setAuthError('给自己起个昵称吧。');
    if (name.length > 20) return setAuthError('昵称最多 20 个字符。');
    if (!validEmail(email)) return setAuthError('请输入有效的邮箱地址。');
    if (!authState.codeSent) return setAuthError('请先点击「发送验证码」。');
    if (code !== DEMO_CODE) return setAuthError('验证码不对。预览版的演示码是 ' + DEMO_CODE + '。');
    if (password.length < 8) return setAuthError('密码至少需要 8 位。');
    if (!(/[A-Za-z]/.test(password) && /\d/.test(password))) return setAuthError('密码需要同时包含字母和数字。');
    if (password !== confirm) return setAuthError('两次输入的密码不一致。');
    if (!agree) return setAuthError('请先阅读并同意使用条款和隐私政策。');

    const accounts = getAccounts();
    if (accounts.some((a) => a.email === email)) {
      return setAuthError('这个邮箱已经注册过了，直接登录吧。');
    }

    setAuthError('');
    setAuthLoading(true, '创建中…');
    await new Promise((r) => window.setTimeout(r, 520));
    const hash = await hashPassword(password);
    const user = { id: 'u-' + uid(), name, email, provider: 'email' };
    accounts.push({ ...user, hash, createdAt: Date.now() });
    saveAccounts(accounts);
    setAuthLoading(false);
    completeAuth(user);
  }

  function openChrsModal() {
    if ($('.auth-overlay')) return;
    const page = $('.auth-page');
    if (!page) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = chrsModalHTML();
    page.appendChild(tmp.firstElementChild);
    authState.chrsModal = true;
  }

  function closeChrsModal() {
    const el = $('.auth-overlay');
    if (el) el.remove();
    authState.chrsModal = false;
  }

  function logoutApp() {
    if (!window.confirm('退出登录？对话仍会保存在本机。')) return;
    const auth = state.authUser || getAuth();
    if (auth) revokeAuth(auth);
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
    }
    clearAuth();
    state.authUser = null;
    resetSocialState();
    state.tab = 'private';
    state.mobileChat = false;
    state.menu = null;
    closeMenus();
    authState.error = '';
    authState.loading = false;
    authState.chrsModal = false;
    stopAuthCodeTimer();
    save();
    showAuth();
  }

  function onAuthClick(e) {
    if (!document.body.classList.contains('auth-mode')) return;
    const el = e.target.closest('[data-auth]');
    if (!el) return;
    const action = el.dataset.auth;
    if (el.tagName === 'A') e.preventDefault();
    switch (action) {
      case 'chrs-login':
        beginChrsLogin();
        break;
      case 'terms':
      case 'privacy':
        toast('条款与隐私页面还在整理，当前只做本地登录测试。');
        break;
      default:
        break;
    }
  }

  /* ---------------- events ---------------- */
  function openRename() {
    state.modal = 'rename';
    state.renameSync = true;
    state.renameSaving = false;
    state.renameError = '';
    renderOverlay();
    setTimeout(() => {
      const input = $('#renameInput');
      if (input) {
        input.focus();
        input.select();
      }
    }, 45);
  }

  function updateRenameMode() {
    $$('.rename-mode').forEach((btn) => {
      const active = (btn.dataset.sync === '1') === state.renameSync;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const hint = $('#renameModeHint');
    if (hint) {
      hint.textContent = state.renameSync
        ? '保存后会同时修改 CHRS 账号名；换设备或重新登录，仍是这个名字。'
        : '只改这台浏览器的显示名；CHRS 账号名不变，清除站点数据后会恢复。';
    }
    const save = $('#renameSave');
    if (save && !state.renameSaving) save.textContent = state.renameSync ? '保存并同步' : '仅保存本地';
  }

  function setRenameError(message) {
    state.renameError = message || '';
    const el = $('#renameError');
    if (el) {
      el.textContent = state.renameError;
      el.hidden = !state.renameError;
    }
  }

  function setRenameBusy(busy) {
    state.renameSaving = !!busy;
    const save = $('#renameSave');
    if (save) {
      save.disabled = !!busy;
      save.textContent = busy ? '保存中…' : state.renameSync ? '保存并同步' : '仅保存本地';
    }
    const input = $('#renameInput');
    if (input) input.disabled = !!busy;
  }

  async function saveRename() {
    if (state.renameSaving) return;
    const input = $('#renameInput');
    if (!input) return;
    const name = String(input.value || '').trim().slice(0, 12);
    if (!name) {
      setRenameError('名字不能为空');
      input.focus();
      return;
    }

    const auth = state.authUser || getAuth();

    // 仅本地：只改这台浏览器的显示名，不碰 CHRS 账号。
    if (!state.renameSync) {
      state.profileName = name;
      state.nameOverride = { uuid: auth && auth.uuid ? auth.uuid : '', name };
      setRenameBusy(false);
      closeModal();
      save();
      renderAll();
      toast('名字已改为「' + name + '」（仅本地）');
      return;
    }

    if (!auth || !auth.access_token) {
      setRenameError('登录状态已失效，请重新登录，或选择「仅本地」。');
      return;
    }

    setRenameError('');
    setRenameBusy(true);
    try {
      let current = auth;
      if (current.expires_at && Date.now() >= Number(current.expires_at)) {
        current = await refreshAuth(current);
        state.authUser = current;
      }
      const res = await fetch(CHRS_API + '/user/name', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: 'Bearer ' + current.access_token
        },
        body: JSON.stringify({ name })
      });
      let data = {};
      try {
        data = await res.json();
      } catch (e) {
        /* non-JSON error body */
      }
      if (!res.ok) {
        const detail = (data && (data.message || data.error_description || data.error)) || 'HTTP ' + res.status;
        throw new Error(detail);
      }
      const saved = (data && data.user) || {};
      const finalName = String(saved.name || name).trim().slice(0, 12);
      state.profileName = finalName;
      state.nameOverride = null;
      state.authUser = { ...current, name: finalName };
      setAuth(state.authUser);
      setRenameBusy(false);
      closeModal();
      save();
      renderAll();
      toast('名字已同步到 CHRS：' + finalName);
    } catch (e) {
      setRenameBusy(false);
      setRenameError('保存失败：' + (e && e.message ? e.message : '请稍后重试'));
    }
  }

  /* ---------------- 换皮浮层 ---------------- */
  let skinPopTimer = null;
  let skinPopHideTimer = null;

  function closeSkinPop() {
    clearTimeout(skinPopHideTimer);
    const pop = document.getElementById('skinPop');
    if (pop) pop.remove();
  }

  function scheduleSkinPopClose() {
    clearTimeout(skinPopHideTimer);
    skinPopHideTimer = setTimeout(closeSkinPop, 320);
  }

  function skinPopHTML(c) {
    const current = skinFor(c);
    const sets = skinSets(c);
    return `<div class="skin-pop-head"><span>${icon('i-image')} 换皮</span><b>${esc(c.name)}</b></div>
      <div class="skin-pop-list">
        ${sets.map((s) => {
          const img = s.img || c.img || '';
          return `<button class="skin-opt ${s.id === current.id ? 'active' : ''}" data-action="pick-skin" data-char="${esc(c.id)}" data-skin="${esc(s.id)}">
            <span class="skin-thumb" style="--gc:${gameOf(c).color};--gc-soft:${gameOf(c).soft}">
              ${img ? `<img src="${img}" alt="" draggable="false">` : `<span>${esc(c.name.slice(0, 1))}</span>`}
            </span>
            <span class="skin-name">${esc(s.name)}</span>
            ${s.id === current.id ? icon('i-check', 'skin-check') : ''}
          </button>`;
        }).join('')}
      </div>`;
  }

  function showSkinPop(charId, anchor) {
    const c = CHAR_MAP[charId];
    if (!c || skinSets(c).length < 2) return;
    closeSkinPop();
    const pop = document.createElement('div');
    pop.className = 'skin-pop';
    pop.id = 'skinPop';
    pop.innerHTML = skinPopHTML(c);
    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    const w = 236;
    const h = pop.offsetHeight || 160;
    const left = Math.max(10, Math.min(r.left - 8, window.innerWidth - w - 10));
    const top = r.bottom + 10 + h > window.innerHeight ? Math.max(10, r.top - h - 10) : r.bottom + 10;
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    pop.addEventListener('pointerenter', () => clearTimeout(skinPopHideTimer));
    pop.addEventListener('pointerleave', scheduleSkinPopClose);
  }

  function onSkinPointerOver(e) {
    const avatar = e.target.closest('.msg .avatar[data-has-skin]');
    const session = activeSession();
    if (!avatar || !isGroup(session)) return;
    clearTimeout(skinPopTimer);
    clearTimeout(skinPopHideTimer);
    const id = avatar.dataset.char;
    skinPopTimer = setTimeout(() => {
      if (avatar.isConnected) showSkinPop(id, avatar);
    }, 650);
  }

  function onSkinPointerOut(e) {
    const avatar = e.target.closest('.msg .avatar[data-has-skin]');
    if (!avatar) return;
    const to = e.relatedTarget;
    if (to && to.closest && to.closest('#skinPop')) return;
    clearTimeout(skinPopTimer);
    if (document.getElementById('skinPop')) scheduleSkinPopClose();
  }

  function pickSkin(charId, skinId) {
    const c = CHAR_MAP[charId];
    if (!c) return;
    const sets = skinSets(c);
    const chosen = sets.find((s) => s.id === skinId) || sets[0];
    if (!chosen) return;
    if (chosen.id === 'default') delete state.skins[charId];
    else state.skins[charId] = chosen.id;
    closeSkinPop();
    save();
    renderAll();
    toast(`${c.name} · ${chosen.name}`);
  }

  /* ---------------- 点击事件 ---------------- */
  function onClick(e) {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;

    if (action === 'overlay-close') {
      if (e.target === el) closeModal();
      return;
    }

    if (handleSocialClick(action, el)) return;

    switch (action) {
      case 'home':
        e.preventDefault();
        setTab('private');
        break;
      case 'tab':
        closeMenus();
        setTab(el.dataset.tab);
        break;
      case 'filter':
        state.filter = el.dataset.game;
        $$('.chip').forEach((c) => c.classList.toggle('active', c.dataset.game === state.filter));
        renderListContent();
        break;
      case 'private-section':
        state.privateSection = el.dataset.section === 'contacts' ? 'contacts' : 'groups';
        state.query = '';
        renderListPane();
        break;
      case 'open-chat':
        closeMenus();
        openChat(el.dataset.id, true);
        break;
      case 'open-char':
        closeMenus();
        openChar(el.dataset.char, true);
        break;
      case 'back':
        closeMobileChat();
        break;
      case 'new-chat':
      case 'new-group':
        openGroup();
        break;
      case 'pick-char':
        closeModal();
        openChar(el.dataset.char, false);
        break;
      case 'group-pick':
        toggleGroupPick(el.dataset.char);
        break;
      case 'group-game':
        state.groupGame = el.dataset.game;
        renderGroupTabs();
        renderGroupGrid();
        break;
      case 'group-create':
        createGroup();
        break;
      case 'group-info':
        openGroupInfo();
        break;
      case 'group-add':
        closeMenus();
        openGroupAdd();
        break;
      case 'add-pick':
        toggleGroupAddPick(el.dataset.char);
        break;
      case 'add-game':
        state.groupAddGame = el.dataset.game;
        renderGroupAddTabs();
        renderGroupAddGrid();
        break;
      case 'confirm-group-add':
        confirmGroupAdd();
        break;
      case 'group-member-add':
        openMemberAdd();
        break;
      case 'group-member-kick':
        openMemberKick();
        break;
      case 'member-add-actor':
        state.memberAddActor = el.dataset.id;
        renderMemberAddActors();
        break;
      case 'member-add-pick':
        toggleMemberAddPick(el.dataset.char);
        break;
      case 'member-add-game':
        state.memberAddGame = el.dataset.game;
        renderMemberAddTabs();
        renderMemberAddGrid();
        break;
      case 'confirm-member-add':
        confirmMemberAdd();
        break;
      case 'member-kick-actor':
        state.memberKickActor = el.dataset.id;
        if (state.memberKickTarget === state.memberKickActor) state.memberKickTarget = '';
        renderMemberKickActors();
        renderMemberKickGrid();
        break;
      case 'member-kick-target':
        state.memberKickTarget = state.memberKickTarget === el.dataset.char ? '' : el.dataset.char;
        renderMemberKickGrid();
        break;
      case 'confirm-member-kick':
        confirmMemberKick();
        break;
      case 'rename-group':
        openGroupRename();
        break;
      case 'save-group-name':
        saveGroupName();
        break;
      case 'toggle-admin':
        toggleGroupAdmin(el.dataset.id);
        break;
      case 'make-owner':
        setGroupOwner(el.dataset.id);
        break;
      case 'toggle-role-notices':
        toggleRoleNotices();
        break;
      case 'kick-member':
        kickGroupMember(el.dataset.id);
        break;
      case 'edit-msg':
        editMessage(el.dataset.id);
        break;
      case 'delete-msg':
        openDeleteMessage(el.dataset.id);
        break;
      case 'pick-skin':
        pickSkin(el.dataset.char, el.dataset.skin);
        break;
      case 'confirm-delete-msg':
        confirmDeleteMessage();
        break;
      case 'save-edit':
        saveMessageEdit();
        break;
      case 'replay':
        toggleReplay();
        break;
      case 'video-style':
        state.videoStyle = el.dataset.style === 'altalk' ? 'altalk' : 'momotalk';
        try {
          localStorage.setItem(VIDEO_STYLE_KEY, state.videoStyle);
        } catch (e) {
          /* ignore */
        }
        renderOverlay();
        break;
      case 'video-generate':
        startVideoGeneration();
        break;
      case 'ai-settings':
        closeMenus();
        openAiSettings();
        break;
      case 'ai-save':
        saveAiSettings();
        break;
      case 'ui-style': {
        closeMenus();
        const style = el.dataset.style || (state.uiStyle === 'momotalk' ? 'altalk' : 'momotalk');
        setUiStyle(style);
        break;
      }
      case 'open-cards':
        closeMenus();
        openCards(el.dataset.tab || 'browse');
        break;
      case 'card-tab':
        state.cardTab = el.dataset.tab === 'review' && isSuperAdmin() ? 'review' : 'browse';
        renderOverlay();
        break;
      case 'card-game':
        state.cardBrowseGame = el.dataset.game || 'all';
        renderOverlay();
        break;
      case 'open-card':
        closeMenus();
        openCard(el.dataset.char);
        break;
      case 'edit-card':
        openCardEdit(el.dataset.char);
        break;
      case 'close-card-edit':
        closeCardEdit();
        break;
      case 'card-add-line': {
        if (!state.cardEdit) break;
        if (state.cardEdit.data.lines.length >= 12) {
          toast('最多 12 条保留语句');
          break;
        }
        state.cardEdit.data.lines.push({ topic: '', keywords: [], line: '' });
        renderOverlay();
        const rows = $$('.card-line-edit');
        const last = rows[rows.length - 1];
        if (last && last.scrollIntoView) last.scrollIntoView({ block: 'nearest' });
        const firstInput = last && last.querySelector('input');
        if (firstInput) firstInput.focus();
        break;
      }
      case 'card-remove-line': {
        if (!state.cardEdit) break;
        state.cardEdit.data.lines.splice(Number(el.dataset.index), 1);
        renderOverlay();
        break;
      }
      case 'card-add-rel': {
        if (!state.cardEdit) break;
        if (!Array.isArray(state.cardEdit.data.relationships)) state.cardEdit.data.relationships = [];
        if (state.cardEdit.data.relationships.length >= 12) {
          toast('最多 12 条人物关系');
          break;
        }
        state.cardEdit.data.relationships.push({ target: '', name: '', relation: '', note: '' });
        renderOverlay();
        const rows = $$('.card-rel-edit');
        const last = rows[rows.length - 1];
        if (last && last.scrollIntoView) last.scrollIntoView({ block: 'nearest' });
        const firstInput = last && last.querySelector('select');
        if (firstInput) firstInput.focus();
        break;
      }
      case 'card-remove-rel': {
        if (!state.cardEdit) break;
        state.cardEdit.data.relationships.splice(Number(el.dataset.index), 1);
        renderOverlay();
        break;
      }
      case 'save-card':
        saveCardRevision();
        break;
      case 'card-approve':
        approveCardRevision(Number(el.dataset.id));
        break;
      case 'card-reject':
        rejectCardRevision(Number(el.dataset.id));
        break;
      case 'picker-game':
        state.pickerGame = el.dataset.game;
        renderPickerTabs();
        renderPickerGrid();
        break;
      case 'close-modal':
        closeModal();
        break;
      case 'send': {
        const input = $('#composerInput');
        sendText(input ? input.value : state.drafts[state.activeId] || '');
        break;
      }
      case 'speaker':
        setSpeaker(el.dataset.speaker);
        break;
      case 'image':
        insertImage();
        break;
      case 'rename':
        openRename();
        break;
      case 'rename-mode':
        state.renameSync = el.dataset.sync === '1';
        updateRenameMode();
        break;
      case 'rename-save':
        saveRename();
        break;
      case 'starter': {
        const text = el.dataset.text;
        setSpeaker('me');
        const input = $('#composerInput');
        if (input) {
          input.value = text;
          state.drafts[state.activeId] = text;
          updateSendState();
          input.focus();
        }
        sendText(text);
        break;
      }
      case 'toggle-menu':
        toggleMenu(el.dataset.menu);
        break;
      case 'emoji':
        sendEmoji(el.dataset.emoji);
        break;
      case 'pick-option':
        pickOption(el.dataset.msg, el.dataset.opt);
        break;
      case 'chat-menu':
        toggleMenu('chat');
        break;
      case 'clear-chat': {
        closeMenus();
        const s = activeSession();
        if (!s) break;
        if (!window.confirm('清空这段对话的全部消息？清空后无法恢复。')) break;
        s.messages = [];
        s.preview = '开始新的对话';
        s.time = '刚刚';
        state.speaker = 'me';
        save();
        renderAll();
        break;
      }
      case 'delete-chat': {
        closeMenus();
        const s = activeSession();
        if (!s) break;
        if (!window.confirm('删除这段对话？删除后无法恢复，确定继续？')) break;
        state.sessions = state.sessions.filter((x) => x.id !== s.id);
        state.activeId = state.sessions[0] ? state.sessions[0].id : null;
        state.mobileChat = false;
        state.speaker = 'me';
        save();
        renderAll();
        break;
      }
      case 'export':
        toast('图片导出将在 M2 接入：长图 / 切分 / 2x');
        break;
      case 'about':
        openAbout();
        break;
      case 'sources':
        openAbout();
        break;
      case 'reset':
        if (!window.confirm('重置预览数据？本机保存的对话会全部清空。')) break;
        localStorage.removeItem(STORAGE_KEY);
        window.location.reload();
        break;
      case 'logout':
        logoutApp();
        break;
      case 'toggle-theme':
        state.themeFollow = !state.themeFollow;
        save();
        renderAll();
        break;
      case 'toggle-tag':
        state.showGameTag = !state.showGameTag;
        save();
        renderAll();
        break;
      case 'soon':
        toast('「' + (el.dataset.title || '该功能') + '」正在开发中');
        break;
      case 'focus-search': {
        if (state.mobileChat) closeMobileChat();
        if (state.tab === 'me') setTab('private');
        window.setTimeout(() => {
          const input = $('#searchInput');
          if (input) input.focus();
        }, 40);
        break;
      }
      default:
        break;
    }
  }

  function onKeydown(e) {
    if (document.body.classList.contains('auth-mode')) {
      if (e.key === 'Escape' && authState.chrsModal) closeChrsModal();
      return;
    }
    if (e.key === 'Escape') {
      if (state.modal) closeModal();
      else if (state.menu) closeMenus();
      else if (state.mobileChat) closeMobileChat();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (state.mobileChat) closeMobileChat();
      if (state.tab === 'me') setTab('private');
      window.setTimeout(() => {
        const input = $('#searchInput');
        if (input) input.focus();
      }, 40);
    }
  }

  function onDocPointerDown(e) {
    if (!e.target.closest('#skinPop') && !e.target.closest('.msg .avatar')) closeSkinPop();
    if (document.body.classList.contains('auth-mode')) return;
    if (!state.menu) return;
    if (e.target.closest('.pop')) return;
    if (e.target.closest('[data-action="toggle-menu"]')) return;
    if (e.target.closest('[data-action="chat-menu"]')) return;
    closeMenus();
  }

  function onImgError(e) {
    const img = e.target;
    if (img && img.tagName === 'IMG' && img.closest('.avatar')) {
      img.remove();
    }
  }

  function renderAll() {
    closeMenus();
    const navText = $('#navMeText');
    if (navText) navText.textContent = profileInitial();
    const navMe = $('#navMe');
    if (navMe) {
      navMe.title = state.profileName;
      navMe.setAttribute('aria-label', state.profileName);
    }
    renderRail();
    renderTabbar();
    renderListPane();
    renderDetail();
  }

  function init() {
    load();
    const first = activeSession();
    if (first) {
      first.unread = 0;
      save();
    }
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeydown);
    document.addEventListener('input', (e) => {
      const t = e.target;
      if (!t) return;
      if (t.id === 'videoHead' || t.id === 'videoTail') {
        onVideoRangeInput(t);
        return;
      }
      if (t.id === 'socialComposerInput') {
        state.social.draft = t.value;
        t.style.height = 'auto';
        t.style.height = Math.min(160, t.scrollHeight) + 'px';
        return;
      }
      if (t.id === 'postTitle') {
        state.publish.title = t.value;
        return;
      }
      if (t.id === 'postBody') {
        state.publish.body = t.value;
        return;
      }
      if (t.id === 'postSourceNote') {
        state.publish.sourceNote = t.value;
        return;
      }
      if (t.id === 'cardSearch') {
        state.cardBrowseQuery = t.value;
        renderCardGrid();
        return;
      }
      if (t.dataset && t.dataset.cardRel) {
        onCardRelationInput(t);
        return;
      }
      if (t.dataset && t.dataset.cardField) {
        onCardFieldInput(t);
        return;
      }
      if (t.dataset && t.dataset.cardLine) {
        onCardLineInput(t);
        return;
      }
      if (t.id !== 'replayInterval' && t.id !== 'replayIntervalSetting' && t.id !== 'videoInterval') return;
      applyReplayInterval(t.value, t);
    });
    document.addEventListener('change', (e) => {
      const t = e.target;
      if (!t) return;
      if (t.id === 'videoHead' || t.id === 'videoTail') {
        onVideoRangeInput(t);
        return;
      }
      if (t.id === 'postPickSession') {
        const session = state.sessions.find((s) => s.id === t.value);
        const eligible = publishEligibleMessages(session);
        state.publish.pickerSessionId = t.value;
        state.publish.pickerIds =
          t.value === state.publish.attachSessionId && state.publish.attachIds.length
            ? state.publish.attachIds.map(String).filter((id) => eligible.some((m) => String(m.id) === id))
            : eligible.map((m) => String(m.id));
        renderOverlay();
        return;
      }
      if (t.dataset && t.dataset.cardRel === 'target') {
        onCardRelationInput(t);
        return;
      }
      if (t.id === 'postCoverInput') {
        onPostCoverChange(t);
        return;
      }
      if (t.dataset && t.dataset.publishPick) {
        const pid = String(t.dataset.publishPick);
        const set = new Set(state.publish.pickerIds);
        if (t.checked) set.add(pid);
        else set.delete(pid);
        state.publish.pickerIds = Array.from(set);
        const count = document.querySelector('#publishPickCount');
        if (count) count.textContent = `已选 ${set.size} 条`;
        return;
      }
      if (t.id !== 'replayInterval' && t.id !== 'replayIntervalSetting' && t.id !== 'videoInterval') return;
      if (!applyReplayInterval(t.value, t)) t.value = String(state.replayInterval);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      const t = e.target;
      if (!t || t.id !== 'socialComposerInput') return;
      e.preventDefault();
      sendSocialMessage();
    });
    document.addEventListener('click', onAuthClick);
    document.addEventListener('pointerdown', onDocPointerDown, true);
    document.addEventListener('pointerover', onSkinPointerOver);
    document.addEventListener('pointerout', onSkinPointerOut);
    document.addEventListener('error', onImgError, true);

    async function boot() {
      const handled = await handleOAuthCallback();
      if (handled) return;
      let auth = getAuth();
      const forceAuth = new URLSearchParams(window.location.search).get('auth') === '1';
      if (auth && auth.expires_at && Date.now() >= Number(auth.expires_at)) {
        if (!auth.refresh_token) {
          clearAuth();
          auth = null;
        } else {
          try {
            auth = await refreshAuth(auth);
          } catch (e) {
            clearAuth();
            showAuth('登录已过期，请重新使用 CHRS 账号登录。');
            return;
          }
        }
      }
      if (auth && !forceAuth) startApp(auth);
      else showAuth();
    }
    boot().catch(() => showAuth('启动登录时遇到问题，请刷新重试。'));

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (document.body.classList.contains('auth-mode')) return;
        const box = $('#messages');
        if (box) box.scrollTop = box.scrollHeight;
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

