'use strict';
/* ══════════════════════════════════════════════════════════════
   APP — telas: bloqueio, Atendimento (pacientes, ficha SOAP,
   histórico), Modelos, Privacidade/LGPD e Ajustes.
   Tudo salva sozinho, cifrado (dados.js).
══════════════════════════════════════════════════════════════ */
const E = { secao: 'atender', pacId: null, aba: 'atual', busca: '', buscaHist: '', ordem: 'desc', arquivados: false, abertos: new Set(), audPac: '' };
const pac = () => E.pacId ? Dados.obter('pacientes', E.pacId) : null;
const nomeExib = p => p ? (p.nomeSocial || p.nome) : '';

function mesclar(a, b) {
  const o = { ...a };
  for (const k in b || {}) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' ? mesclar(a[k], b[k]) : b[k];
  return o;
}
const cfg = () => mesclar(CONFIG_PADRAO, Dados.obter('config', 'cfg') || {});
function salvarCfg(c) { Dados.salvar('config', { ...c, id: 'cfg' }); renderTopo(); }
const minutosBloqueio = () => Math.min(120, Math.max(1, Number(cfg().seg.bloqueioMin) || 10));

/* ═════════ Trilha de auditoria (cifrada, só acréscimo) ═════════ */
const jaAuditado = new Set();
function auditar(acao, x = {}) {
  if (!Dados.desbloqueado) return;
  try {
    Dados.salvar('auditoria', { acao, pacienteId: x.pacienteId || '', atendimentoId: x.atendimentoId || '', detalhe: x.detalhe || '',
      usuario: Impressao.profTxt(cfg().prof) || 'profissional não configurado' });
  } catch (e) { console.error(e); }
}
/* Registra uma vez por sessão desbloqueada (ex.: abrir a mesma ficha várias vezes). */
function auditarUmaVez(chave, acao, x) { if (jaAuditado.has(chave)) return; jaAuditado.add(chave); auditar(acao, x); }

/* ═════════ Início ═════════ */
(async function iniciar() {
  ligarEventosFixos();
  try {
    if (!window.crypto?.subtle) throw new Error('Este navegador não oferece a criptografia necessária (Web Crypto). Use o Google Chrome ou o Microsoft Edge atualizados.');
    await Dados.preparar();
  } catch (e) {
    $('#bl-corpo').innerHTML = `<p class="sub" style="color:var(--verm)"><b>Não foi possível abrir.</b><br>${esc(e.message)}</p>`;
    return;
  }
  Dados.pedirSenha = pedirSenhaArquivo;
  Dados.on('estado', renderEstado);
  Dados.on('atualizado', () => {
    if (!Dados.desbloqueado) return;
    renderTopo(); renderLista();
    if (!$('#principal').contains(document.activeElement) || document.activeElement === $('#principal')) renderPrincipal();
  });
  Dados.on('bloquearOutras', motivo => bloquear(motivo === 'senha trocada' ? 'A senha mestra foi trocada em outra aba.' : 'Bloqueado em outra aba.', true));
  mostrarBloqueio();
})();

/* ═════════ Bloqueio ═════════ */
let tentativas = 0;
function forcaSenha(s) {
  let p = 0;
  if (s.length >= 10) p++; if (s.length >= 14) p++; if (s.length >= 18) p++;
  if (/[a-z]/.test(s) && /[A-Z]/.test(s)) p++; if (/\d/.test(s)) p++; if (/[^A-Za-z0-9]/.test(s)) p++;
  return Math.min(5, p);
}
function medidorForca(campo, barra) {
  campo.addEventListener('input', () => {
    const f = forcaSenha(campo.value);
    barra.style.width = (f / 5 * 100) + '%';
    barra.style.background = ['#b42318', '#b42318', '#9a5b00', '#9a5b00', '#18794e', '#18794e'][f];
  });
}
function mostrarBloqueio(msg) {
  $('#bloqueio').hidden = false;
  document.body.classList.add('travado');
  const corpo = $('#bl-corpo');
  if (!Dados.temCofre) {
    corpo.innerHTML = `<p class="sub">Primeiro uso neste navegador: crie a <b>senha mestra</b>.</p>
      <form id="bl-form" autocomplete="off">
        <div class="alerta"><b>Guarde esta senha em lugar seguro.</b> Pacientes, fichas, arquivos da pasta de dados e backups são cifrados com ela.
          <b>Sem a senha, os dados não podem ser recuperados</b> — por ninguém.</div>
        <label>Senha mestra (mínimo 10 caracteres; prefira uma frase)<input type="password" id="bl-s1" autocomplete="new-password" minlength="10" required></label>
        <div class="forca"><i id="bl-forca"></i></div>
        <label>Repita a senha<input type="password" id="bl-s2" autocomplete="new-password" required></label>
        <label class="chk"><input type="checkbox" id="bl-ciente" required> Entendi: se eu esquecer a senha, os dados ficam inacessíveis.</label>
        <div class="erro" id="bl-erro"></div>
        <button class="btn primario largo" type="submit" id="bl-ok">Criar senha e entrar</button>
      </form>`;
    medidorForca($('#bl-s1'), $('#bl-forca'));
  } else {
    corpo.innerHTML = `<p class="sub">${esc(msg || 'Programa bloqueado.')}<br>Digite a senha mestra para continuar.</p>
      <form id="bl-form" autocomplete="off">
        <label>Senha mestra<input type="password" id="bl-s1" autocomplete="current-password" required></label>
        <div class="erro" id="bl-erro"></div>
        <button class="btn primario largo" type="submit" id="bl-ok">Desbloquear</button>
        <p class="dica">Esqueceu a senha? Não há recuperação: os dados cifrados só abrem com ela. Veja o <b>LEIA-ME.md</b>.</p>
      </form>`;
  }
  $('#bl-form').addEventListener('submit', async e => {
    e.preventDefault();
    const s1 = $('#bl-s1').value, erro = $('#bl-erro'), ok = $('#bl-ok');
    erro.textContent = '';
    if (!Dados.temCofre) {
      if (s1.length < 10) return erro.textContent = 'Use pelo menos 10 caracteres.';
      if (s1 !== $('#bl-s2').value) return erro.textContent = 'As senhas não são iguais.';
      if (forcaSenha(s1) < 2) return erro.textContent = 'Senha fraca demais: aumente o tamanho ou misture letras, números e símbolos.';
    }
    ok.disabled = true; ok.textContent = 'Verificando…';
    try {
      if (!Dados.temCofre) await Dados.criarCofre(s1);
      else if (!(await Dados.desbloquear(s1))) {
        tentativas++;
        const espera = tentativas >= 3 ? Math.min(30, 2 ** (tentativas - 2)) : 0;
        erro.textContent = 'Senha incorreta.' + (espera ? ` Aguarde ${espera} s.` : '');
        $('#bl-s1').value = '';
        setTimeout(() => { ok.disabled = false; ok.textContent = 'Desbloquear'; $('#bl-s1').focus(); }, espera * 1000);
        return;
      }
    } catch (e2) { erro.textContent = 'Erro: ' + e2.message; ok.disabled = false; ok.textContent = 'Tentar de novo'; return; }
    tentativas = 0;
    aoDesbloquear();
  });
  setTimeout(() => $('#bl-s1')?.focus(), 30);
}

function aoDesbloquear() {
  jaAuditado.clear();
  if (!Dados.obter('config', 'cfg')) {
    Dados.salvar('config', clonar(CONFIG_PADRAO));
    if (!Dados.listar('modelos').length) MODELOS_INICIAIS.forEach(m => Dados.salvar('modelos', clonar(m)));
  }
  auditar('desbloqueou o programa');
  $('#bloqueio').hidden = true; $('#bl-corpo').innerHTML = '';
  document.body.classList.remove('travado');
  ultimaAtividade = Date.now();
  renderEstado(Dados.estado); renderTopo(); renderLista(); renderPrincipal();
  if (Dados.falhasLeitura) aviso(`${Dados.falhasLeitura} registro(s) não puderam ser decifrados.`, 'erro');
  avisoPuxado();
}

/* Apaga da tela tudo o que for dado clínico ou pessoal. */
function limparTela() {
  $$('dialog[open]').forEach(d => d.close());
  ['#principal', '#lista-pac', '#area-impressao', '#previa-caixa', '#dlg-corpo', '#imp-itens', '#lateral-rodape'].forEach(s => { $(s).innerHTML = ''; });
  $('#form-paciente').reset(); $('#busca').value = '';
  $('#topo-unidade').textContent = 'Fichas de Atendimento'; $('#topo-prof').textContent = '';
  Object.assign(E, { secao: 'atender', pacId: null, aba: 'atual', busca: '', buscaHist: '', abertos: new Set(), audPac: '' });
}
let bloqueando = false;
async function bloquear(motivo, deOutraAba) {
  if (!Dados.desbloqueado || bloqueando) return;
  bloqueando = true;
  try {
    gravarAt();
    auditar('bloqueou o programa', { detalhe: motivo });
    limparTela();
    await Dados.bloquear(deOutraAba ? null : motivo);
    mostrarBloqueio(motivo);
  } finally { bloqueando = false; }
}

/* Inatividade */
let ultimaAtividade = Date.now();
['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'input'].forEach(ev => document.addEventListener(ev, () => { ultimaAtividade = Date.now(); }, { passive: true, capture: true }));
setInterval(() => {
  if (Dados.desbloqueado && Date.now() - ultimaAtividade > minutosBloqueio() * 60e3) bloquear(`Bloqueado por inatividade (${minutosBloqueio()} min).`);
}, 5000);

/* Senha de arquivo cifrado com outra senha */
function pedirSenhaArquivo(descricao, errou) {
  return new Promise(res => {
    const d = $('#dlg-senha');
    $('#dlg-senha-txt').textContent = `${descricao}: este arquivo foi cifrado com outra senha (outro computador ou senha antiga). Digite a senha com que ele foi gravado, ou pule.`;
    $('#dlg-senha-erro').textContent = errou ? 'Senha incorreta.' : '';
    $('#dlg-senha-campo').value = '';
    let feito = false;
    const fim = v => { if (feito) return; feito = true; d.onclose = null; d.close(); $('#dlg-senha-campo').value = ''; res(v); };
    $('#form-senha').onsubmit = e => { e.preventDefault(); fim($('#dlg-senha-campo').value || null); };
    $('#dlg-senha-cancelar').onclick = () => fim(null);
    d.onclose = () => fim(null);
    d.showModal(); $('#dlg-senha-campo').focus();
  });
}

/* ═════════ Topo, estado e lista ═════════ */
function renderEstado(e) {
  const el = $('#estado');
  el.className = 'estado ' + e;
  const onde = [Dados.dadosOk && 'pasta de dados', Dados.pastaOk && 'backup'].filter(Boolean);
  $('.txt', el).textContent = { ok: onde.length ? 'Salvo cifrado · ' + onde.join(' e ') : 'Salvo cifrado no navegador', pendente: 'Salvando…', erro: 'Erro ao salvar!',
    reconectar: 'Clique para liberar as pastas', bloqueado: 'Bloqueado' }[e] || e;
  el.title = [Dados.pastaDadosNome && `Pasta de dados: ${Dados.pastaDadosNome}`, Dados.pastaNome && `Pasta de backup: ${Dados.pastaNome}${Dados.ultimoBackup ? ' — último backup ' + fmtDataHora(Dados.ultimoBackup) : ''}`]
    .filter(Boolean).join('\n') || 'Os dados ficam cifrados neste navegador. Em Ajustes você pode ligar a pasta de dados e o backup automático.';
}
function avisoPuxado() {
  const p = Dados.puxado;
  if (p && p.registros) aviso(`Último backup (${p.arquivo}) lido: ${p.registros} registro(s) atualizado(s).`, 'ok');
}
function renderTopo() {
  if (!Dados.desbloqueado) return;
  const c = cfg();
  $('#topo-unidade').textContent = c.unidade.nome || 'Unidade de Saúde';
  $('#topo-prof').textContent = c.prof.nome ? Impressao.profTxt(c.prof) : 'Configure o profissional em Ajustes';
  $('#topo-logo').src = c.imp.logoImg || 'img/logo-sus.webp';
  $$('.abas-topo button').forEach(b => b.classList.toggle('ativo', b.dataset.secao === E.secao));
}

function renderLista() {
  if (!Dados.desbloqueado) return;
  const q = semAcento(E.busca).trim(), qd = E.busca.replace(/\D/g, '');
  const lista = Dados.listar('pacientes', p => !!p.arquivado === E.arquivados && (!q || semAcento(p.nome + ' ' + (p.nomeSocial || '')).includes(q)
      || (qd.length >= 3 && (String(p.cpf || '').replace(/\D/g, '').includes(qd) || String(p.cns || '').replace(/\D/g, '').includes(qd)))))
    .sort((a, b) => String(b.usoEm || b.criadoEm).localeCompare(String(a.usoEm || a.criadoEm)));
  $('#lista-pac').innerHTML = lista.length ? lista.slice(0, 300).map(p => `<li data-id="${p.id}" class="${p.id === E.pacId ? 'ativo' : ''}">
      <div class="n">${esc(nomeExib(p))}</div><div class="d">${esc([p.nasc ? idade(p.nasc) : '', p.cns ? 'CNS ' + fmtCNS(p.cns) : p.cpf ? 'CPF ' + fmtCPF(p.cpf) : ''].filter(Boolean).join(' · ') || 'sem documento')}</div></li>`).join('')
    : `<li class="vazia">${q ? 'Nenhum paciente encontrado.<br>Use “+ Novo paciente”.' : E.arquivados ? 'Nenhum paciente arquivado.' : 'Nenhum paciente ainda.'}</li>`;
  const n = Dados.listar('pacientes', p => !p.arquivado).length, na = Dados.listar('pacientes', p => p.arquivado).length;
  const nAt = Dados.listar('atendimentos', a => a.reg !== 'adendo' && a.status === 'finalizado').length;
  $('#lateral-rodape').innerHTML = `${n} paciente${n === 1 ? '' : 's'} · ${nAt} atendimento${nAt === 1 ? '' : 's'} finalizado${nAt === 1 ? '' : 's'}
    <br><a href="#" id="ver-arquivados">${E.arquivados ? '← Voltar aos pacientes ativos' : `Ver arquivados (${na})`}</a>`;
  $('#ver-arquivados').onclick = e => { e.preventDefault(); E.arquivados = !E.arquivados; renderLista(); };
}

function ligarEventosFixos() {
  $('.abas-topo').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !Dados.desbloqueado) return; gravarAt(); E.secao = b.dataset.secao; renderTopo(); renderPrincipal(); });
  $('#busca').addEventListener('input', e => { E.busca = e.target.value; renderLista(); });
  $('#busca').addEventListener('keydown', e => { if (e.key === 'Enter') { const li = $('#lista-pac li[data-id]'); if (li) abrirPaciente(li.dataset.id); else dlgPaciente(null, E.busca); } });
  $('#lista-pac').addEventListener('click', e => { const li = e.target.closest('li[data-id]'); if (li) abrirPaciente(li.dataset.id); });
  $('#btn-novo-pac').addEventListener('click', () => dlgPaciente(null, /\d/.test(E.busca) ? '' : E.busca));
  $('#btn-bloquear').addEventListener('click', () => bloquear('Programa bloqueado.', false));
  $$('[data-fechar]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
      e.preventDefault();   // impressão só pela janela própria (nunca a tela inteira)
      if (Dados.desbloqueado && E.secao === 'atender' && pac() && !$('dialog[open]')) abrirImpressao(pac(), null);
    }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'l') { e.preventDefault(); bloquear('Programa bloqueado.', false); }
  });
  $('#estado').addEventListener('click', async () => {
    if (Dados.estado !== 'reconectar') return;
    try { await Dados.reconectar(); avisoPuxado(); } catch (e) { aviso('Não foi possível abrir a pasta: ' + e.message, 'erro'); }
  });
  ligarDlgPaciente(); ligarDlgImprimir();
}

function abrirPaciente(id) {
  gravarAt();
  E.pacId = id; E.secao = 'atender'; E.aba = rascunhoDe(id) || !atsDe(id).length ? 'atual' : 'hist'; E.buscaHist = ''; E.abertos = new Set();
  const p = pac();
  if (p) { Dados.salvar('pacientes', { ...p, usoEm: Dados.agora() }); auditarUmaVez('pac:' + id, 'abriu o prontuário', { pacienteId: id }); }
  renderTopo(); renderLista(); renderPrincipal();
}

/* ═════════ Cadastro do paciente ═════════ */
function dlgPaciente(id, nomeInicial = '') {
  const d = $('#dlg-paciente'), f = $('#form-paciente'), p = id ? Dados.obter('pacientes', id) : null;
  f.reset(); f.dataset.id = id || '';
  $('#dlg-paciente-tit').textContent = p ? 'Editar cadastro' : 'Novo paciente';
  for (const el of f.elements) if (el.name) el.value = p ? (p[el.name] || '') : '';
  if (!p && nomeInicial) f.elements.nome.value = nomeInicial;
  $('#btn-arquivar-pac').hidden = !p;
  $('#btn-arquivar-pac').textContent = p?.arquivado ? 'Reativar' : 'Arquivar';
  d.showModal(); f.elements.nome.focus();
}
function ligarDlgPaciente() {
  const f = $('#form-paciente');
  f.addEventListener('submit', e => {
    if (e.submitter?.value !== 'ok') return;
    const id = f.dataset.id, antes = id ? Dados.obter('pacientes', id) : null, p = antes ? { ...antes } : {};
    for (const el of f.elements) if (el.name) p[el.name] = el.value.trim();
    if (!p.nome) return e.preventDefault();
    p.nome = p.nome.toUpperCase() === p.nome || p.nome.toLowerCase() === p.nome ? p.nome.replace(/\S+/g, w => /^(da|de|do|das|dos|e)$/i.test(w) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()) : p.nome;
    p.usoEm = Dados.agora();
    const salvo = Dados.salvar('pacientes', p);
    const mudou = antes ? [...f.elements].filter(el => el.name && String(antes[el.name] || '') !== String(salvo[el.name] || '')).map(el => el.name) : [];
    auditar(antes ? 'alterou o cadastro' : 'cadastrou paciente', { pacienteId: salvo.id, detalhe: antes ? 'campos: ' + (mudou.join(', ') || 'nenhum') : '' });
    if (!antes) jaAuditado.add('pac:' + salvo.id);
    E.pacId = salvo.id; E.secao = 'atender'; E.busca = ''; $('#busca').value = ''; E.arquivados = !!salvo.arquivado;
    renderTopo(); renderLista(); renderPrincipal();
    aviso(antes ? 'Cadastro atualizado' : 'Paciente cadastrado', 'ok');
  });
  $('#btn-arquivar-pac').addEventListener('click', () => {
    const id = f.dataset.id, p = Dados.obter('pacientes', id);
    if (!p) return;
    if (!p.arquivado && !confirm('Arquivar este paciente? Ele sai da lista, mas o prontuário NÃO é apagado (deve ser guardado por no mínimo 20 anos — Res. CFM 1.821/2007). Dá para reativar em “Ver arquivados”.')) return;
    Dados.salvar('pacientes', { ...p, arquivado: !p.arquivado });
    auditar(p.arquivado ? 'reativou paciente' : 'arquivou paciente', { pacienteId: id });
    $('#dlg-paciente').close();
    if (!p.arquivado) E.pacId = null;
    renderLista(); renderPrincipal();
  });
}

/* ═════════ Área principal ═════════ */
function renderPrincipal() {
  if (!Dados.desbloqueado) return;
  const m = $('#principal');
  m.onclick = m.oninput = m.onchange = null;
  if (E.secao === 'modelos') return renderModelos(m);
  if (E.secao === 'ajustes') return renderAjustes(m);
  if (E.secao === 'privacidade') return renderPrivacidade(m);
  const p = pac();
  if (!p) return renderBoasVindas(m);
  renderPaciente(m, p);
}

function renderBoasVindas(m) {
  const c = cfg();
  m.innerHTML = `<div class="boas-vindas">
    <img src="${esc(c.imp.logoImg || 'img/logo-sus.webp')}" alt="SUS">
    <h1>Fichas de Atendimento</h1><p><b>${esc(c.unidade.nome)}</b></p>
    <p>Escolha um paciente na lista ao lado ou cadastre um novo.<br>
    Cada atendimento é registrado no formato <b>SOAP</b>, salvo sozinho e <b>cifrado</b>. Ao finalizar, a ficha fica travada.</p>
    ${Dados.temPastaAPI && !Dados.pastaNome ? '<p class="dica">Dica: em <b>Ajustes → Backup automático</b> escolha uma pasta que recebe uma cópia cifrada por dia.</p>' : ''}
    ${!c.prof.nome ? '<p><b>Primeiro uso?</b> Preencha a unidade e o profissional em <b>Ajustes</b>: eles assinam as fichas.</p>' : ''}
    <div class="atalhos"><button class="btn primario" id="bv-novo">+ Novo paciente</button>
    ${!c.prof.nome ? '<button class="btn" id="bv-ajustes">Abrir Ajustes</button>' : ''}</div></div>`;
  $('#bv-novo').onclick = () => dlgPaciente(null);
  $('#bv-ajustes') && ($('#bv-ajustes').onclick = () => { E.secao = 'ajustes'; renderTopo(); renderPrincipal(); });
}

const atsDe = id => Dados.listar('atendimentos', a => a.pacienteId === id && a.reg !== 'adendo');
const rascunhoDe = id => atsDe(id).filter(a => a.status === 'rascunho').sort((a, b) => String(b.em).localeCompare(String(a.em)))[0] || null;
const adendosDe = id => Dados.listar('atendimentos', a => a.reg === 'adendo' && a.refId === id).sort((a, b) => String(a.finalizadoEm).localeCompare(String(b.finalizadoEm)));
const substitutoDe = id => Dados.listar('atendimentos', a => a.versaoDe === id && a.status === 'finalizado')[0] || null;

function renderPaciente(m, p) {
  const nFin = atsDe(p.id).filter(a => a.status === 'finalizado').length, rasc = rascunhoDe(p.id);
  const ini = nomeExib(p).split(/\s+/).filter(w => w.length > 2).slice(0, 2).map(w => w[0]).join('').toUpperCase() || nomeExib(p)[0];
  m.innerHTML = `
    <div class="pac-cab"><div class="av">${esc(ini)}</div>
      <div style="flex:1;min-width:0"><h1>${esc(nomeExib(p))}${p.arquivado ? ' <span class="chip">arquivado</span>' : ''}</h1>
        <div class="meta">${[p.nomeSocial ? 'Nome civil: ' + p.nome : '', p.nasc ? `${fmtData(p.nasc)} · ${idade(p.nasc)}` : '', SEXO[p.sexo], p.cns ? 'CNS ' + fmtCNS(p.cns) : '', p.cpf ? 'CPF ' + fmtCPF(p.cpf) : '', p.tel].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}
        ${p.alergias ? `<span class="alergia">Alergia: ${esc(p.alergias)}</span>` : ''}</div>
        ${p.obs ? `<div class="dica" style="margin:4px 0 0">Em acompanhamento: ${esc(p.obs)}</div>` : ''}</div>
      <button class="btn" id="btn-editar-pac">Editar cadastro</button></div>
    <div class="abas" role="tablist">
      <button data-aba="atual" class="${E.aba === 'atual' ? 'ativo' : ''}">Atendimento${rasc ? ' <span class="cont">rascunho</span>' : ''}</button>
      <button data-aba="hist" class="${E.aba === 'hist' ? 'ativo' : ''}">Histórico <span class="cont">${nFin}</span></button>
    </div><div id="conteudo-aba"></div>`;
  $('#btn-editar-pac').onclick = () => dlgPaciente(p.id);
  $('.abas').onclick = e => { const b = e.target.closest('button'); if (!b) return; gravarAt(); E.aba = b.dataset.aba; renderPaciente(m, pac()); };
  const c = $('#conteudo-aba');
  if (E.aba === 'hist') renderHistorico(c, p); else renderAtual(c, p);
}

/* ═════════ Atendimento em andamento (rascunho) ═════════ */
let tAt = null, idPendente = null;
function agendarAt(id) { idPendente = id; clearTimeout(tAt); tAt = setTimeout(gravarAt, 400); }
function gravarAt() {
  clearTimeout(tAt); tAt = null;
  const id = idPendente; idPendente = null;
  if (!id || !Dados.desbloqueado) return;
  const at = Dados.obter('atendimentos', id);
  if (!at || at.status !== 'rascunho') return;
  try { Dados.salvar('atendimentos', at); } catch (e) { aviso(e.message, 'erro'); }
}
function setCaminho(o, cam, v) { const ps = cam.split('.'); let x = o; ps.slice(0, -1).forEach(k => { x = x[k] ||= {}; }); x[ps.at(-1)] = v; }
function getCaminho(o, cam) { return cam.split('.').reduce((x, k) => x?.[k], o); }
const vazioSOAP = () => ({ s: '', o: { texto: '', glicTipo: '' }, a: '', cid: '', ciap: '', p: '' });

function novoAtendimento(p, base) {
  if (rascunhoDe(p.id)) { aviso('Já existe um atendimento em andamento para este paciente.', 'erro'); return null; }
  const at = Dados.salvar('atendimentos', { pacienteId: p.id, reg: 'atendimento', status: 'rascunho', dataHora: agoraInput(), tipo: TIPOS_ATEND[0],
    prof: { ...cfg().prof }, soap: vazioSOAP(), versao: 1, ...(base || {}) });
  auditar(base?.versaoDe ? 'iniciou retificação (nova versão)' : 'criou atendimento', { pacienteId: p.id, atendimentoId: at.id, detalhe: base?.versaoDe ? 'versão anterior ' + base.versaoDe : '' });
  return at;
}

function renderAtual(c, p) {
  const at = rascunhoDe(p.id);
  if (!at) {
    const ult = atsDe(p.id).filter(a => a.status === 'finalizado' && !substitutoDe(a.id)).sort((a, b) => String(b.dataHora).localeCompare(String(a.dataHora)))[0];
    c.innerHTML = `<div class="cartao" style="text-align:center;padding:28px">
        <p style="margin-top:0">Nenhum atendimento em andamento.</p>
        <button class="btn primario" id="at-novo">+ Novo atendimento</button></div>
      ${ult ? `<div class="cartao"><h3>Último atendimento — ${esc(fmtLocal(ult.dataHora))} · ${esc(ult.tipo)}</h3>
        <div class="ultimo">${ult.soap.a ? `<b>A:</b> ${escNL(ult.soap.a)}<br>` : ''}${ult.soap.cid || ult.soap.ciap ? `<b>Códigos:</b> ${esc([ult.soap.cid && 'CID-10 ' + ult.soap.cid, ult.soap.ciap && 'CIAP-2 ' + ult.soap.ciap].filter(Boolean).join(' · '))}<br>` : ''}${ult.soap.p ? `<b>P:</b> ${escNL(ult.soap.p)}` : ''}</div>
        <div class="barra" style="margin:10px 0 0"><button class="btn peq" id="at-ver-hist">Ver histórico completo</button></div></div>` : ''}`;
    $('#at-novo').onclick = () => { if (novoAtendimento(p)) renderPaciente($('#principal'), pac()); };
    $('#at-ver-hist') && ($('#at-ver-hist').onclick = () => { E.aba = 'hist'; renderPaciente($('#principal'), pac()); });
    return;
  }
  const s = at.soap ||= vazioSOAP(); s.o ||= { texto: '' };
  const modelos = Dados.listar('modelos').sort((a, b) => a.nome.localeCompare(b.nome));
  const anterior = at.versaoDe ? Dados.obter('atendimentos', at.versaoDe) : null;
  const cp = cfg().prof;
  const ta = (k, rot, ph, rows = 3) => `<textarea data-k="${k}" rows="${rows}" aria-label="${esc(rot)}" placeholder="${esc(ph)}">${esc(getCaminho(at, k))}</textarea>`;
  c.innerHTML = `
    <div class="barra">
      <select id="sel-modelo"><option value="">Aplicar modelo de texto…</option>${modelos.map(m => `<option value="${m.id}">${esc(m.nome)}</option>`).join('')}</select>
      <button class="btn" id="at-salvar-modelo">Salvar como modelo</button>
      <span class="esp"></span>
      <button class="btn peq perigo" id="at-descartar">Descartar rascunho</button>
    </div>
    ${p.alergias ? `<p class="dica"><span class="alergia">Alergia registrada: ${esc(p.alergias)}</span></p>` : ''}
    ${anterior ? `<div class="cartao" style="border-left:4px solid var(--ambar)"><h3>Retificação — nova versão (${at.versao}) do atendimento de ${esc(fmtLocal(anterior.dataHora))}</h3>
      <p class="dica" style="margin-top:0">A versão ${anterior.versao || 1} continua guardada e visível no histórico, marcada como substituída.</p>
      <label>Motivo da retificação *<input data-k="motivo" value="${esc(at.motivo || '')}" placeholder="Ex.: correção da dose registrada no plano"></label></div>` : ''}
    <div class="cartao"><div class="grade g4">
      <label>Data e hora<input type="datetime-local" data-k="dataHora" value="${esc(at.dataHora)}"></label>
      <label class="col2">Tipo de atendimento<select data-k="tipo">${[...new Set([...TIPOS_ATEND, at.tipo])].map(t => `<option ${t === at.tipo ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      <label>Profissional<input value="${esc(cp.nome ? Impressao.profTxt(cp) : 'configure em Ajustes')}" disabled title="Quem assina é o profissional configurado em Ajustes no momento de finalizar"></label>
    </div></div>
    <div class="cartao">
      <div class="soap-ed"><div class="letra">S</div><div><h3>Subjetivo</h3>${ta('soap.s', 'Subjetivo', 'Queixa, história, o que a pessoa relata…', 4)}</div></div>
      <div class="soap-ed"><div class="letra">O</div><div><h3>Objetivo</h3>
        <div class="vit">${VITAIS.map(v => `<label>${esc(v.rot)} <span class="un">${esc(v.un)}</span><input data-k="soap.o.${v.k}" data-vital="${v.k}" inputmode="decimal" value="${esc(s.o[v.k] ?? '')}" autocomplete="off"></label>`).join('')}
          <label>Glicemia — momento<select data-k="soap.o.glicTipo">${Object.entries(TIPOS_GLICEMIA).map(([k, r]) => `<option value="${k}" ${k === (s.o.glicTipo || '') ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
          <div class="imc-res" id="imc-res"></div></div>
        ${ta('soap.o.texto', 'Exame físico', 'Exame físico, resultados de exames…', 3)}</div></div>
      <div class="soap-ed"><div class="letra">A</div><div><h3>Avaliação</h3>${ta('soap.a', 'Avaliação', 'Problemas, hipóteses diagnósticas…', 3)}
        <div class="grade g2" style="margin-top:8px"><label>CID-10 (texto livre)<input data-k="soap.cid" value="${esc(s.cid)}" placeholder="Ex.: I10, E11.9" autocomplete="off"></label>
        <label>CIAP-2 (texto livre)<input data-k="soap.ciap" value="${esc(s.ciap)}" placeholder="Ex.: K86, T90" autocomplete="off"></label></div></div></div>
      <div class="soap-ed"><div class="letra">P</div><div><h3>Plano</h3>${ta('soap.p', 'Plano', 'Conduta, prescrições, exames, orientações, retorno…', 4)}</div></div>
    </div>
    <div class="rodape-at"><div class="res estado-at" id="at-estado">Rascunho · salvo sozinho, cifrado</div><span class="esp"></span>
      <button class="btn" id="at-imprimir">Imprimir…</button>
      <button class="btn primario" id="at-finalizar">Finalizar e assinar</button></div>`;
  const autoAltura = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
  $$('textarea', c).forEach(autoAltura);
  const atualizarIMC = () => {
    const a = Dados.obter('atendimentos', at.id); if (!a) return;
    const v = imc(a.soap.o.peso, a.soap.o.altura);
    $('#imc-res').innerHTML = v != null ? `IMC calculado: <b>${String(v).replace('.', ',')} kg/m²</b> — ${esc(classeIMC(v, anosCompletos(p.nasc, a.dataHora)))}` : 'IMC: preencha peso e altura.';
  };
  const checarFaixa = inp => {
    const v = VITAIS.find(x => x.k === inp.dataset.vital); if (!v) return;
    const n = num(inp.value), fora = inp.value.trim() && (n == null || n < v.min || n > v.max);
    inp.classList.toggle('fora', !!fora); inp.title = fora ? `Valor fora da faixa esperada (${v.min}–${v.max} ${v.un}). Confira.` : '';
  };
  $$('[data-vital]', c).forEach(checarFaixa);
  atualizarIMC();
  c.oninput = c.onchange = e => {
    const k = e.target.dataset.k; if (!k) return;
    const a = Dados.obter('atendimentos', at.id); if (!a || a.status !== 'rascunho') return;
    setCaminho(a, k, e.target.value);
    if (e.target.tagName === 'TEXTAREA') autoAltura(e.target);
    if (e.target.dataset.vital) { checarFaixa(e.target); atualizarIMC(); }
    if (k === 'dataHora') atualizarIMC();
    agendarAt(a.id);
    auditarUmaVez('ed:' + a.id, 'editou rascunho', { pacienteId: a.pacienteId, atendimentoId: a.id });
    $('#at-estado').textContent = 'Rascunho · salvando…';
    clearTimeout(c._t); c._t = setTimeout(() => { const el = $('#at-estado'); if (el) el.textContent = 'Rascunho · salvo sozinho, cifrado'; }, 900);
  };
  $('#sel-modelo').onchange = e => {
    const md = Dados.obter('modelos', e.target.value); if (!md) return;
    const a = Dados.obter('atendimentos', at.id);
    const junta = (atual, novo) => !novo ? atual : (atual || '').trim() ? atual.replace(/\s+$/, '') + '\n' + novo : novo;
    a.soap.s = junta(a.soap.s, md.s); a.soap.o.texto = junta(a.soap.o.texto, md.o); a.soap.a = junta(a.soap.a, md.a); a.soap.p = junta(a.soap.p, md.p);
    agendarAt(a.id); gravarAt(); renderAtual(c, pac()); aviso(`Modelo “${md.nome}” aplicado`, 'ok');
  };
  $('#at-salvar-modelo').onclick = () => {
    gravarAt();
    const a = Dados.obter('atendimentos', at.id);
    if (![a.soap.s, a.soap.o.texto, a.soap.a, a.soap.p].some(x => (x || '').trim())) return aviso('Não há texto para salvar.', 'erro');
    const nome = prompt('Nome do modelo (só o texto do S, O, A e P; sinais vitais não entram).\nRevise depois em Modelos e retire qualquer dado que identifique o paciente.'); if (!nome) return;
    Dados.salvar('modelos', { nome: nome.trim(), s: a.soap.s, o: a.soap.o.texto, a: a.soap.a, p: a.soap.p });
    aviso('Modelo salvo', 'ok'); renderAtual(c, pac());
  };
  $('#at-descartar').onclick = () => {
    if (!confirm('Descartar este rascunho? Ele ainda não foi finalizado. O registro fica marcado como descartado (não é apagado de verdade).')) return;
    gravarAt(); Dados.excluir('atendimentos', at.id);
    auditar('descartou rascunho', { pacienteId: p.id, atendimentoId: at.id });
    renderPaciente($('#principal'), pac());
  };
  $('#at-imprimir').onclick = () => { gravarAt(); abrirImpressao(pac(), [at.id]); };
  $('#at-finalizar').onclick = () => finalizar(at.id);
}

/* Conteúdo coberto pelo código de integridade (SHA-256). */
const assinado = f => f.reg === 'adendo'
  ? { id: f.id, reg: 'adendo', refId: f.refId, pacienteId: f.pacienteId, texto: f.texto, prof: f.prof, finalizadoEm: f.finalizadoEm }
  : { id: f.id, pacienteId: f.pacienteId, dataHora: f.dataHora, tipo: f.tipo, prof: f.prof, soap: f.soap, versao: f.versao || 1, versaoDe: f.versaoDe || '', motivo: f.motivo || '', finalizadoEm: f.finalizadoEm };
const calcularHash = f => Cripto.sha256(jsonEstavel(assinado(f)));

function confirmar(titulo, html, rotuloOk = 'Confirmar') {
  return new Promise(res => {
    const d = $('#dlg'), c = $('#dlg-corpo');
    d.style.width = '';
    c.innerHTML = `<h2>${esc(titulo)}</h2><div class="priv">${html}</div>
      <div class="dlg-acoes"><span class="esp"></span><button class="btn" id="cf-nao">Cancelar</button><button class="btn primario" id="cf-sim">${esc(rotuloOk)}</button></div>`;
    let r = false;
    $('#cf-nao').onclick = () => d.close();
    $('#cf-sim').onclick = () => { r = true; d.close(); };
    d.onclose = () => { d.onclose = null; c.innerHTML = ''; res(r); };
    d.showModal(); $('#cf-sim').focus();
  });
}

async function finalizar(id) {
  gravarAt();
  const at = Dados.obter('atendimentos', id), c = cfg();
  if (!at || at.status !== 'rascunho') return;
  if (!c.prof.nome || !c.prof.reg) { aviso('Preencha nome e registro do profissional em Ajustes antes de finalizar.', 'erro'); E.secao = 'ajustes'; renderTopo(); renderPrincipal(); return; }
  const s = at.soap, temTexto = [s.s, s.o.texto, s.a, s.p].some(x => (x || '').trim()) || Impressao.vitais(s.o).length;
  if (!temTexto) return aviso('A ficha está vazia.', 'erro');
  if (at.versaoDe && !(at.motivo || '').trim()) return aviso('Informe o motivo da retificação.', 'erro');
  const fora = VITAIS.filter(v => String(s.o[v.k] ?? '').trim() && (num(s.o[v.k]) == null || num(s.o[v.k]) < v.min || num(s.o[v.k]) > v.max)).map(v => v.rot);
  const ok = await confirmar('Finalizar e assinar', `
    <p>Atendimento de <b>${esc(fmtLocal(at.dataHora))}</b> — ${esc(at.tipo)}.<br>Assinado por <b>${esc(Impressao.profTxt(c.prof))}</b>.</p>
    ${fora.length ? `<p class="alergia">Confira: valores fora da faixa esperada em ${esc(fora.join(', '))}.</p>` : ''}
    <p>Depois de finalizada, a ficha <b>fica travada</b>: correções só por <b>adendo</b> ou <b>nova versão</b> (retificação), e a versão original continua visível no histórico.</p>
    <p class="dica">O código de integridade (SHA-256) permite conferir que o conteúdo não mudou. Ele não substitui a assinatura digital ICP-Brasil.</p>`, 'Finalizar e assinar');
  if (!ok) return;
  const f = clonar(Dados.obter('atendimentos', id));
  f.status = 'finalizado'; f.finalizadoEm = Dados.agora(); f.prof = { ...c.prof };
  f.hash = await calcularHash(f);
  try { Dados.salvar('atendimentos', f); } catch (e) { return aviso(e.message, 'erro'); }
  auditar(f.versaoDe ? 'finalizou retificação' : 'finalizou atendimento', { pacienteId: f.pacienteId, atendimentoId: f.id, detalhe: f.versaoDe ? `substitui ${f.versaoDe}; motivo: ${f.motivo}` : '' });
  E.aba = 'hist'; E.abertos.add(f.id);
  renderLista(); renderPrincipal(); aviso('Atendimento finalizado e travado.', 'ok');
}

function dlgAdendo(refId) {
  const ref = Dados.obter('atendimentos', refId), c = cfg();
  if (!c.prof.nome || !c.prof.reg) return aviso('Preencha nome e registro do profissional em Ajustes.', 'erro');
  const d = $('#dlg'), corpo = $('#dlg-corpo');
  d.style.width = '';
  corpo.innerHTML = `<h2>Adendo ao atendimento de ${esc(fmtLocal(ref.dataHora))}</h2>
    <p class="dica">O adendo é acrescentado ao registro, com data, hora e profissional. A ficha original não muda.</p>
    <label>Texto do adendo<textarea id="ad-txt" rows="6"></textarea></label>
    <div class="dlg-acoes"><span class="esp"></span><button class="btn" id="ad-cancelar">Cancelar</button><button class="btn primario" id="ad-ok">Registrar adendo</button></div>`;
  $('#ad-cancelar').onclick = () => d.close();
  $('#ad-ok').onclick = async () => {
    const texto = $('#ad-txt').value.trim();
    if (!texto) return aviso('Escreva o adendo.', 'erro');
    const a = { id: Dados.uid(), reg: 'adendo', refId, pacienteId: ref.pacienteId, texto, prof: { ...c.prof }, status: 'finalizado', finalizadoEm: Dados.agora() };
    a.hash = await calcularHash(a);
    Dados.salvar('atendimentos', a);
    auditar('registrou adendo', { pacienteId: ref.pacienteId, atendimentoId: refId });
    d.close(); E.abertos.add(refId); renderPrincipal(); aviso('Adendo registrado.', 'ok');
  };
  d.showModal(); $('#ad-txt').focus();
}

function retificar(id) {
  const ref = Dados.obter('atendimentos', id), p = pac();
  if (substitutoDe(id)) return aviso('Esta versão já foi substituída. Retifique a versão mais recente.', 'erro');
  const at = novoAtendimento(p, { versaoDe: id, versao: (ref.versao || 1) + 1, dataHora: ref.dataHora, tipo: ref.tipo, soap: clonar(ref.soap), motivo: '' });
  if (!at) return;
  E.aba = 'atual'; renderPaciente($('#principal'), pac());
  aviso('Nova versão criada como rascunho. Corrija e finalize.', 'ok');
}

/* ═════════ Histórico ═════════ */
function textoBusca(a) {
  const s = a.soap || {};
  return semAcento([fmtLocal(a.dataHora), a.tipo, a.prof?.nome, s.s, s.o?.texto, s.a, s.cid, s.ciap, s.p, a.motivo, ...adendosDe(a.id).map(x => x.texto)].join(' '));
}
function renderHistorico(c, p) {
  const q = semAcento(E.buscaHist).trim().split(/\s+/).filter(Boolean);
  const todos = atsDe(p.id).sort((a, b) => String(a.dataHora).localeCompare(String(b.dataHora)) || (a.versao || 1) - (b.versao || 1));
  if (E.ordem === 'desc') todos.reverse();
  const lista = todos.filter(a => !q.length || q.every(t => textoBusca(a).includes(t)));
  c.innerHTML = `<div class="hist-barra">
      <input type="search" id="hist-busca" placeholder="Buscar no histórico (texto, CID, CIAP, data, tipo…)" value="${esc(E.buscaHist)}" autocomplete="off">
      <button class="btn" id="hist-ordem" title="Inverter a ordem">${E.ordem === 'desc' ? '↓ Mais recentes primeiro' : '↑ Mais antigos primeiro'}</button>
      <button class="btn" id="hist-imp">Imprimir…</button></div>
    ${q.length ? `<p class="dica">${lista.length} de ${todos.length} atendimento(s).</p>` : ''}
    <div id="hist-lista">${lista.length ? lista.map(cartaoAt).join('') : `<div class="vazio">${todos.length ? 'Nada encontrado.' : 'Nenhum atendimento registrado ainda.'}</div>`}</div>`;
  const busca = $('#hist-busca');
  busca.oninput = debounce(() => { E.buscaHist = busca.value; const pos = busca.selectionStart; renderHistorico(c, pac()); const b = $('#hist-busca'); b.focus(); b.setSelectionRange(pos, pos); }, 200);
  $('#hist-ordem').onclick = () => { E.ordem = E.ordem === 'desc' ? 'asc' : 'desc'; renderHistorico(c, pac()); };
  $('#hist-imp').onclick = () => abrirImpressao(pac(), null);
  c.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const id = b.dataset.id, a = b.dataset.a;
    if (a === 'abrir') {
      E.abertos.has(id) ? E.abertos.delete(id) : E.abertos.add(id);
      if (E.abertos.has(id)) auditarUmaVez('ver:' + id, 'abriu a ficha', { pacienteId: p.id, atendimentoId: id });
      renderHistorico(c, pac());
    }
    if (a === 'imp') abrirImpressao(pac(), [id]);
    if (a === 'adendo') dlgAdendo(id);
    if (a === 'retificar') retificar(id);
    if (a === 'continuar') { E.aba = 'atual'; renderPaciente($('#principal'), pac()); }
  };
  verificarIntegridade(c);
}
function linhasSOAP(a, p) {
  const s = a.soap || {}, vs = Impressao.vitais(s.o, p.nasc, a.dataHora);
  const l = (k, html) => html ? `<div class="l"><b class="k">${k}</b><div>${html}</div></div>` : '';
  return l('S', escNL(s.s)) + l('O', [vs.length ? vs.map(([r, v]) => `<b>${esc(r)}:</b> ${esc(v)}`).join(' · ') : '', escNL(s.o?.texto)].filter(Boolean).join('<br>'))
    + l('A', [escNL(s.a), [s.cid && 'CID-10 ' + s.cid, s.ciap && 'CIAP-2 ' + s.ciap].filter(Boolean).map(esc).join(' · ')].filter(Boolean).join('<br>')) + l('P', escNL(s.p));
}
function cartaoAt(a) {
  const p = pac(), sub = a.status === 'finalizado' ? substitutoDe(a.id) : null, ads = adendosDe(a.id), aberto = E.abertos.has(a.id);
  const chips = [a.status === 'rascunho' ? '<span class="chip rasc">rascunho</span>' : sub ? `<span class="chip subst">versão ${a.versao || 1}</span> <span class="chip">substituída pela versão ${sub.versao}</span>` : '<span class="chip ok">finalizado</span>',
    (a.versao || 1) > 1 && !sub ? `<span class="chip">versão ${a.versao}</span>` : '', ads.length ? `<span class="chip ad">${ads.length} adendo(s)</span>` : ''].join(' ');
  const s = a.soap || {};
  const resumo = [s.a && `<b>A:</b> ${esc(s.a.slice(0, 180))}${s.a.length > 180 ? '…' : ''}`, (s.cid || s.ciap) && esc([s.cid && 'CID-10 ' + s.cid, s.ciap && 'CIAP-2 ' + s.ciap].filter(Boolean).join(' · ')),
    !s.a && s.s && `<b>S:</b> ${esc(s.s.slice(0, 180))}${s.s.length > 180 ? '…' : ''}`].filter(Boolean).join(' · ');
  const acoes = a.status === 'rascunho' ? `<button class="btn peq primario" data-a="continuar" data-id="${a.id}">Continuar</button>`
    : `<button class="btn peq" data-a="imp" data-id="${a.id}">Imprimir</button><button class="btn peq" data-a="adendo" data-id="${a.id}">Adendo</button>
       ${sub ? '' : `<button class="btn peq" data-a="retificar" data-id="${a.id}" title="Cria uma nova versão; esta continua guardada">Retificar</button>`}`;
  return `<div class="at-card ${a.status === 'rascunho' ? 'rasc' : sub ? 'subst' : ''}">
    <div class="topo-c"><div><div class="t">${esc(fmtLocal(a.dataHora))} · ${esc(a.tipo)} ${chips}</div>
      <div class="d">${esc(Impressao.profTxt(a.prof) || '—')}${a.finalizadoEm ? ' · finalizado em ' + esc(fmtDataHora(a.finalizadoEm)) : ''}</div></div>
      <div class="acoes"><button class="btn peq" data-a="abrir" data-id="${a.id}">${aberto ? 'Recolher' : 'Ver ficha'}</button>${acoes}</div></div>
    ${aberto ? `<div class="det">${a.motivo ? `<div class="dica" style="margin:0"><b>Retificação</b> — motivo: ${esc(a.motivo)}</div>` : ''}${linhasSOAP(a, p)}
      ${ads.map(x => `<div class="adendo"><b>Adendo</b> — ${esc(fmtDataHora(x.finalizadoEm))} — ${esc(Impressao.profTxt(x.prof))}<br>${escNL(x.texto)}
        <div class="hash" data-hash="${x.id}">Integridade: ${esc((x.hash || '').slice(0, 16))}…</div></div>`).join('')}
      ${a.hash ? `<div class="hash" data-hash="${a.id}">Código de integridade (SHA-256): ${esc(a.hash)}</div>` : ''}</div>`
    : resumo ? `<div class="resumo">${resumo}</div>` : ''}</div>`;
}
/* Recalcula o SHA-256 das fichas abertas e mostra se confere. */
async function verificarIntegridade(c) {
  for (const el of $$('[data-hash]', c)) {
    const r = Dados.obter('atendimentos', el.dataset.hash);
    if (!r?.hash) continue;
    const ok = (await calcularHash(r)) === r.hash;
    el.insertAdjacentHTML('beforeend', ok ? ' <b style="color:var(--verde)">✓ confere</b>' : ' <b style="color:var(--verm)">⚠ NÃO confere — conteúdo diferente do assinado</b>');
  }
}

/* ═════════ Impressão: escolha das fichas + pré-visualização ═════════ */
let IMP = null;
function abrirImpressao(p, ids) {
  if (!p) return;
  gravarAt();
  const c = cfg();
  const lista = atsDe(p.id).sort((a, b) => String(b.dataHora).localeCompare(String(a.dataHora)));
  if (!lista.length) return aviso('Nenhum atendimento para imprimir.', 'erro');
  const padrao = ids || [lista.find(a => a.status === 'finalizado' && !substitutoDe(a.id))?.id || lista[0].id];
  IMP = { pacId: p.id, sel: new Set(padrao), fonte: c.imp.fonte, tamanho: c.imp.tamanho, adendos: c.imp.adendos, folhaNova: c.imp.folhaNova };
  $('#imp-fonte').innerHTML = FONTES.map(f => `<option ${f.id === IMP.fonte ? 'selected' : ''}>${esc(f.id)}</option>`).join('');
  $('#imp-tam').value = IMP.tamanho; $('#imp-tam-v').textContent = IMP.tamanho + ' pt';
  $('#imp-adendos').checked = IMP.adendos; $('#imp-folha').checked = IMP.folhaNova;
  $('#imp-itens').innerHTML = `<p class="dica">Marque as fichas a imprimir (saem em ordem cronológica).</p>` + lista.map(a => {
    const sub = substitutoDe(a.id);
    return `<label class="chk"><input type="checkbox" data-id="${a.id}" ${IMP.sel.has(a.id) ? 'checked' : ''}>
      <span>${esc(fmtLocal(a.dataHora))} — ${esc(a.tipo)}<small>${a.status === 'rascunho' ? 'rascunho (não finalizado)' : sub ? `versão ${a.versao || 1}, substituída` : 'finalizado'}${adendosDe(a.id).length ? ` · ${adendosDe(a.id).length} adendo(s)` : ''}</small></span></label>`;
  }).join('');
  $('#dlg-imprimir').showModal();
  atualizarPrevia();
}
function optsImp() {
  const p = Dados.obter('pacientes', IMP.pacId);
  const fichas = [...IMP.sel].map(id => Dados.obter('atendimentos', id)).filter(Boolean)
    .sort((a, b) => String(a.dataHora).localeCompare(String(b.dataHora)) || (a.versao || 1) - (b.versao || 1))
    .map(at => { const sub = substitutoDe(at.id); return { at, adendos: IMP.adendos ? adendosDe(at.id) : [], nota: sub ? `Versão substituída pela versão ${sub.versao} em ${fmtDataHora(sub.finalizadoEm)}.` : '' }; });
  return { cfg: cfg(), pac: p, fichas, fonte: IMP.fonte, tamanho: IMP.tamanho, folhaNova: IMP.folhaNova };
}
const atualizarPrevia = debounce(() => {
  if (!IMP || !Dados.desbloqueado) return;
  const o = optsImp();
  $('#btn-imp-ok').disabled = !o.fichas.length;
  $('#imp-resumo').textContent = o.fichas.length ? `${o.fichas.length} ficha(s). Na janela do navegador, deixe “Margens: Padrão” e “Escala: 100%”.` : 'Nenhuma ficha marcada.';
  if (!o.fichas.length) { $('#previa-caixa').innerHTML = '<p class="previa-vazia">Nenhuma ficha marcada.</p>'; return; }
  Impressao.previa($('#previa-caixa'), o);
}, 120);
function ligarDlgImprimir() {
  $('#imp-itens').addEventListener('change', e => { const id = e.target.dataset.id; if (!id) return; e.target.checked ? IMP.sel.add(id) : IMP.sel.delete(id); atualizarPrevia(); });
  const lembrar = (campo, v) => { const c = cfg(); c.imp[campo] = v; salvarCfg(c); };
  $('#imp-fonte').onchange = e => { IMP.fonte = e.target.value; lembrar('fonte', IMP.fonte); atualizarPrevia(); };
  $('#imp-tam').oninput = e => { IMP.tamanho = Number(e.target.value); $('#imp-tam-v').textContent = IMP.tamanho + ' pt'; lembrar('tamanho', IMP.tamanho); atualizarPrevia(); };
  $('#imp-adendos').onchange = e => { IMP.adendos = e.target.checked; lembrar('adendos', IMP.adendos); atualizarPrevia(); };
  $('#imp-folha').onchange = e => { IMP.folhaNova = e.target.checked; lembrar('folhaNova', IMP.folhaNova); atualizarPrevia(); };
  $('#dlg-imprimir').addEventListener('close', () => { IMP = null; $('#previa-caixa').innerHTML = ''; $('#imp-itens').innerHTML = ''; });
  window.addEventListener('resize', () => IMP && atualizarPrevia());
  $('#btn-imp-ok').onclick = async () => {
    const o = optsImp();
    for (const f of o.fichas) auditar('imprimiu a ficha', { pacienteId: o.pac.id, atendimentoId: f.at.id, detalhe: f.at.status === 'rascunho' ? 'rascunho' : '' });
    await Impressao.imprimir(o);
    $('#dlg-imprimir').close();
  };
}

/* ═════════ Modelos ═════════ */
function renderModelos(m) {
  const lista = Dados.listar('modelos').sort((a, b) => a.nome.localeCompare(b.nome));
  const card = x => `<div class="mod"><div class="t">${esc(x.nome)}</div>
    <div class="r">${['s', 'o', 'a', 'p'].filter(k => x[k]).map(k => `${k.toUpperCase()}: ${esc(String(x[k]).slice(0, 90))}${String(x[k]).length > 90 ? '…' : ''}`).join('\n')}</div>
    <div class="acoes"><button class="btn peq" data-a="edit" data-id="${x.id}">Editar</button><button class="btn peq" data-a="dup" data-id="${x.id}">Duplicar</button>
    <span class="esp"></span><button class="btn peq icone perigo" data-a="del" data-id="${x.id}" title="Excluir">✕</button></div></div>`;
  m.innerHTML = `<h1 style="margin-bottom:6px">Modelos de texto</h1>
    <p class="dica">Textos prontos para o S, O, A e P. Ao aplicar, cada parte é acrescentada ao que já está escrito na ficha. Também dá para criar um a partir de uma ficha (“Salvar como modelo”). Não coloque dados de pacientes em modelos.</p>
    <div class="cartao"><div class="barra"><h3 style="margin:0">Modelos (${lista.length})</h3><span class="esp"></span><button class="btn primario" id="novo-mod">+ Novo modelo</button></div>
      <div class="mod-lista">${lista.map(card).join('') || '<div class="vazio">Nenhum modelo.</div>'}</div></div>`;
  $('#novo-mod').onclick = () => editarModelo({ nome: '', s: '', o: '', a: '', p: '' });
  m.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b || !b.dataset.id) return;
    const x = Dados.obter('modelos', b.dataset.id);
    if (b.dataset.a === 'edit') editarModelo(clonar(x));
    if (b.dataset.a === 'dup') { const { id, criadoEm, em, ...resto } = clonar(x); Dados.salvar('modelos', { ...resto, nome: x.nome + ' (cópia)' }); renderModelos(m); }
    if (b.dataset.a === 'del' && confirm(`Excluir o modelo “${x.nome}”?`)) { Dados.excluir('modelos', x.id); renderModelos(m); }
  };
}
function editarModelo(mod) {
  const d = $('#dlg'), c = $('#dlg-corpo');
  d.style.width = 'min(820px,96vw)';
  const campo = (k, rot) => `<label>${rot}<textarea id="mod-${k}" rows="3">${esc(mod[k] || '')}</textarea></label>`;
  c.innerHTML = `<h2>${mod.id ? 'Editar' : 'Novo'} modelo</h2>
    <div class="grade"><label>Nome do modelo<input id="mod-nome" value="${esc(mod.nome)}"></label>
    ${campo('s', 'S — Subjetivo')}${campo('o', 'O — Objetivo (exame físico)')}${campo('a', 'A — Avaliação')}${campo('p', 'P — Plano')}</div>
    <div class="dlg-acoes"><span class="esp"></span><button class="btn" id="mod-cancelar">Cancelar</button><button class="btn primario" id="mod-ok">Salvar modelo</button></div>`;
  $('#mod-cancelar').onclick = () => d.close();
  $('#mod-ok').onclick = () => {
    mod.nome = $('#mod-nome').value.trim();
    if (!mod.nome) return aviso('Dê um nome ao modelo.', 'erro');
    ['s', 'o', 'a', 'p'].forEach(k => { mod[k] = $('#mod-' + k).value; });
    Dados.salvar('modelos', mod); d.close(); renderPrincipal(); aviso('Modelo salvo', 'ok');
  };
  d.showModal(); $('#mod-nome').focus();
}

/* ═════════ Privacidade / LGPD ═════════ */
function renderPrivacidade(m) {
  const pacs = Dados.listar('pacientes', null).sort((a, b) => nomeExib(a).localeCompare(nomeExib(b)));
  const nomeDe = id => { const p = Dados.obter('pacientes', id, true); return p ? nomeExib(p) : ''; };
  const aud = Dados.listar('auditoria', r => !E.audPac || r.pacienteId === E.audPac).sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
  m.innerHTML = `<div class="priv"><h1 style="margin-bottom:14px">Privacidade e LGPD</h1>
    <div class="cartao"><h3>Onde os dados ficam</h3>
      <ul>
        <li><b>Só neste computador</b>: no armazenamento do navegador (IndexedDB) e, se você ligar em Ajustes, numa pasta de dados e numa pasta de backup escolhidas por você. O programa não tem servidor e <b>não se conecta à internet</b> (a política de segurança da página bloqueia qualquer conexão).</li>
        <li><b>Tudo cifrado</b> com AES-GCM de 256 bits. A chave vem da senha mestra (PBKDF2-SHA-256, ${(Dados.cofreInfo?.iter || Cripto.ITER).toLocaleString('pt-BR')} iterações, sal aleatório) e só existe na memória enquanto o programa está desbloqueado. Nomes de arquivo e título da aba não contêm dados de pacientes.</li>
        <li><b>Bloqueio automático</b> após ${minutosBloqueio()} min sem uso (ajustável) e pelo botão “Bloquear agora” (atalho Ctrl+Shift+L). Ao bloquear, a chave e os dados abertos são apagados da memória e da tela.</li>
        <li><b>Sem a senha mestra não há recuperação</b>: nem o autor do programa consegue abrir os dados.</li>
        <li><b>O prontuário não é apagado nem reescrito</b>: ficha finalizada fica travada; correção só por adendo ou nova versão (a anterior continua visível). Pacientes são arquivados, não excluídos. Guarda mínima de 20 anos (Res. CFM 1.821/2007 e Lei 13.787/2018).</li>
        <li><b>Trilha de auditoria</b> cifrada, só de acréscimo: quem e quando cadastrou, abriu, alterou, imprimiu, exportou, descartou ou finalizou cada registro.</li>
      </ul></div>
    <div class="cartao"><h3>Base legal e finalidade</h3>
      <p>Dados de saúde são <b>dados pessoais sensíveis</b> (LGPD, Lei 13.709/2018, art. 5º, II). O tratamento aqui se apoia no <b>art. 11, II, “f”</b> — tutela da saúde, exclusivamente em procedimento realizado por profissionais de saúde ou serviços de saúde — e, no serviço público, também no art. 11, II, “b” e no art. 23. A finalidade é <b>exclusivamente o cuidado em saúde</b> da pessoa atendida e o registro exigido pela ética profissional (Res. CFM 1.638/2002, Código de Ética Médica). Não use estes dados para outra finalidade.</p>
      <p><b>Direitos do titular</b> (art. 18): confirmação e acesso aos dados, correção (aqui por adendo ou nova versão, preservando o original, como exige o prontuário), informação sobre compartilhamento, portabilidade, e informação sobre as consequências de não fornecer dados. A <b>eliminação</b> não se aplica ao prontuário durante o prazo legal de guarda (art. 16, I). Pedidos devem ser registrados e atendidos pelo serviço de saúde e pelo seu encarregado de dados (DPO).</p></div>
    <div class="cartao"><h3>Acesso e portabilidade: exportar os dados de um paciente</h3>
      <div class="grade g4">
        <label class="col2">Paciente<select id="exp-pac"><option value="">Escolha…</option>${pacs.map(p => `<option value="${p.id}">${esc(nomeExib(p))}${p.arquivado ? ' (arquivado)' : ''}</option>`).join('')}</select></label>
        <div class="col2" style="display:flex;gap:8px;align-items:end;flex-wrap:wrap">
          <button class="btn primario" id="exp-cifrado">Exportar cifrado…</button>
          <button class="btn perigo" id="exp-claro">Exportar em claro…</button></div></div>
      <p class="dica">O arquivo traz cadastro, todas as fichas (com versões e adendos) e os registros de acesso do paciente. <b>Cifrado</b>: protegido por uma senha que você define na hora (entregue a senha por outro meio). <b>Em claro</b>: legível por qualquer um — só com pedido do titular e confirmação explícita. O nome do arquivo não contém o nome do paciente. Uma exportação cifrada pode ser importada em outra instalação em Ajustes → Cópia de segurança.</p></div>
    <div class="cartao"><h3>Trilha de auditoria</h3>
      <div class="barra"><select id="aud-pac"><option value="">Todos os registros</option>${pacs.map(p => `<option value="${p.id}" ${p.id === E.audPac ? 'selected' : ''}>${esc(nomeExib(p))}</option>`).join('')}</select>
        <span class="dica">${aud.length} registro(s)${aud.length > 500 ? ', mostrando os 500 mais recentes' : ''}</span></div>
      <div class="aud-caixa"><table class="aud"><thead><tr><th>Quando</th><th>Ação</th><th>Paciente</th><th>Detalhe</th><th>Usuário</th></tr></thead><tbody>
        ${aud.slice(0, 500).map(r => `<tr><td style="white-space:nowrap">${esc(fmtDataHora(r.criadoEm))}</td><td>${esc(r.acao)}</td><td>${esc(nomeDe(r.pacienteId))}</td><td>${esc(r.detalhe)}${r.atendimentoId ? ` <span class="dica">#${esc(r.atendimentoId.slice(-6))}</span>` : ''}</td><td>${esc(r.usuario)}</td></tr>`).join('') || '<tr><td colspan="5">Nada registrado.</td></tr>'}
      </tbody></table></div></div></div>`;
  $('#aud-pac').onchange = e => { E.audPac = e.target.value; renderPrivacidade(m); };
  $('#exp-cifrado').onclick = () => exportarPaciente($('#exp-pac').value, true);
  $('#exp-claro').onclick = () => exportarPaciente($('#exp-pac').value, false);
}

function dadosDoPaciente(id) {
  const p = Dados.obter('pacientes', id, true);
  const ats = Dados.listar('atendimentos', a => a.pacienteId === id);
  return { pacientes: { [id]: p }, atendimentos: Object.fromEntries(ats.map(a => [a.id, a])),
    auditoria: Object.fromEntries(Dados.listar('auditoria', r => r.pacienteId === id).map(r => [r.id, r])) };
}
const sufixo = () => Cripto.id().slice(0, 6);
async function exportarPaciente(id, cifrado) {
  if (!id) return aviso('Escolha o paciente.', 'erro');
  const dados = dadosDoPaciente(id), c = cfg();
  const d = $('#dlg'), corpo = $('#dlg-corpo');
  d.style.width = '';
  if (cifrado) {
    corpo.innerHTML = `<h2>Exportar cifrado</h2>
      <p class="dica">Defina uma senha só para este arquivo (mínimo 8 caracteres). Entregue a senha ao titular por outro meio (pessoalmente, por exemplo).</p>
      <div class="grade"><label>Senha do arquivo<input type="password" id="ex-s1" autocomplete="new-password"></label>
      <label>Repita<input type="password" id="ex-s2" autocomplete="new-password"></label></div>
      <div class="dlg-acoes"><span class="esp"></span><button class="btn" id="ex-no">Cancelar</button><button class="btn primario" id="ex-ok">Gerar arquivo</button></div>`;
    $('#ex-no').onclick = () => d.close();
    $('#ex-ok').onclick = async () => {
      const s1 = $('#ex-s1').value;
      if (s1.length < 8) return aviso('Use pelo menos 8 caracteres.', 'erro');
      if (s1 !== $('#ex-s2').value) return aviso('As senhas não são iguais.', 'erro');
      $('#ex-ok').disabled = true; $('#ex-ok').textContent = 'Cifrando…';
      const env = { app: 'fichas-atendimento', formato: 1, tipo: 'exportacao-paciente', geradoEm: new Date().toISOString(), ...(await Cripto.cifrarComSenha(dados, s1, 'paciente')) };
      baixar(`exportacao-paciente-${hoje()}-${sufixo()}.cifrado.json`, JSON.stringify(env));
      auditar('exportou dados do paciente (cifrado)', { pacienteId: id });
      d.close(); aviso('Exportação cifrada gerada.', 'ok');
    };
    d.showModal(); $('#ex-s1').focus();
  } else {
    corpo.innerHTML = `<h2>Exportar em claro</h2>
      <p class="alergia" style="display:block;padding:8px 10px">O arquivo NÃO terá proteção: qualquer pessoa com acesso a ele poderá ler dados sensíveis de saúde.</p>
      <p>Use só para atender a um pedido do titular (ou responsável legal) de acesso ou portabilidade, e entregue o arquivo de forma segura. Apague as cópias que ficarem no computador depois da entrega.</p>
      <label class="chk"><input type="checkbox" id="ex-conf"> Confirmo que a exportação em claro foi solicitada pelo titular ou responsável legal e que o arquivo será entregue com segurança.</label>
      <div class="dlg-acoes"><span class="esp"></span><button class="btn" id="ex-no">Cancelar</button><button class="btn perigo" id="ex-ok" disabled>Exportar em claro</button></div>`;
    $('#ex-conf').onchange = e => { $('#ex-ok').disabled = !e.target.checked; };
    $('#ex-no').onclick = () => d.close();
    $('#ex-ok').onclick = () => {
      if (!$('#ex-conf').checked) return;
      const p = dados.pacientes[id];
      const ats = Object.values(dados.atendimentos).filter(a => a.reg !== 'adendo' && !(a.excluido && a.status === 'rascunho'))
        .sort((a, b) => String(a.dataHora).localeCompare(String(b.dataHora)));
      const saida = { aviso: 'Dados pessoais sensíveis de saúde (LGPD, art. 5º, II). Exportação em claro a pedido do titular.', geradoEm: new Date().toISOString(),
        controlador: { unidade: c.unidade.nome, cnes: c.unidade.cnes, emitidoPor: Impressao.profTxt(c.prof) },
        paciente: (({ id: _, em, criadoEm, usoEm, ...r }) => r)(p),
        atendimentos: ats.map(a => ({ dataHora: a.dataHora, tipo: a.tipo, situacao: a.status, versao: a.versao || 1, retificaVersaoAnterior: !!a.versaoDe, motivoRetificacao: a.motivo || undefined,
          profissional: Impressao.profTxt(a.prof), finalizadoEm: a.finalizadoEm, codigoIntegridade: a.hash, substituida: !!substitutoDe(a.id),
          subjetivo: a.soap.s, objetivo: { sinaisVitais: Object.fromEntries(Impressao.vitais(a.soap.o, p.nasc, a.dataHora)), exameFisico: a.soap.o.texto }, avaliacao: a.soap.a, cid10: a.soap.cid, ciap2: a.soap.ciap, plano: a.soap.p,
          adendos: Object.values(dados.atendimentos).filter(x => x.reg === 'adendo' && x.refId === a.id).map(x => ({ em: x.finalizadoEm, profissional: Impressao.profTxt(x.prof), texto: x.texto })) })),
        registrosDeAcesso: Object.values(dados.auditoria).sort((a, b) => String(a.criadoEm).localeCompare(String(b.criadoEm))).map(r => ({ em: r.criadoEm, acao: r.acao, usuario: r.usuario })) };
      baixar(`exportacao-paciente-${hoje()}-${sufixo()}.json`, JSON.stringify(saida, null, 2));
      auditar('exportou dados do paciente (EM CLARO)', { pacienteId: id, detalhe: 'confirmação explícita' });
      d.close(); aviso('Exportação em claro gerada.', 'ok');
    };
    d.showModal();
  }
}

/* ═════════ Ajustes ═════════ */
function renderAjustes(m) {
  const c = cfg(), u = c.unidade, pr = c.prof, im = c.imp, ci = Dados.cofreInfo;
  const campo = (rot, k, v, extra = '') => `<label ${extra}>${rot}<input data-cfg="${k}" value="${esc(v)}" autocomplete="off"></label>`;
  const contagem = { pacientes: Dados.listar('pacientes').length, atendimentos: Dados.listar('atendimentos').length, modelos: Dados.listar('modelos').length, config: 1, auditoria: Dados.listar('auditoria').length };
  m.innerHTML = `<div class="ajustes"><h1 style="margin-bottom:14px">Ajustes</h1>
    <div class="cartao"><h3>Unidade de saúde (cabeçalho das fichas)</h3><div class="grade g4">
      ${campo('Nome da unidade', 'unidade.nome', u.nome, 'class="col2"')}${campo('CNES', 'unidade.cnes', u.cnes)}${campo('Equipe (INE)', 'unidade.equipe', u.equipe)}
      ${campo('Endereço', 'unidade.end', u.end, 'class="col2"')}${campo('Cidade', 'unidade.cidade', u.cidade)}${campo('UF', 'unidade.uf', u.uf)}
      ${campo('Telefone', 'unidade.tel', u.tel)}
    </div></div>
    <div class="cartao"><h3>Profissional (assina as fichas e aparece na auditoria)</h3><div class="grade g4">
      ${campo('Nome completo', 'prof.nome', pr.nome, 'class="col2"')}${campo('Conselho', 'prof.conselho', pr.conselho)}${campo('Número do registro', 'prof.reg', pr.reg)}
      ${campo('UF do registro', 'prof.uf', pr.uf)}${campo('Especialidade / cargo', 'prof.esp', pr.esp, 'class="col2"')}${campo('CBO', 'prof.cbo', pr.cbo)}
    </div><p class="dica">Se mais de um profissional usar este computador, troque aqui antes de atender — cada ficha guarda quem a finalizou. Para uso realmente multiusuário, com login individual, use um PEP certificado.</p></div>
    <div class="cartao"><h3>Segurança</h3><div class="grade g4">
      <label>Bloquear após (minutos sem uso)<input type="number" data-cfg="seg.bloqueioMin" min="1" max="120" value="${minutosBloqueio()}"></label>
      <div class="col3" style="display:flex;gap:8px;align-items:end;flex-wrap:wrap">
        <button class="btn" id="aj-bloquear">🔒 Bloquear agora</button><button class="btn primario" id="aj-senha">Trocar senha mestra…</button></div></div>
      <p class="dica">Cifra AES-GCM 256 · chave derivada da senha com PBKDF2-SHA-256 e ${(ci?.iter || 0).toLocaleString('pt-BR')} iterações · senha criada em ${esc(fmtDataHora(ci?.criadoEm))}${ci?.trocadaEm ? ` · trocada em ${esc(fmtDataHora(ci.trocadaEm))}` : ''}.
      Ao trocar a senha, <b>todos os dados são recifrados</b> com uma chave nova. Backups antigos continuam abrindo com a senha nova (as chaves antigas ficam guardadas, protegidas por ela) — e também com a senha antiga, que valia quando foram gravados.
      <b>Sem a senha, não há recuperação.</b></p></div>
    <div class="cartao"><h3>Impressão</h3><div class="grade g4">
      <label>Fonte<select data-cfg="imp.fonte">${FONTES.map(f => `<option ${f.id === im.fonte ? 'selected' : ''}>${esc(f.id)}</option>`).join('')}</select></label>
      <label title="Cabeçalho, paciente e assinatura têm tamanho fixo">Tamanho do conteúdo clínico (pt)<input type="number" data-cfg="imp.tamanho" min="7" max="16" step="0.5" value="${im.tamanho}"></label>
      <label>Margem (mm)<input type="number" data-cfg="imp.margem" min="5" max="25" value="${im.margem}"></label>
      <div></div>
      <label class="chk col2"><input type="checkbox" data-cfg="imp.logo" ${im.logo ? 'checked' : ''}> Logotipo no cabeçalho</label>
      <label class="chk col2"><input type="checkbox" data-cfg="imp.adendos" ${im.adendos ? 'checked' : ''}> Incluir adendos na impressão</label>
      <div class="col4 amostra-fonte" id="amostra" style="font-family:${esc(fonteCSS(im.fonte))};font-size:${im.tamanho}pt">
        <b>S:</b> Cefaleia há 3 dias, sem febre. <b>A:</b> Cefaleia tensional (CIAP-2 N02). 0123456789</div>
      <div class="col4 logo-prev"><img id="aj-logo" src="${esc(im.logoImg || 'img/logo-sus.webp')}" alt="Logotipo">
        <label class="btn">Trocar imagem…<input type="file" id="aj-logo-arq" accept="image/*" hidden></label>
        <button class="btn" id="aj-logo-padrao" ${im.logoImg ? '' : 'disabled'}>Voltar ao logo do SUS</button></div>
    </div><p class="dica">O aviso de dados sensíveis (LGPD) sai sempre no rodapé das fichas impressas.</p></div>
    <div class="cartao"><h3>Dados separados por tipo (todos cifrados)</h3>
      <table class="tab-dados"><thead><tr><th>Tipo</th><th>Registros</th><th>Arquivo nas pastas</th></tr></thead><tbody>
        ${[['Pacientes', 'pacientes'], ['Atendimentos (fichas, versões e adendos)', 'atendimentos'], ['Modelos de texto', 'modelos'], ['Unidade, profissional e ajustes', 'config'], ['Trilha de auditoria', 'auditoria']]
          .map(([r, k]) => `<tr><td>${r}</td><td>${contagem[k]}</td><td><code>${Dados.ARQUIVOS[k]}</code></td></tr>`).join('')}
      </tbody></table></div>
    <div class="cartao"><h3>Pasta de dados</h3>
      <p class="dica">Tudo já fica salvo (cifrado) neste navegador. Para ter também os dados em arquivos, escolha uma pasta: ela recebe os cinco arquivos acima, cifrados, e a cada alteração só o do tipo alterado é regravado. Se a pasta já tiver esses arquivos (de outro computador), eles são juntados: o registro mais recente vence, e ficha finalizada nunca é substituída.
      ${Dados.temPastaAPI ? '' : '<br><b>Este navegador não permite gravar em pastas.</b> Use o Google Chrome ou o Microsoft Edge, ou baixe cópias abaixo.'}</p>
      ${Dados.temPastaAPI ? `<p>${Dados.pastaDadosNome ? `Pasta: <b>${esc(Dados.pastaDadosNome)}</b> — ${Dados.dadosOk ? '<span class="chip ok">gravando</span>' : '<span class="chip rasc">pausado: clique em Liberar</span>'}` : 'Nenhuma pasta de dados escolhida.'}
        ${Dados.erroDados ? `<br><span class="alergia">Último erro: ${esc(Dados.erroDados)}</span>` : ''}</p>
      <div class="barra"><button class="btn primario" id="aj-dados-pasta">${Dados.pastaDadosNome ? 'Trocar pasta…' : 'Escolher pasta de dados…'}</button>
        ${Dados.pastaDadosNome && !Dados.dadosOk ? '<button class="btn" id="aj-dados-liberar">Liberar</button>' : ''}
        ${Dados.pastaDadosNome ? '<button class="btn perigo" id="aj-dados-tirar">Desligar</button>' : ''}</div>` : ''}</div>
    <div class="cartao"><h3>Backup automático</h3>
      ${Dados.temPastaAPI ? `<p class="dica">Escolha uma pasta (de preferência num pendrive ou disco diferente, e diferente da pasta de dados). Ela recebe uma subpasta por dia, <code>AAAA-MM-DD</code>, com os arquivos cifrados, atualizada a cada 10 minutos se algo mudou. As cópias com mais de 30 dias são apagadas sozinhas.
        Ao desbloquear com a pasta liberada, o <b>último backup é lido</b> e juntado com os dados do navegador.</p>
      <p>${Dados.pastaNome ? `Pasta: <b>${esc(Dados.pastaNome)}</b> — ${Dados.pastaOk ? '<span class="chip ok">ligado</span>' : '<span class="chip rasc">pausado: clique em Liberar</span>'}${Dados.ultimoBackup ? ` · último backup: ${esc(fmtDataHora(Dados.ultimoBackup))}` : ''}` : 'Nenhuma pasta escolhida.'}
        ${Dados.puxado ? `<br><span class="dica">Ao abrir: lido o backup de <code>${esc(Dados.puxado.arquivo)}</code> (${Dados.puxado.registros} registro(s) atualizado(s)).</span>` : ''}
        ${Dados.erroBackup ? `<br><span class="alergia">Último erro: ${esc(Dados.erroBackup)}</span>` : ''}</p>
      <div class="barra"><button class="btn primario" id="aj-bk-pasta">${Dados.pastaNome ? 'Trocar pasta…' : 'Escolher pasta de backup…'}</button>
        ${Dados.pastaNome && !Dados.pastaOk ? '<button class="btn" id="aj-bk-liberar">Liberar</button>' : ''}
        ${Dados.pastaOk ? '<button class="btn" id="aj-bk-agora">Fazer backup agora</button>' : ''}
        ${Dados.pastaNome ? '<button class="btn perigo" id="aj-bk-tirar">Desligar</button>' : ''}</div>`
      : '<p class="dica"><b>Este navegador não permite gravar numa pasta.</b> Use o Google Chrome ou o Microsoft Edge para o backup automático, ou baixe cópias abaixo.</p>'}</div>
    <div class="cartao"><h3>Cópia de segurança manual</h3>
      <p class="dica">Baixa um arquivo único, cifrado, com tudo. A importação aceita esse arquivo, os arquivos das pastas (<code>pacientes.cifrado.json</code>…) e exportações cifradas de paciente. Arquivos de outra senha pedem a senha deles.</p>
      <div class="barra"><button class="btn" id="aj-exportar">Baixar cópia cifrada</button>
      <label class="btn">Importar…<input type="file" id="aj-importar" accept=".json,application/json" hidden></label></div></div></div>`;
  m.oninput = m.onchange = e => {
    const k = e.target.dataset.cfg; if (!k) return;
    const c2 = cfg(), [g, f] = k.split('.');
    let v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (e.target.type === 'number') { v = Number(v); if (!Number.isFinite(v)) return; }
    if (k === 'seg.bloqueioMin') v = Math.min(120, Math.max(1, v || 10));
    c2[g][f] = v; salvarCfg(c2);
    if (g === 'imp') { const a = $('#amostra'); a.style.fontFamily = fonteCSS(c2.imp.fonte); a.style.fontSize = c2.imp.tamanho + 'pt'; }
  };
  $('#aj-logo-arq').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 1.5e6) return aviso('Imagem grande demais (máx. 1,5 MB).', 'erro');
    const r = new FileReader();
    r.onload = () => { const c2 = cfg(); c2.imp.logoImg = r.result; salvarCfg(c2); renderAjustes(m); };
    r.readAsDataURL(f);
  };
  $('#aj-logo-padrao').onclick = () => { const c2 = cfg(); c2.imp.logoImg = ''; salvarCfg(c2); renderAjustes(m); };
  $('#aj-bloquear').onclick = () => bloquear('Programa bloqueado.', false);
  $('#aj-senha').onclick = dlgTrocarSenha;
  const arq = (id, f) => $(id) && ($(id).onclick = async () => {
    try { await f(); renderEstado(Dados.estado); renderTopo(); renderLista(); renderAjustes(m); }
    catch (e) { if (e.name !== 'AbortError') aviso('Não foi possível usar a pasta: ' + e.message, 'erro'); }
  });
  arq('#aj-dados-pasta', async () => { const n = await Dados.escolherPastaDados(); auditar('ligou a pasta de dados'); aviso(n ? `Pasta de dados ligada; ${n} registro(s) trazidos dela.` : 'Pasta de dados ligada.', 'ok'); });
  arq('#aj-dados-liberar', Dados.reconectar); arq('#aj-dados-tirar', Dados.desligarPastaDados);
  arq('#aj-bk-pasta', async () => { await Dados.escolherPasta(); auditar('ligou o backup automático'); avisoPuxado(); aviso('Backup automático ligado.', 'ok'); });
  arq('#aj-bk-liberar', async () => { await Dados.reconectar(); avisoPuxado(); });
  arq('#aj-bk-agora', async () => { await Dados.backupAgora(); aviso('Backup feito.', 'ok'); });
  arq('#aj-bk-tirar', Dados.desligarPasta);
  $('#aj-exportar').onclick = async () => {
    baixar(`fichas-atendimento-copia-${hoje()}.cifrado.json`, await Dados.exportarTudo());
    auditar('baixou cópia de segurança cifrada');
  };
  $('#aj-importar').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const txt = await f.text(), j = JSON.parse(txt);
      let n;
      if (j?.tipo === 'exportacao-paciente') {
        let dados = null;
        for (let t = 0; t < 3 && !dados; t++) {
          const s = await pedirSenhaArquivo('Exportação de paciente', t > 0); if (!s) return;
          try { dados = await Cripto.decifrarComSenha(j, s, 'paciente'); } catch {}
        }
        if (!dados) throw new Error('senha incorreta');
        n = Dados.juntar(dados);
      } else n = await Dados.importar(txt);
      auditar('importou arquivo', { detalhe: `${n} registro(s)` });
      aviso(`${n} registro(s) importado(s).`, 'ok'); renderTopo(); renderLista(); renderAjustes(m);
    } catch (e2) { if (e2.name !== 'AbortError') aviso('Não foi possível importar: ' + e2.message, 'erro'); }
  };
}

function dlgTrocarSenha() {
  const d = $('#dlg'), c = $('#dlg-corpo');
  d.style.width = '';
  c.innerHTML = `<h2>Trocar senha mestra</h2>
    <form id="ts-form" autocomplete="off"><div class="grade">
      <label>Senha atual<input type="password" id="ts-atual" autocomplete="current-password" required></label>
      <label>Nova senha (mínimo 10 caracteres)<input type="password" id="ts-nova" autocomplete="new-password" required></label>
      <div class="forca"><i id="ts-forca"></i></div>
      <label>Repita a nova senha<input type="password" id="ts-nova2" autocomplete="new-password" required></label>
      <p class="dica">Todos os dados serão recifrados com uma chave nova. A pasta de dados e o backup do dia são regravados. Outras abas abertas serão bloqueadas.
        <b>Guarde a nova senha: sem ela, não há recuperação.</b></p>
      <p class="erro" id="ts-erro" style="color:var(--verm);font-weight:600"></p></div>
    <div class="dlg-acoes"><span class="esp"></span><button type="button" class="btn" id="ts-no">Cancelar</button><button type="submit" class="btn primario" id="ts-ok">Trocar e recifrar</button></div></form>`;
  medidorForca($('#ts-nova'), $('#ts-forca'));
  $('#ts-no').onclick = () => d.close();
  $('#ts-form').onsubmit = async e => {
    e.preventDefault();
    const atual = $('#ts-atual').value, nova = $('#ts-nova').value, erro = $('#ts-erro');
    if (nova.length < 10) return erro.textContent = 'Use pelo menos 10 caracteres.';
    if (nova !== $('#ts-nova2').value) return erro.textContent = 'As novas senhas não são iguais.';
    if (forcaSenha(nova) < 2) return erro.textContent = 'Senha fraca demais.';
    if (nova === atual) return erro.textContent = 'A nova senha é igual à atual.';
    const ok = $('#ts-ok'); ok.disabled = true; ok.textContent = 'Recifrando… não feche a página';
    gravarAt();
    try {
      if (!(await Dados.trocarSenha(atual, nova))) { erro.textContent = 'Senha atual incorreta.'; ok.disabled = false; ok.textContent = 'Trocar e recifrar'; return; }
    } catch (e2) { erro.textContent = 'Erro: ' + e2.message + ' (nada foi alterado)'; ok.disabled = false; ok.textContent = 'Trocar e recifrar'; return; }
    auditar('trocou a senha mestra (dados recifrados)');
    d.close(); aviso('Senha trocada e dados recifrados.', 'ok');
    renderPrincipal();
  };
  d.showModal(); $('#ts-atual').focus();
}
