# SciShelf

**Repositório e Gerenciador Científico** — projeto acadêmico de Sistemas de Banco de Dados II da UFAM/ICET.

O repositório contém uma SPA React + Vite, uma API NestJS e um MongoDB local integrados em monorepo. O banco é executado como replica set de um membro para permitir o desenvolvimento das operações transacionais previstas na AV2.

## Estrutura

```text
scishelf/
├── apps/
│   ├── frontend/       # React, TypeScript e Vite
│   └── backend/        # NestJS e TypeScript
├── docs/               # documentação local, não versionada
├── .agents/skills/     # skills locais do projeto
├── .github/workflows/  # verificação contínua
├── .env.example
├── compose.yaml        # MongoDB local e bootstrap do replica set
├── package.json
└── package-lock.json
```

`scripts/` contém a criação idempotente de índices e o ensaio local de Q01–Q05. O monólito mantém as responsabilidades de Documents, MetadataExtraction, Validation, Citations, Authors, Folders, Search e Storage.

A pasta `docs/` e o PDF `AV2_BDII_Overleaf_ABNT__4_.pdf` são locais e estão no `.gitignore`, por solicitação do responsável pelo projeto. Eles não acompanham clones do GitHub; as referências a esses documentos neste README só funcionam quando estão disponíveis na máquina. Solicite os registros ao responsável quando necessário. As instruções de instalação e as origens das skills estão descritas neste README.

## Pré-requisitos

- Linux ou ambiente compatível.
- Node.js 22.23.2, registrado em `.nvmrc`; a faixa suportada é Node 22 a partir de 22.12.
- npm 12.2.2. O projeto usa essa versão por `npx`, sem exigir instalação global.
- Docker 29 ou compatível, com Docker Compose e o daemon em execução.
- Poppler disponível no PATH da API para validar e processar PDFs. Em Debian ou Ubuntu, os comandos `pdfinfo` e `pdftotext` vêm no pacote `poppler-utils`.

Versões principais efetivamente resolvidas: React 19.3.1, Vite 8.3.7, NestJS 12.4.2, MongoDB Server 8.0.34, driver MongoDB 7.8.0, TypeScript 6.0.3, ESLint 10.14.0, Prettier 3.9.10 e Vitest 4.1.12. O `package-lock.json` é a fonte completa e reproduzível das dependências JavaScript.

## Instalação

Na raiz do repositório:

```bash
npx --yes npm@12.2.2 ci
```

Para uma atualização deliberada das dependências declaradas, use `npx --yes npm@12.2.2 install` e revise o lockfile resultante.

## Configuração local

Crie a configuração local a partir do modelo, caso ainda não exista (não sobrescreva um `.env` já configurado):

```bash
test -f .env || cp .env.example .env
```

Troque `MONGODB_ROOT_PASSWORD` e repita o mesmo valor, codificado para URL se necessário, na senha de `MONGODB_URI`. O arquivo `.env` é ignorado pelo Git. Não grave credenciais reais em `.env.example`.

Para gerar uma senha local sem caracteres que exijam codificação na URI, use `openssl rand -hex 24` e copie o resultado para os dois campos. Não use a senha de exemplo como credencial definitiva. Mantenha também usuário, nome do banco e porta coerentes entre as variáveis e a URI. Se alterar `MONGODB_PORT`, atualize a porta em `MONGODB_URI`.

Valide e inicie o banco:

```bash
docker compose config --quiet
docker compose up -d --wait
npm run db:indexes
```

O Compose gera uma chave interna em volume próprio, cria o usuário local e configura o replica set `rs0` de forma idempotente. Os dados, a configuração e a chave ficam em volumes persistentes. A porta do banco é publicada somente em `127.0.0.1`.

O replica set possui um único membro. Ele permite testar transações multidocumento, mas não fornece alta disponibilidade.

Execute `npm run db:indexes` em bancos novos e após atualizar uma instalação existente. O script mantém I01–I13 e os índices de consulta da fila de citações e reconciliação de arquivos.

A imagem padrão é `mongo:8.0.34`. Em Ubuntu 26.04 com o kernel `7.0.0-*-generic`, essa versão pode encerrar durante a inicialização. Para um ambiente novo e isolado, use outra porta em `.env` e inicie com `MONGODB_IMAGE=mongo:8.2.7 docker compose -p scishelf82 up -d --wait`. O nome de projeto cria volumes separados. Use o mesmo nome ao parar a instância. [Registro do MongoDB sobre a incompatibilidade](https://jira.mongodb.org/browse/SERVER-136848)

## Desenvolvimento por outros integrantes

Cada integrante executa sua própria SPA, API e instância MongoDB local. O GitHub distribui o código e o lockfile; não distribui o `.env`, documentos enviados, dados do banco nem volumes Docker. Um clone novo começa com o banco vazio. A senha de outra máquina não é necessária para esse fluxo.

### Primeiro acesso após clonar

Substitua `URL_DO_REPOSITORIO` pela URL real do projeto no GitHub:

```bash
git clone URL_DO_REPOSITORIO scishelf
cd scishelf

# Se utilizar nvm, instalar e selecionar a versão de .nvmrc
nvm install
nvm use

# Executar a instalação na raiz, para os dois workspaces
npx --yes npm@12.2.2 ci

# Criar somente se ainda não existir
test -f .env || cp .env.example .env
```

Antes de continuar, edite o `.env` conforme a seção **Configuração local** e defina sua própria senha nos dois campos indicados. Depois:

```bash
docker compose config --quiet
docker compose up -d --wait
npm run db:indexes
npm run dev
```

Abra `http://localhost:5173` e confirme o estado dos serviços em `http://localhost:3000/api/v1/health`. Os comandos pressupõem Linux; no Windows, utilize uma distribuição Linux no WSL2 com a integração do Docker Desktop habilitada. O VS Code e as skills do Codex são opcionais para executar e desenvolver a aplicação.

### Acesso ao MongoDB local

| Configuração          | Valor                                                   |
| --------------------- | ------------------------------------------------------- |
| Endereço              | `127.0.0.1`                                             |
| Porta                 | `MONGODB_PORT`, padrão `27017`                          |
| Banco                 | `MONGODB_DATABASE`, padrão `scishelf_dev`               |
| Usuário               | `MONGODB_ROOT_USERNAME`, padrão `scishelf_root`         |
| Senha                 | Valor local de `MONGODB_ROOT_PASSWORD`, repetido na URI |
| Banco de autenticação | `admin`                                                 |
| Replica set           | `rs0`                                                   |
| Conexão direta        | `directConnection=true`                                 |

Use a `MONGODB_URI` do seu `.env` no cliente MongoDB de sua preferência. Essas são credenciais administrativas do ambiente de desenvolvimento. A chave interna do replica set é gerada automaticamente no volume `mongo_keyfile`; ela não é a senha do usuário e não precisa ser copiada para outro integrante.

O endereço `localhost` aponta sempre para a própria máquina. Compartilhar a senha atual não dá acesso remoto a este banco, cuja porta está limitada a `127.0.0.1`. Um banco compartilhado exigiria configuração própria de rede e acesso; isso não está configurado nesta base.

### Rotina de colaboração

- Desenvolva cada tarefa em uma branch e use pull requests para revisão.
- Após atualizar a branch, execute novamente `npx --yes npm@12.2.2 ci` quando o lockfile mudar e `npm run db:indexes` quando houver alterações nos índices.
- Execute os comandos da seção **Verificação** antes de abrir o pull request. O CI usa valores de teste e substituições de banco; não exige a senha de desenvolvimento nem comprova integração com MongoDB real.
- Versione o código, `package-lock.json`, `.env.example`, Compose, testes, README e skills do projeto. A pasta `docs/` permanece local. Mantenha os valores de exemplo sem segredos reais. Variáveis `VITE_*` são expostas ao navegador; não as utilize para senhas ou tokens privados.
- Consulte os contratos implementados abaixo e a seção de verificação para reproduzir os testes.
- `docker compose down` preserva os dados. O parâmetro `--volumes` remove o banco e a chave local; use-o somente quando a intenção for apagar esses dados.

### Conferência antes de enviar ao GitHub

O `.gitignore` cobre ambientes locais, credenciais, chaves, dependências, builds, caches, logs, dumps, backups, a pasta `docs/`, o PDF da AV2 e diretórios locais de dados. Coloque futuros PDFs de teste ou upload em `uploads/` ou `data/`, não junto aos fontes.

```bash
# Conferir arquivos que seriam enviados; estes comandos não criam commits
git status --short
git ls-files --cached --ignored --exclude-standard
git check-ignore -v .env apps/frontend/dist/index.html apps/backend/dist/main.js
```

O segundo comando deve ficar sem saída: regras de ignore não removem arquivos que já tenham sido adicionados ao índice. Caso apareça um arquivo sensível, retire-o do índice antes de publicar. O `.gitignore` também não detecta senhas coladas dentro de fontes ou do README; revise o conteúdo antes do envio. Esta configuração prepara o desenvolvimento local, sem realizar commit, push ou publicação.

## Execução da aplicação

```bash
# frontend e backend juntos
npm run dev

# somente o frontend, em http://localhost:5173
npm run dev:frontend

# somente o backend, em http://localhost:3000
npm run dev:backend
```

Recursos locais:

- Frontend: `http://localhost:5173`
- Health check: `http://localhost:3000/api/v1/health`
- Swagger: `http://localhost:3000/api/docs`

O frontend consulta o health check real e apresenta carregamento, sucesso ou erro. A API falha durante a inicialização se não puder estabelecer a conexão inicial com o banco.

A navegação da SPA usa fragmentos de URL.

| Tela             | Função                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------- |
| `#catalog`       | Cria e lista repositórios. Alterna entre repositórios, catálogo aprovado e quarentena. |
| `#folders/:id`   | Recebe PDFs por seleção ou arraste, permite revisar sugestões e gerencia o conteúdo.   |
| `#documents/:id` | Mostra pendências, arquivo, extração, revisão, aprovação, citações e exclusão global.  |
| `#history/:id`   | Consulta os dados preservados e o estado da limpeza do arquivo após exclusão.          |
| `#networks`      | Consulta citações em até três saltos e coautorias a partir da identidade selecionada.  |

A área de filtros bibliográficos combina texto, tipo, DOI, ano, autoria cadastrada e metadados. A seleção de autoria apresenta identidades homônimas separadas. A área de filtros também permite entrar na quarentena para revisão.

O cadastro de documentos pela interface é feito dentro de um repositório. Os antigos atalhos **Novo documento** e **Cadastrar documento** foram removidos; acessar `#new` exibe o catálogo.

### Adicionar um PDF dentro de um repositório

1. Abra o repositório no catálogo. Em **Adicionar documento → Enviar PDF**, escolha o tipo documental.
2. Arraste um PDF para a área indicada ou clique em **Procurar PDF**. É permitido um arquivo de até 25 MiB por envio.
3. Clique em **Enviar PDF**. O sistema cria um cadastro em quarentena, armazena o arquivo no GridFS e associa o documento ao repositório aberto.
4. Acompanhe a extração e clique em **Revisar dados do PDF** para conferir as sugestões, completar os campos e salvar. Quando não houver dados extraídos, use o preenchimento manual.
5. Abra o documento para conferir as pendências e aprovar após a revisão. O upload e o salvamento dos metadados não aprovam o cadastro.

A extração utiliza o Poppler existente e depende dos metadados e do texto disponíveis no PDF. PDFs digitalizados sem texto não passam por OCR. As referências continuam como candidatas até sua revisão.

Se o upload ou a associação falhar após a criação do cadastro, **Continuar envio ao repositório** reutiliza seu identificador e consulta o estado do arquivo antes de reenviar. Durante um envio incompleto, somente o identificador é guardado no `sessionStorage` da aba, separado por repositório; o arquivo precisa ser selecionado novamente após recarregar a página. Quando o navegador permite esse armazenamento, o cadastro pode ser retomado na mesma aba. Se o arquivo já estiver armazenado, somente a associação será repetida. Envios em recuperação devem aguardar a rotina existente ou ser tratados nos detalhes do documento.

A opção **Buscar documento existente** permanece disponível, incluindo o filtro de quarentena, sem fazer outra cópia do PDF.

### Excluir um repositório

Abra a pasta e clique em **Excluir repositório** ao lado do título. Confira o nome na janela e escolha **Confirmar exclusão do repositório**. **Cancelar** ou a tecla Esc fecham a confirmação sem excluir a pasta. Após a exclusão, a aplicação retorna ao catálogo.

A exclusão é permanente para a pasta e remove somente seus vínculos em `folder_documents`. Os documentos, PDFs, autores, citações e associações com outras pastas são preservados, inclusive documentos em quarentena. Mesmo um documento que estava apenas nessa pasta continua disponível nos filtros **Documentos aprovados** ou **Quarentena** do catálogo. A operação não oferece restauração da pasta. Criar outra com o mesmo nome gera uma nova identidade e exige novas associações.

A API remove pasta e vínculos na mesma transação. Uma associação concorrente é serializada com essa exclusão para impedir vínculos com uma pasta inexistente. Excluir um documento continua sendo uma ação independente nos detalhes do documento.

### Interface com daisyUI

A SPA integra daisyUI e Tailwind ao Vite e oferece os componentes e estilos pelo build local. Os grafos usam Canvas e apresentam os mesmos nós, relações e distâncias em listas acessíveis.

## API

O Swagger fica em `/api/docs`. As rotas da tabela usam o prefixo `/api/v1`.

| Método e rota                               | Comportamento                                                                                                              |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `POST /documents`                           | Cadastra um rascunho e devolve ID e pendências.                                                                            |
| `GET /documents/:id`                        | Recupera um registro ativo no contexto de revisão.                                                                         |
| `PATCH /documents/:id/metadata`             | Corrige dados, recalcula pendências e exige nova revisão.                                                                  |
| `POST /documents/:id/approval`              | Aprova a revisão especificada quando os critérios do tipo são atendidos.                                                   |
| `POST /documents/:id/file`                  | Anexa um PDF multipart no campo `file`.                                                                                    |
| `GET /documents/:id/file`                   | Transmite o PDF vinculado; `?download=1` envia como anexo.                                                                 |
| `POST /documents/:id/extraction`            | Reprocessa as etapas de extração com falha.                                                                                |
| `DELETE /documents/:id`                     | Exclui logicamente o registro e retira seus vínculos com pastas.                                                           |
| `GET /documents/:id/history`                | Consulta o registro excluído, o arquivo e o estado da recuperação.                                                         |
| `POST /documents/:id/file/recovery`         | Reagenda uma operação de arquivo marcada para intervenção manual.                                                          |
| `GET /search/documents`                     | Pesquisa registros `approved/public` com `deletedAt=null`.                                                                 |
| `GET /documents/quarantine`                 | Pesquisa a fila separada de registros `quarantine/restricted`.                                                             |
| `GET /authors?name=…&page=1`                | Pesquisa o nome canônico e retorna as identidades correspondentes.                                                         |
| `POST /folders`, `GET /folders`             | Cria pastas e lista por nome ou descrição.                                                                                 |
| `DELETE /folders/:id`                       | Exclui a pasta e seus vínculos em transação; preserva documentos, arquivos e citações. Retorna 204, ou 404 se inexistente. |
| `GET /folders/:id/documents`                | Lista vínculos em páginas de 20 itens, do mais recente para o mais antigo. Aceita `documentType`, `fromYear` e `toYear`.   |
| `PUT /folders/:id/documents/:documentId`    | Cria a associação de forma idempotente.                                                                                    |
| `DELETE /folders/:id/documents/:documentId` | Retira a associação.                                                                                                       |
| `GET /search/documents/:id/cited-by`        | Q01, consulta obras que citam o documento.                                                                                 |
| `GET /search/authors/:id/cited-by?depth=1`  | Q02, expande as citações aos trabalhos do autor em um a três saltos.                                                       |
| `GET /search/authors/:id/coauthors`         | Q03, consulta coautorias e as respectivas obras em conjunto.                                                               |

**Metadados e aprovação.** O PATCH faz mescla superficial de `metadata`. Use `clearMetadata` com os nomes dos campos a remover e `null` para limpar o título ou o ano explícito. Em protocolos, o ano explícito prevalece. Quando ausente, o ano vem da data do protocolo. Registros anteriores sem origem do ano são considerados derivados quando os dois valores coincidem. A aprovação recebe `revision` e `reviewed: true`. Para artigos, `doiEvidence` registra a fonte consultada pelo Pesquisador e a evidência de correspondência do DOI à obra. A revisão registra essa evidência separadamente do resultado de serviços externos. A busca rejeita parâmetros fora do contrato.

**Pesquisa.** Q05 pagina de 20 em 20 e ordena por relevância textual ou por ano decrescente, com ID como desempate. Aceita `q`, `doi`, `documentType`, `year`, `authorId`, `journal`, `conference`, `institution`, `program`, `course`, `organization`, `reportNumber` e `version`. Q01 e Q02 aceitam `historical=true` para incluir obras previamente aprovadas no contexto histórico. As obras históricas encontradas durante a expansão são terminais. Q02 devolve uma resposta limitada a 1.000 documentos, prazo de 5 s e orçamentos de 50.000 arestas no total, 20.000 por nível e 2.000 por documento. Quando há truncamento, a API informa o motivo e a última profundidade concluída.

**Citações.** As rotas partem de `/documents/:id/citations`. O GET lista candidatos e referências confirmadas. O POST em `/candidates` cria uma referência manual e o PATCH em `/candidates/:candidateId` corrige um candidato pendente. Use POST em `/candidates/:candidateId/confirmation` ou `/rejection` para registrar a decisão, com `reviewed: true` e, para conferir a versão revisada, `updatedAt`. Depois, o GET em `/:citationId/suggestions` sugere destinos por DOI ou título, e o PATCH em `/:citationId/destination` registra o `documentId` escolhido e a `evidence`. Referências externas conservam o snapshot com destino nulo. Um segundo vínculo resolvido para o mesmo par recebe 409 e preserva a referência pendente de resolução.

**PDF e recuperação.** O limite multipart é 25 MiB por arquivo. A API valida a estrutura com `pdfinfo`, grava no GridFS por stream e calcula SHA-256. O identificador do arquivo é reservado no documento antes da gravação. Isso permite localizar e limpar inclusive os chunks de um envio interrompido. A extração local usa Poppler, reconhece um subconjunto de campos rotulados conforme o tipo e registra referências como candidatas. PDFs sem camada textual mantêm um estado que pode ser tratado manualmente. A associação de dados extraídos e a aprovação dependem da revisão do Pesquisador.

A rotina de reconciliação roda a cada 15 segundos e registra tentativas, código da ocorrência e identificador de correlação. Ela recupera envios completos pendentes de confirmação, libera reenvio após limpar gravações incompletas, retoma a extração e limpa PDFs removidos quando nenhum documento ativo depende deles. Após três falhas de recuperação ou cinco minutos desde o início da operação, o caso é sinalizado para intervenção. Use o endpoint de histórico ou de detalhes para consultar o estado e reagende a operação após corrigir a causa.

Para parar o ambiente sem apagar seus volumes, execute `docker compose down`.

## Verificação

```bash
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
npm run format:check
```

O CI executa essas verificações. Para incluir as provas de transações e GridFS, informe a URI de um replica set de teste. A suíte cria e remove um banco isolado com nome aleatório e usa Poppler para validar a amostra.

```bash
SCISHELF_INTEGRATION_MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0&directConnection=true' npm run test:e2e
```

O ensaio de carga é executado após o build com a mesma variável de ambiente e `node scripts/evaluate-av2.mjs`. O script imprime a metodologia e os resultados da execução em JSON.

### Auditoria funcional com exemplos preservados

`scripts/audit-functionalities.mjs` exercita a API em execução e o banco configurado no `.env`, cria repositórios **TESTES AV2** e preserva os exemplos, PDFs, candidatos, citações e históricos para inspeção. Os resultados e evidências também são gravados nas coleções diagnósticas `scishelf_test_runs` e `scishelf_test_results`; elas não fazem parte do modelo de domínio da AV2. A auditoria não altera documentos preexistentes. Os cenários de recuperação preparam falhas exclusivamente nos registros que ela própria criou.

Cada execução usa um identificador único, grava seu manifesto e evidências em `docs/testes/IDENTIFICADOR/` e lê os PDFs de `uploads/testes-scishelf/IDENTIFICADOR/`. Essas duas pastas são locais e ignoradas pelo Git. Para reproduzir uma execução com outro identificador, disponibilize `numpy-real.pdf` (preprint https://arxiv.org/pdf/2006.10256) e `resnet-real.pdf` (https://www.cv-foundation.org/openaccess/content_cvpr_2016/papers/He_Deep_Residual_Learning_CVPR_2016_paper.pdf) no diretório de entrada. Os PDFs sintéticos complementares são gerados pelo script. Os artigos reais continuam sujeitos à unicidade global do DOI: reutilizar seus DOIs em um banco já populado deve produzir conflito, e não outra cópia aprovada. Para repetir integralmente essa parte da auditoria, use uma instalação isolada, com sua própria API e banco.

```bash
# Com a API, o frontend e o MongoDB já em execução e os PDFs disponíveis:
SCISHELF_AUDIT_RUN_ID=AV2-20261129-120000 \
SCISHELF_PRESERVE_TEST_DATA=1 \
node --env-file=.env scripts/audit-functionalities.mjs
```

O relatório local da execução realizada neste ambiente está em [docs/relatorio-testes-funcionais.md](docs/relatorio-testes-funcionais.md). Ele apresenta a matriz de requisitos, os testes realizados, divergências, limitações do ensaio e links para os registros preservados.

`scripts/audit-ui.py` complementa o manifesto com testes em Firefox e screenshots. É opcional e requer Python 3, Firefox e um geckodriver já disponível em `127.0.0.1:4444`; não instala pacotes. Por padrão, os arquivos temporários usam `~/snap/firefox/common` quando essa pasta existe, ou o diretório temporário do sistema. `SCISHELF_BROWSER_FILES_DIR`, `SCISHELF_FRONTEND_URL` e `SCISHELF_WEBDRIVER_URL` permitem ajustar o ambiente sem editar o script.

```bash
python3 scripts/audit-ui.py docs/testes/IDENTIFICADOR/manifest.json
```

O ensaio `evaluate-av2.mjs` usa um banco separado `scishelf_load_...`, com massa sintética inserida diretamente para medir consultas. Essa massa não comprova validação bibliográfica ou aprovação pela API e não deve ser interpretada como acervo real. Para manter esse banco após o ensaio, além da URI de integração, defina `SCISHELF_KEEP_EVALUATION_DATABASE=1`. Sem essa opção, o script continua removendo apenas seu próprio banco temporário. A metodologia curta impressa pelo script difere do protocolo completo da seção 2.3.1 da AV2; seus resultados não comprovam os RNFs no cenário de referência.

## Variáveis de ambiente

O arquivo `.env.example` documenta a configuração do ambiente local.

| Variável                | Uso                                                            |
| ----------------------- | -------------------------------------------------------------- |
| `MONGODB_ROOT_USERNAME` | Usuário administrador criado no MongoDB local.                 |
| `MONGODB_ROOT_PASSWORD` | Senha local fornecida ao contêiner; deve permanecer em `.env`. |
| `MONGODB_DATABASE`      | Banco da aplicação.                                            |
| `MONGODB_PORT`          | Porta local publicada pelo Compose.                            |
| `MONGODB_IMAGE`         | Imagem opcional do Compose; o padrão é `mongo:8.0.34`.         |
| `MONGODB_URI`           | URI usada pelo único `MongoClient` da API.                     |
| `PORT`                  | Porta HTTP da API.                                             |
| `CORS_ORIGIN`           | Origens locais permitidas, separadas por vírgula.              |
| `VITE_API_BASE_URL`     | Base versionada da API consultada pelo frontend.               |

O backend valida a configuração na inicialização com `@nestjs/config` e Joi. Nenhuma resposta de health check inclui a URI ou as credenciais.

## Skills do projeto

As skills são instruções para o assistente de desenvolvimento. São opcionais para executar o SciShelf e ficam em `.agents/skills/`, junto ao código do projeto. Não são pacotes npm nem serviços da aplicação.

### Skills utilizadas

| Skill                                  | Pasta em `.agents/skills/`             | Finalidade                                                                   | Origem                                                                                                                                              |
| -------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scientific-repository-architecture`   | `scientific-repository-architecture`   | Preservar arquitetura e responsabilidades dos módulos.                       | Criada para o SciShelf a partir da AV2.                                                                                                             |
| `scientific-repository-business-rules` | `scientific-repository-business-rules` | Preservar regras de DOI, quarentena, pastas e histórico.                     | Criada para o SciShelf a partir da AV2.                                                                                                             |
| `nestjs-backend-conventions`           | `nestjs-backend-conventions`           | Orientar controllers, serviços, repositórios, DTOs e testes.                 | Criada para o SciShelf.                                                                                                                             |
| `mongodb-schema-design`                | `mongodb-schema-design`                | Orientar modelagem documental e relacionamentos.                             | [MongoDB](https://github.com/mongodb/agent-skills/tree/59c4a4ebed23666834c8c698a76afa91cd689365/skills/mongodb-schema-design), revisão `59c4a4e`.   |
| `mongodb-query-optimizer`              | `mongodb-query-optimizer`              | Orientar análise de consultas e índices quando houver demanda de desempenho. | [MongoDB](https://github.com/mongodb/agent-skills/tree/59c4a4ebed23666834c8c698a76afa91cd689365/skills/mongodb-query-optimizer), revisão `59c4a4e`. |
| `vercel-react-best-practices`          | `react-best-practices`                 | Orientar componentes e desempenho do React.                                  | [Vercel](https://github.com/vercel-labs/agent-skills/tree/1a2c79d4e6c4a2283dc2c614b6538cbe1ed5ca62/skills/react-best-practices), revisão `1a2c79d`. |
| `daisyui`                              | `daisyui`                              | Orientar componentes, cores e configuração do daisyUI 5.                     | [daisyUI](https://github.com/saadeghi/daisyui/tree/43bc54e9ea25a0f26d85392c169dae6b9839d6e5/skills/daisyui), revisão `43bc54e`.                     |

A pasta daisyUI inclui os guias auxiliares `daisyui-colors`, `daisyui-config`, `daisyui-install` e `daisyui-usage`; eles acompanham a skill principal e não exigem downloads separados. As origens completas, licenças, revisões e arquivos instalados estão em [docs/external-skills-review.md](docs/external-skills-review.md).

### Uso após clonar o SciShelf

As sete pastas já fazem parte dos arquivos do projeto. Depois de clonar, não é necessário reinstalar as skills externas ou copiá-las para uma pasta global. Abra a raiz `scishelf/` no Codex para utilizar as skills locais, conforme a [documentação oficial da OpenAI](https://learn.chatgpt.com/docs/build-skills). Caso alguma skill não apareça após uma alteração, reinicie o Codex.

Confira os arquivos principais a partir da raiz:

```bash
for skill in scientific-repository-architecture scientific-repository-business-rules nestjs-backend-conventions mongodb-schema-design mongodb-query-optimizer react-best-practices daisyui; do
  if test -r ".agents/skills/$skill/SKILL.md"; then
    printf 'OK: %s\n' "$skill"
  else
    printf 'Ausente: %s\n' "$skill"
  fi
done
```

As três skills próprias não são instaladas de terceiros: mantenha suas pastas junto ao projeto e recupere-as da cópia do SciShelf em caso de ausência.

### Recuperação das skills externas ausentes

Use esta seção somente se uma pasta externa estiver ausente. Antes de baixar ou atualizar instruções de terceiros, revise o conteúdo e obtenha autorização do responsável pelo projeto. Use as revisões fixadas abaixo para reproduzir a instalação revisada; não substitua automaticamente por versões mais recentes.

Na instalação do Codex usada neste projeto, o instalador de sistema fica em `skills/.system/skill-installer/scripts/install-skill-from-github.py`, dentro de `CODEX_HOME` (por padrão, `~/.codex`). Ele requer Python 3 e acesso à rede. Localize-o:

```bash
SCISHELF_SKILL_INSTALLER="${CODEX_HOME:-$HOME/.codex}/skills/.system/skill-installer/scripts/install-skill-from-github.py"
test -f "$SCISHELF_SKILL_INSTALLER"
```

Se o arquivo não existir na instalação do integrante, use a skill de sistema `skill-installer` no próprio Codex, informando a URL com revisão da tabela e solicitando expressamente destino em `.agents/skills/` deste projeto. Não use o destino global padrão. A localização do script acima foi verificada neste ambiente e pode variar em outras instalações do Codex.

Execute, na raiz do SciShelf, apenas os comandos correspondentes às pastas ausentes. O instalador recusa sobrescrever diretórios existentes:

```bash
# MongoDB: modelo de dados
python3 "$SCISHELF_SKILL_INSTALLER" --repo mongodb/agent-skills --ref 59c4a4ebed23666834c8c698a76afa91cd689365 --path skills/mongodb-schema-design --method download --dest "$PWD/.agents/skills"

# MongoDB: consultas e índices
python3 "$SCISHELF_SKILL_INSTALLER" --repo mongodb/agent-skills --ref 59c4a4ebed23666834c8c698a76afa91cd689365 --path skills/mongodb-query-optimizer --method download --dest "$PWD/.agents/skills"

# React: a pasta se chama react-best-practices
python3 "$SCISHELF_SKILL_INSTALLER" --repo vercel-labs/agent-skills --ref 1a2c79d4e6c4a2283dc2c614b6538cbe1ed5ca62 --path skills/react-best-practices --method download --dest "$PWD/.agents/skills"

# daisyUI: inclui os guias e as referências de componentes
python3 "$SCISHELF_SKILL_INSTALLER" --repo saadeghi/daisyui --ref 43bc54e9ea25a0f26d85392c169dae6b9839d6e5 --path skills/daisyui --method download --dest "$PWD/.agents/skills"
```

Ao recuperar daisyUI da origem, preserve também a licença MIT da raiz do mesmo commit, que já acompanha a cópia do SciShelf:

```bash
curl --fail --location https://raw.githubusercontent.com/saadeghi/daisyui/43bc54e9ea25a0f26d85392c169dae6b9839d6e5/LICENSE --output .agents/skills/daisyui/LICENSE
```

O instalador copia somente as pastas selecionadas; os comandos acima não executam scripts dos repositórios de origem. Confira os arquivos, referências e licenças conforme o registro de revisão antes de utilizar as instruções recuperadas.

### Uso no desenvolvimento e manutenção

É possível pedir explicitamente ao Codex, por exemplo:

```text
Use scientific-repository-architecture e scientific-repository-business-rules para planejar a próxima funcionalidade conforme a AV2.
Use nestjs-backend-conventions para implementar a API dessa funcionalidade.
Use daisyui e vercel-react-best-practices para implementar a interface React.
```

A biblioteca daisyUI, o Tailwind e as demais dependências da aplicação são instalados separadamente por `npx --yes npm@12.2.2 ci`, conforme o lockfile. Instalar a skill não instala a biblioteca, e executar `npm ci` não instala skills.

Orientações exclusivas de Atlas, nuvem ou Next.js não alteram a arquitetura da AV2. As skills externas não autorizam configurar MCP, serviços pagos, autenticação ou dependências adicionais. Ao atualizar uma skill externa, revise a nova origem, obtenha autorização antes de substituir arquivos e atualize o registro de revisão. Skills do projeto devem continuar disponíveis no repositório para os demais integrantes.

## Documentação acadêmica

- [Especificação da AV2](AV2_BDII_Overleaf_ABNT__4_.pdf)
- [Decisões de implementação](docs/implementation-decisions.md)
- [Relatório e verificações da ETAPA 4](docs/etapa4-validation.md)

O roteiro original `SciShelf_PROMPT_CODEX_BASE.md`, citado nos registros históricos, não está presente nesta cópia do projeto. A configuração para novos integrantes está descrita neste README; o escopo e as decisões continuam disponíveis no PDF e nos documentos acima.

## Solução de problemas

- Se `npm install` com o npm 10 falhar em `@npmcli/arborist` com menção a `edgesOut`, execute o comando de instalação documentado com npm 12.2.2.
- Se uma porta estiver ocupada, defina outra no shell, por exemplo `PORT=3001 npm run dev:backend`.
- Se o Docker responder que o daemon está inacessível, inicie o serviço Docker. Em Linux, confirme com `docker info`; se houver erro de permissão, configure seu usuário para acessar o daemon conforme a política do sistema e abra uma nova sessão.
- Se as credenciais do `.env` forem alteradas depois da primeira inicialização, o usuário persistido não muda automaticamente. Restaure os valores anteriores ou recrie deliberadamente os volumes com `docker compose down --volumes`.
- Para inspecionar a inicialização, use `docker compose ps --all` e `docker compose logs mongo mongo-rs-init`.
- Se uma skill recém-instalada não aparecer, abra uma nova sessão do Codex na raiz `scishelf/`.
