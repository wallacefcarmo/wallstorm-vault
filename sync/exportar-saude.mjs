// Exporta a ultima medicao de saude (sync/.state/saude.json) em CSV e JSON, para planilha ou outra ferramenta.
// So le o arquivo local: nao consulta a org e nao publica nada no site.
// Uso: node exportar-saude.mjs [--pasta=destino] [--separador=;|,] [--com-acesso]
// --com-acesso inclui licencas, perfis e permissoes (dado restrito), em arquivos com "(restrito)" no nome.
import fs from 'node:fs';
import path from 'node:path';

import { cfg, caminho, ROOT, STATE } from './config.mjs';

const falha = (msg) => {
  console.error(msg);
  process.exit(1);
};

let pasta = path.join(STATE, 'export');
let sep = ';';
let comAcesso = false;
for (const a of process.argv.slice(2)) {
  if (a.startsWith('--pasta=') && a.length > 8) pasta = path.resolve(process.env.INIT_CWD ?? process.cwd(), a.slice(8));
  else if (a === '--separador=;' || a === '--separador=,') sep = a.slice(-1);
  else if (a === '--com-acesso') comAcesso = true;
  else falha(`Opcao invalida: ${a}\nUso: node exportar-saude.mjs [--pasta=destino] [--separador=;|,] [--com-acesso]`);
}

// Dado da org nunca em pasta que vai para o git: dentro do repositorio da ferramenta (fora do estado, ignorado) ou do site.
const real = (p) => {
  if (fs.existsSync(p)) return fs.realpathSync.native(p);
  const pai = path.dirname(p);
  return pai === p ? p : path.join(real(pai), path.basename(p));
};
const dentro = (base, alvo) => {
  const r = path.relative(real(base), real(alvo));
  return r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r);
};
const versionadas = [ROOT, ...(cfg.site?.dir ? [caminho(cfg.site.dir)] : [])];
if (!dentro(STATE, pasta) && versionadas.some((base) => dentro(base, pasta)))
  falha(`${pasta} fica dentro do repositorio da ferramenta ou do site: os dados da org poderiam ser versionados.\nUse uma pasta fora deles, ou deixe o padrao (${path.join(STATE, 'export')}).`);

const origem = path.join(STATE, 'saude.json');
if (!fs.existsSync(origem)) falha(`Sem medicao em ${origem}: rode "npm run saude" antes.`);
const saude = JSON.parse(fs.readFileSync(origem, 'utf8'));

// Texto com = + - @ (ou tab/CR) no comeco viraria formula na planilha: ganha um apostrofo na frente. O mesmo vale depois
// de ; , tab ou quebra de linha, que abrem celula nova se o arquivo for lido com outro separador.
const celula = (v) => {
  if (v == null) return '';
  let t;
  if (typeof v === 'boolean') t = v ? 'sim' : 'não';
  else if (typeof v === 'number') t = sep === ';' ? String(v).replace('.', ',') : String(v);
  else t = String(v).replace(/(^|[;,\t\r\n]"*)(?=[=+\-@\t\r])/g, "$1'");
  const aspas = typeof v === 'number' ? t.includes(sep) : /[;,\t"\r\n]/.test(t);
  return aspas ? `"${t.replace(/"/g, '""')}"` : t;
};
const pct = (parte, total) => (total > 0 && parte != null ? Math.round((parte / total) * 1000) / 10 : null);
const cobertura = (x) => pct(x.cobertas, (x.cobertas ?? 0) + (x.descobertas ?? 0));

// apaga antes e cria com 'wx': arquivo novo com permissao 600, sem seguir link simbolico que ja esteja ali
const gravar = (nome, dados) => {
  const arq = path.join(pasta, nome);
  fs.rmSync(arq, { force: true });
  fs.writeFileSync(arq, dados, { mode: 0o600, flag: 'wx' });
  return nome;
};
const csv = (nome, colunas, linhas) => gravar(nome, '\uFEFF' + [colunas, ...linhas].map((l) => l.map(celula).join(sep)).join('\r\n') + '\r\n');

// as mensagens de erro do sf podem trazer usuario, URL da org ou Id: nao saem na exportacao
for (const v of Object.values(saude.objetos ?? {})) {
  if (v.erro) v.erro = 'erro na medição';
  for (const c of Object.keys(v.erros ?? {})) v.erros[c] = 'erro na contagem';
}
const objetos = Object.entries(saude.objetos ?? {});
const aut = saude.automacao ?? {};

const limites = [
  ...Object.values(saude.limites ?? {}).map((l) => ['org', l.rotulo, l.usado, l.max, pct(l.usado, l.max)]),
  ...objetos.flatMap(([o, v]) => Object.entries(v.limites ?? {}).map(([tipo, l]) => [o, tipo, l.usado, l.max, pct(l.usado, l.max)])),
];
const semMedicao = (v) => (v.existe === false ? 'não existe na org' : v.erro);
const campos = objetos.flatMap(([o, v]) => [
  ...(semMedicao(v) ? [[o, null, null, null, null, null, null, semMedicao(v)]] : []),
  ...Object.entries(v.campos ?? {}).map(([c, m]) => [o, c, m.tipo, v.total, m.preenchidos, pct(m.preenchidos, v.total), m.criado, m.caixa ? 'medido (marcados)' : 'medido']),
  ...(v.naoMedidos ?? []).map((n) => [o, n.campo, null, v.total, null, null, null, `não medido: ${n.motivo}`]),
  ...Object.keys(v.erros ?? {}).map((c) => [o, c, null, v.total, null, null, null, 'erro na contagem']),
]);

// apaga restritos de uma exportacao anterior, para nao sobrarem numa pasta que sera compartilhada
const RESTRITOS = ['licencas', 'perfis', 'permsets', 'permissoes', 'modificar-tudo'].map((n) => `saude-acesso-${n} (restrito).csv`);
const JSON_RESTRITO = 'saude-exportada (restrito).json';
fs.mkdirSync(pasta, { recursive: true });
for (const n of [...RESTRITOS, JSON_RESTRITO]) fs.rmSync(path.join(pasta, n), { force: true });

const feitos = [
  csv('saude-limites.csv', ['escopo', 'limite', 'usado', 'maximo', 'pct'], limites),
  csv('saude-campos.csv', ['objeto', 'campo', 'tipo', 'registros', 'preenchidos', 'pct', 'criado', 'medicao'], campos),
  csv('saude-flows.csv', ['nome', 'tipo', 'ativo', 'gatilho', 'objeto', 'alterado', 'versoes'],
    (aut.flows ?? []).map((f) => [f.nome, f.tipo, f.ativo, f.gatilho, f.objeto, f.alterado, f.versoes])),
  csv('saude-triggers.csv', ['nome', 'objeto', 'ativo', 'api', 'linhas_cobertas', 'linhas_descobertas', 'cobertura_pct'],
    (aut.triggers ?? []).map((t) => [t.nome, t.objeto, t.ativo, t.api, t.cobertas, t.descobertas, cobertura(t)])),
  csv('saude-workflow-rules.csv', ['objeto', 'regras'], Object.entries(aut.workflowRules ?? {})),
  csv('saude-classes.csv', ['nome', 'api', 'ativa', 'tamanho', 'linhas_cobertas', 'linhas_descobertas', 'cobertura_pct'],
    (saude.codigo?.classes ?? []).map((c) => [c.nome, c.api, c.ativa, c.tamanho, c.cobertas, c.descobertas, cobertura(c)])),
  csv('saude-jobs-com-falha.csv', ['classe', 'tipo', 'status', 'jobs', 'erros'],
    (saude.erros?.jobs ?? []).map((j) => [j.classe, j.tipo, j.status, j.jobs, j.erros])),
  csv('saude-jobs-agendados.csv', ['nome', 'tipo', 'estado', 'proxima', 'anterior'],
    (saude.erros?.agendados ?? []).map((j) => [j.nome, j.tipo, j.estado, j.proxima, j.anterior])),
];

const { acesso, ...semAcesso } = saude;
feitos.push(gravar('saude-exportada.json', JSON.stringify(semAcesso, null, 2) + '\n'));

if (comAcesso && acesso) {
  const [licencas, perfis, permsets, permissoes, modificarTudo] = RESTRITOS;
  feitos.push(
    gravar(JSON_RESTRITO, JSON.stringify(saude, null, 2) + '\n'),
    csv(licencas, ['tipo', 'licenca', 'total', 'usadas', 'usuarios_ativos', 'sem_login_90d'], [
      ...(acesso.licencas ?? []).map((l) => ['usuário', l.nome, l.total, l.usadas, null, null]),
      ...(acesso.licencasPs ?? []).map((l) => ['permission set', l.nome, l.total, l.usadas, null, null]),
      ...Object.entries(acesso.porLicenca ?? {}).map(([nome, u]) => ['atividade', nome, null, null, u.ativos, u.semLogin]),
    ]),
    csv(perfis, ['perfil', 'licenca', 'customizado', 'usuarios_ativos'],
      (acesso.perfis ?? []).map((p) => [p.nome, p.licenca, p.customizado, p.ativos])),
    csv(permsets, ['api', 'rotulo', 'sessao', 'atribuicao_direta', 'via_grupo'],
      (acesso.permsets ?? []).map((p) => [p.api, p.rotulo, p.sessao, p.ativos, p.viaGrupo])),
    csv(permissoes, ['permissao', 'usuarios_ativos', 'origem', 'tipo_origem', 'pacote', 'usuarios_na_origem'],
      Object.entries(acesso.poderes ?? {}).flatMap(([nome, p]) =>
        (p.origens?.length ? p.origens : [{}]).map((o) => [nome, p.ativos, o.origem, o.tipo, o.pacote, o.ativos]))),
    csv(modificarTudo, ['origem', 'tipo_origem', 'pacote', 'objetos', 'usuarios_ativos'],
      (acesso.modificarTudo ?? []).map((m) => [m.origem, m.tipo, m.pacote, m.objetos, m.ativos])),
  );
}

console.log(`OK medicao de ${saude.geradoEm} (${saude.org}): ${feitos.length} arquivos em ${pasta}`);
if (comAcesso && acesso) console.log('Atencao: inclui dados de acesso (restritos). Nao compartilhe nem versione esses arquivos.');
