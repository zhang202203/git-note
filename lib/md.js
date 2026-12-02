/* 富文本 DOM → Markdown。只覆盖工具栏能产出的标签，够用且不引第三方库。 */

function mdInline(node) {
  if (node.nodeType === 3) return node.nodeValue.replace(/\u00a0/g, ' ');
  if (node.nodeType !== 1) return '';
  const tag = node.tagName;
  const kids = () => Array.from(node.childNodes).map(mdInline).join('');

  switch (tag) {
    case 'BR':
      return '\n';
    case 'STRONG':
    case 'B': {
      const c = kids();
      return c.trim() ? `**${c.trim()}**` : c;
    }
    case 'EM':
    case 'I': {
      const c = kids();
      return c.trim() ? `*${c.trim()}*` : c;
    }
    case 'U':
      return `<u>${kids()}</u>`;
    case 'S':
    case 'STRIKE':
    case 'DEL': {
      const c = kids();
      return c.trim() ? `~~${c.trim()}~~` : c;
    }
    case 'CODE':
      return '`' + node.textContent + '`';
    case 'A': {
      const href = node.getAttribute('href') || '';
      return `[${kids().trim() || href}](${href})`;
    }
    case 'IMG': {
      const src = node.dataset.src || node.getAttribute('src') || '';
      const alt = node.getAttribute('alt') || '';
      return `![${alt}](${src})`;
    }
    default:
      return kids();
  }
}

function mdBlocks(root) {
  const out = [];
  for (const node of Array.from(root.childNodes)) {
    if (node.nodeType === 3) {
      const t = node.nodeValue.replace(/\u00a0/g, ' ').trim();
      if (t) out.push(t);
      continue;
    }
    if (node.nodeType !== 1) continue;

    const tag = node.tagName;

    if (tag === 'UL' || tag === 'OL') {
      out.push(mdList(node, 0));
      continue;
    }
    if (tag === 'BLOCKQUOTE') {
      out.push(
        mdBlocks(node)
          .split('\n')
          .map((l) => (l ? '> ' + l : '>'))
          .join('\n')
      );
      continue;
    }
    if (/^H[1-6]$/.test(tag)) {
      out.push('#'.repeat(Number(tag[1])) + ' ' + mdInline(node).trim());
      continue;
    }
    if (tag === 'HR') {
      out.push('---');
      continue;
    }
    if (tag === 'PRE') {
      const code = node.textContent.replace(/\n+$/, '');
      const cls = node.querySelector('code')?.className || '';
      const lang = (cls.match(/language-([\w-]+)/) || [])[1] || '';
      out.push('```' + lang + '\n' + code + '\n```');
      continue;
    }
    const s = mdInline(node).replace(/\n{3,}/g, '\n\n').trim();
    if (s) out.push(s);
  }
  return out.join('\n\n');
}

function mdList(node, depth) {
  const ordered = node.tagName === 'OL';
  const pad = '  '.repeat(depth);
  const lines = [];
  let i = 1;

  for (const li of Array.from(node.children)) {
    const holder = Array.from(li.childNodes).filter(
      (n) => !(n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL'))
    );
    const text = holder.map(mdInline).join('').replace(/\s+/g, ' ').trim();
    const marker = ordered ? `${i++}. ` : '- ';
    lines.push(pad + marker + text);

    for (const sub of Array.from(li.children)) {
      if (sub.tagName === 'UL' || sub.tagName === 'OL') lines.push(mdList(sub, depth + 1));
    }
  }
  return lines.join('\n');
}

function mdStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * @param {HTMLElement} editor contenteditable 根节点
 * @param {{title?:string, source?:string, created?:string}} meta created 固定传入，避免同一篇笔记的时间戳每次重算导致「内容总在变」
 */
function htmlToMarkdown(editor, meta = {}) {
  const body = mdBlocks(editor).trim();
  const stamp = meta.created || mdStamp();

  const head = ['---', `created: ${stamp}`];
  if (meta.title) head.push(`title: ${meta.title}`);
  if (meta.source) head.push(`source: ${meta.source}`);
  head.push('---');

  const parts = [head.join('\n')];
  if (meta.title) parts.push(`# ${meta.title}`);
  if (body) parts.push(body);
  return parts.join('\n\n') + '\n';
}

/* 文件名：notes/2026-12-01-1703-标题.md */
function notePath(dir, title, date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  const slug = (title || 'note')
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${dir}/${stamp}${slug && slug !== 'note' ? '-' + slug : ''}.md`;
}
