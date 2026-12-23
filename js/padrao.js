'use strict';
/* Valores de partida: configuração, listas e modelos iniciais.
   Os modelos só são criados no primeiro uso; depois são seus. */
const FONTES = [
  { id: 'Ubuntu Sans', css: "'Ubuntu Sans', sans-serif" },
  { id: 'Open Sans', css: "'Open Sans', sans-serif" },
  { id: 'Lato', css: "'Lato', sans-serif" },
  { id: 'Noto Sans', css: "'Noto Sans', sans-serif" },
  { id: 'Liberation Sans (Arial)', css: "'Liberation Sans', Arial, Helvetica, sans-serif" },
  { id: 'Liberation Serif (Times)', css: "'Liberation Serif', 'Times New Roman', Times, serif" },
  { id: 'DejaVu Sans', css: "'DejaVu Sans', Verdana, sans-serif" },
  { id: 'Sistema', css: "system-ui, sans-serif" },
];
const fonteCSS = id => (FONTES.find(f => f.id === id) || FONTES[0]).css;

const TIPOS_ATEND = [
  'Consulta agendada', 'Demanda espontânea', 'Retorno', 'Consulta de cuidado continuado (crônicos)',
  'Pré-natal', 'Puericultura', 'Saúde da mulher / preventivo', 'Visita domiciliar',
  'Teleconsulta', 'Escuta inicial / acolhimento', 'Procedimento', 'Outro',
];
const TIPOS_GLICEMIA = { '': '—', jejum: 'jejum', pos: 'pós-prandial', casual: 'casual' };

/* Sinais vitais: chave, rótulo, unidade, faixa aceitável (para avisar erro de digitação). */
const VITAIS = [
  { k: 'pas', rot: 'PA sistólica', un: 'mmHg', min: 50, max: 300 },
  { k: 'pad', rot: 'PA diastólica', un: 'mmHg', min: 20, max: 200 },
  { k: 'fc', rot: 'FC', un: 'bpm', min: 20, max: 250 },
  { k: 'fr', rot: 'FR', un: 'irpm', min: 4, max: 90 },
  { k: 'tax', rot: 'Tax', un: '°C', min: 30, max: 44 },
  { k: 'spo2', rot: 'SpO₂', un: '%', min: 50, max: 100 },
  { k: 'peso', rot: 'Peso', un: 'kg', min: 0.3, max: 400 },
  { k: 'altura', rot: 'Altura', un: 'cm', min: 20, max: 250 },
  { k: 'glic', rot: 'Glicemia capilar', un: 'mg/dL', min: 10, max: 1000 },
];

const CONFIG_PADRAO = {
  id: 'cfg',
  unidade: { nome: 'Unidade Básica de Saúde', cnes: '', end: '', cidade: '', uf: '', tel: '', equipe: '' },
  prof: { nome: '', conselho: 'CRM', reg: '', uf: '', esp: '', cbo: '' },
  imp: { fonte: 'Ubuntu Sans', tamanho: 10.5, margem: 12, logo: true, logoImg: '', adendos: true, folhaNova: true },
  seg: { bloqueioMin: 10 },
};

const MODELOS_INICIAIS = [
  { nome: 'Hipertensão — retorno (exemplo)',
    s: 'Retorno para acompanhamento de HAS. Uso regular das medicações: ___. Nega cefaleia, dor torácica, dispneia ou edema.',
    o: 'BEG, corado, hidratado, eupneico. ACV: RCR 2T, BNF, sem sopros. AR: MV+ bilateral, sem RA. MMII sem edema.',
    a: 'Hipertensão arterial sistêmica ___ (controlada / não controlada).',
    p: 'Mantida a prescrição. Orientações sobre dieta hipossódica e atividade física. Solicitados exames de rotina. Retorno em ___ meses.' },
  { nome: 'IVAS — resfriado comum (exemplo)',
    s: 'Coriza, obstrução nasal e tosse seca há ___ dias. Nega febre alta, dispneia ou dor torácica.',
    o: 'BEG, afebril, eupneico. Oroscopia: hiperemia leve, sem exsudato. Otoscopia sem alterações. AR: MV+ sem RA.',
    a: 'Resfriado comum (CID-10 J00 / CIAP-2 R74).',
    p: 'Sintomáticos, hidratação e lavagem nasal com soro fisiológico. Orientados sinais de alarme. Retorno se piora ou febre persistente.' },
  { nome: 'Puericultura (exemplo)',
    s: 'Consulta de puericultura. Aleitamento: ___. Sono, eliminações e vacinação: ___.',
    o: 'Ativa e reativa. Fontanela anterior normotensa. Desenvolvimento neuropsicomotor adequado para a idade. Exame físico sem alterações.',
    a: 'Criança em acompanhamento de crescimento e desenvolvimento.',
    p: 'Orientações de aleitamento, sono seguro e prevenção de acidentes. Conferida a caderneta de vacinação. Próxima consulta em ___.' },
];
