#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const RAW_URL =
  process.env.FM_RAW_URL ||
  'https://raw.githubusercontent.com/MilkorCoke/flowmusic-web-zh-cn/main/dist/flowmusic-web-zh-cn.user.js';

function main() {
  const engineSrc = fs.readFileSync(path.join(ROOT, 'src/engine.js'), 'utf8');
  const dictScRaw = fs.readFileSync(path.join(ROOT, 'dicts/dict_sc.json'), 'utf8').trim();
  const dictTwRaw = fs.readFileSync(path.join(ROOT, 'dicts/dict_tw.json'), 'utf8').trim();

  const scObj = JSON.parse(dictScRaw);
  const twObj = JSON.parse(dictTwRaw);

  const header = `// ==UserScript==
// @name         Google Flow Music 原生中文汉化
// @name:zh-CN   Google Flow Music 原生中文汉化
// @name:zh-TW   Google Flow Music 原生中文漢化
// @namespace    https://github.com/MilkorCoke/flowmusic-web-zh-cn
// @version      ${PKG.version}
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
// @downloadURL  ${RAW_URL}
// @updateURL    ${RAW_URL}
// ==/UserScript==
`;

  const bootstrap = `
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

  const DICT_SC = ${dictScRaw};
  const DICT_TW = ${dictTwRaw};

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
`;

  fs.mkdirSync(DIST_DIR, { recursive: true });
  const outPath = path.join(DIST_DIR, 'flowmusic-web-zh-cn.user.js');
  fs.writeFileSync(outPath, `${header}\n${engineSrc}\n${bootstrap}`, 'utf8');

  const sizeKB = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`[ok] Built ${path.relative(ROOT, outPath)} (${sizeKB} KB, ${Object.keys(scObj).length} SC / ${Object.keys(twObj).length} TW)`);
}

main();
