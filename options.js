const fields = ['owner', 'repo', 'branch', 'token', 'dir', 'imgDir'];

function readForm() {
  const cfg = {};
  for (const f of fields) cfg[f] = document.getElementById(f).value.trim();
  cfg.branch = cfg.branch || 'master';
  cfg.dir = (cfg.dir || 'notes').replace(/^\/+|\/+$/g, '');
  cfg.imgDir = (cfg.imgDir || 'assets').replace(/^\/+|\/+$/g, '');
  return cfg;
}

function fillForm(cfg) {
  for (const f of fields) document.getElementById(f).value = cfg[f] || '';
}

function msg(text, type) {
  const el = document.getElementById('msg');
  el.textContent = text;
  el.className = type || '';
}

async function init() {
  const { gitee } = await Store.get(['gitee']);
  fillForm({ ...DEFAULT_CONFIG, ...(gitee || {}) });

  document.getElementById('save').addEventListener('click', async () => {
    const cfg = readForm();
    if (!cfg.owner || !cfg.repo || !cfg.token) {
      msg('仓库所有者和仓库名、令牌都要填', 'bad');
      return;
    }
    await Store.set({ gitee: cfg });
    msg('已保存', 'ok');
  });

  document.getElementById('test').addEventListener('click', async () => {
    const cfg = readForm();
    if (!cfg.owner || !cfg.repo || !cfg.token) {
      msg('先填完再测试', 'bad');
      return;
    }
    msg('测试中…');
    try {
      const info = await Gitee.test(cfg);
      msg(`连接成功：${info.full_name || cfg.owner + '/' + cfg.repo}`, 'ok');
    } catch (e) {
      msg('失败：' + e.message, 'bad');
    }
  });
}

init();
