'use strict';
/* Utilitários: escape, datas, idade, formatação. */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escNL = v => esc(v).replace(/\n/g, '<br>');

const local = (d = new Date()) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString(); };
const hoje = () => local().slice(0, 10);
const agoraInput = () => local().slice(0, 16);               // valor de <input type="datetime-local">
const fmtData = iso => { if (!iso) return ''; const [a, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
const fmtDataHora = iso => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
/* "2026-12-23T14:05" (hora local, sem fuso) → "23/12/2026 14:05" */
const fmtLocal = v => v ? `${fmtData(v)}${v.length > 10 ? ' ' + v.slice(11, 16) : ''}` : '';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dataExtenso = iso => { if (!iso) return ''; const [a, m, d] = iso.slice(0, 10).split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${a}`; };

function idade(nasc, ref) {
  if (!nasc) return '';
  const n = new Date(nasc + 'T12:00'), r = ref ? new Date(ref.slice(0, 10) + 'T12:00') : new Date();
  let anos = r.getFullYear() - n.getFullYear(), meses = r.getMonth() - n.getMonth();
  if (r.getDate() < n.getDate()) meses--;
  if (meses < 0) { anos--; meses += 12; }
  if (anos < 0) return '';
  if (anos < 2) { const tm = anos * 12 + meses; return tm < 1 ? 'menos de 1 mês' : `${tm} ${tm === 1 ? 'mês' : 'meses'}`; }
  return `${anos} anos`;
}
function anosCompletos(nasc, ref) {
  if (!nasc) return null;
  const n = new Date(nasc + 'T12:00'), r = ref ? new Date(ref.slice(0, 10) + 'T12:00') : new Date();
  let a = r.getFullYear() - n.getFullYear();
  if (r.getMonth() < n.getMonth() || (r.getMonth() === n.getMonth() && r.getDate() < n.getDate())) a--;
  return a;
}
const fmtCPF = v => { const d = String(v || '').replace(/\D/g, ''); return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : (v || ''); };
const fmtCNS = v => { const d = String(v || '').replace(/\D/g, ''); return d.length === 15 ? d.replace(/(\d{3})(\d{4})(\d{4})(\d{4})/, '$1 $2 $3 $4') : (v || ''); };
const SEXO = { F: 'Feminino', M: 'Masculino', I: 'Intersexo' };
const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const num = v => { const n = Number(String(v ?? '').replace(',', '.')); return String(v ?? '').trim() && Number.isFinite(n) ? n : null; };

/* IMC a partir de peso (kg) e altura (cm). */
function imc(peso, alturaCm) {
  const p = num(peso), a = num(alturaCm);
  if (!p || !a) return null;
  const v = p / Math.pow(a / 100, 2);
  return Number.isFinite(v) && v > 5 && v < 120 ? Math.round(v * 10) / 10 : null;
}
/* Classificação OMS para adultos (≥ 20 anos). Abaixo disso, curvas de crescimento. */
function classeIMC(v, anos) {
  if (v == null) return '';
  if (anos != null && anos < 20) return 'menor de 20 anos: usar curvas de IMC por idade';
  if (anos != null && anos >= 60) return v < 22 ? 'baixo peso (idoso)' : v <= 27 ? 'eutrofia (idoso)' : 'sobrepeso (idoso)';
  return v < 18.5 ? 'baixo peso' : v < 25 ? 'eutrofia' : v < 30 ? 'sobrepeso' : v < 35 ? 'obesidade grau I' : v < 40 ? 'obesidade grau II' : 'obesidade grau III';
}

/* JSON com as chaves em ordem: a mesma ficha gera sempre o mesmo texto (código de integridade). */
function jsonEstavel(v) {
  if (Array.isArray(v)) return '[' + v.map(jsonEstavel).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + jsonEstavel(v[k])).join(',') + '}';
  return JSON.stringify(v ?? null);
}
const clonar = o => JSON.parse(JSON.stringify(o));

function debounce(f, ms) { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; d.cancelar = () => clearTimeout(t); return d; }
function aviso(msg, tipo = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + tipo; el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.classList.add('sai'), 2800); setTimeout(() => el.remove(), 3200);
}
function baixar(nome, texto, tipo = 'application/json') {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
