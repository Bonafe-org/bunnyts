/** The Learning Center's tracks and lessons in Brazilian Portuguese, translated from `lib/learn/curriculum.ts`. */
import type { CurriculumCopy } from "../ui/types"

export const curriculum: CurriculumCopy = {
  tracks: {
    start: {
      title: "Comece aqui",
      summary: "Um projeto na sua máquina e, depois, suas primeiras rotas e respostas.",
    },
    build: {
      title: "Construa uma API",
      summary:
        "Entrada validada, contexto compartilhado, middleware e erros com os quais um cliente consegue agir.",
    },
    ship: {
      title: "Coloque no ar",
      summary:
        "Testes que não precisam de servidor, uma descrição da API gerada e um build de produção.",
    },
  },
  lessons: {
    setup: {
      title: "Crie um projeto",
      summary: "Gere um app com o Bun, execute-o e faça uma chamada a ele.",
      objectives: [
        "Gerar um projeto BunnyTS com um único comando",
        "Executá-lo em modo watch e chamá-lo com curl",
        "Saber qual arquivo é o app e qual é o teste dele",
      ],
      docs: ["Início rápido", "CLI"],
      checkpoints: [
        "`bun create bunnyts my-api --template minimal` terminou e criou uma pasta `my-api`",
        "`bun run dev` está rodando em um terminal",
        '`curl http://localhost:3000/health` respondeu `{"ok":true}`',
        "`bun test` informou um teste passando",
      ],
    },
    "first-route": {
      title: "Sua primeira rota",
      summary: "Adicione uma rota com um parâmetro de caminho e leia-o no handler.",
      objectives: [
        "Registrar uma rota com um método de verbo",
        "Ler um parâmetro de caminho em `params`",
        "Responder com JSON usando `ok()`",
      ],
      docs: ["Roteamento"],
    },
    responses: {
      title: "Status e respostas",
      summary: "Responda 200, 204 e 404 com os helpers de resposta.",
      objectives: [
        "Escolher o helper que corresponde ao status que você quer",
        "Responder a um recurso inexistente com um `code` legível por máquina",
        "Distinguir um 404 de recurso inexistente de um 405 de método inexistente",
      ],
      docs: ["Roteamento", "Erros"],
    },
    validation: {
      title: "Valide a entrada",
      summary:
        "Descreva um corpo e uma query string com esquemas e deixe o BunnyTS recusar o resto.",
      objectives: [
        "Associar um esquema ao corpo e à query de uma rota",
        "Converter um valor da query string em número no esquema",
        "Reconhecer o 400 com que uma validação que falhou responde",
      ],
      docs: ["Validação"],
    },
    middleware: {
      title: "Contexto e middleware",
      summary:
        "Derive contexto por requisição, altere uma resposta e interrompa uma requisição antes da hora.",
      objectives: [
        "Adicionar valores tipados por requisição ao `ctx` com `derive()`",
        "Escrever um middleware que altera a resposta depois de `next()`",
        "Escrever um middleware que responde sem chamar `next()`",
      ],
      docs: ["Contexto e middleware", "Ciclo de vida da requisição"],
    },
    errors: {
      title: "Erros com os quais o cliente consegue agir",
      summary:
        "Lance um erro com um status, um código e uma correção; mantenha todo o resto privado.",
      objectives: [
        "Lançar um erro com `createError()`",
        "Dar a ele um `code` estável e um `fix`",
        "Ver que um erro inesperado nunca chega ao cliente",
      ],
      docs: ["Erros"],
    },
    testing: {
      title: "Teste sem servidor",
      summary: "Chame suas rotas dentro do próprio processo a partir de `bun test`.",
      objectives: [
        "Testar uma rota com `app.fetch()` e sem nenhuma porta aberta",
        "Fazer asserções sobre o status e o corpo JSON",
        "Ver um teste falhar pelo motivo certo",
      ],
      docs: ["Testes", "@bunnyts/testing"],
      checkpoints: [
        "`test/hello.test.ts` existe e importa o app de `../src/app`",
        "`bun test` informa que os novos testes passam",
        "Mudar o status esperado para 201 fez `bun test` falhar, e voltar ao valor anterior fez ele passar",
      ],
    },
    openapi: {
      title: "Descreva sua API",
      summary: "Gere um documento OpenAPI a partir das rotas e dos esquemas que você já escreveu.",
      objectives: [
        "Adicionar um resumo a uma rota com `meta`",
        "Criar os handlers do OpenAPI a partir do app",
        "Servir o documento em `/openapi.json`",
      ],
      docs: ["OpenAPI", "@bunnyts/openapi"],
    },
    deploy: {
      title: "Faça o build para produção",
      summary: "Verifique o projeto, compile-o e execute o resultado.",
      objectives: [
        "Executar todas as verificações do projeto com um único comando",
        "Compilar o app com `bunny build`",
        "Executar a saída compilada do jeito que um contêiner faria",
      ],
      docs: ["Build e deploy", "Hospedagem"],
      checkpoints: [
        "`bunx bunny check` terminou sem erros",
        "`bunx bunny build src/app.ts --bundle --minify` gravou `dist/app.js` e `dist/route-graph.json`",
        "`bun run dist/app.js` está rodando e `curl http://localhost:3000/health` respondeu",
      ],
    },
  },
}
