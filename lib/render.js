/* 极简 Markdown → HTML（只读预览用）。所有文本先转义，避免把仓库内容当 HTML 执行。 */

function escHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function inlineMd(text) {
  let s = escHtml(text);
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) => `<img data-src="${src}" alt="${alt}">`);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/g, '<u>$1</u>');
  return s;
}

function parseList(lines, start) {
  const items = [];
  let i = start;
  while (i < lines.length) {
    const m = lines[i].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (!m) break;
    items.push({
      indent: m[1].replace(/\t/g, '  ').length,
      ordered: /\d/.test(m[2]),
      text: m[3]
    });
    i++;
  }
  if (!items.length) return { html: '', next: start };

  function build(idx, indent) {
    let out = '';
    let tag = '';
    while (idx < items.length && items[idx].indent >= indent) {
      const it = items[idx];
      const want = it.ordered ? 'ol' : 'ul';
      if (want !== tag) {
        if (tag) out += `</${tag}>`;
        out += `<${want}>`;
        tag = want;
      }
      out += `<li>${inlineMd(it.text)}`;
      idx++;
      if (idx < items.length && items[idx].indent > it.indent) {
        const sub = build(idx, items[idx].indent);
        out += sub.html;
        idx = sub.idx;
      }
      out += '</li>';
    }
    if (tag) out += `</${tag}>`;
    return { html: out, idx };
  }

  const r = build(0, items[0].indent);
  return { html: r.html, next: i };
}

function mdToHtml(md) {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  let i = 0;

  // 跳过 YAML frontmatter
  if (lines[0] === '---') {
    let j = 1;
    while (j < lines.length && lines[j] !== '---') j++;
    if (j < lines.length) i = j + 1;
  }

  const out = [];
  let para = [];
  const flush = () => {
    if (para.length) out.push('<p>' + inlineMd(para.join(' ')) + '</p>');
    para = [];
  };

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      flush();
      i++;
      continue;
    }

    if (/^```/.test(line)) {
      flush();
      const lang = line.slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code${lang ? ` data-lang="${escHtml(lang)}"` : ''}>${escHtml(buf.join('\n'))}</code></pre>`);
      continue;
    }

    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flush();
      const n = h[1].length;
      out.push(`<h${n}>${inlineMd(h[2])}</h${n}>`);
      i++;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      flush();
      out.push('<hr>');
      i++;
      continue;
    }

    if (/^>\s?/.test(line)) {
      flush();
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      out.push('<blockquote>' + mdToHtml(buf.join('\n')) + '</blockquote>');
      continue;
    }

    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      flush();
      const r = parseList(lines, i);
      out.push(r.html);
      i = r.next;
      continue;
    }

    para.push(line.trim());
    i++;
  }
  flush();
  return out.join('\n');
}

/** 把笔记里的相对图片路径解析成仓库内路径 */
function resolveRepoPath(notePath, src) {
  if (/^[a-z]+:/i.test(src)) return '';
  const stack = notePath.split('/').slice(0, -1);
  for (const part of src.split('/')) {
    if (part === '..') stack.pop();
    else if (part && part !== '.') stack.push(part);
  }
  return stack.join('/');
}
