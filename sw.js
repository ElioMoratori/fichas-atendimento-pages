'use strict';
/* ════════════════════════════════════════════════════════════
   Funcionamento offline (só quando a página vem de um site, como o
   GitHub Pages; abrindo o index.html direto ele não é usado).
   • Na instalação guarda todos os arquivos do programa.
   • Depois responde sempre da cópia guardada (abre sem internet) e,
     se houver internet, busca a versão nova por trás e atualiza a
     cópia para a próxima abertura.
   • Ao mudar VERSAO, a página avisa "Nova versão disponível".
   Os dados dos pacientes NÃO passam por aqui: ficam cifrados no navegador.
════════════════════════════════════════════════════════════ */
const VERSAO = 'fichas-atendimento-v1';
const ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css', 'css/fontes.css', 'css/impressao.css',
  'js/util.js', 'js/cripto.js', 'js/dados.js', 'js/padrao.js', 'js/impressao.js', 'js/app.js', 'js/offline.js',
  'img/logo-sus.webp', 'img/icone-192.png', 'img/icone-512.png', 'img/icone-maskable-512.png', 'img/apple-touch-icon.png',
  'fontes/UbuntuSans.ttf', 'fontes/OpenSans-Regular.ttf', 'fontes/OpenSans-Bold.ttf',
  'fontes/Lato-Regular.ttf', 'fontes/Lato-Bold.ttf', 'fontes/NotoSans-Regular.ttf', 'fontes/NotoSans-Bold.ttf',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSAO) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'atualizar') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSAO);
    // Navegação: qualquer endereço do programa abre o index.html guardado.
    const chave = req.mode === 'navigate' ? 'index.html' : req;
    const guardado = await cache.match(chave, { ignoreSearch: true });
    const daRede = fetch(req).then(r => {
      if (r.ok && r.type === 'basic') cache.put(chave, r.clone());
      return r;
    }).catch(() => null);
    if (guardado) { e.waitUntil(daRede); return guardado; }
    return (await daRede) || new Response('Sem conexão e sem cópia guardada deste arquivo.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  })());
});
