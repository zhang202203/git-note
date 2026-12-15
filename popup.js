const $ = (sel) => document.querySelector(sel);
const editor = $('#editor');
const titleEl = $('#title');

let cfg = null;
let pageTitle = '';
let pageUrl = '';
let draftTimer = null;
let syncTimer = null;
let syncing = false;
let currentPath = '';
let lastSyncedMd = '';
let sessionCreated = '';
let sessionSource = '';
let lastCommitAt = 0;
let syncState = 'idle';

// 5 分钟内的连续改动合并成一条提交；本地草稿兜底，不会丢内容
const COMMIT_WINDOW = 5 * 60 * 1000;

const SYNC_TEXT = { idle: '', syncing: ' · 同步中', synced: ' · 已同步', error: ' · 同步失败' };
const SYNC_TIP = {
  idle: '未同步',
  syncing: '改动已记下，稍后自动提交（5 分钟内合并为一条）',
  synced: '已同步，点击查看',
  error: '同步失败，点击重试'
};

/* ---------- 初始化 ---------- */

function paintIcons() {
  document.querySelectorAll('[data-icon]').forEach((el) => {
    const svg = ICONS[el.dataset.icon];
    if (svg) el.innerHTML = svg;
  });
}

async function init() {
  paintIcons();
  cfg = await loadConfig();
  await capturePage();
  await restoreSession();
  await restoreDraft();
  bindEvents();
  renderStatus();
  updateCount();
  toggleDrawer(true); // 默认进笔记目录

  // 上次没同步完的内容，打开就补一刀
  if (configured() && needsSync()) {
    setState('syncing');
    scheduleSync(600);
  }
}

async function loadConfig() {
  const { gitee } = await Store.get(['gitee']);
  return { ...DEFAULT_CONFIG, ...(gitee || {}) };
}

function configured() {
  return Boolean(cfg.owner && cfg.repo && cfg.token);
}

async function capturePage() {
  if (typeof chrome === 'undefined' || !chrome.tabs) return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && /^https?:/.test(tab.url || '')) {
      pageUrl = tab.url;
      pageTitle = tab.title || '';
    }
  } catch (_) {
    /* 没授权就忽略，不影响记录 */
  }
}

function renderStatus() {
  const status = $('#status');
  if (configured()) {
    status.textContent = `${cfg.owner}/${cfg.repo}${SYNC_TEXT[syncState] || ''}`;
    status.classList.remove('bad');
    $('#banner').hidden = true;
    $('#dot').hidden = false;
    setState(syncState);
  } else {
    $('#dot').dataset.state = 'idle';
    $('#dot').title = '未配置仓库';
    status.textContent = '未配置仓库';
    status.classList.add('bad');
    $('#banner').hidden = false;
  }
}

function setState(state) {
  syncState = state;
  const el = $('#dot');
  el.dataset.state = state;
  el.title = SYNC_TIP[state];
  if (configured()) {
    $('#status').textContent = `${cfg.owner}/${cfg.repo}${SYNC_TEXT[state]}`;
    $('#status').classList.remove('bad');
  }
}

/* ---------- 事件 ---------- */

function bindEvents() {
  $('#btnSettings').addEventListener('click', () => chrome.runtime.openOptionsPage());
  $('#bannerLink').addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });
  $('#btnNewNote').addEventListener('click', async () => {
    toggleDrawer(false);
    await newNote();
  });
  $('#dot').addEventListener('click', () => {
    if (!configured()) {
      chrome.runtime.openOptionsPage();
      return;
    }
    if (syncState === 'error') syncNow(true);
    else if (currentPath) openInGitee(currentPath);
  });

  $('#btnList').addEventListener('click', () => toggleDrawer(true));
  $('#btnBack').addEventListener('click', closeReader);
  $('#btnEditNote').addEventListener('click', editCurrentNote);
  $('#btnOpenGitee').addEventListener('click', () => {
    if (readerPath) openInGitee(readerPath);
  });
  armConfirm($('#btnDelNote'), async () => {
    if (!readerPath) return;
    await Gitee.del(cfg, readerPath, `delete: ${readerPath.split('/').pop()}`);
    toast('已删除');
    const wasCurrent = readerPath === currentPath;
    closeReader();
    loadNotes();
    if (wasCurrent) await resetCurrent();
  });
  $('#btnCloseDrawer').addEventListener('click', () => toggleDrawer(false));
  $('#btnReload').addEventListener('click', () => loadNotes());

  document.querySelectorAll('.tools [data-cmd]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => {
      editor.focus();
      document.execCommand(btn.dataset.cmd, false, null);
      syncToolbar();
      scheduleDraft();
    });
  });

  $('#btnQuote').addEventListener('mousedown', (e) => e.preventDefault());
  $('#btnQuote').addEventListener('click', () => {
    editor.focus();
    document.execCommand('formatBlock', false, 'blockquote');
    scheduleDraft();
  });

  $('#btnHr').addEventListener('mousedown', (e) => e.preventDefault());
  $('#btnHr').addEventListener('click', () => {
    editor.focus();
    document.execCommand('insertHorizontalRule', false, null);
    scheduleDraft();
  });

  $('#btnImage').addEventListener('click', () => $('#file').click());
  $('#file').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    for (const f of files) await insertImage(f);
    e.target.value = '';
  });

  $('#btnLink').addEventListener('mousedown', (e) => e.preventDefault());
  $('#btnLink').addEventListener('click', insertPageLink);

  editor.addEventListener('paste', onPaste);
  editor.addEventListener('input', onChange);
  titleEl.addEventListener('input', onChange);
  ['dragenter', 'dragover'].forEach((ev) =>
    editor.addEventListener(ev, (e) => e.preventDefault())
  );
  editor.addEventListener('drop', onDrop);
  document.addEventListener('selectionchange', () => {
    if (document.activeElement === editor) syncToolbar();
  });
  // 弹窗被关掉之前尽量把未同步的内容推上去
  window.addEventListener('pagehide', () => {
    if (needsSync()) syncNow(true);
  });
}

function syncToolbar() {
  document.querySelectorAll('.tools [data-cmd]').forEach((btn) => {
    let active = false;
    try {
      active = document.queryCommandState(btn.dataset.cmd);
    } catch (_) {
      active = false;
    }
    btn.classList.toggle('active', active);
  });
}

/* ---------- 编辑区 ---------- */

function updateCount() {
  const n = (editor.innerText || '').replace(/\s/g, '').length;
  $('#count').textContent = `${n} 字`;
}

function scheduleDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    Store.set({
      draft: { title: titleEl.value, html: editor.innerHTML, savedAt: Date.now() }
    });
  }, 700);
}

async function restoreDraft() {
  const { draft } = await Store.get(['draft']);
  if (!draft) return;
  titleEl.value = draft.title || '';
  editor.innerHTML = draft.html || '';
}

/* ---------- 图片 ---------- */

async function onPaste(e) {
  const data = e.clipboardData;
  if (!data) return;
  const images = Array.from(data.items || []).filter((i) => i.type.startsWith('image/'));
  const files = images.length
    ? images.map((i) => i.getAsFile()).filter(Boolean)
    : Array.from(data.files || []).filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;
  e.preventDefault();
  for (const file of files) await insertImage(file);
}

async function onDrop(e) {
  const files = Array.from(e.dataTransfer?.files || []).filter((f) =>
    f.type.startsWith('image/')
  );
  if (!files.length) return;
  e.preventDefault();
  for (const f of files) await insertImage(f);
}

/** 在光标处放占位符，上传成功后换成图片 */
function placeHolder(text) {
  const span = document.createElement('span');
  span.className = 'ph';
  span.contentEditable = 'false';
  span.textContent = text;
  span.dataset.ph = '1';
  insertNode(span);
  return span;
}

function insertNode(node) {
  editor.focus();
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).startContainer)) {
    const range = sel.getRangeAt(0);
    range.deleteContents();
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  } else {
    editor.appendChild(node);
  }
  editor.appendChild(document.createElement('br'));
}

async function insertImage(file) {
  if (!configured()) {
    toast('先去设置 Gitee 仓库和 Token', 'error');
    return;
  }
  const span = placeHolder('图片上传中…');
  try {
    const { blob, ext } = await prepareImage(file);
    const base64 = await blobToBase64(blob);
    const name = `IMG-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const ymd = new Date().toISOString().slice(0, 7);
    const path = `${cfg.imgDir || 'assets'}/${ymd}/${name}`;

    await Gitee.putFile(cfg, path, base64, `image: ${name}`);

    const img = document.createElement('img');
    img.src = `data:${blob.type};base64,${base64}`;
    img.dataset.src = `../${path}`;
    img.alt = '';
    span.replaceWith(img);
    onChange();
  } catch (err) {
    span.remove();
    toast(err.message, 'error');
  }
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => reject(new Error('图片解析失败'));
    img.src = url;
  });
}

function draw(img, maxW, quality) {
  const scale = Math.min(1, maxW / img.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
  );
}

/** Gitee 对单文件有大小限制，超过 900KB 就压 */
async function prepareImage(file) {
  const LIMIT = 900 * 1024;
  const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  if (file.size <= LIMIT) return { blob: file, ext };

  const img = await loadImage(file);
  let maxW = 1600;
  for (const q of [0.85, 0.7, 0.55]) {
    const blob = await draw(img, maxW, q);
    if (blob && blob.size <= LIMIT) return { blob, ext: 'jpg' };
    maxW = Math.round(maxW * 0.8);
  }
  const last = await draw(img, 1000, 0.5);
  if (!last || last.size > LIMIT) throw new Error('图片太大，压缩后仍超限');
  return { blob: last, ext: 'jpg' };
}

/* ---------- 链接 ---------- */

function insertPageLink() {
  if (!pageUrl) {
    toast('当前页面不能取链接');
    return;
  }
  const label = (pageTitle || pageUrl).slice(0, 60);
  const html = `[${label}](${pageUrl})`;
  editor.focus();
  document.execCommand('insertText', false, html);
  scheduleDraft();
}

/* ---------- 笔记目录 ---------- */

function toggleDrawer(force) {
  const d = $('#drawer');
  const open = force === undefined ? d.hidden : force;
  d.hidden = !open;
  if (open) loadNotes();
}

async function loadNotes() {
  const list = $('#noteList');
  const head = $('#drawerTitle');
  if (!configured()) {
    head.textContent = '笔记目录';
    list.innerHTML = '<li class="note-empty">还没配置仓库<br>点右上角 ⚙ 去设置</li>';
    return;
  }

  head.textContent = '笔记目录';
  list.innerHTML = '<li class="note-empty">读取中…</li>';
  try {
    const items = await Gitee.list(cfg, cfg.dir || 'notes');
    const notes = items
      .filter((i) => i.type === 'file' && /\.md$/i.test(i.name))
      .sort((a, b) => b.name.localeCompare(a.name));

    if (!notes.length) {
      list.innerHTML = '<li class="note-empty">这个目录还没有笔记<br>写点东西就会自动同步到这里</li>';
      return;
    }

    list.innerHTML = '';
    for (const n of notes) list.appendChild(noteItem(n));
    head.textContent = `笔记目录 · ${notes.length}`;
  } catch (e) {
    list.innerHTML = `<li class="note-empty">读取失败：${escapeHtml(e.message)}</li>`;
  }
}

function noteItem(file) {
  const { time, title } = parseNoteName(file.name);

  const row = document.createElement('li');
  row.className = 'note-row';

  const open = document.createElement('button');
  open.className = 'note-item';
  open.innerHTML = '<span class="t"></span><span class="d"></span>';
  open.querySelector('.t').textContent = title;
  open.querySelector('.d').textContent = time;
  open.addEventListener('click', () => openReader(file));

  const del = document.createElement('button');
  del.className = 'note-del';
  del.textContent = '删除';
  armConfirm(del, async () => {
    await Gitee.del(cfg, file.path, `delete: ${file.name}`);
    toast('已删除');
    row.remove();
    if (file.path === readerPath) closeReader();
    if (file.path === currentPath) await resetCurrent();
    loadNotes();
  });

  row.append(open, del);
  return row;
}

/** 两段式确认：第一次点击变「确认」，3 秒内再点才执行 */
function armConfirm(btn, action) {
  let armed = false;
  let timer = null;
  const reset = () => {
    armed = false;
    clearTimeout(timer);
    btn.classList.remove('confirm');
    btn.textContent = btn.dataset.label || '删除';
  };
  btn.dataset.label = btn.textContent;
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!armed) {
      armed = true;
      btn.textContent = '确认';
      btn.classList.add('confirm');
      timer = setTimeout(reset, 3000);
      return;
    }
    clearTimeout(timer);
    btn.disabled = true;
    btn.textContent = '…';
    try {
      await action();
    } catch (err) {
      toast('删除失败：' + err.message, 'error');
      btn.disabled = false;
      reset();
    }
  });
}

/* ---------- 阅读视图 ---------- */

let readerPath = '';
let readerMd = '';

async function openReader(file) {
  const { time, title } = parseNoteName(file.name);
  readerPath = file.path;
  readerMd = '';
  $('#readerTitle').textContent = title;
  $('#readerMeta').textContent = time ? `${time} · ${file.path}` : file.path;
  $('#readerBody').innerHTML = '<div class="img-fallback">读取中…</div>';
  $('#reader').hidden = false;
  document.querySelector('.reader-scroll').scrollTop = 0;
  const del = $('#btnDelNote');
  del.disabled = false;
  del.textContent = '删除';
  del.classList.remove('confirm');

  try {
    const md = await Gitee.read(cfg, file.path);
    readerMd = md;
    const body = $('#readerBody');
    body.innerHTML = mdToHtml(md);
    // 正文首个 H1 与标题重复，去掉
    const first = body.firstElementChild;
    if (first && first.tagName === 'H1' && first.textContent.trim() === title) first.remove();
    renderImages(file.path, body);
  } catch (e) {
    $('#readerBody').textContent = '读取失败：' + e.message;
  }
}

function closeReader() {
  $('#reader').hidden = true;
  readerPath = '';
  readerMd = '';
}

/** 把已保存笔记回填编辑器，后续改动同步到同一文件 */
async function editCurrentNote() {
  if (!readerPath) return;
  let md = readerMd;
  if (!md) {
    try {
      md = await Gitee.read(cfg, readerPath);
    } catch (e) {
      toast('读取失败：' + e.message, 'error');
      return;
    }
  }

  const path = readerPath;
  closeReader();

  // 解析 frontmatter：拿原 title / created / source，避免时间戳或来源重算导致内容「永远在变」
  let created = '';
  let fmTitle = '';
  let fmSource = '';
  const fm = String(md).match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
  if (fm) {
    const createdM = fm[1].match(/^created:\s*(.+)$/m);
    if (createdM) created = createdM[1].trim();
    const titleM = fm[1].match(/^title:\s*(.+)$/m);
    if (titleM) fmTitle = titleM[1].trim();
    const sourceM = fm[1].match(/^source:\s*(.+)$/m);
    if (sourceM) fmSource = sourceM[1].trim();
  }

  const bodyHtml = mdToHtml(md);
  const holder = document.createElement('div');
  holder.innerHTML = bodyHtml;
  // 去掉与标题重复的首个 H1
  const first = holder.firstElementChild;
  if (first && first.tagName === 'H1' && (!fmTitle || first.textContent.trim() === fmTitle)) {
    first.remove();
  }
  renderImages(path, holder);

  editor.innerHTML = holder.innerHTML;
  titleEl.value = fmTitle || parseNoteName(path.split('/').pop()).title || '';
  updateCount();

  // 复用原 created / source 时间戳 + 固定当前路径，后续自动同步会 PUT 更新同一文件
  sessionCreated = created;
  sessionSource = fmSource;
  currentPath = path;
  lastSyncedMd = md;
  lastCommitAt = 0;
  await Store.set({
    session: { path, md, created: sessionCreated, committedAt: 0 }
  });

  toggleDrawer(false);
  setState(configured() ? 'synced' : 'idle');
  titleEl.focus();
}

/** 正文里的相对图片 → Gitee raw 地址（浏览器带着登录态，私有库也能显示） */
function renderImages(notePath, container) {
  const branch = cfg.branch || 'master';
  const root = container || $('#readerBody');
  root.querySelectorAll('img[data-src]').forEach((img) => {
    const rel = img.getAttribute('data-src');
    const path = resolveRepoPath(notePath, rel);
    if (!path) {
      img.replaceWith(imgFallback(rel));
      return;
    }
    img.onerror = () => img.replaceWith(imgFallback(path));
    img.removeAttribute('data-src');
    img.src = `https://gitee.com/${cfg.owner}/${cfg.repo}/raw/${branch}/${path
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
  });
}

function imgFallback(path) {
  const el = document.createElement('div');
  el.className = 'img-fallback';
  el.textContent = '图片未加载：' + path;
  return el;
}

/** 2026-12-01-173600-标题.md → { time: '2026-12-01 17:36', title } */
function parseNoteName(name) {
  const base = name.replace(/\.md$/i, '');
  const m = base.match(/^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})-(.*)$/);
  if (!m) return { time: '', title: base };
  return {
    time: `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`,
    title: m[7] || '无标题'
  };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/* ---------- 自动同步 ---------- */

function currentMd() {
  return htmlToMarkdown(editor, {
    title: titleEl.value.trim(),
    source: sessionSource || pageUrl,
    created: sessionCreated || mdStamp()
  });
}

/** 有没有「内容变了还没推上去」 */
function needsSync() {
  if (!configured()) return false;
  if (!editor.innerHTML.trim() && !titleEl.value.trim()) return false;
  if (editor.querySelector('.ph')) return false; // 图片还在上传
  return currentMd() !== lastSyncedMd;
}

function onChange() {
  updateCount();
  scheduleDraft();
  if (!configured()) return;
  setState('syncing'); // 一有变化就红灯，表示待同步
  scheduleSync();
}

function scheduleSync(delay = 1800) {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, delay);
}

async function syncNow(force = false) {
  clearTimeout(syncTimer);

  if (syncing) {
    scheduleSync(900); // 上一轮还没结束，稍后再试
    return;
  }
  if (!configured()) return;
  if (!needsSync()) {
    if (lastSyncedMd) setState('synced');
    return;
  }

  // 距离上一次提交不到 5 分钟：先不提交，攒到窗口结束再一次推
  const wait = COMMIT_WINDOW - (Date.now() - lastCommitAt);
  if (!force && lastCommitAt && wait > 0) {
    setState('syncing');
    scheduleSync(wait + 50);
    return;
  }

  if (!sessionCreated) sessionCreated = mdStamp();
  const md = currentMd();
  const title = titleEl.value.trim();
  const path = currentPath || notePath(cfg.dir || 'notes', title || 'note');

  syncing = true;
  setState('syncing');
  try {
    await Gitee.putFile(cfg, path, textToBase64(md), `note: ${title || path.split('/').pop()}`);
    currentPath = path;
    lastSyncedMd = md;
    lastCommitAt = Date.now();
    await Store.set({ session: { path, md, created: sessionCreated, committedAt: lastCommitAt } });
    setState('synced');
    if (!$('#drawer').hidden) loadNotes();
  } catch (e) {
    setState('error');
    toast('同步失败：' + e.message, 'error');
  } finally {
    syncing = false;
  }
}

async function restoreSession() {
  const { session } = await Store.get(['session']);
  if (!session) return;
  currentPath = session.path || '';
  lastSyncedMd = session.md || '';
  sessionCreated = session.created || '';
  lastCommitAt = session.committedAt || 0;
}

/** 开一篇新笔记：先把当前这篇推上去，再清空 */
async function newNote() {
  if (needsSync()) await syncNow(true);
  await resetCurrent();
  titleEl.focus();
}

/** 清掉当前这篇的会话状态（编辑器也清空） */
async function resetCurrent() {
  currentPath = '';
  lastSyncedMd = '';
  sessionCreated = '';
  sessionSource = '';
  lastCommitAt = 0;
  await Store.remove(['session', 'draft']);
  editor.innerHTML = '';
  titleEl.value = '';
  updateCount();
  setState('idle');
}

function openInGitee(path) {
  const url = Gitee.fileUrl(cfg, path);
  if (typeof chrome !== 'undefined' && chrome.tabs) chrome.tabs.create({ url });
  else window.open(url, '_blank');
}

/* ---------- 提示 ---------- */

let toastTimer = null;
function toast(msg, type) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast show' + (type === 'error' ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.className = 'toast' + (type === 'error' ? ' error' : '');
  }, 2600);
}

init();
