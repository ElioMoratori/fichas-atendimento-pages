# Fichas de Atendimento

Registro de atendimentos (ficha clínica no formato **SOAP**) para a Atenção Primária / SUS. É **só HTML, CSS e JS**: não tem servidor nem instalação, funciona sem internet e **guarda tudo cifrado**.

## Como usar

Clique duas vezes em **`index.html`**. Use o **Google Chrome** ou o **Microsoft Edge** (atualizados).

1. **Primeiro uso:** crie a **senha mestra** (mínimo 10 caracteres; uma frase é melhor). Guarde-a em lugar seguro: **sem ela, os dados não podem ser recuperados — por ninguém**.
2. Em **Ajustes**, preencha a unidade e o profissional (nome e registro são obrigatórios para finalizar fichas).
3. Cadastre o paciente (**+ Novo paciente**) e clique em **+ Novo atendimento**.
4. Preencha o **S**ubjetivo, o **O**bjetivo (PA, FC, FR, Tax, SpO₂, peso, altura, glicemia — o **IMC é calculado**; valores fora da faixa ficam em vermelho), a **A**valiação (CID-10 e CIAP-2 em texto livre) e o **P**lano. Tudo é salvo sozinho como **rascunho**.
5. **Finalizar e assinar** trava a ficha. Depois disso:
   - **Adendo** acrescenta um texto com data, hora e profissional, sem mexer na ficha;
   - **Retificar** cria uma **nova versão** (com motivo obrigatório); a anterior continua no histórico, marcada como substituída.
6. **Histórico**: todas as fichas do paciente, em ordem cronológica (mais recentes ou mais antigas primeiro), com **busca** por texto, CID, CIAP, data ou tipo. Cada ficha finalizada tem um **código de integridade (SHA-256)**, conferido na tela (“✓ confere”).
7. **Modelos**: textos prontos para S, O, A e P; ao aplicar, são acrescentados ao que já está escrito. Também dá para salvar um modelo a partir de uma ficha.
8. **Imprimir** (botão ou `Ctrl+P`): escolha uma ou várias fichas; A4 retrato com pré-visualização. Cabeçalho, paciente e assinatura têm **tamanho fixo**; só o conteúdo clínico muda de tamanho. O aviso de dados sensíveis (LGPD) sai no pé de todas as páginas. Rascunhos saem com tarja e a marca “RASCUNHO”. Na janela do navegador, deixe **Margens: Padrão** e **Escala: 100%**.

**Bloquear:** botão **🔒 Bloquear agora** (ou `Ctrl+Shift+L`) — bloqueia também as outras abas abertas. O programa se bloqueia sozinho após **10 minutos sem uso** (ajustável em *Ajustes → Segurança*, de 1 a 120 min).

## Versão para o GitHub Pages (este repositório)

Este é um *fork* do repositório privado `fichas-atendimento`, preparado para ser publicado no **GitHub Pages**: <https://eliomoratori.github.io/fichas-atendimento-pages/>. O original continua ligado como `upstream`.

- **Funciona sem internet:** depois da primeira visita, o `sw.js` guarda o programa no navegador e a página abre mesmo offline. Quando há internet, a versão nova é baixada por trás e aparece o aviso **"Nova versão disponível — Atualizar agora"**.
- **Instala como aplicativo:** no Chrome/Edge, use o ícone de instalar na barra de endereço.
- **Os dados nunca vão para o GitHub:** o site entrega só o programa. Pacientes e fichas ficam **cifrados** no navegador de quem usa e nas pastas que essa pessoa escolher. A página não pode fazer nenhuma conexão (`connect-src 'none'`).
- **Endereço compartilhado:** tudo o que for publicado em `eliomoratori.github.io` (como o Prescrição Fácil) divide o mesmo armazenamento do navegador. Os dados continuam cifrados, mas não publique nesse endereço sites com scripts de terceiros.
- **Dados separados:** os dados usados pelo endereço do Pages ficam separados dos usados abrindo o `index.html` do disco. Para levar de um para o outro, use a pasta de dados, o backup ou a cópia manual (a senha é a mesma do arquivo).

### Ao publicar uma mudança

Se mudar qualquer arquivo do programa, troque também `VERSAO` em `sw.js` (por exemplo `fichas-atendimento-v2`). Se criar um arquivo novo, inclua-o na lista `ARQUIVOS` do `sw.js`.

### Trazer as novidades do original

```bash
git pull upstream main
```

O envio para o `upstream` está bloqueado de propósito: este fork nunca altera o repositório original.

## Onde ficam os dados

Tudo fica **neste computador**, sempre **cifrado**:

| Tipo | Arquivo nas pastas |
|---|---|
| Pacientes | `pacientes.cifrado.json` |
| Atendimentos (fichas, versões e adendos) | `atendimentos.cifrado.json` |
| Modelos de texto | `modelos.cifrado.json` |
| Unidade, profissional e ajustes | `unidade.cifrado.json` |
| Trilha de auditoria | `auditoria.cifrado.json` |

1. **No navegador (IndexedDB):** sempre. Um depósito por tipo; cada registro é guardado como `{ id, k, x }` — um id aleatório, o id da chave e o conteúdo cifrado. Só os registros alterados são regravados (~0,3 s depois da mudança). Outras abas abertas se atualizam na hora.
2. **Pasta de dados (Chrome/Edge):** em *Ajustes → Pasta de dados*. Recebe os cinco arquivos acima; a cada mudança só o do tipo alterado é regravado. Se a pasta já tiver arquivos (de outro computador), eles são **juntados**: o registro mais recente vence, ficha finalizada nunca é substituída e a auditoria só recebe acréscimos.
3. **Backup automático (Chrome/Edge):** em *Ajustes → Backup automático*. Uma subpasta por dia, `AAAA-MM-DD/`, com os mesmos arquivos, atualizada a cada 10 min se algo mudou; as de mais de 30 dias são apagadas sozinhas. **Ao desbloquear com a pasta liberada, o último backup é lido e juntado.** Prefira um pendrive ou outro disco.
4. **Cópia manual:** *Ajustes → Cópia de segurança manual* baixa um arquivo único cifrado. A importação aceita essa cópia, os arquivos das pastas e exportações cifradas de paciente.

Por segurança, o navegador pede autorização às pastas a cada abertura: clique no aviso **“Clique para liberar as pastas”** no topo.

Cada arquivo leva consigo a chave de dados **embrulhada pela senha**: com a senha, ele abre em outro computador. Se um arquivo foi gravado com **outra senha** (outro computador ou senha antiga), o programa pede a senha daquele arquivo.

> Limpar os dados de navegação apaga o que está no navegador. Ligue a pasta de dados e o backup. Nenhum arquivo de dados vai para o git (`.gitignore`).

## Segurança

- **Criptografia:** AES-GCM de 256 bits (Web Crypto do próprio navegador). Senha → **PBKDF2-SHA-256 com 600 000 iterações** e sal aleatório de 16 bytes → chave que “embrulha” a chave de dados. A chave de dados aberta só existe **na memória**, enquanto o programa está desbloqueado; a senha nunca é guardada. Cada registro tem IV aleatório e é autenticado junto com o seu tipo e id (não dá para trocar registros de lugar sem ser detectado).
- **Nada em texto claro:** nem no IndexedDB, nem nos arquivos, nem no `localStorage` (não é usado), nem no título da aba (fixo), nem nos nomes de arquivo.
- **Bloqueio:** ao bloquear (botão, atalho ou inatividade), o que estava pendente é gravado, e a chave e os dados abertos são apagados da memória e da tela. Tentativas erradas de senha geram espera crescente.
- **Troca de senha** (*Ajustes → Segurança*): gera uma chave de dados nova e **recifra tudo** numa única transação (se algo falhar, nada muda); regrava a pasta de dados e o backup do dia; bloqueia as outras abas. As chaves antigas ficam guardadas, protegidas pela senha nova, só para ainda abrir backups antigos.
- **Sem rede:** a política de segurança da página (CSP) proíbe qualquer conexão (`connect-src 'none'`), scripts de fora, frames e envio de formulários. Não há dependências externas.
- **Prontuário não se apaga nem se reescreve:** ficha finalizada é travada também na camada de dados; correção só por adendo ou nova versão. Rascunhos descartados e pacientes arquivados ficam marcados, não apagados.
- **Trilha de auditoria** (cifrada, só acréscimo): desbloqueio, bloqueio, cadastro e alteração de paciente (com os campos alterados), abertura do prontuário e de cada ficha, criação, edição de rascunho, descarte, finalização, adendo, retificação, impressão, exportação, importação e troca de senha — com data, hora e o profissional configurado. Veja em *Privacidade/LGPD*.

## LGPD

- Dados de saúde são **dados pessoais sensíveis** (Lei 13.709/2018, art. 5º, II). Base legal: **art. 11, II, “f”** (tutela da saúde, por profissionais e serviços de saúde); no serviço público, também art. 11, II, “b”, e art. 23. Finalidade: **exclusivamente o cuidado em saúde** e o registro exigido pela ética profissional (Res. CFM 1.638/2002 — prontuário; Res. CFM 1.821/2007 — guarda mínima de 20 anos e digitalização; Lei 13.787/2018).
- **Minimização:** o cadastro tem só o necessário ao cuidado; os campos são opcionais, exceto o nome.
- **Direitos do titular** (art. 18): em *Privacidade/LGPD → exportar os dados de um paciente* — cadastro, todas as fichas (versões e adendos) e os registros de acesso. **Cifrado** (com senha própria, definida na hora) ou **em claro** (só com confirmação explícita de que foi pedido pelo titular). O nome do arquivo não traz o nome do paciente. A **eliminação** não se aplica ao prontuário durante o prazo legal de guarda (art. 16, I); correções são feitas por adendo ou nova versão.

## Limitações (leia)

- **Não substitui um PEP certificado** (SBIS/CFM) nem o e-SUS APS/PEC. O código de integridade (SHA-256) mostra que o conteúdo não mudou, mas **não é assinatura digital ICP-Brasil** e não tem validade jurídica de documento assinado digitalmente. Para prontuário 100% eletrônico, sem papel, a Res. CFM 1.821/2007 exige sistema certificado (NGS2) e certificado digital. Com este programa, **imprima e assine** as fichas que precisam valer em papel.
- **Sem a senha, não há recuperação.** Não existe “esqueci a senha”.
- **Um usuário por vez:** não há login individual. O “quem” da auditoria e da assinatura é o profissional configurado em *Ajustes* — troque-o se outro profissional usar o computador. A auditoria protege contra alterações por fora do programa, mas quem tem a senha e acesso ao computador pode, em tese, manipular os arquivos com a própria chave.
- **Proteção do computador:** a criptografia protege os dados guardados. Enquanto o programa está desbloqueado, os dados estão abertos na memória e na tela; use senha de sessão no computador, não deixe a tela aberta e não instale extensões desconhecidas no navegador.
- A senha pode ser lembrada pelo gerenciador de senhas do navegador, se você permitir — prefira não permitir em computador compartilhado.
- Arquivos baixados (cópia, exportação) vão para a pasta de downloads: guarde-os com cuidado e apague o que não for mais necessário, principalmente exportações em claro.
- Pastas e backup automático dependem da *File System Access API* (Chrome/Edge). Em outros navegadores, use a cópia manual.
