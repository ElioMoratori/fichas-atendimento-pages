'use strict';
/* ════════════════════════════════════════════════════════════
   DADOS — sem servidor; tudo cifrado e salvo sozinho.

   Tipos (um depósito/arquivo cada):
     pacientes · atendimentos (fichas, versões e adendos) ·
     modelos · unidade (configuração) · auditoria (só acréscimo)

   Onde ficam — SEMPRE cifrados (AES-GCM, ver cripto.js):
   1. no navegador (IndexedDB): um depósito por tipo; cada registro
      guardado como { id, k, x } — id aleatório, id da chave e o
      conteúdo cifrado. Só os registros que mudaram são regravados;
   2. numa PASTA DE DADOS (Chrome/Edge): pacientes.cifrado.json,
      atendimentos.cifrado.json… — só o tipo alterado é regravado;
   3. numa PASTA DE BACKUP (Chrome/Edge): subpasta AAAA-MM-DD/ por
      dia com os mesmos arquivos, a cada 10 min se algo mudou;
      as de mais de 30 dias são apagadas. Ao abrir, o último backup
      é lido e juntado (o registro mais novo vence; nada é apagado).
   Cada arquivo leva a chave de dados embrulhada pela senha: com a
   senha, ele pode ser aberto em outro computador.

   O cofre (sal, nº de iterações e chaves embrulhadas) não é segredo
   e fica no depósito "kv". A senha nunca é guardada.
════════════════════════════════════════════════════════════ */
const Dados = (() => {
  const COLS = ['pacientes', 'atendimentos', 'modelos', 'config', 'auditoria'];
  const ARQ = { pacientes: 'pacientes', atendimentos: 'atendimentos', modelos: 'modelos', config: 'unidade', auditoria: 'auditoria' };
  const NOME_BD = 'fichas-atendimento', VERSAO_BD = 1, APP = 'fichas-atendimento', FORMATO = 1, SUFIXO = '.cifrado.json';
  const MANTER_BACKUPS = 30, INTERVALO_BACKUP = 10 * 60e3, DIA = /^\d{4}-\d{2}-\d{2}$/;
  const canal = 'BroadcastChannel' in window ? new BroadcastChannel('fichas-atendimento') : null;
  const novo = () => { const b = {}; COLS.forEach(c => b[c] = {}); return b; };

  let banco = novo(), bd = null, timer = null, estado = 'bloqueado', relogio = null;
  let cofre = null;            // { kdf, chave, anteriores } — sem segredo
  let chave = null;            // chave de dados atual (só em memória, desbloqueado)
  let chaves = new Map();      // id → chave (atual, anteriores e de arquivos de outro computador)
  let pastaDados = null, permDados = 'nenhum', erroDados = '';
  let pastaBk = null, permBk = 'nenhum', ultimoBackup = '', erroBackup = '', puxado = null;
  const sujoBD = new Map(COLS.map(c => [c, new Set()]));
  const sujoDados = new Set(), sujoBk = new Set();
  let falhasLeitura = 0;

  const ouvintes = { estado: [], atualizado: [], bloquearOutras: [] };
  const emitir = (ev, v) => ouvintes[ev].forEach(f => f(v));
  const setEstado = e => { estado = e; emitir('estado', e); };
  const precisaReconectar = () => (pastaDados && permDados !== 'granted') || (pastaBk && permBk !== 'granted');
  const estadoFinal = () => !chave ? 'bloqueado' : precisaReconectar() ? 'reconectar' : 'ok';
  const msgErro = e => String(e?.message || e);
  const agora = () => new Date().toISOString();
  const uid = () => Date.now().toString(36) + Cripto.id();

  /* Quem pede a senha de um arquivo cifrado com outra senha (definido pelo app). */
  let pedirSenha = async () => null;

  /* ══ IndexedDB ══ */
  function abrirBD() {
    return new Promise(res => {
      try {
        const r = indexedDB.open(NOME_BD, VERSAO_BD);
        r.onupgradeneeded = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
          for (const c of COLS) if (!db.objectStoreNames.contains(ARQ[c])) db.createObjectStore(ARQ[c], { keyPath: 'id' });
        };
        r.onsuccess = () => res(r.result);
        r.onerror = r.onblocked = () => res(null);
      } catch { res(null); }
    });
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const fim = t => new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); });
  const kvLer = async k => (await req(bd.transaction('kv').objectStore('kv').get(k))) ?? null;
  async function kvGravar(k, v) { const t = bd.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); await fim(t); }

  const aadReg = (col, id) => `${ARQ[col]}:${id}`;
  const cifrarReg = async (col, r) => ({ id: r.id, k: cofre.chave.id, x: await Cripto.cifrar(chave, r, aadReg(col, r.id)) });

  async function lerTudoDoBD() {
    const t = bd.transaction(COLS.map(c => ARQ[c]));
    const listas = await Promise.all(COLS.map(c => req(t.objectStore(ARQ[c]).getAll())));
    const out = novo();
    await Promise.all(COLS.map(async (c, i) => {
      for (const s of listas[i]) {
        try { const k = chaves.get(s.k); if (!k) throw 0; const r = await Cripto.decifrar(k, s.x, aadReg(c, s.id)); if (r.id === s.id) out[c][r.id] = r; else throw 0; }
        catch { falhasLeitura++; }
      }
    }));
    return out;
  }
  async function lerColDoBD(col) {
    const lista = await req(bd.transaction(ARQ[col]).objectStore(ARQ[col]).getAll());
    for (const s of lista) {
      try { const r = await Cripto.decifrar(chaves.get(s.k), s.x, aadReg(col, s.id)); banco[col][r.id] = r; } catch { falhasLeitura++; }
    }
  }

  /* ══ Junção (registro a registro) ══
     • auditoria: só acréscimo, nunca substitui;
     • ficha finalizada é imutável: não é trocada por rascunho nem por outra cópia;
     • no resto, o mais recente vence. */
  function vence(col, novoR, atual) {
    if (!atual) return true;
    if (col === 'auditoria') return false;
    const fN = novoR.status === 'finalizado', fA = atual.status === 'finalizado';
    if (fA) return false;
    if (fN) return true;
    return String(novoR.em || '') > String(atual.em || '');
  }
  function juntarCol(col, mapa) {
    let n = 0;
    for (const r of Object.values(mapa || {})) {
      if (!r?.id) continue;
      if (vence(col, r, banco[col][r.id])) { banco[col][r.id] = r; marcar(col, r.id); n++; }
    }
    return n;
  }
  const juntarTudo = b => COLS.reduce((n, c) => n + juntarCol(c, b?.[c]), 0);
  function marcar(col, id) { sujoBD.get(col).add(id); sujoDados.add(col); sujoBk.add(col); }

  /* ══ Cofre: criar, desbloquear, bloquear, trocar a senha ══ */
  async function preparar() {
    bd = await abrirBD();
    if (!bd) throw new Error('O navegador não permitiu guardar dados (IndexedDB). Não use janela anônima e verifique se o armazenamento de sites está permitido.');
    cofre = await kvLer('cofre');
    try { navigator.storage?.persist?.(); } catch {}
    if (canal) canal.onmessage = async ({ data }) => {
      if (data?.bloquear) { emitir('bloquearOutras', data.motivo || 'outra aba'); return; }
      if (data?.cofre) cofre = await kvLer('cofre');
      if (!chave) return;
      for (const c of (data?.cols || [])) await lerColDoBD(c);
      emitir('atualizado');
    };
    return !!cofre;
  }

  async function criarCofre(senha) {
    if (cofre) throw new Error('Já existe uma senha mestra neste navegador.');
    const sal = Cripto.aleatorio(16), kek = await Cripto.derivar(senha, sal, Cripto.ITER);
    const dek = await Cripto.novaChave();
    const novoCofre = { v: 1, kdf: { alg: 'PBKDF2-SHA-256', iter: Cripto.ITER, sal: Cripto.b64(sal) }, chave: { id: Cripto.id(), ...(await Cripto.embrulhar(dek, kek)) }, anteriores: [], criadoEm: agora() };
    await kvGravar('cofre', novoCofre);
    cofre = novoCofre;
    await abrirSessao(await Cripto.desembrulhar(cofre.chave, kek), kek);
  }

  /* Devolve false se a senha estiver errada. */
  async function desbloquear(senha) {
    cofre = await kvLer('cofre');
    const kek = await Cripto.derivar(senha, Cripto.deB64(cofre.kdf.sal), cofre.kdf.iter);
    let dek;
    try { dek = await Cripto.desembrulhar(cofre.chave, kek); } catch { return false; }
    await abrirSessao(dek, kek);
    return true;
  }

  async function abrirSessao(dek, kek) {
    chave = dek; chaves = new Map([[cofre.chave.id, dek]]);
    for (const a of cofre.anteriores || []) { try { chaves.set(a.id, await Cripto.desembrulhar(a, kek)); } catch {} }
    falhasLeitura = 0;
    banco = await lerTudoDoBD();
    const [pd, pb, ub] = await Promise.all(['pastaDados', 'pastaBackup', 'ultimoBackup'].map(kvLer));
    pastaDados = pd ?? null; pastaBk = pb ?? null; ultimoBackup = ub || ''; puxado = null;
    permDados = pastaDados ? await consultar(pastaDados) : 'nenhum';
    permBk = pastaBk ? await consultar(pastaBk) : 'nenhum';
    if (permDados === 'granted') await lerPastaDados();
    if (permBk === 'granted') { await puxarUltimoBackup(); await fazerBackup(false); }
    if ([...sujoBD.values()].some(s => s.size)) await persistir();
    clearInterval(relogio);
    relogio = setInterval(() => { if (chave && sujoBk.size) fazerBackup(false); }, 60e3);
    setEstado(estadoFinal());
  }
  async function consultar(h) { try { return await h.queryPermission({ mode: 'readwrite' }); } catch { return 'prompt'; } }

  /* Grava o que falta e apaga da memória a chave e os dados abertos. */
  async function bloquear(avisarOutras) {
    if (timer) { clearTimeout(timer); await persistir(); }
    clearInterval(relogio); relogio = null;
    chave = null; chaves = new Map(); banco = novo();
    sujoBD.forEach(s => s.clear()); sujoDados.clear(); sujoBk.clear();
    pastaDados = pastaBk = null; puxado = null;
    if (avisarOutras) canal?.postMessage({ bloquear: true, motivo: avisarOutras });
    setEstado('bloqueado');
  }

  /* Nova senha: nova chave de dados, TUDO recifrado numa única transação.
     As chaves antigas ficam guardadas (embrulhadas pela senha nova) só para
     ainda abrir backups antigos. Devolve false se a senha atual estiver errada. */
  async function trocarSenha(atual, nova) {
    const kekVelha = await Cripto.derivar(atual, Cripto.deB64(cofre.kdf.sal), cofre.kdf.iter);
    let velhas;
    try { velhas = await Promise.all([cofre.chave, ...(cofre.anteriores || [])].map(async w => ({ id: w.id, k: await Cripto.desembrulhar(w, kekVelha, true) }))); }
    catch { return false; }
    if (timer) { clearTimeout(timer); timer = null; }
    const sal = Cripto.aleatorio(16), kek = await Cripto.derivar(nova, sal, Cripto.ITER);
    const dekNova = await Cripto.novaChave();
    const novoCofre = { v: 1, kdf: { alg: 'PBKDF2-SHA-256', iter: Cripto.ITER, sal: Cripto.b64(sal) }, chave: { id: Cripto.id(), ...(await Cripto.embrulhar(dekNova, kek)) },
      anteriores: await Promise.all(velhas.map(async v => ({ id: v.id, ...(await Cripto.embrulhar(v.k, kek)) }))), criadoEm: cofre.criadoEm, trocadaEm: agora() };
    const cofreAntigo = cofre, chaveAntiga = chave;
    cofre = novoCofre; chave = await Cripto.desembrulhar(cofre.chave, kek);
    try {
      const cifrados = {};
      for (const c of COLS) cifrados[c] = await Promise.all(Object.values(banco[c]).map(r => cifrarReg(c, r)));
      const t = bd.transaction(['kv', ...COLS.map(c => ARQ[c])], 'readwrite');
      for (const c of COLS) { const s = t.objectStore(ARQ[c]); s.clear(); cifrados[c].forEach(x => s.put(x)); }
      t.objectStore('kv').put(cofre, 'cofre');
      await fim(t);
    } catch (e) { cofre = cofreAntigo; chave = chaveAntiga; throw e; }
    chaves = new Map([[cofre.chave.id, chave]]);
    for (const a of cofre.anteriores) chaves.set(a.id, await Cripto.desembrulhar(a, kek));
    sujoBD.forEach(s => s.clear());
    COLS.forEach(c => { sujoDados.add(c); sujoBk.add(c); });
    await gravarPastaDados(true);
    await fazerBackup(true);
    canal?.postMessage({ cofre: true, bloquear: true, motivo: 'senha trocada' });
    setEstado(estadoFinal());
    return true;
  }

  /* ══ Gravação ══ */
  function agendar() { clearTimeout(timer); setEstado('pendente'); timer = setTimeout(persistir, 300); }
  async function persistir() {
    timer = null;
    if (!chave) return;
    try {
      const cols = [];
      for (const c of COLS) {
        const ids = [...sujoBD.get(c)]; sujoBD.get(c).clear();
        if (!ids.length) continue;
        const regs = await Promise.all(ids.map(id => banco[c][id]).filter(Boolean).map(r => cifrarReg(c, r)));
        const t = bd.transaction(ARQ[c], 'readwrite'), s = t.objectStore(ARQ[c]);
        regs.forEach(r => s.put(r)); await fim(t);
        cols.push(c);
      }
      if (cols.length) canal?.postMessage({ cols });
      await gravarPastaDados(false);
      await fazerBackup(false);
      setEstado(estadoFinal());
    } catch (e) { console.error(e); setEstado('erro'); }
  }
  window.addEventListener('pagehide', () => { if (timer) { clearTimeout(timer); persistir(); } });

  /* ══ Arquivos cifrados (um por tipo) ══ */
  const envelope = (tipo, dados) => ({ app: APP, formato: FORMATO, tipo, salvoEm: agora(), cifra: 'AES-GCM-256',
    cofre: { kdf: cofre.kdf, chave: cofre.chave }, dados });

  /* Chave de um arquivo: a nossa, uma anterior ou — se veio de outro
     computador/senha — pede a senha daquele arquivo. */
  async function chaveDoArquivo(j, descricao) {
    const cid = j?.cofre?.chave?.id;
    if (!cid) throw new Error('arquivo sem chave');
    if (chaves.has(cid)) return chaves.get(cid);
    for (let t = 0; t < 3; t++) {
      const senha = await pedirSenha(descricao, t > 0);
      if (!senha) throw Object.assign(new Error('senha do arquivo não informada'), { name: 'AbortError' });
      try {
        const kek = await Cripto.derivar(senha, Cripto.deB64(j.cofre.kdf.sal), j.cofre.kdf.iter);
        const k = await Cripto.desembrulhar(j.cofre.chave, kek);
        chaves.set(cid, k); return k;
      } catch {}
    }
    throw new Error('senha do arquivo incorreta');
  }
  async function abrirEnvelope(txt, descricao) {
    const j = JSON.parse(txt);
    if (j?.app !== APP || !j.dados) throw new Error('arquivo não é das Fichas de Atendimento');
    const k = await chaveDoArquivo(j, descricao);
    return { tipo: j.tipo, dados: await Cripto.decifrar(k, j.dados, 'arquivo:' + j.tipo) };
  }

  async function gravarArquivo(dir, col) {
    const env = envelope(ARQ[col], await Cripto.cifrar(chave, banco[col], 'arquivo:' + ARQ[col]));
    const fh = await dir.getFileHandle(ARQ[col] + SUFIXO, { create: true });
    const w = await fh.createWritable();
    await w.write(JSON.stringify(env));
    await w.close();
  }
  async function lerArquivos(dir, onde) {
    let n = 0;
    for (const c of COLS) {
      let txt;
      try { txt = await (await (await dir.getFileHandle(ARQ[c] + SUFIXO)).getFile()).text(); }
      catch (e) { if (e.name === 'NotFoundError') continue; throw e; }
      if (!txt.trim()) continue;
      const { dados } = await abrirEnvelope(txt, `${onde} — ${ARQ[c]}${SUFIXO}`);
      n += juntarCol(c, dados);
    }
    return n;
  }

  /* ══ Pasta de dados ══ */
  async function gravarPastaDados(todos) {
    if (!chave || !pastaDados || permDados !== 'granted') return;
    const cols = todos ? COLS : [...sujoDados];
    try { for (const c of cols) { await gravarArquivo(pastaDados, c); sujoDados.delete(c); } erroDados = ''; }
    catch (e) { erroDados = msgErro(e); if (e.name === 'NotAllowedError') permDados = 'prompt'; }
  }
  async function lerPastaDados() {
    try { const n = await lerArquivos(pastaDados, 'Pasta de dados'); await gravarPastaDados(true); if (n) agendar(); return n; }
    catch (e) { erroDados = msgErro(e); return 0; }
  }
  async function ligarPastaDados(h) {
    pastaDados = h; permDados = 'granted';
    await kvGravar('pastaDados', pastaDados);
    const n = await lerPastaDados();
    setEstado(estadoFinal()); if (n) emitir('atualizado');
    return n;
  }
  async function escolherPastaDados() {
    return ligarPastaDados(await window.showDirectoryPicker({ id: 'fichas-atendimento-dados', mode: 'readwrite', startIn: 'documents' }));
  }
  async function desligarPastaDados() { pastaDados = null; permDados = 'nenhum'; await kvGravar('pastaDados', null); setEstado(estadoFinal()); }

  /* ══ Pasta de backup ══ */
  async function entradasBackup() {
    const lista = [];
    for await (const [n, h] of pastaBk.entries()) if (h.kind === 'directory' && DIA.test(n)) lista.push({ dia: n, h });
    return lista.sort((a, b) => a.dia.localeCompare(b.dia));
  }
  async function fazerBackup(forcar) {
    if (!chave || !pastaBk || permBk !== 'granted') return false;
    if (!Object.keys(banco.pacientes).length && !forcar) return false;
    const dia = hoje(), novoDia = !ultimoBackup.startsWith(dia);
    if (!forcar && !novoDia && Date.now() - Date.parse(ultimoBackup) < INTERVALO_BACKUP) return false;
    const cols = forcar || novoDia ? COLS : [...sujoBk];
    if (!cols.length) return false;
    try {
      const sub = await pastaBk.getDirectoryHandle(dia, { create: true });
      for (const c of cols) { await gravarArquivo(sub, c); sujoBk.delete(c); }
      ultimoBackup = local().replace('Z', '');
      erroBackup = '';
      await kvGravar('ultimoBackup', ultimoBackup);
      const lista = await entradasBackup();
      for (const x of lista.slice(0, Math.max(0, lista.length - MANTER_BACKUPS))) await pastaBk.removeEntry(x.dia, { recursive: true });
      return true;
    } catch (e) {
      erroBackup = msgErro(e);
      if (e.name === 'NotAllowedError' || e.name === 'SecurityError') { permBk = 'prompt'; setEstado(estadoFinal()); }
      return false;
    }
  }
  async function puxarUltimoBackup() {
    if (!chave || !pastaBk || permBk !== 'granted') return 0;
    try {
      const ult = (await entradasBackup()).pop();
      if (!ult) return 0;
      const n = await lerArquivos(ult.h, `Backup ${ult.dia}`);
      puxado = { arquivo: ult.dia, registros: n, em: agora() };
      if (n) { agendar(); emitir('atualizado'); }
      return n;
    } catch (e) { erroBackup = 'Leitura do último backup: ' + msgErro(e); return 0; }
  }
  async function ligarPastaBackup(h) {
    pastaBk = h; permBk = 'granted';
    await kvGravar('pastaBackup', pastaBk);
    await puxarUltimoBackup();
    await fazerBackup(true);
    setEstado(estadoFinal());
  }
  async function escolherPasta() {
    return ligarPastaBackup(await window.showDirectoryPicker({ id: 'fichas-atendimento-backup', mode: 'readwrite', startIn: 'documents' }));
  }
  async function desligarPasta() { pastaBk = null; permBk = 'nenhum'; await kvGravar('pastaBackup', null); setEstado(estadoFinal()); }
  async function backupAgora() { if (!(await fazerBackup(true))) throw new Error(erroBackup || 'pasta de backup não está liberada'); }

  async function reconectar() {
    if (!chave) return;
    if (pastaDados && permDados !== 'granted') {
      permDados = await pastaDados.requestPermission({ mode: 'readwrite' });
      if (permDados === 'granted') await lerPastaDados();
    }
    if (pastaBk && permBk !== 'granted') {
      permBk = await pastaBk.requestPermission({ mode: 'readwrite' });
      if (permBk === 'granted') { await puxarUltimoBackup(); await fazerBackup(false); }
    }
    setEstado(estadoFinal()); emitir('atualizado');
  }

  /* ══ Registros ══ */
  function exigirChave() { if (!chave) throw new Error('Programa bloqueado.'); }
  function salvar(col, rec) {
    exigirChave();
    const atual = rec.id && banco[col][rec.id];
    if (col === 'auditoria' && atual) throw new Error('A trilha de auditoria não pode ser alterada.');
    if (atual?.status === 'finalizado') throw new Error('Registro finalizado não pode ser alterado: use adendo ou nova versão.');
    rec.id ||= uid(); rec.criadoEm ||= agora(); rec.em = agora();
    banco[col][rec.id] = rec; marcar(col, rec.id); agendar();
    return rec;
  }
  /* Exclusão por marcação: o registro continua guardado, só deixa de aparecer. */
  function excluir(col, id) { const r = banco[col][id]; if (r) salvar(col, { ...r, excluido: true, excluidoEm: agora() }); }
  function obter(col, id, comExcluidos) { const r = banco[col][id]; return r && (comExcluidos || !r.excluido) ? r : null; }
  function listar(col, f, comExcluidos) { return Object.values(banco[col]).filter(r => (comExcluidos || !r.excluido) && (!f || f(r))); }

  /* Cópia manual: um arquivo cifrado com tudo. */
  async function exportarTudo() { exigirChave(); return JSON.stringify(envelope('tudo', await Cripto.cifrar(chave, banco, 'arquivo:tudo'))); }
  async function importar(txt) {
    exigirChave();
    const { tipo, dados } = await abrirEnvelope(txt, 'Arquivo importado');
    const col = COLS.find(c => ARQ[c] === tipo);
    const n = tipo === 'tudo' ? juntarTudo(dados) : col ? juntarCol(col, dados) : 0;
    agendar(); return n;
  }
  /* Junta registros vindos de uma exportação de paciente já aberta. */
  function juntar(b) { exigirChave(); const n = juntarTudo(b); agendar(); return n; }

  /* Só para conferência: o que está de fato gravado no IndexedDB (cifrado). */
  async function cru(col) { return req(bd.transaction(ARQ[col]).objectStore(ARQ[col]).getAll()); }

  return { preparar, criarCofre, desbloquear, bloquear, trocarSenha,
    salvar, excluir, obter, listar, exportarTudo, importar, juntar, uid, agora, reconectar, cru,
    escolherPastaDados, ligarPastaDados, desligarPastaDados, escolherPasta, ligarPastaBackup, desligarPasta, backupAgora,
    set pedirSenha(f) { pedirSenha = f; },
    get temCofre() { return !!cofre; }, get desbloqueado() { return !!chave; }, get cofreInfo() { return cofre ? { iter: cofre.kdf.iter, criadoEm: cofre.criadoEm, trocadaEm: cofre.trocadaEm || '', chavesAnteriores: (cofre.anteriores || []).length } : null; },
    get falhasLeitura() { return falhasLeitura; },
    get temPastaAPI() { return 'showDirectoryPicker' in window; },
    get pastaDadosNome() { return pastaDados?.name || ''; }, get dadosOk() { return !!pastaDados && permDados === 'granted'; },
    get erroDados() { return erroDados; },
    get pastaNome() { return pastaBk?.name || ''; }, get pastaOk() { return !!pastaBk && permBk === 'granted'; },
    get ultimoBackup() { return ultimoBackup; }, get puxado() { return puxado; }, get erroBackup() { return erroBackup; },
    get estado() { return estado; }, ARQUIVOS: Object.fromEntries(COLS.map(c => [c, ARQ[c] + SUFIXO])),
    on: (ev, f) => ouvintes[ev].push(f) };
})();
