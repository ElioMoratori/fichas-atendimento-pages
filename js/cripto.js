'use strict';
/* ══════════════════════════════════════════════════════════════
   CRIPTOGRAFIA — Web Crypto do próprio navegador, nada de fora.

   • Senha mestra → PBKDF2-SHA-256 (600 000 iterações, sal aleatório
     de 16 bytes) → chave de embrulho (KEK, AES-GCM 256).
   • Os dados são cifrados com uma chave de dados aleatória (DEK,
     AES-GCM 256). A DEK fica guardada só "embrulhada" pela KEK;
     aberta, existe apenas na memória enquanto o programa está
     desbloqueado.
   • Cada registro é cifrado com IV aleatório de 12 bytes, e o
     tipo + id do registro entram como dado autenticado (AAD):
     um registro não pode ser trocado de lugar sem ser detectado.
══════════════════════════════════════════════════════════════ */
const Cripto = (() => {
  const ITER = 600000;
  const te = new TextEncoder(), td = new TextDecoder();
  const sutil = () => {
    if (!window.crypto?.subtle) throw new Error('Este navegador não oferece criptografia (Web Crypto). Use o Google Chrome ou o Microsoft Edge atualizados.');
    return crypto.subtle;
  };

  function b64(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = '';
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }
  const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const aleatorio = n => crypto.getRandomValues(new Uint8Array(n));
  const id = () => b64(aleatorio(9)).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]));

  /* Senha → KEK. Não extraível: nunca sai do motor de criptografia. */
  async function derivar(senha, sal, iter = ITER) {
    const base = await sutil().importKey('raw', te.encode(String(senha).normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return sutil().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iter }, base,
      { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey', 'encrypt', 'decrypt']);
  }
  const novaChave = () => sutil().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);

  async function embrulhar(dek, kek) {
    const iv = aleatorio(12);
    return { iv: b64(iv), k: b64(await sutil().wrapKey('raw', dek, kek, { name: 'AES-GCM', iv })) };
  }
  /* Falha (senha errada) se a etiqueta de autenticação não bater. */
  const desembrulhar = (w, kek, extraivel = false) =>
    sutil().unwrapKey('raw', deB64(w.k), kek, { name: 'AES-GCM', iv: deB64(w.iv) }, { name: 'AES-GCM' }, extraivel, ['encrypt', 'decrypt']);

  /* Objeto → texto base64 (IV + cifra). aad = contexto autenticado. */
  async function cifrar(chave, obj, aad) {
    const iv = aleatorio(12);
    const ct = new Uint8Array(await sutil().encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad) }, chave, te.encode(JSON.stringify(obj))));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    return b64(out);
  }
  async function decifrar(chave, txt, aad) {
    const b = deB64(txt);
    const pt = await sutil().decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: te.encode(aad) }, chave, b.subarray(12));
    return JSON.parse(td.decode(pt));
  }

  /* Arquivo protegido só por uma senha própria (exportação para o titular). */
  async function cifrarComSenha(obj, senha, tipo) {
    const sal = aleatorio(16), k = await derivar(senha, sal);
    return { kdf: { alg: 'PBKDF2-SHA-256', iter: ITER, sal: b64(sal) }, cifra: 'AES-GCM-256', dados: await cifrar(k, obj, 'exportacao:' + tipo) };
  }
  async function decifrarComSenha(env, senha, tipo) {
    const k = await derivar(senha, deB64(env.kdf.sal), env.kdf.iter);
    return decifrar(k, env.dados, 'exportacao:' + tipo);
  }

  async function sha256(txt) {
    const h = new Uint8Array(await sutil().digest('SHA-256', te.encode(txt)));
    return Array.from(h, x => x.toString(16).padStart(2, '0')).join('');
  }

  return { ITER, b64, deB64, aleatorio, id, derivar, novaChave, embrulhar, desembrulhar, cifrar, decifrar, cifrarComSenha, decifrarComSenha, sha256 };
})();
