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
