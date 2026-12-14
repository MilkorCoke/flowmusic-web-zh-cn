// ==UserScript==
// @name         Google Flow Music 原生中文汉化
// @name:zh-CN   Google Flow Music 原生中文汉化
// @name:zh-TW   Google Flow Music 原生中文漢化
// @namespace    https://github.com/MilkorCoke/flowmusic-web-zh-cn
// @version      1.2.0
// @description  为 Google Flow Music (flowmusic.app / flowmusic.google) 提供打开即生效的原生实时中文汉化，覆盖 AI 制作人、四分轨、工坊、MV 与配额设置，严格隔离歌词与对话正文。
// @author       MilkorCoke
// @license      MIT
// @match        https://flowmusic.app/*
// @match        https://*.flowmusic.app/*
// @match        https://flowmusic.google/*
// @match        https://*.flowmusic.google/*
// @match        https://producer.ai/*
// @match        https://*.producer.ai/*
// @run-at       document-end
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @downloadURL  https://raw.githubusercontent.com/MilkorCoke/flowmusic-web-zh-cn/main/dist/flowmusic-web-zh-cn.user.js
// @updateURL    https://raw.githubusercontent.com/MilkorCoke/flowmusic-web-zh-cn/main/dist/flowmusic-web-zh-cn.user.js
// ==/UserScript==

'use strict';

/**
 * Google Flow Music Web DOM Localization Engine
 *
 * Zero-dependency, MutationObserver-driven native translator for
 * flowmusic.app / www.flowmusic.app / flowmusic.google.
 *
 * Strict isolation: never translates user lyrics, chat message prose,
 * song titles, code blocks, or editable inputs — only translates UI controls,
 * navigation, Radix menus, dialogs, tooltips, and placeholders.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FlowMusicWebI18n = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'PRE',
    'CODE',
    'KBD',
    'SAMP',
    'SVG',
    'MATH',
    'CANVAS',
    'IFRAME',
    'OBJECT',
    'EMBED',
    'AUDIO',
    'VIDEO'
  ]);

  // Elements whose attributes (placeholder/title/aria-label) SHOULD be translated,
  // but whose inner text / user-typed value must NEVER be touched.
  const ATTR_ONLY_TAGS = new Set(['TEXTAREA', 'INPUT']);

  const HARD_ISOLATION_SELECTOR = [
    'pre',
    'code',
    '.code-block',
    '.monaco-editor',
    '.cm-editor',
    '[data-testid="lyrics-body"]',
    '[data-lyrics]',
    '[data-fm-i18n-ignore="true"]'
  ].join(', ');

  const PROSE_ISOLATION_SELECTOR = [
    '.prose',
    '.markdown-body',
    '[data-message-content]',
    '[data-testid="message-content"]'
  ].join(', ');

  const UI_CONTROL_SELECTOR = [
    'button',
    '[role="button"]',
    '[role="menu"]',
    '[role="menuitem"]',
    '[role="menuitemradio"]',
    '[role="tooltip"]',
    '[role="dialog"]',
    '[role="tab"]',
    '[role="option"]'
  ].join(', ');

  const LOWER_WORDS_EXCLUDE = new Set([
    'on', 'off', 'no', 'ok', 'all', 'new', 'key', 'play', 'other',
    'cover', 'more', 'back', 'free', 'dark', 'light', 'share', 'copy',
    'add', 'save', 'edit', 'send', 'stop', 'mute', 'solo', 'loop',
    'manage', 'invite', 'connect', 'skip', 'vote'
  ]);

  const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'];
  const MAX_TRACKED_NODES = 4000;

  function normalizeText(str) {
    return String(str).replace(/\s+/g, ' ').trim();
  }

  function hasAsciiLetter(str) {
    return /[A-Za-z]/.test(str);
  }

  function preservePadding(original, translated) {
    const leadMatch = original.match(/^\s*/);
    const trailMatch = original.match(/\s*$/);
    return (leadMatch ? leadMatch[0] : '') + translated + (trailMatch ? trailMatch[0] : '');
  }

  function translateDynamicPattern(norm, isTw) {
    // "Today at 8:22 PM" / "Yesterday at 3:15 PM"
    let m = norm.match(/^(Today|Yesterday)\s+at\s+(.+)$/i);
    if (m) {
      const day = /^today/i.test(m[1]) ? '今天' : '昨天';
      return `${day} ${m[2]}`;
    }

    // "10555 available"
    m = norm.match(/^([\d,]+)\s+available$/i);
    if (m) return `${m[1]} ${isTw ? '可用' : '可用'}`;

    // "500 credits" / "3,000 credits left" / "1,200 credits remaining"
    m = norm.match(/^([\d,]+)\s+credits?(?:\s+(left|remaining|available))?$/i);
    if (m) {
      const unit = isTw ? ' 點數' : ' 点数';
      if (m[2]) return (isTw ? '剩餘 ' : '剩余 ') + m[1] + unit;
      return m[1] + unit;
    }

    // "Buy 1,000 credits"
    m = norm.match(/^Buy\s+([\d,]+)\s+credits?$/i);
    if (m) return (isTw ? '購買 ' : '购买 ') + m[1] + (isTw ? ' 點數' : ' 点数');

    // "Level 3" / "3 day streak" / "3-day streak"
    m = norm.match(/^Level\s+(\d+)$/i);
    if (m) return (isTw ? '等級 ' : '等级 ') + m[1];

    m = norm.match(/^(\d+)[\s-]days?\s+streak$/i);
    if (m) return isTw ? `連續 ${m[1]} 天` : `连续 ${m[1]} 天`;

    // "Listen for at least 10 seconds"
    m = norm.match(/^Listen for at least (\d+) seconds?\.?$/i);
    if (m) return isTw ? `請至少試聽 ${m[1]} 秒` : `请至少试听 ${m[1]} 秒`;

    // "12 songs" / "3 playlists" / "5 spaces" / "4 stems" / "2 tracks" / "10 videos" / "3 projects"
    m = norm.match(/^([\d,]+)\s+(songs?|tracks?|playlists?|spaces?|stems?|videos?|sessions?|projects?)$/i);
    if (m) {
      const k = m[2].toLowerCase();
      const map = isTw
        ? { song: '首歌曲', track: '首曲目', playlist: '個播放清單', space: '個工坊', stem: '條分軌', video: '部影片', session: '個工作階段', project: '個專案' }
        : { song: '首歌曲', track: '首曲目', playlist: '个歌单', space: '个工坊', stem: '条分轨', video: '个视频', session: '个会话', project: '个项目' };
      const base = k.replace(/s$/, '');
      if (map[base]) return `${m[1]} ${map[base]}`;
    }

    // Relative time: "5 minutes ago", "2 hours ago", "3 days ago"
    m = norm.match(/^(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/i);
    if (m) {
      const unitMap = isTw
        ? { second: '秒前', minute: '分鐘前', hour: '小時前', day: '天前', week: '週前', month: '個月前', year: '年前' }
        : { second: '秒前', minute: '分钟前', hour: '小时前', day: '天前', week: '周前', month: '个月前', year: '年前' };
      return `${m[1]} ${unitMap[m[2].toLowerCase()]}`;
    }

    // "Download MP3" / "Download WAV" / "Download M4A" / "Download MP4"
    m = norm.match(/^Download\s+(MP3|WAV|M4A|MP4|ZIP|FMX|Video|Audio|Stems)$/i);
    if (m) return (isTw ? '下載 ' : '下载 ') + m[1].toUpperCase();

    // "Save 25%" / "Save 20%"
    m = norm.match(/^Save\s+(\d+%)$/i);
    if (m) return (isTw ? '現省 ' : '立省 ') + m[1];

    // "8 concurrent generations"
    m = norm.match(/^(\d+)\s+concurrent generations?$/i);
    if (m) return isTw ? `${m[1]} 個並行產生任務` : `${m[1]} 个并发生成任务`;

    // "3,000 Credits monthly (~600 songs)" / "3,000 monthly (~600 songs) + top-ups"
    m = norm.match(/^([\d,]+)\s+(?:Credits\s+)?monthly\s*\(~([\d,]+)\s+songs?\)(\s*\+\s*top-ups)?$/i);
    if (m) {
      const plus = m[3] ? (isTw ? ' + 每日補充' : ' + 每日补充') : '';
      return isTw
        ? `每月 ${m[1]} 點數（約 ${m[2]} 首歌）${plus}`
        : `每月 ${m[1]} 点数（约 ${m[2]} 首歌）${plus}`;
    }

    // "Songs (0)" / "Playlists (2)" / "Spaces (1)" / "Music Videos (3)"
    m = norm.match(/^(Songs|Playlists|Music Videos|Videos|Spaces|Projects)\s*\((\d+)\)$/i);
    if (m) {
      const key = m[1].toLowerCase();
      const map = isTw
        ? { songs: '歌曲', playlists: '播放清單', 'music videos': '音樂影片', videos: '影片', spaces: '工坊', projects: '專案' }
        : { songs: '歌曲', playlists: '歌单', 'music videos': '音乐视频', videos: '视频', spaces: '工坊', projects: '项目' };
      if (map[key]) return `${map[key]} (${m[2]})`;
    }

    // "Playlist by CreatorName"
    m = norm.match(/^Playlist by\s+(.+)$/i);
    if (m) return (isTw ? '播放清單作者：' : '歌单作者：') + m[1];

    // "Show 5 more" / "See all (12)"
    m = norm.match(/^Show\s+(\d+)\s+more(\.\.\.|…)?$/i);
    if (m) return (isTw ? `顯示更多 (${m[1]})` : `显示更多 (${m[1]})`) + (m[2] || '');

    m = norm.match(/^See all\s*\((\d+)\)$/i);
    if (m) return isTw ? `檢視全部 (${m[1]})` : `查看全部 (${m[1]})`;

    // "Model Name (Default)"
    m = norm.match(/^(.+?)\s*\(Default\)$/);
    if (m) return `${m[1]}（${isTw ? '預設' : '默认'}）`;

    return null;
  }

  class FlowMusicLocalizationEngine {
    constructor(options = {}) {
      this.doc = options.document || (typeof document !== 'undefined' ? document : null);
      this.dictSc = options.dictSc || Object.create(null);
      this.dictTw = options.dictTw || Object.create(null);

      this.locale = options.locale || 'zh-CN';
      this.enabled = options.enabled !== undefined ? Boolean(options.enabled) : true;

      this.exactMap = new Map();
      this.lowerMap = new Map();
      this.dynamicCache = new Map();

      this.originalTextValues = new WeakMap();
      this.originalAttrValues = new WeakMap();
      this.trackedTextNodes = new Set();
      this.trackedAttrElements = new Set();

      this.observer = null;
      this.pendingNodes = new Set();
      this.flushScheduled = false;
      this.isApplying = false;

      this.rebuildMaps();
    }

    rebuildMaps() {
      this.exactMap.clear();
      this.lowerMap.clear();
      this.dynamicCache.clear();

      if (!this.enabled || this.locale === 'en') return;

      for (const [k, v] of Object.entries(this.dictSc)) {
        this.exactMap.set(k, v);
      }
      if (this.locale === 'zh-TW') {
        for (const [k, v] of Object.entries(this.dictTw)) {
          this.exactMap.set(k, v);
        }
      }

      for (const [k, v] of this.exactMap.entries()) {
        const lowerK = k.toLowerCase();
        if (LOWER_WORDS_EXCLUDE.has(lowerK) && k !== lowerK) continue;
        if (!this.lowerMap.has(lowerK)) this.lowerMap.set(lowerK, v);
      }
    }

    lookup(rawText) {
      if (!this.enabled || this.locale === 'en') return null;
      if (!rawText || typeof rawText !== 'string') return null;

      const norm = normalizeText(rawText);
      if (!norm || norm.length > 300 || !hasAsciiLetter(norm)) return null;

      if (this.exactMap.has(norm)) return this.exactMap.get(norm);

      const lower = norm.toLowerCase();
      if (this.lowerMap.has(lower)) return this.lowerMap.get(lower);

      if (this.dynamicCache.has(norm)) return this.dynamicCache.get(norm);

      const dyn = translateDynamicPattern(norm, this.locale === 'zh-TW');
      if (this.dynamicCache.size > 1500) this.dynamicCache.clear();
      this.dynamicCache.set(norm, dyn);
      return dyn;
    }

    isHardIsolated(el) {
      if (!el || el.nodeType !== 1) return true;
      if (SKIP_TAGS.has(el.tagName)) return true;
      if (el.isContentEditable) return true;
      if (typeof el.closest === 'function') {
        if (el.closest('[contenteditable="true"], [contenteditable=""]')) return true;
        if (el.closest(HARD_ISOLATION_SELECTOR)) return true;
      }
      return false;
    }

    shouldSkipText(el) {
      if (this.isHardIsolated(el)) return true;
      if (ATTR_ONLY_TAGS.has(el.tagName)) return true;
      if (
        typeof el.closest === 'function' &&
        el.closest(PROSE_ISOLATION_SELECTOR) &&
        !el.closest(UI_CONTROL_SELECTOR)
      ) {
        return true;
      }
      return false;
    }

    shouldSkipAttrs(el) {
      if (this.isHardIsolated(el)) return true;
      if (
        typeof el.closest === 'function' &&
        el.closest(PROSE_ISOLATION_SELECTOR) &&
        !el.closest(UI_CONTROL_SELECTOR) &&
        !ATTR_ONLY_TAGS.has(el.tagName)
      ) {
        return true;
      }
      return false;
    }

    pruneDisconnected(set) {
      if (set.size <= MAX_TRACKED_NODES) return;
      for (const item of set) {
        if (!item || !item.isConnected) set.delete(item);
      }
    }

    translateTextNode(node) {
      if (!node || node.nodeType !== 3) return false;
      const parent = node.parentElement;
      if (!parent || this.shouldSkipText(parent)) return false;

      const curVal = node.nodeValue;
      if (!curVal || !curVal.trim()) return false;

      const sourceText = this.originalTextValues.has(node)
        ? this.originalTextValues.get(node)
        : curVal;

      const translated = this.lookup(sourceText);
      if (!translated) return false;

      const finalVal = preservePadding(sourceText, translated);
      if (!this.originalTextValues.has(node)) {
        this.originalTextValues.set(node, sourceText);
      }

      this.trackedTextNodes.add(node);
      this.pruneDisconnected(this.trackedTextNodes);

      if (node.nodeValue !== finalVal) {
        this.isApplying = true;
        try {
          node.nodeValue = finalVal;
        } finally {
          this.isApplying = false;
        }
      }
      return true;
    }

    translateElementAttrs(el) {
      if (!el || el.nodeType !== 1 || this.shouldSkipAttrs(el)) return false;
      let changed = false;

      for (const attr of TRANSLATABLE_ATTRS) {
        if (!el.hasAttribute || !el.hasAttribute(attr)) continue;
        const curVal = el.getAttribute(attr);
        if (!curVal || !curVal.trim()) continue;

        let origMap = this.originalAttrValues.get(el);
        const sourceVal = origMap && origMap.has(attr) ? origMap.get(attr) : curVal;

        const translated = this.lookup(sourceVal);
        if (!translated) continue;

        if (!origMap) {
          origMap = new Map();
          this.originalAttrValues.set(el, origMap);
        }
        if (!origMap.has(attr)) origMap.set(attr, sourceVal);

        this.trackedAttrElements.add(el);
        this.pruneDisconnected(this.trackedAttrElements);

        if (curVal !== translated) {
          this.isApplying = true;
          try {
            el.setAttribute(attr, translated);
          } finally {
            this.isApplying = false;
          }
          changed = true;
        }
      }
      return changed;
    }

    translateSubtree(rootNode) {
      if (!this.enabled || this.locale === 'en' || !rootNode) return;

      if (rootNode.nodeType === 3) {
        this.translateTextNode(rootNode);
        return;
      }
      if (rootNode.nodeType !== 1 && rootNode.nodeType !== 9 && rootNode.nodeType !== 11) return;

      if (rootNode.nodeType === 1) {
        if (this.isHardIsolated(rootNode)) return;
        this.translateElementAttrs(rootNode);
        if (ATTR_ONLY_TAGS.has(rootNode.tagName)) return;
      }

      const stack = [rootNode];
      while (stack.length > 0) {
        const current = stack.pop();
        const children = current.childNodes;
        if (!children || children.length === 0) continue;

        for (let i = children.length - 1; i >= 0; i--) {
          const child = children[i];
          if (child.nodeType === 3) {
            this.translateTextNode(child);
          } else if (child.nodeType === 1 && !this.isHardIsolated(child)) {
            this.translateElementAttrs(child);
            if (!ATTR_ONLY_TAGS.has(child.tagName)) {
              stack.push(child);
            }
          }
        }
      }
    }

    restoreAll() {
      this.isApplying = true;
      try {
        for (const node of this.trackedTextNodes) {
          if (node && node.isConnected && this.originalTextValues.has(node)) {
            const orig = this.originalTextValues.get(node);
            if (node.nodeValue !== orig) node.nodeValue = orig;
          }
        }
        this.trackedTextNodes.clear();

        for (const el of this.trackedAttrElements) {
          if (el && el.isConnected && this.originalAttrValues.has(el)) {
            const origMap = this.originalAttrValues.get(el);
            for (const [attr, origVal] of origMap.entries()) {
              if (el.getAttribute(attr) !== origVal) el.setAttribute(attr, origVal);
            }
          }
        }
        this.trackedAttrElements.clear();
      } finally {
        this.isApplying = false;
      }
    }

    applyConfig(nextConfig = {}) {
      if (typeof nextConfig.enabled === 'boolean') this.enabled = nextConfig.enabled;
      if (nextConfig.locale) this.locale = nextConfig.locale;

      this.restoreAll();
      this.rebuildMaps();

      if (this.enabled && this.locale !== 'en' && this.doc && this.doc.body) {
        this.translateSubtree(this.doc.body);
      }
    }

    scheduleFlush() {
      if (this.flushScheduled) return;
      this.flushScheduled = true;

      const run = () => {
        this.flushScheduled = false;
        if (!this.enabled || this.locale === 'en') {
          this.pendingNodes.clear();
          return;
        }
        const batch = Array.from(this.pendingNodes);
        this.pendingNodes.clear();
        for (const node of batch) {
          if (node && node.isConnected) this.translateSubtree(node);
        }
      };

      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(run);
      } else {
        setTimeout(run, 16);
      }
    }

    startObserving(target) {
      const rootTarget = target || (this.doc && this.doc.body);
      if (!rootTarget) return;

      if (this.enabled && this.locale !== 'en') {
        this.translateSubtree(rootTarget);
      }

      if (typeof MutationObserver !== 'function') return;
      if (this.observer) this.observer.disconnect();

      this.observer = new MutationObserver((mutations) => {
        if (this.isApplying || !this.enabled || this.locale === 'en') return;

        for (const m of mutations) {
          if (m.type === 'childList') {
            for (const added of m.addedNodes) {
              if (added.nodeType === 1 || added.nodeType === 3) this.pendingNodes.add(added);
            }
          } else if (m.type === 'characterData' && m.target && m.target.nodeType === 3) {
            this.originalTextValues.delete(m.target);
            this.pendingNodes.add(m.target);
          } else if (m.type === 'attributes' && m.target && m.target.nodeType === 1) {
            const origMap = this.originalAttrValues.get(m.target);
            if (origMap && m.attributeName) origMap.delete(m.attributeName);
            this.pendingNodes.add(m.target);
          }
        }

        if (this.pendingNodes.size > 0) this.scheduleFlush();
      });

      this.observer.observe(rootTarget, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: TRANSLATABLE_ATTRS
      });
    }
  }

  return {
    FlowMusicLocalizationEngine,
    translateDynamicPattern,
    normalizeText
  };
});


(function () {
  'use strict';
  if (window.__fmWebI18nUserscriptLoaded) return;
  window.__fmWebI18nUserscriptLoaded = true;

  const STORAGE_KEY = 'fm_web_i18n_config_v1';
  const DEFAULT_CONFIG = {
    enabled: true,
    locale: 'zh-CN'
  };

  function loadConfig() {
    try {
      if (typeof GM_getValue === 'function') {
        const saved = GM_getValue(STORAGE_KEY, null);
        if (saved && typeof saved === 'object') return { ...DEFAULT_CONFIG, ...saved };
        if (typeof saved === 'string') return { ...DEFAULT_CONFIG, ...JSON.parse(saved) };
      }
    } catch (_) {}
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
    } catch (_) {}
    return { ...DEFAULT_CONFIG };
  }

  function saveConfig(cfg) {
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(STORAGE_KEY, JSON.stringify(cfg));
      }
    } catch (_) {}
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    } catch (_) {}
  }

  const DICT_SC = {
  "Home": "主页",
  "Explore": "探索",
  "Discover": "发现",
  "Create": "创作",
  "Studio": "工作室",
  "Library": "曲库",
  "My Library": "我的曲库",
  "Songs": "歌曲",
  "My Songs": "我的歌曲",
  "Tracks": "曲目",
  "Playlists": "歌单",
  "My Playlists": "我的歌单",
  "Music videos": "音乐视频",
  "Music Videos": "音乐视频",
  "Spaces": "工坊",
  "Workshop": "工坊",
  "Sessions": "会话",
  "Chats": "对话",
  "History": "历史记录",
  "Recent": "最近",
  "Liked": "已点赞",
  "Likes": "点赞",
  "Favorites": "收藏",
  "Following": "关注",
  "Followers": "粉丝",
  "Uploads": "已上传",
  "Downloads": "下载",
  "Trash": "回收站",
  "Archive": "归档",
  "Profile": "个人主页",
  "Account": "账号",
  "Settings": "设置",
  "Preferences": "偏好设置",
  "Notifications": "通知",
  "Help": "帮助",
  "Help Center": "帮助中心",
  "Feedback": "反馈",
  "Send feedback": "发送反馈",
  "Sign in": "登录",
  "Sign in with Google": "使用 Google 账号登录",
  "Sign out": "退出登录",
  "Log out": "退出登录",
  "Switch account": "切换账号",
  "Privacy Policy": "隐私政策",
  "Terms of Service": "服务条款",
  "Terms": "条款",
  "About": "关于",
  "New session": "新建会话",
  "New Session": "新建会话",
  "New chat": "新建对话",
  "New Chat": "新建对话",
  "New song": "新建歌曲",
  "New Song": "新建歌曲",
  "New playlist": "新建歌单",
  "New Playlist": "新建歌单",
  "New music video": "新建音乐视频",
  "New Music Video": "新建音乐视频",
  "New space": "新建工坊",
  "New Space": "新建工坊",
  "Create playlist": "创建歌单",
  "Create song": "创作歌曲",
  "Create music video": "制作音乐视频",
  "Create space": "创建工坊",
  "Compose": "创作",
  "Generate": "生成",
  "Generating...": "正在生成...",
  "Make the video": "生成视频",
  "Let's roll!": "开始生成！",
  "What do you want to make today?": "今天想创作什么？",
  "What do you want to create today?": "今天想创作什么？",
  "Describe a song...": "描述你想创作的歌曲...",
  "Describe the music you want to create...": "描述你想创作的音乐...",
  "Describe the music video or ask for help": "描述音乐视频或请求帮助",
  "Describe what you want to build...": "描述你想构建的内容...",
  "Ask Producer...": "向 AI 制作人提问...",
  "Ask your producer...": "向你的制作人提问...",
  "Message Producer...": "给制作人发消息...",
  "Chat message": "聊天消息",
  "Send": "发送",
  "Send message": "发送消息",
  "Stop": "停止",
  "Stop generating": "停止生成",
  "Cancel": "取消",
  "Retry": "重试",
  "Regenerate": "重新生成",
  "Voice mode": "语音模式",
  "Voice Mode": "语音模式",
  "Start voice mode": "开启语音模式",
  "Stop voice mode": "结束语音模式",
  "Mute microphone": "静音麦克风",
  "Unmute microphone": "取消静音麦克风",
  "Chat settings": "聊天设置",
  "Chat Settings": "聊天设置",
  "Model": "模型",
  "Models": "模型",
  "Select model": "选择模型",
  "Instrument": "音乐模型",
  "Ghostwriter": "作词助手",
  "Producer": "AI 制作人",
  "AI Producer": "AI 制作人",
  "Producer Mode": "制作人模式",
  "Video Generation": "视频生成",
  "Video model": "视频模型",
  "Customize Producer": "自定义制作人",
  "Customize your producer": "自定义你的制作人",
  "Progress": "进度",
  "Instructions": "自定义指令",
  "Custom instructions": "自定义指令",
  "Flows": "工作流",
  "Saved flows": "已保存的工作流",
  "Skills": "技能",
  "Skills & Flows": "技能与工作流",
  "Remembered facts": "记忆信息",
  "Memory": "记忆",
  "Clear memory": "清除记忆",
  "Add": "添加",
  "Attach": "添加附件",
  "Recording": "录音",
  "Record": "录音",
  "Record audio": "录制音频",
  "Audio": "音频",
  "Audio file": "音频文件",
  "Upload audio": "上传音频",
  "Upload Audio": "上传音频",
  "Upload": "上传",
  "Upload file": "上传文件",
  "Upload image": "上传图片",
  "Image": "图片",
  "Images": "图片",
  "Photos": "照片",
  "Camera": "相机",
  "Drop files here": "将文件拖拽到此处",
  "Cover": "翻唱",
  "Create cover": "创建翻唱",
  "Replace": "替换片段",
  "Replace section": "替换片段",
  "Extend": "扩展时长",
  "Extend song": "扩展歌曲",
  "Remix": "重混",
  "Restyle": "重塑风格",
  "Edit": "编辑",
  "Edit song": "编辑歌曲",
  "Edit details": "编辑详情",
  "Edit Details": "编辑详情",
  "Edit lyrics": "编辑歌词",
  "Edit Lyrics": "编辑歌词",
  "Edit cover art": "编辑封面",
  "Edit title": "编辑标题",
  "Song name": "歌曲名称",
  "Song title": "歌曲标题",
  "Title": "标题",
  "Description": "简介",
  "Cover art": "封面图片",
  "Displayed lyrics": "显示歌词",
  "Lyrics": "歌词",
  "Custom lyrics": "自定义歌词",
  "Prompt": "提示词",
  "Style": "风格",
  "Genre": "流派",
  "Genres": "流派",
  "Mood": "氛围",
  "Vibe": "氛围",
  "Vibes": "氛围",
  "Tempo": "速度",
  "Key": "调性",
  "Duration": "时长",
  "Length": "时长",
  "Instrumental": "纯音乐",
  "Instrumental only": "仅伴奏",
  "Vocals": "人声",
  "Drums": "鼓组",
  "Bass": "贝斯",
  "Other": "其他乐器",
  "Guitar": "吉他",
  "Piano": "钢琴",
  "Synth": "合成器",
  "Master": "母带",
  "Full mix": "完整混音",
  "Stems": "分轨",
  "Split stems": "提取分轨",
  "Split Stems": "提取分轨",
  "Extract stems": "提取分轨",
  "Separate stems": "分离分轨",
  "Processing stems...": "正在分离分轨...",
  "Stem separation": "分轨分离",
  "Download stems": "下载分轨",
  "Download all stems": "下载全部分轨",
  "Download ZIP": "下载 ZIP",
  "Download audio": "下载音频",
  "Download video": "下载视频",
  "Download": "下载",
  "Export": "导出",
  "Export plugin": "导出插件",
  "Export VST3/AU": "导出 VST3/AU 插件",
  "Export audio": "导出音频",
  "Play": "播放",
  "Pause": "暂停",
  "Next": "下一首",
  "Previous": "上一首",
  "Mute": "静音",
  "Unmute": "取消静音",
  "Solo": "独奏",
  "Volume": "音量",
  "Shuffle": "随机播放",
  "Repeat": "循环播放",
  "Loop": "循环",
  "Queue": "播放队列",
  "Up next": "接下来播放",
  "Now playing": "正在播放",
  "Add to queue": "添加到播放队列",
  "Add to playlist": "添加到歌单",
  "Remove from playlist": "从歌单移除",
  "Make music video": "制作音乐视频",
  "Open in Studio": "在工作室中打开",
  "Open session": "打开会话",
  "Go to session": "前往会话",
  "View lyrics": "查看歌词",
  "Hide lyrics": "隐藏歌词",
  "Copy lyrics": "复制歌词",
  "Copy prompt": "复制提示词",
  "Publish": "发布",
  "Published": "已发布",
  "Unpublish": "取消发布",
  "Public": "公开",
  "Private": "私密",
  "Unlisted": "不公开列出",
  "Privacy": "隐私设置",
  "Privacy settings": "隐私设置",
  "Visibility": "可见性",
  "Anyone with the link": "知道链接的任何人",
  "Link only": "仅限链接访问",
  "Only me": "仅自己可见",
  "Allow community remix": "允许社区重混",
  "Allow downloads": "允许下载",
  "Share": "分享",
  "Copy link": "复制链接",
  "Link copied": "链接已复制",
  "Copied": "已复制",
  "Copied to clipboard": "已复制到剪贴板",
  "More": "更多",
  "More options": "更多选项",
  "Rename": "重命名",
  "Duplicate": "创建副本",
  "Move to trash": "移至回收站",
  "Delete": "删除",
  "Delete permanently": "永久删除",
  "Restore": "恢复",
  "Report": "举报",
  "Save": "保存",
  "Save changes": "保存更改",
  "Saved": "已保存",
  "Done": "完成",
  "Close": "关闭",
  "Confirm": "确认",
  "Continue": "继续",
  "Back": "返回",
  "Search": "搜索",
  "Search...": "搜索...",
  "Search songs, spaces, creators...": "搜索歌曲、工坊、创作者...",
  "Filter": "筛选",
  "Sort": "排序",
  "Sort by": "排序方式",
  "Newest": "最新",
  "Oldest": "最早",
  "Popular": "热门",
  "Trending": "趋势",
  "Featured": "精选",
  "All": "全部",
  "Show more": "显示更多",
  "Show less": "收起",
  "View all": "查看全部",
  "See all": "查看全部",
  "Load more": "加载更多",
  "No results": "无搜索结果",
  "No songs yet": "暂无歌曲",
  "No playlists yet": "暂无歌单",
  "No spaces yet": "暂无工坊",
  "Empty": "空",
  "Credits": "点数",
  "AI Credits": "AI 点数",
  "Credits remaining": "剩余点数",
  "Buy credits": "购买点数",
  "Get credits": "获取点数",
  "Monthly credits": "每月点数",
  "Plan": "方案",
  "Plans": "订阅方案",
  "Billing": "账单",
  "Subscription": "订阅",
  "Manage subscription": "管理订阅",
  "Upgrade": "升级",
  "Upgrade plan": "升级方案",
  "Free": "免费版",
  "Starter": "入门版",
  "Plus": "进阶版",
  "Member": "会员版",
  "Monthly": "按月",
  "Yearly": "按年",
  "Current plan": "当前方案",
  "Invite friends": "邀请好友",
  "Earn credits": "赚取点数",
  "Theme": "主题",
  "Appearance": "外观",
  "Dark": "深色",
  "Light": "浅色",
  "System": "跟随系统",
  "Language": "语言",
  "Audio quality": "音质",
  "Keyboard shortcuts": "键盘快捷键",
  "Shortcuts": "快捷键",
  "Loading...": "加载中...",
  "Error": "错误",
  "Something went wrong": "出错了",
  "Try again": "重试",
  "Yes": "是",
  "No": "否",
  "OK": "确定",
  "On": "开启",
  "Off": "关闭",
  "Enabled": "已启用",
  "Disabled": "已禁用",
  "Default": "默认",
  "Custom": "自定义",
  "New": "新",
  "Beta": "测试版",
  "Preview": "预览",
  "Projects": "项目",
  "Project": "项目",
  "New project": "新建项目",
  "New Project": "新建项目",
  "Create project": "创建项目",
  "Add to project": "添加到项目",
  "Remove from project": "从项目移除",
  "Edit project details": "编辑项目详情",
  "No projects yet": "暂无项目",
  "Turntable": "唱盘评测",
  "Invite": "邀请",
  "Welcome to the studio": "欢迎来到工作室",
  "Your Producer is here": "你的 AI 制作人已就绪",
  "Today": "今天",
  "Yesterday": "昨天",
  "Account settings": "账号设置",
  "Account Settings": "账号设置",
  "Submit to Featured": "投稿至精选",
  "Updates": "更新日志",
  "What's new": "最新动态",
  "Release notes": "版本说明",
  "Try Google Flow": "体验 Google Flow",
  "Pricing": "价格方案",
  "Learn more": "了解更多",
  "FAQ": "常见问题",
  "Community": "社区",
  "Community Guidelines": "社区准则",
  "Guidelines": "使用指南",
  "Prompt guide": "提示词指南",
  "Documentation": "帮助文档",
  "Blog": "博客",
  "Support": "技术支持",
  "Contact us": "联系我们",
  "Report an issue": "反馈问题",
  "Copyright": "版权说明",
  "Legal": "法律条款",
  "Auto": "自动",
  "Manage": "管理",
  "Moderate lyrics": "歌词内容审核",
  "Generate clean lyrics only": "仅生成健康无敏感词的歌词",
  "Visible watermarking": "可见水印",
  "Adds a visible identifier to images and videos to show they were generated with AI": "在图片和视频中添加可见标识，表明其由 AI 生成",
  "Choose the default color mode": "选择默认配色模式",
  "AI Features": "AI 功能",
  "After Hours": "离线灵感（After Hours）",
  "Allow the agent to suggest music edits and remixes while you are away. These suggestions do not use your credits.": "允许智能体在你离开时推荐音乐编辑与重混方案，此类建议不消耗点数。",
  "Help Improve Google Flow Music": "帮助改进 Google Flow Music",
  "Allow your content to be used to improve Google Flow Music": "允许使用你的内容来帮助改进 Google Flow Music",
  "available": "可用",
  "Available": "可用",
  "Recent activity": "最近活动",
  "Credit history": "点数记录",
  "Usage history": "使用记录",
  "Connected accounts": "已关联账号",
  "Connect": "关联",
  "Disconnect": "取消关联",
  "Delete account": "删除账号",
  "Export data": "导出数据",
  "Subscription & Billing": "订阅与账单",
  "Billing & Plans": "账单与方案",
  "Customize producer": "自定义制作人",
  "Customize Google Flow Music": "自定义 Google Flow Music",
  "Memories": "记忆",
  "Manage memories": "管理记忆",
  "Current level": "当前等级",
  "Next level": "下一等级",
  "Streak": "连续天数",
  "Actions to complete": "待完成操作",
  "Share instructions that are auto-enabled in new sessions": "设置在新会话中自动启用的指令",
  "Set up custom slash commands": "配置自定义斜杠命令",
  "Add instruction": "添加指令",
  "Add flow": "添加工作流",
  "New flow": "新建工作流",
  "Sample A": "样本 A",
  "Sample B": "样本 B",
  "Vote": "投票",
  "Vote for A": "投给样本 A",
  "Vote for B": "投给样本 B",
  "Tie": "平局",
  "Both are good": "两者都好",
  "Neither": "都不满意",
  "Skip": "跳过",
  "Next pair": "下一组",
  "Get extra AI credits": "获取额外 AI 点数",
  "Earn extra AI credits": "赚取额外 AI 点数",
  "Login": "登录",
  "Sign up": "注册",
  "Continue with Google": "使用 Google 账号继续",
  "Get started": "开始使用",
  "Compare plans": "对比方案",
  "Most popular": "最受欢迎",
  "Best value": "超值推荐",
  "Billed monthly": "按月计费",
  "Billed yearly": "按年计费",
  "Save 20%": "立省 20%",
  "Buy credit pack": "购买点数包",
  "Unlimited": "无限制",
  "Cancel subscription": "取消订阅",
  "Manage plan": "管理方案",
  "Rename session": "重命名会话",
  "Delete session": "删除会话",
  "Share session": "分享会话",
  "Pin session": "置顶会话",
  "Unpin session": "取消置顶",
  "Copy session link": "复制会话链接",
  "Create music video from song": "为歌曲制作音乐视频",
  "View song": "查看歌曲",
  "Song details": "歌曲详情",
  "Created": "创建时间",
  "Updated": "更新时间",
  "Close sidebar": "收起侧边栏",
  "Open sidebar": "展开侧边栏",
  "Expand Playlists": "展开歌单",
  "Expand Projects": "展开项目",
  "Docs": "文档",
  "Report legal issue": "举报法律问题",
  "Privacy policy": "隐私政策",
  "Terms of service": "服务条款",
  "Attributions": "开源致谢",
  "Legal issue": "法律问题",
  "Create request": "提交请求",
  "OK, got it": "好的，知道了",
  "Log in": "登录",
  "Get Started": "开始使用",
  "Get free studio access": "免费获取工作室访问权限",
  "Chat with your new co-producer and get unlimited downloads.": "与你的全新 AI 联合制作人对话，享受无限次下载。",
  "Having trouble with your account?": "账号遇到问题？",
  "Log in to see your session": "登录以查看你的会话",
  "Sign in with Google to jump right into your session with Producer.": "使用 Google 账号登录，立即进入与 AI 制作人的会话。",
  "Log in to use this Space": "登录以使用此工坊",
  "Generating audio with Lyria RealTime requires an account": "使用 Lyria RealTime 生成音频需要登录账号",
  "Sign in to see your profile": "登录以查看你的个人主页",
  "Free to start with a Google Account.": "使用 Google 账号即可免费开始。",
  "Free to start · No credit card required": "免费开始 · 无需信用卡",
  "Make any song you can imagine. Unlimited downloads.": "创作你能想象的任何歌曲，支持无限次下载。",
  "Describe your song...": "描述你的歌曲...",
  "Add audio or image": "添加音频或图片",
  "Video creator": "视频创作者",
  "Just for fun": "休闲娱乐",
  "Artist": "音乐人",
  "Make songs for fun": "随手创作好玩歌曲",
  "Create music for videos": "为视频创作配乐",
  "Make tracks for my vocal": "为人声制作伴奏",
  "Remix unreleased tracks": "重混未发布曲目",
  "Make FX / instruments": "制作音效 / 乐器",
  "Your new instrument": "你的全新乐器",
  "Direct your own music videos": "执导你自己的音乐视频",
  "Build": "构建",
  "Vibe-code Spaces": "灵感编程工坊",
  "Share what you make": "分享你的作品",
  "Aesthetic": "音乐品味",
  "Google Flow Music learns your style, and gets better with you": "Google Flow Music 会不断学习你的风格，越用越懂你",
  "Remix your audio": "重混你的音频",
  "Audio effects": "音频效果器",
  "Stem split": "分轨提取",
  "Daily credits": "每日点数",
  "And so much more": "以及更多精彩功能",
  "Ready to create?": "准备好开始创作了吗？",
  "Explore Google Flow Music": "探索 Google Flow Music",
  "Create a song": "创作一首歌曲",
  "Create a playlist": "创建一个歌单",
  "Create a space": "创建一个工坊",
  "Create your own music space": "打造你的专属音乐工坊",
  "Previous song": "上一首歌曲",
  "Next song": "下一首歌曲",
  "Previous space": "上一个工坊",
  "Next space": "下一个工坊",
  "Hover to play": "悬停试听",
  "Videos": "视频",
  "Learn about Featured content and submit yours": "了解精选内容并投稿你的作品",
  "Layout view mode": "布局视图模式",
  "Grid": "网格",
  "List": "列表",
  "Share link": "分享链接",
  "Plans that grow with you": "伴你成长的订阅方案",
  "Unlock your music potential": "释放你的音乐潜能",
  "Select plan": "选择方案",
  "Select": "选择",
  "Current": "当前方案",
  "Daily top-up credits": "每日补充点数",
  "Daily top-ups": "每日补充",
  "All core features": "全部核心功能",
  "Member badge": "会员徽章",
  "Member events and swag": "会员专属活动与周边",
  "Early access to new features": "抢先体验新功能",
  "Compare across different plans": "对比不同方案",
  "Essentials": "基础权益",
  "Features": "功能特性",
  "Member access": "会员专属",
  "Concurrent generations": "并发生成数",
  "Lyria Models": "Lyria 模型",
  "Downloads (mp3, wav, m4a)": "音频下载 (mp3, wav, m4a)",
  "Stem downloads": "分轨下载",
  "Publishing": "公开发布",
  "Image and Video generation": "图片与视频生成",
  "Exclusive events": "专属活动",
  "Exclusive merch": "专属周边",
  "Early feature access": "新功能抢先体验",
  "Frequently asked questions": "常见问题",
  "Plans, daily top-up credits, Google AI access, and usage terms.": "关于订阅方案、每日补充点数、Google AI 权益与使用条款。",
  "Sound": "声音风格",
  "Details": "详情",
  "Share song via...": "分享歌曲至...",
  "Play previous track": "播放上一首",
  "Play next track": "播放下一首",
  "Previous track": "上一首",
  "Next track": "下一首",
  "Enable shuffle": "开启随机播放",
  "Disable shuffle": "关闭随机播放",
  "Enable repeat": "开启循环播放",
  "Disable repeat": "关闭循环播放",
  "Open player queue": "打开播放队列",
  "Queue is empty": "播放队列为空",
  "Adjust volume": "调节音量",
  "Full screen": "全屏播放",
  "Exit full screen": "退出全屏",
  "This Spaces app was created by another person": "此工坊应用由其他用户创建",
  "This Spaces app was created by another person. It may be inaccurate or unsafe.": "此工坊应用由其他用户创建，可能存在不准确或不安全的内容。",
  "It may be unsafe. Be cautious and only continue with apps you trust.": "它可能存在风险，请谨慎辨别并仅继续使用你信任的应用。",
  "Report unsafe content": "举报不安全内容",
  "Keep your personal info private": "保护好你的个人信息",
  "Don't share things like passwords or payment details. Anyone with this public link could access and edit shared data.": "请勿分享密码或支付信息等隐私内容。任何拥有此公开链接的人都可能访问和编辑共享数据。",
  "Generations cost credits": "生成内容会消耗点数",
  "Content generated within this space may charge credits to your personal account.": "在此工坊中生成的内容可能会扣除你个人账号的点数。",
  "Microphone and camera": "麦克风与摄像头",
  "This app can only use your microphone and camera if you allow it. To change this later, reload the page.": "仅在你授权后，此应用才能使用麦克风和摄像头。如需更改，请刷新页面。",
  "Allow microphone and camera": "允许使用麦克风和摄像头",
  "Record Space audio": "录制工坊音频",
  "Use in DAW": "在 DAW 中使用",
  "Use in your DAW": "在你的 DAW 中使用",
  "Download plugin": "下载插件",
  "Flow Instrument": "Flow 乐器插件",
  "Flow Effect": "Flow 效果器插件",
  "Plugins": "插件",
  "Delete space": "删除工坊",
  "Delete playlist": "删除歌单",
  "Delete video": "删除视频",
  "Delete project": "删除项目",
  "Remove project": "移除项目",
  "Add reason": "添加理由",
  "Vote A": "投给 A",
  "Vote B": "投给 B",
  "Update": "更新",
  "Follow": "关注",
  "Unfollow": "取消关注",
  "plays": "次播放",
  "likes": "次点赞",
  "followers": "粉丝",
  "following": "关注",
  "Published songs show here": "公开发布的歌曲将显示在这里",
  "No music videos yet": "暂无音乐视频",
  "Published music videos will show here": "公开发布的音乐视频将显示在这里"
};
  const DICT_TW = {
  "Home": "首頁",
  "Discover": "探索",
  "Create": "創作",
  "Library": "音樂庫",
  "My Library": "我的音樂庫",
  "Playlists": "播放清單",
  "My Playlists": "我的播放清單",
  "Music videos": "音樂影片",
  "Music Videos": "音樂影片",
  "Sessions": "工作階段",
  "Chats": "對話",
  "History": "歷史紀錄",
  "Liked": "已按讚",
  "Likes": "按讚",
  "Following": "追蹤中",
  "Followers": "追蹤者",
  "Uploads": "已上傳",
  "Downloads": "下載",
  "Trash": "垃圾桶",
  "Archive": "封存",
  "Profile": "個人檔案",
  "Account": "帳戶",
  "Settings": "設定",
  "Preferences": "偏好設定",
  "Help": "說明",
  "Help Center": "說明中心",
  "Feedback": "意見回饋",
  "Send feedback": "傳送意見回饋",
  "Sign in": "登入",
  "Sign in with Google": "使用 Google 帳戶登入",
  "Sign out": "登出",
  "Log out": "登出",
  "Switch account": "切換帳戶",
  "Privacy Policy": "隱私權政策",
  "Terms of Service": "服務條款",
  "Terms": "條款",
  "About": "關於",
  "New session": "新增工作階段",
  "New Session": "新增工作階段",
  "New chat": "新增對話",
  "New Chat": "新增對話",
  "New song": "新增歌曲",
  "New Song": "新增歌曲",
  "New playlist": "新增播放清單",
  "New Playlist": "新增播放清單",
  "New music video": "新增音樂影片",
  "New Music Video": "新增音樂影片",
  "New space": "新增工坊",
  "New Space": "新增工坊",
  "Create playlist": "建立播放清單",
  "Create song": "創作歌曲",
  "Create music video": "製作音樂影片",
  "Create space": "建立工坊",
  "Generate": "產生",
  "Generating...": "正在產生...",
  "Make the video": "產生影片",
  "Let's roll!": "開始產生！",
  "What do you want to make today?": "今天想創作什麼？",
  "What do you want to create today?": "今天想創作什麼？",
  "Describe a song...": "描述你想創作的歌曲...",
  "Describe the music you want to create...": "描述你想創作的音樂...",
  "Describe the music video or ask for help": "描述音樂影片或尋求協助",
  "Describe what you want to build...": "描述你想建立的內容...",
  "Ask Producer...": "向 AI 製作人提問...",
  "Ask your producer...": "向你的製作人提問...",
  "Message Producer...": "傳訊給製作人...",
  "Chat message": "聊天訊息",
  "Send": "傳送",
  "Send message": "傳送訊息",
  "Stop generating": "停止產生",
  "Regenerate": "重新產生",
  "Voice mode": "語音模式",
  "Voice Mode": "語音模式",
  "Start voice mode": "開啟語音模式",
  "Stop voice mode": "結束語音模式",
  "Mute microphone": "靜音麥克風",
  "Unmute microphone": "取消靜音麥克風",
  "Chat settings": "聊天設定",
  "Chat Settings": "聊天設定",
  "Select model": "選擇模型",
  "Instrument": "音樂模型",
  "Ghostwriter": "作詞助手",
  "Producer": "AI 製作人",
  "AI Producer": "AI 製作人",
  "Producer Mode": "製作人模式",
  "Video Generation": "影片產生",
  "Video model": "影片模型",
  "Customize Producer": "自訂製作人",
  "Customize your producer": "自訂你的製作人",
  "Progress": "進度",
  "Instructions": "自訂指令",
  "Custom instructions": "自訂指令",
  "Flows": "工作流程",
  "Saved flows": "已儲存的工作流程",
  "Skills & Flows": "技能與工作流程",
  "Remembered facts": "記憶資訊",
  "Memory": "記憶",
  "Clear memory": "清除記憶",
  "Add": "新增",
  "Attach": "新增附件",
  "Recording": "錄音",
  "Record": "錄音",
  "Record audio": "錄製音訊",
  "Audio": "音訊",
  "Audio file": "音訊檔案",
  "Upload audio": "上傳音訊",
  "Upload Audio": "上傳音訊",
  "Upload": "上傳",
  "Upload file": "上傳檔案",
  "Upload image": "上傳圖片",
  "Image": "圖片",
  "Images": "圖片",
  "Camera": "相機",
  "Drop files here": "將檔案拖曳至此處",
  "Create cover": "建立翻唱",
  "Replace": "替換片段",
  "Replace section": "替換片段",
  "Extend": "延長時長",
  "Extend song": "延長歌曲",
  "Restyle": "重塑風格",
  "Edit": "編輯",
  "Edit song": "編輯歌曲",
  "Edit details": "編輯詳細資訊",
  "Edit Details": "編輯詳細資訊",
  "Edit lyrics": "編輯歌詞",
  "Edit Lyrics": "編輯歌詞",
  "Edit cover art": "編輯封面",
  "Edit title": "編輯標題",
  "Song name": "歌曲名稱",
  "Song title": "歌曲標題",
  "Title": "標題",
  "Description": "簡介",
  "Cover art": "封面圖片",
  "Displayed lyrics": "顯示歌詞",
  "Lyrics": "歌詞",
  "Custom lyrics": "自訂歌詞",
  "Prompt": "提示詞",
  "Genre": "曲風",
  "Genres": "曲風",
  "Mood": "氛圍",
  "Vibe": "氛圍",
  "Vibes": "氛圍",
  "Duration": "時長",
  "Length": "時長",
  "Instrumental": "純音樂",
  "Instrumental only": "僅伴奏",
  "Vocals": "人聲",
  "Drums": "鼓組",
  "Bass": "貝斯",
  "Other": "其他樂器",
  "Piano": "鋼琴",
  "Synth": "合成器",
  "Master": "母帶",
  "Stems": "分軌",
  "Split stems": "擷取分軌",
  "Split Stems": "擷取分軌",
  "Extract stems": "擷取分軌",
  "Separate stems": "分離分軌",
  "Processing stems...": "正在分離分軌...",
  "Stem separation": "分軌分離",
  "Download stems": "下載分軌",
  "Download all stems": "下載全部分軌",
  "Download ZIP": "下載 ZIP",
  "Download audio": "下載音訊",
  "Download video": "下載影片",
  "Download": "下載",
  "Export": "匯出",
  "Export plugin": "匯出外掛",
  "Export VST3/AU": "匯出 VST3/AU 外掛",
  "Export audio": "匯出音訊",
  "Pause": "暫停",
  "Mute": "靜音",
  "Unmute": "取消靜音",
  "Solo": "獨奏",
  "Shuffle": "隨機播放",
  "Repeat": "循環播放",
  "Loop": "循環",
  "Queue": "播放佇列",
  "Up next": "接下來播放",
  "Add to queue": "加入播放佇列",
  "Add to playlist": "加入播放清單",
  "Remove from playlist": "從播放清單移除",
  "Make music video": "製作音樂影片",
  "Open in Studio": "在工作室中開啟",
  "Open session": "開啟工作階段",
  "Go to session": "前往工作階段",
  "View lyrics": "檢視歌詞",
  "Hide lyrics": "隱藏歌詞",
  "Copy lyrics": "複製歌詞",
  "Copy prompt": "複製提示詞",
  "Publish": "發布",
  "Published": "已發布",
  "Unpublish": "取消發布",
  "Public": "公開",
  "Private": "私人",
  "Privacy": "隱私權設定",
  "Privacy settings": "隱私權設定",
  "Visibility": "可見度",
  "Anyone with the link": "知道連結的任何人",
  "Link only": "僅限連結存取",
  "Only me": "僅限本人",
  "Allow community remix": "允許社群重混",
  "Allow downloads": "允許下載",
  "Copy link": "複製連結",
  "Link copied": "已複製連結",
  "Copied": "已複製",
  "Copied to clipboard": "已複製到剪貼簿",
  "More options": "更多選項",
  "Rename": "重新命名",
  "Duplicate": "建立副本",
  "Move to trash": "移至垃圾桶",
  "Delete": "刪除",
  "Delete permanently": "永久刪除",
  "Restore": "還原",
  "Report": "檢舉",
  "Save": "儲存",
  "Save changes": "儲存變更",
  "Saved": "已儲存",
  "Close": "關閉",
  "Confirm": "確認",
  "Continue": "繼續",
  "Search": "搜尋",
  "Search...": "搜尋...",
  "Search songs, spaces, creators...": "搜尋歌曲、工坊、創作者...",
  "Filter": "篩選",
  "Sort": "排序",
  "Sort by": "排序方式",
  "Popular": "熱門",
  "Trending": "趨勢",
  "Featured": "精選",
  "Show more": "顯示更多",
  "Show less": "收起",
  "View all": "檢視全部",
  "See all": "檢視全部",
  "Load more": "載入更多",
  "No results": "無搜尋結果",
  "No songs yet": "尚無歌曲",
  "No playlists yet": "尚無播放清單",
  "No spaces yet": "尚無工坊",
  "Credits": "點數",
  "AI Credits": "AI 點數",
  "Credits remaining": "剩餘點數",
  "Buy credits": "購買點數",
  "Get credits": "取得點數",
  "Monthly credits": "每月點數",
  "Plans": "訂閱方案",
  "Billing": "帳單",
  "Subscription": "訂閱",
  "Manage subscription": "管理訂閱",
  "Upgrade": "升級",
  "Upgrade plan": "升級方案",
  "Free": "免費版",
  "Starter": "入門版",
  "Plus": "進階版",
  "Member": "會員版",
  "Current plan": "目前方案",
  "Invite friends": "邀請好友",
  "Earn credits": "賺取點數",
  "Theme": "主題",
  "Appearance": "外觀",
  "Dark": "深色",
  "Light": "淺色",
  "System": "跟隨系統",
  "Language": "語言",
  "Audio quality": "音質",
  "Keyboard shortcuts": "鍵盤快速鍵",
  "Shortcuts": "快速鍵",
  "Loading...": "載入中...",
  "Error": "錯誤",
  "Something went wrong": "發生錯誤",
  "Try again": "重試",
  "OK": "確定",
  "On": "開啟",
  "Off": "關閉",
  "Enabled": "已啟用",
  "Disabled": "已停用",
  "Default": "預設",
  "Custom": "自訂",
  "Beta": "測試版",
  "Preview": "預覽",
  "Projects": "專案",
  "Project": "專案",
  "New project": "新增專案",
  "New Project": "新增專案",
  "Create project": "建立專案",
  "Add to project": "加入專案",
  "Remove from project": "從專案移除",
  "Edit project details": "編輯專案詳細資訊",
  "No projects yet": "尚無專案",
  "Turntable": "唱盤評測",
  "Invite": "邀請",
  "Welcome to the studio": "歡迎來到工作室",
  "Your Producer is here": "你的 AI 製作人已就緒",
  "Account settings": "帳戶設定",
  "Account Settings": "帳戶設定",
  "Submit to Featured": "投稿至精選",
  "Updates": "更新日誌",
  "What's new": "最新動態",
  "Release notes": "版本說明",
  "Try Google Flow": "體驗 Google Flow",
  "Pricing": "定價方案",
  "Learn more": "瞭解更多",
  "FAQ": "常見問題",
  "Community": "社群",
  "Community Guidelines": "社群規範",
  "Prompt guide": "提示詞指南",
  "Documentation": "說明文件",
  "Blog": "部落格",
  "Support": "技術支援",
  "Contact us": "聯絡我們",
  "Report an issue": "回報問題",
  "Copyright": "版權說明",
  "Legal": "法律條款",
  "Auto": "自動",
  "Moderate lyrics": "歌詞內容審核",
  "Generate clean lyrics only": "僅產生健康無敏感詞的歌詞",
  "Visible watermarking": "可見浮水印",
  "Adds a visible identifier to images and videos to show they were generated with AI": "在圖片和影片中加入可見標識，表明其由 AI 產生",
  "Choose the default color mode": "選擇預設配色模式",
  "After Hours": "離線靈感（After Hours）",
  "Allow the agent to suggest music edits and remixes while you are away. These suggestions do not use your credits.": "允許代理在你離開時推薦音樂編輯與重混方案，此類建議不消耗點數。",
  "Help Improve Google Flow Music": "協助改進 Google Flow Music",
  "Allow your content to be used to improve Google Flow Music": "允許使用你的內容來協助改進 Google Flow Music",
  "Recent activity": "最近活動",
  "Credit history": "點數紀錄",
  "Usage history": "使用紀錄",
  "Connected accounts": "已連結帳戶",
  "Connect": "連結",
  "Disconnect": "中斷連結",
  "Delete account": "刪除帳戶",
  "Export data": "匯出資料",
  "Subscription & Billing": "訂閱與帳單",
  "Billing & Plans": "帳單與方案",
  "Customize producer": "自訂製作人",
  "Customize Google Flow Music": "自訂 Google Flow Music",
  "Memories": "記憶",
  "Manage memories": "管理記憶",
  "Current level": "目前等級",
  "Next level": "下一等級",
  "Streak": "連續天數",
  "Share instructions that are auto-enabled in new sessions": "設定在新工作階段中自動啟用的指令",
  "Set up custom slash commands": "設定自訂斜線指令",
  "Add instruction": "新增指令",
  "Add flow": "新增工作流程",
  "New flow": "新增工作流程",
  "Sample A": "樣本 A",
  "Sample B": "樣本 B",
  "Vote for A": "投給樣本 A",
  "Vote for B": "投給樣本 B",
  "Tie": "平手",
  "Both are good": "兩者都好",
  "Neither": "都不滿意",
  "Skip": "略過",
  "Next pair": "下一組",
  "Get extra AI credits": "取得額外 AI 點數",
  "Earn extra AI credits": "賺取額外 AI 點數",
  "Login": "登入",
  "Sign up": "註冊",
  "Continue with Google": "使用 Google 帳戶繼續",
  "Get started": "開始使用",
  "Compare plans": "比較方案",
  "Most popular": "最受歡迎",
  "Best value": "超值推薦",
  "Billed monthly": "按月計費",
  "Billed yearly": "按年計費",
  "Save 20%": "現省 20%",
  "Buy credit pack": "購買點數包",
  "Unlimited": "無限制",
  "Cancel subscription": "取消訂閱",
  "Rename session": "重新命名工作階段",
  "Delete session": "刪除工作階段",
  "Share session": "分享工作階段",
  "Pin session": "釘選工作階段",
  "Unpin session": "取消釘選",
  "Copy session link": "複製工作階段連結",
  "Create music video from song": "為歌曲製作音樂影片",
  "View song": "檢視歌曲",
  "Song details": "歌曲詳細資訊",
  "Created": "建立時間",
  "Updated": "更新時間",
  "Close sidebar": "收合側邊欄",
  "Open sidebar": "展開側邊欄",
  "Expand Playlists": "展開播放清單",
  "Expand Projects": "展開專案",
  "Docs": "文件",
  "Report legal issue": "檢舉法律問題",
  "Privacy policy": "隱私權政策",
  "Terms of service": "服務條款",
  "Attributions": "開源致謝",
  "Legal issue": "法律問題",
  "Create request": "提交請求",
  "Log in": "登入",
  "Get Started": "開始使用",
  "Get free studio access": "免費取得工作室存取權限",
  "Chat with your new co-producer and get unlimited downloads.": "與你的全新 AI 聯合製作人對話，享受無限次下載。",
  "Having trouble with your account?": "帳戶遇到問題？",
  "Log in to see your session": "登入以檢視你的工作階段",
  "Sign in with Google to jump right into your session with Producer.": "使用 Google 帳戶登入，立即進入與 AI 製作人的工作階段。",
  "Log in to use this Space": "登入以使用此工坊",
  "Generating audio with Lyria RealTime requires an account": "使用 Lyria RealTime 產生音訊需要登入帳戶",
  "Sign in to see your profile": "登入以檢視你的個人檔案",
  "Free to start with a Google Account.": "使用 Google 帳戶即可免費開始。",
  "Free to start · No credit card required": "免費開始 · 無需信用卡",
  "Make any song you can imagine. Unlimited downloads.": "創作你能想像的任何歌曲，支援無限次下載。",
  "Add audio or image": "新增音訊或圖片",
  "Video creator": "影片創作者",
  "Just for fun": "休閒娛樂",
  "Artist": "音樂人",
  "Make songs for fun": "隨手創作好玩歌曲",
  "Create music for videos": "為影片創作配樂",
  "Make tracks for my vocal": "為人聲製作伴奏",
  "Remix unreleased tracks": "重混未發布曲目",
  "Make FX / instruments": "製作音效 / 樂器",
  "Your new instrument": "你的全新樂器",
  "Direct your own music videos": "執導你自己的音樂影片",
  "Build": "建構",
  "Vibe-code Spaces": "靈感編程工坊",
  "Aesthetic": "音樂品味",
  "Google Flow Music learns your style, and gets better with you": "Google Flow Music 會不斷學習你的風格，越用越懂你",
  "Remix your audio": "重混你的音訊",
  "Audio effects": "音訊效果器",
  "Stem split": "分軌擷取",
  "Daily credits": "每日點數",
  "Ready to create?": "準備好開始創作了嗎？",
  "Create a song": "創作一首歌曲",
  "Create a playlist": "建立一個播放清單",
  "Create a space": "建立一個工坊",
  "Create your own music space": "打造你的專屬音樂工坊",
  "Previous space": "上一個工坊",
  "Next space": "下一個工坊",
  "Hover to play": "懸停試聽",
  "Videos": "影片",
  "Learn about Featured content and submit yours": "瞭解精選內容並投稿你的作品",
  "Layout view mode": "版面檢視模式",
  "Grid": "格狀",
  "List": "清單",
  "Share link": "分享連結",
  "Plans that grow with you": "伴你成長的訂閱方案",
  "Unlock your music potential": "釋放你的音樂潛能",
  "Select plan": "選擇方案",
  "Select": "選擇",
  "Current": "目前方案",
  "Daily top-up credits": "每日補充點數",
  "Daily top-ups": "每日補充",
  "Member badge": "會員徽章",
  "Member events and swag": "會員專屬活動與周邊",
  "Early access to new features": "搶先體驗新功能",
  "Compare across different plans": "比較不同方案",
  "Essentials": "基礎權益",
  "Member access": "會員專屬",
  "Concurrent generations": "並行產生數",
  "Downloads (mp3, wav, m4a)": "音訊下載 (mp3, wav, m4a)",
  "Stem downloads": "分軌下載",
  "Publishing": "公開發布",
  "Image and Video generation": "圖片與影片產生",
  "Exclusive events": "專屬活動",
  "Exclusive merch": "專屬周邊",
  "Early feature access": "新功能搶先體驗",
  "Frequently asked questions": "常見問題",
  "Plans, daily top-up credits, Google AI access, and usage terms.": "關於訂閱方案、每日補充點數、Google AI 權益與使用條款。",
  "Sound": "聲音風格",
  "Details": "詳細資訊",
  "Enable shuffle": "開啟隨機播放",
  "Disable shuffle": "關閉隨機播放",
  "Enable repeat": "開啟循環播放",
  "Disable repeat": "關閉循環播放",
  "Open player queue": "開啟播放佇列",
  "Queue is empty": "播放佇列為空",
  "Adjust volume": "調整音量",
  "Full screen": "全螢幕播放",
  "Exit full screen": "退出全螢幕",
  "This Spaces app was created by another person": "此工坊應用程式由其他使用者建立",
  "This Spaces app was created by another person. It may be inaccurate or unsafe.": "此工坊應用程式由其他使用者建立，可能存在不準確或不安全的內容。",
  "It may be unsafe. Be cautious and only continue with apps you trust.": "它可能存在風險，請謹慎辨別並僅繼續使用你信任的應用程式。",
  "Report unsafe content": "檢舉不安全內容",
  "Keep your personal info private": "保護好你的個人資訊",
  "Don't share things like passwords or payment details. Anyone with this public link could access and edit shared data.": "請勿分享密碼或付款資訊等隱私內容。任何擁有此公開連結的人都可能存取和編輯共享資料。",
  "Generations cost credits": "產生內容會消耗點數",
  "Content generated within this space may charge credits to your personal account.": "在此工坊中產生的內容可能會扣除你個人帳戶的點數。",
  "Microphone and camera": "麥克風與相機",
  "This app can only use your microphone and camera if you allow it. To change this later, reload the page.": "僅在你授權後，此應用程式才能使用麥克風和相機。如需變更，請重新整理頁面。",
  "Allow microphone and camera": "允許使用麥克風和相機",
  "Record Space audio": "錄製工坊音訊",
  "Download plugin": "下載外掛",
  "Flow Instrument": "Flow 樂器外掛",
  "Flow Effect": "Flow 效果器外掛",
  "Plugins": "外掛",
  "Delete space": "刪除工坊",
  "Delete playlist": "刪除播放清單",
  "Delete video": "刪除影片",
  "Delete project": "刪除專案",
  "Remove project": "移除專案",
  "Add reason": "新增理由",
  "Vote A": "投給 A",
  "Vote B": "投給 B",
  "Follow": "追蹤",
  "Unfollow": "取消追蹤",
  "likes": "次按讚",
  "followers": "追蹤者",
  "following": "追蹤中",
  "Published songs show here": "公開發布的歌曲將顯示在這裡",
  "No music videos yet": "尚無音樂影片",
  "Published music videos will show here": "公開發布的音樂影片將顯示在這裡"
};

  const config = loadConfig();
  const { FlowMusicLocalizationEngine } = window.FlowMusicWebI18n;
  const engine = new FlowMusicLocalizationEngine({
    document,
    dictSc: DICT_SC,
    dictTw: DICT_TW,
    enabled: config.enabled,
    locale: config.locale
  });

  function start() {
    if (document.body) {
      engine.startObserving(document.body);
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        if (document.body) engine.startObserving(document.body);
      }, { once: true });
    }
  }

  start();

  // Rescan gently after SPA history navigation
  function hookHistoryMethod(method) {
    const orig = history[method];
    if (typeof orig !== 'function') return;
    history[method] = function () {
      const ret = orig.apply(this, arguments);
      setTimeout(() => {
        if (document.body) engine.translateSubtree(document.body);
      }, 120);
      return ret;
    };
  }
  hookHistoryMethod('pushState');
  hookHistoryMethod('replaceState');
  window.addEventListener('popstate', () => {
    setTimeout(() => {
      if (document.body) engine.translateSubtree(document.body);
    }, 120);
  });

  // Clean extension menu commands (zero floating widgets on page)
  if (typeof GM_registerMenuCommand === 'function') {
    const applyAndPersist = (partial) => {
      Object.assign(config, partial);
      saveConfig(config);
      engine.applyConfig(config);
    };
    GM_registerMenuCommand('简体中文（默认）', () => applyAndPersist({ enabled: true, locale: 'zh-CN' }));
    GM_registerMenuCommand('繁體中文', () => applyAndPersist({ enabled: true, locale: 'zh-TW' }));
    GM_registerMenuCommand('恢复官方原版英文', () => applyAndPersist({ enabled: false, locale: 'en' }));
    GM_registerMenuCommand('立即重新扫描页面', () => {
      if (document.body) engine.translateSubtree(document.body);
    });
  }
})();
