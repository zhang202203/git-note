/* Gitee OpenAPI v5 最小封装：只做「写一个文件」这一件事 */
const Gitee = {
  API: 'https://gitee.com/api/v5',

  _path(p) {
    return p.split('/').map(encodeURIComponent).join('/');
  },

  async _req(url, options = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    let res;
    try {
      res = await fetch(url, { ...options, signal: ctrl.signal });
    } catch (e) {
      clearTimeout(timer);
      throw new Error(e.name === 'AbortError' ? '请求超时，检查网络或代理' : '网络请求失败：' + e.message);
    }
    clearTimeout(timer);

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = null;
    }

    if (!res.ok) {
      let msg =
        (data && (data.message || data.error)) ||
        (res.status === 401 ? 'Token 无效或已过期' : res.status === 404 ? '仓库或文件不存在' : `HTTP ${res.status}`);
      if ((res.status === 400 || res.status === 404) && !/project/i.test(msg)) {
        msg += '（仓库若为空，请先在 Gitee 网页上创建 README 初始化分支）';
      }
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  },

  /**
   * 列出某个目录下的文件。目录不存在时返回空数组。
   */
  async list(cfg, path) {
    const url =
      `${this.API}/repos/${cfg.owner}/${cfg.repo}/contents/${this._path(path)}` +
      `?access_token=${encodeURIComponent(cfg.token)}&ref=${encodeURIComponent(cfg.branch || 'master')}`;
    try {
      const data = await this._req(url);
      return Array.isArray(data) ? data : [];
    } catch (e) {
      if (e.status === 404) return [];
      throw e;
    }
  },

  /**
   * 读取文件文本内容
   */
  async read(cfg, path) {
    const url =
      `${this.API}/repos/${cfg.owner}/${cfg.repo}/contents/${this._path(path)}` +
      `?access_token=${encodeURIComponent(cfg.token)}&ref=${encodeURIComponent(cfg.branch || 'master')}`;
    const data = await this._req(url);
    if (!data || !data.content) throw new Error('文件内容为空');
    return b64ToUtf8(data.content);
  },

  /**
   * 删除文件
   */
  async del(cfg, path, message) {
    const sha = await this.getFileSha(cfg, path);
    if (!sha) throw new Error('文件不存在或已被删除');
    const params = new URLSearchParams({
      access_token: cfg.token,
      sha,
      message: message || `delete ${path}`,
      branch: cfg.branch || 'master'
    });
    const url = `${this.API}/repos/${cfg.owner}/${cfg.repo}/contents/${this._path(path)}?${params}`;
    return this._req(url, { method: 'DELETE' });
  },

  async getFileSha(cfg, path) {
    const url =
      `${this.API}/repos/${cfg.owner}/${cfg.repo}/contents/${this._path(path)}` +
      `?access_token=${encodeURIComponent(cfg.token)}&ref=${encodeURIComponent(cfg.branch || 'master')}`;
    try {
      const data = await this._req(url);
      return data && data.sha ? data.sha : null;
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  },

  /**
   * 新建或覆盖一个文件。content 为 base64。
   */
  async putFile(cfg, path, base64, message) {
    const sha = await this.getFileSha(cfg, path);
    const body = {
      access_token: cfg.token,
      content: base64,
      message: message || `update ${path}`,
      branch: cfg.branch || 'master'
    };
    if (sha) body.sha = sha;

    const url = `${this.API}/repos/${cfg.owner}/${cfg.repo}/contents/${this._path(path)}`;
    return this._req(url, {
      method: sha ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json;charset=UTF-8' },
      body: JSON.stringify(body)
    });
  },

  async test(cfg) {
    const url = `${this.API}/repos/${cfg.owner}/${cfg.repo}?access_token=${encodeURIComponent(cfg.token)}`;
    try {
      return await this._req(url);
    } catch (e) {
      if (e.status === 404) {
        throw new Error(
          `找不到仓库 ${cfg.owner}/${cfg.repo}：确认仓库已创建、名字拼写正确，且令牌权限勾了 projects`
        );
      }
      throw e;
    }
  },

  fileUrl(cfg, path) {
    return `https://gitee.com/${cfg.owner}/${cfg.repo}/blob/${cfg.branch || 'master'}/${path}`;
  }
};

/* 文本 → base64（UTF-8 安全） */
function textToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(blob);
  });
}

/* base64 → UTF-8 文本（Gitee 返回的 content 可能是带换行的 base64） */
function b64ToUtf8(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}
