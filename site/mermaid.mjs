// Diagramas Mermaid servidos pelo próprio portal, sem CDN. Roda no build (Dockerfile), depois do
// clone do Quartz. Os arquivos da biblioteca vão para quartz/static/mermaid (ver Dockerfile).
// Uso: node mermaid.mjs [pasta do Quartz]
import fs from 'node:fs';
import path from 'node:path';

const raiz = path.resolve(process.argv[2] ?? '.');
const trocar = (rel, de, para, aplicado) => {
  const f = path.join(raiz, rel);
  const txt = fs.readFileSync(f, 'utf8');
  if (aplicado(txt)) return; // ja aplicado
  if (!de.test(txt)) throw new Error(`mermaid.mjs: trecho esperado nao encontrado em ${rel} (versao do Quartz mudou?)`);
  fs.writeFileSync(f, txt.replace(de, para));
  console.log(`mermaid.mjs: ${rel} ajustado`);
};

// Endereco montado em tempo de execucao: o esbuild do Quartz nao tenta embutir a biblioteca.
trocar(
  'quartz/components/scripts/mermaid.inline.ts',
  /"https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/mermaid\/[^"]+"/,
  'new URL("/static/mermaid/mermaid.esm.min.mjs", location.origin).href',
  (txt) => txt.includes('/static/mermaid/'),
);

// Sem o CDN, o navegador tambem nao precisa abrir conexao com ele em toda pagina.
trocar(
  'quartz/components/Head.tsx',
  /[ \t]*<link rel="preconnect" href="https:\/\/cdnjs\.cloudflare\.com"[^>]*\/>\n/,
  '',
  (txt) => !txt.includes('cdnjs.cloudflare.com'),
);
