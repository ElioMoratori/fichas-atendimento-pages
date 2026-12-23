'use strict';
/* ══════════════════════════════════════════════════════════════
   IMPRESSÃO — ficha de atendimento em A4 retrato (css/impressao.css).
   Monta o HTML na própria página (sem iframe), mostra a
   pré-visualização e manda para a impressora. Cabeçalho, dados do
   paciente e assinatura têm tamanho fixo; só o conteúdo clínico
   (SOAP, sinais vitais e adendos) usa o tamanho ajustável --fs.
   Cada ficha é uma tabela: o rodapé de dados sensíveis (LGPD) se
   repete no pé de todas as páginas que ela ocupar.
══════════════════════════════════════════════════════════════ */
const Impressao = (() => {
  const MM = 96 / 25.4;
  const LARGURA = 210;

  const logoSrc = cfg => cfg.imp.logo ? (cfg.imp.logoImg || 'img/logo-sus.webp') : '';
  const cidadeUF = u => [u.cidade, u.uf].filter(Boolean).join(' - ');
  const registro = pr => [pr?.conselho && pr?.reg ? `${pr.conselho} ${pr.reg}` : pr?.reg, pr?.uf].filter(Boolean).join('/');
  const profTxt = pr => [pr?.nome, registro(pr), pr?.esp].filter(Boolean).join(' · ');

  /* Sinais vitais preenchidos → [[rótulo, valor]], com IMC calculado. */
  function vitais(o, nasc, ref) {
    o = o || {};
    const out = [];
    if (o.pas || o.pad) out.push(['PA', `${o.pas || '—'} × ${o.pad || '—'} mmHg`]);
    for (const v of VITAIS) {
      if (v.k === 'pas' || v.k === 'pad' || !String(o[v.k] ?? '').trim()) continue;
      let val = `${o[v.k]} ${v.un}`;
      if (v.k === 'glic' && o.glicTipo) val += ` (${TIPOS_GLICEMIA[o.glicTipo] || o.glicTipo})`;
      out.push([v.rot, val]);
    }
    const i = imc(o.peso, o.altura);
    if (i != null) out.push(['IMC', `${String(i).replace('.', ',')} kg/m² — ${classeIMC(i, anosCompletos(nasc, ref))}`]);
    return out;
  }

  function cab(cfg) {
    const u = cfg.unidade, l = logoSrc(cfg);
    const inf1 = [u.cnes ? 'CNES ' + u.cnes : '', u.equipe ? 'Equipe ' + u.equipe : '', u.tel ? 'Tel. ' + u.tel : ''].filter(Boolean).join(' · ');
    const inf2 = [u.end, cidadeUF(u)].filter(Boolean).join(' — ');
    return `<header class="cab">${l ? `<img src="${esc(l)}" alt="">` : ''}
      <div class="txt"><div class="un">${esc(u.nome || 'Unidade de Saúde')}</div>
      ${inf1 ? `<div class="inf">${esc(inf1)}</div>` : ''}${inf2 ? `<div class="inf">${esc(inf2)}</div>` : ''}</div>
      <div class="tag"><b>Ficha de atendimento</b>Registro clínico — SOAP</div></header>`;
  }

  function blocoPac(p, ref) {
    const det = [
      p.nasc ? `Nasc.: ${fmtData(p.nasc)} (${idade(p.nasc, ref)})` : '',
      p.sexo ? `Sexo: ${SEXO[p.sexo] || p.sexo}` : '',
      p.cns ? 'CNS ' + fmtCNS(p.cns) : '', p.cpf ? 'CPF ' + fmtCPF(p.cpf) : '',
    ].filter(Boolean);
    return `<div class="caixa pac"><div class="rot">Paciente</div>
      <div class="nome">${esc(p.nomeSocial ? `${p.nomeSocial} (nome social) — ${p.nome}` : p.nome)}</div>
      ${det.length ? `<div class="det">${esc(det.join('  ·  '))}</div>` : ''}
      ${p.mae ? `<div class="det">Mãe: ${esc(p.mae)}</div>` : ''}
      ${p.alergias ? `<div class="alg">Alergias: ${esc(p.alergias)}</div>` : ''}</div>`;
  }

  function secao(letra, titulo, corpo) {
    return `<section class="soap"><div class="letra">${letra}</div><div class="cont"><div class="tit">${titulo}</div>${corpo || '<div class="vazio">—</div>'}</div></section>`;
  }

  /* Uma ficha (um atendimento, com seus adendos). */
  function fichaHTML(cfg, p, at, adendos, nota) {
    const s = at.soap || {}, o = s.o || {};
    const vs = vitais(o, p.nasc, at.dataHora);
    const fin = at.status === 'finalizado';
    const meta = [
      ['Data e hora', fmtLocal(at.dataHora)], ['Tipo de atendimento', at.tipo],
      ['Profissional', profTxt(at.prof) || '—'], ['Registro', fin ? `Finalizado em ${fmtDataHora(at.finalizadoEm)}${at.versao > 1 ? ` · versão ${at.versao}` : ''}` : 'RASCUNHO — não finalizado'],
    ];
    const ad = (adendos || []).map(a => `<div class="adendo"><div class="ad-cab">Adendo — ${esc(fmtDataHora(a.finalizadoEm || a.criadoEm))} — ${esc(profTxt(a.prof))}</div>
      <div class="txt">${escNL(a.texto)}</div>${a.hash ? `<div class="hash">Integridade: ${esc(a.hash.slice(0, 16))}</div>` : ''}</div>`).join('');
    const corpo = `${cab(cfg)}${blocoPac(p, at.dataHora)}
      <div class="meta">${meta.map(([r, v]) => `<div><span class="rot">${r}</span>${esc(v)}</div>`).join('')}</div>
      ${nota ? `<div class="nota">${esc(nota)}</div>` : ''}
      ${at.motivo ? `<div class="nota">Retificação da versão ${at.versao - 1}. Motivo: ${esc(at.motivo)}</div>` : ''}
      <div class="clinico">
        ${secao('S', 'Subjetivo', s.s ? `<div class="txt">${escNL(s.s)}</div>` : '')}
        ${secao('O', 'Objetivo', (vs.length ? `<table class="vitais"><tbody>${vs.map(([r, v]) => `<tr><th>${esc(r)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>` : '') + (o.texto ? `<div class="txt">${escNL(o.texto)}</div>` : ''))}
        ${secao('A', 'Avaliação', (s.a ? `<div class="txt">${escNL(s.a)}</div>` : '') + (s.cid || s.ciap ? `<div class="cods">${s.cid ? `<span><b>CID-10:</b> ${esc(s.cid)}</span>` : ''}${s.ciap ? `<span><b>CIAP-2:</b> ${esc(s.ciap)}</span>` : ''}</div>` : ''))}
        ${secao('P', 'Plano', s.p ? `<div class="txt">${escNL(s.p)}</div>` : '')}
        ${ad ? `<div class="adendos">${ad}</div>` : ''}
      </div>
      <div class="ass"><div class="data">${esc(cidadeUF(cfg.unidade) ? cidadeUF(cfg.unidade) + ', ' : '')}${esc(fmtData(at.dataHora))}
          ${fin && at.hash ? `<div class="hash">Código de integridade (SHA-256): ${esc(at.hash.slice(0, 32))}<br>${esc(at.hash.slice(32))}</div>` : ''}</div>
        <div class="linha"><b>${esc(at.prof?.nome || cfg.prof.nome || 'Profissional')}</b>${registro(at.prof || cfg.prof) ? `<br>${esc(registro(at.prof || cfg.prof))}` : ''}${(at.prof || cfg.prof).esp ? `<br>${esc((at.prof || cfg.prof).esp)}` : ''}</div></div>`;
    return `<table class="ficha${fin ? '' : ' rascunho'}"><tfoot><tr><td><div class="rod">Documento com dados pessoais sensíveis de saúde (LGPD — Lei 13.709/2018, art. 5º, II, e art. 11). Uso restrito à finalidade de cuidado em saúde; sigilo profissional (CFM).</div></td></tr></tfoot>
      <tbody><tr><td>${corpo}</td></tr></tbody></table>`;
  }

  /* o = { cfg, pac, fichas: [{ at, adendos, nota }], fonte, tamanho, folhaNova } */
  function montar(o) {
    const m = Number(o.cfg.imp.margem) || 12;
    const corpo = o.fichas.map(f => fichaHTML(o.cfg, o.pac, f.at, f.adendos, f.nota)).join('');
    const estilo = `--fonte:${fonteCSS(o.fonte)};--fs:${Number(o.tamanho) || 10.5}pt;--m:${m}mm`;
    return {
      html: `<div class="mp mp-ficha${o.folhaNova ? ' folha-nova' : ''}" style="${esc(estilo)}"><div class="folha">${corpo}</div></div>`,
      pagina: `@page{size:210mm 297mm;margin:${m}mm}`,
    };
  }

  async function esperarRecursos(el) {
    await Promise.all(Array.from(el.querySelectorAll('img')).map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
    try { await document.fonts.ready; } catch {}
  }

  function previa(caixa, o) {
    const { html } = montar(o);
    caixa.innerHTML = `<div class="previa-medida"><div class="previa-escala">${html}</div></div>`;
    const med = caixa.firstChild, esc_ = med.firstChild;
    const ajustar = () => {
      const larg = LARGURA * MM;
      const k = Math.min(1, (caixa.clientWidth - 28) / larg);
      esc_.style.width = larg + 'px';
      esc_.style.transform = `scale(${k})`;
      med.style.height = esc_.scrollHeight * k + 'px';
      med.style.width = larg * k + 'px';
    };
    ajustar();
    esperarRecursos(esc_).then(ajustar);
  }

  async function imprimir(o) {
    const { html, pagina } = montar(o);
    const area = $('#area-impressao');
    area.innerHTML = html;
    $('#estilo-pagina').textContent = pagina;
    await esperarRecursos(area);
    await new Promise(r => setTimeout(r, 60));
    window.print();
    // Nada de dado clínico fica no DOM depois da impressão.
    setTimeout(() => { area.innerHTML = ''; }, 500);
  }

  return { montar, previa, imprimir, vitais, profTxt, registro };
})();
