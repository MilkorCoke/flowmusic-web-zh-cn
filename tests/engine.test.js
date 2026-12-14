'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { FlowMusicLocalizationEngine, translateDynamicPattern } = require('../src/engine');

const ROOT = path.resolve(__dirname, '..');
const dictSc = JSON.parse(fs.readFileSync(path.join(ROOT, 'dicts/dict_sc.json'), 'utf8'));
const dictTw = JSON.parse(fs.readFileSync(path.join(ROOT, 'dicts/dict_tw.json'), 'utf8'));

class MockNode {
  constructor(nodeType) {
    this.nodeType = nodeType;
    this.parentElement = null;
    this.childNodes = [];
    this.isConnected = true;
  }
}

class MockText extends MockNode {
  constructor(value) {
    super(3);
    this.nodeValue = value;
  }
}

class MockElement extends MockNode {
  constructor(tagName, attrs = {}) {
    super(1);
    this.tagName = tagName.toUpperCase();
    this.attrs = new Map(Object.entries(attrs));
    this.isContentEditable = attrs.contenteditable === 'true' || attrs.contenteditable === '';
  }

  appendChild(child) {
    child.parentElement = this;
    this.childNodes.push(child);
    return child;
  }

  hasAttribute(name) {
    return this.attrs.has(name);
  }

  getAttribute(name) {
    return this.attrs.has(name) ? this.attrs.get(name) : null;
  }

  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }

  matchesSingle(sel) {
    const s = sel.trim();
    if (!s) return false;
    if (s.startsWith('.')) {
      const cls = (this.getAttribute('class') || '').split(/\s+/);
      return cls.includes(s.slice(1));
    }
    const attrEq = s.match(/^\[([^=\]]+)="([^"]*)"\]$/);
    if (attrEq) return this.getAttribute(attrEq[1]) === attrEq[2];
    const attrHas = s.match(/^\[([^=\]]+)\]$/);
    if (attrHas) return this.hasAttribute(attrHas[1]);
    return this.tagName === s.toUpperCase();
  }

  matches(selectorList) {
    return selectorList.split(',').some((s) => this.matchesSingle(s));
  }

  closest(selectorList) {
    let cur = this;
    while (cur && cur.nodeType === 1) {
      if (cur.matches(selectorList)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }
}

function createDoc() {
  const html = new MockElement('html');
  const body = new MockElement('body');
  html.appendChild(body);
  return { documentElement: html, body };
}

test('translates Flow Music sidebar, Radix menus, stems, and placeholders', () => {
  const doc = createDoc();
  const nav = new MockElement('nav');
  const t1 = new MockText('Explore');
  const t2 = new MockText('Spaces');
  const t3 = new MockText('Split stems');
  const t4 = new MockText('Customize Producer');
  nav.appendChild(new MockElement('a')).appendChild(t1);
  nav.appendChild(new MockElement('a')).appendChild(t2);
  nav.appendChild(new MockElement('button')).appendChild(t3);
  nav.appendChild(new MockElement('div', { role: 'menuitem' })).appendChild(t4);

  const settingsBtn = new MockElement('button', { 'aria-label': 'Chat settings' });
  const composer = new MockElement('input', { placeholder: 'Describe a song...' });
  doc.body.appendChild(nav);
  doc.body.appendChild(settingsBtn);
  doc.body.appendChild(composer);

  const engine = new FlowMusicLocalizationEngine({ document: doc, dictSc, dictTw, locale: 'zh-CN' });
  engine.translateSubtree(doc.body);

  assert.equal(t1.nodeValue, '探索');
  assert.equal(t2.nodeValue, '工坊');
  assert.equal(t3.nodeValue, '提取分轨');
  assert.equal(t4.nodeValue, '自定义制作人');
  assert.equal(settingsBtn.getAttribute('aria-label'), '聊天设置');
  assert.equal(composer.getAttribute('placeholder'), '描述你想创作的歌曲...');
});

test('isolates lyrics and chat prose while translating embedded UI buttons', () => {
  const doc = createDoc();
  const lyrics = new MockElement('div', { 'data-testid': 'lyrics-body' });
  const lyricText = new MockText('Explore');
  lyrics.appendChild(lyricText);

  const prose = new MockElement('div', { class: 'prose' });
  const proseText = new MockText('Explore');
  prose.appendChild(new MockElement('p')).appendChild(proseText);
  const btn = new MockElement('button');
  const btnText = new MockText('Download ZIP');
  btn.appendChild(btnText);
  prose.appendChild(btn);

  doc.body.appendChild(lyrics);
  doc.body.appendChild(prose);

  const engine = new FlowMusicLocalizationEngine({ document: doc, dictSc, dictTw, locale: 'zh-CN' });
  engine.translateSubtree(doc.body);

  assert.equal(lyricText.nodeValue, 'Explore');
  assert.equal(proseText.nodeValue, 'Explore');
  assert.equal(btnText.nodeValue, '下载 ZIP');
});

test('supports hot-switching zh-CN / zh-TW / en and dynamic patterns', () => {
  const doc = createDoc();
  const el = new MockElement('span');
  const txt = new MockText('Playlists');
  el.appendChild(txt);
  doc.body.appendChild(el);

  const engine = new FlowMusicLocalizationEngine({ document: doc, dictSc, dictTw, locale: 'zh-CN' });
  engine.translateSubtree(doc.body);
  assert.equal(txt.nodeValue, '歌单');

  engine.applyConfig({ locale: 'zh-TW' });
  assert.equal(txt.nodeValue, '播放清單');

  engine.applyConfig({ locale: 'en', enabled: false });
  assert.equal(txt.nodeValue, 'Playlists');

  assert.equal(translateDynamicPattern('3,000 credits remaining', false), '剩余 3,000 点数');
  assert.equal(translateDynamicPattern('4 stems', false), '4 条分轨');
  assert.equal(translateDynamicPattern('Download WAV', false), '下载 WAV');
  assert.equal(translateDynamicPattern('Lyria 3.5 (Default)', false), 'Lyria 3.5（默认）');
  assert.equal(translateDynamicPattern('Today at 8:22 PM', false), '今天 8:22 PM');
  assert.equal(translateDynamicPattern('Yesterday at 3:15 PM', false), '昨天 3:15 PM');
  assert.equal(translateDynamicPattern('10555 available', false), '10555 可用');
  assert.equal(translateDynamicPattern('Level 4', false), '等级 4');
});

test('translates textarea placeholder while isolating textarea user text and covers all screenshot pages', () => {
  const doc = createDoc();
  const textarea = new MockElement('textarea', { placeholder: 'Ask Producer...' });
  const typedText = new MockText('Explore');
  textarea.appendChild(typedText);

  const items = [
    ['Projects', '项目'],
    ['Turntable', '唱盘评测'],
    ['Invite', '邀请'],
    ['Welcome to the studio', '欢迎来到工作室'],
    ['Your Producer is here', '你的 AI 制作人已就绪'],
    ['Account settings', '账号设置'],
    ['Submit to Featured', '投稿至精选'],
    ['Updates', '更新日志'],
    ['Try Google Flow', '体验 Google Flow'],
    ['Pricing', '价格方案'],
    ['Learn more', '了解更多'],
    ['Manage', '管理'],
    ['Moderate lyrics', '歌词内容审核'],
    ['Visible watermarking', '可见水印'],
    ['AI Features', 'AI 功能'],
    ['After Hours', '离线灵感（After Hours）'],
    ['Help Improve Google Flow Music', '帮助改进 Google Flow Music'],
    [' available', ' 可用']
  ];

  const nodes = items.map(([en]) => {
    const span = new MockElement('span');
    const txt = new MockText(en);
    span.appendChild(txt);
    doc.body.appendChild(span);
    return txt;
  });
  doc.body.appendChild(textarea);

  const engine = new FlowMusicLocalizationEngine({ document: doc, dictSc, dictTw, locale: 'zh-CN' });
  engine.translateSubtree(doc.body);

  assert.equal(textarea.getAttribute('placeholder'), '向 AI 制作人提问...');
  assert.equal(typedText.nodeValue, 'Explore');
  items.forEach(([, zh], i) => {
    assert.equal(nodes[i].nodeValue, zh);
  });
});
