'use strict';
/* Liga o funcionamento offline (sw.js) quando a página vem de um site
   (GitHub Pages). Abrindo o index.html direto do disco não faz nada. */
(() => {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  const avisarNovaVersao = sw => {
    if (document.getElementById('nova-versao')) return;
    const el = document.createElement('div');
    el.id = 'nova-versao'; el.className = 'toast ok nova-versao';
    el.innerHTML = 'Nova versão das Fichas de Atendimento disponível. <button class="btn peq">Atualizar agora</button>';
    el.querySelector('button').onclick = () => sw.postMessage('atualizar');
    document.getElementById('toasts').append(el);
  };
  let recarregando = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!recarregando) { recarregando = true; location.reload(); } });
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      if (reg.waiting && navigator.serviceWorker.controller) avisarNovaVersao(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const novo = reg.installing;
        novo?.addEventListener('statechange', () => {
          if (novo.state === 'installed' && navigator.serviceWorker.controller) avisarNovaVersao(novo);
        });
      });
      // Confere se há versão nova a cada hora, com a página aberta.
      setInterval(() => reg.update().catch(() => {}), 3600e3);
    } catch (e) { console.warn('Modo offline indisponível:', e); }
  });
})();
