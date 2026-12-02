/* 极简存储层：扩展里走 chrome.storage，直接用 file:// 打开时退回 localStorage（便于本地预览） */
const Store = {
  _hasChrome() {
    return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  },
  async get(keys) {
    if (this._hasChrome()) return chrome.storage.local.get(keys);
    const list = [].concat(keys);
    const out = {};
    for (const k of list) {
      const v = localStorage.getItem('gn:' + k);
      if (v !== null) out[k] = JSON.parse(v);
    }
    return out;
  },
  async set(obj) {
    if (this._hasChrome()) return chrome.storage.local.set(obj);
    for (const [k, v] of Object.entries(obj)) localStorage.setItem('gn:' + k, JSON.stringify(v));
  },
  async remove(keys) {
    if (this._hasChrome()) return chrome.storage.local.remove(keys);
    for (const k of [].concat(keys)) localStorage.removeItem('gn:' + k);
  }
};

const DEFAULT_CONFIG = {
  owner: '',
  repo: '',
  branch: 'master',
  token: '',
  dir: 'notes',
  imgDir: 'assets'
};
