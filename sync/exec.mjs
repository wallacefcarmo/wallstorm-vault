// Execucao segura de comandos externos (git e sf), sem interpolacao em shell.
// No Windows, sf e um .cmd: o Node 22+ rejeita execFile direto em .cmd (EINVAL), entao
// passamos por cmd.exe /d /s /c com windowsVerbatimArguments e quoting explicito por argumento.
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const quoteWin = (a) => {
  const s = String(a);
  if (/[\r\n\0"]/.test(s)) throw new Error('Argumento invalido para execucao no Windows.');
  return `"${s.replace(/(\\+)$/, '$1$1')}"`;
};

export const sfCmd = (args) => {
  const list = args.map(String);
  if (process.platform === 'win32') {
    const cmdLine = `"${['sf', ...list].map(quoteWin).join(' ')}"`;
    return { file: 'cmd.exe', args: ['/d', '/s', '/c', cmdLine], opts: { windowsVerbatimArguments: true } };
  }
  return { file: 'sf', args: list, opts: {} };
};

export const git = (args, opts = {}) => {
  const out = execFileSync('git', args.map(String), { encoding: 'utf8', ...opts });
  return typeof out === 'string' ? out.trim() : out;
};

export const gitNoDir = (cwd) => (args, opts = {}) => git(args, { cwd, ...opts });

export const sfSync = (args, opts = {}) => {
  const c = sfCmd(args);
  return execFileSync(c.file, c.args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...c.opts, ...opts });
};

export const sfSpawnSync = (args, opts = {}) => {
  const c = sfCmd(args);
  return spawnSync(c.file, c.args, { ...c.opts, ...opts });
};

// Traduz a falha do `sf` em uma linha que diz o que fazer (sem despejar a pilha do Node no log).
export const explicarErroSf = (e, org) => {
  let msg = '';
  try {
    const j = JSON.parse(e.stdout);
    msg = String(j.message ?? '');
  } catch {}
  if (/No authorization information found/i.test(msg)) {
    return `Sem login no sf para a org "${org}". Rode: sf org login web -a ${org} (sandbox, servidor sem tela: docs/instalacao.md)`;
  }
  if (!msg) {
    if (e.code === 'ENOENT' || !String(e.stdout ?? '').trim()) return 'O sf CLI nao respondeu. Ele precisa estar instalado e no PATH. Confira com: sf --version';
    return 'O sf falhou sem explicar o motivo. Confira com: sf org list';
  }
  const limpa = msg.replace(/\s+/g, ' ').replace(/00D[A-Za-z0-9]{12,15}(?:!|%21)[A-Za-z0-9._]+|5Aep[A-Za-z0-9._!%]{20,}|force:\/\/\S+/gi, '***').trim();
  return `Falha no sf: ${limpa.slice(0, 300)}`;
};

export const sfJson = async (args, opts = {}) => {
  const c = sfCmd(args);
  try {
    const { stdout } = await execFileAsync(c.file, c.args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...c.opts, ...opts });
    return JSON.parse(stdout);
  } catch (e) {
    let msg = e.message;
    try {
      const j = JSON.parse(e.stdout);
      msg = j.message ?? j[0]?.message ?? msg;
    } catch {}
    throw new Error(String(msg).split(/\r?\n/)[0]);
  }
};
