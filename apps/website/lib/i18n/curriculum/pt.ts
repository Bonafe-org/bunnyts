/** The Learning Center's track and lesson wording in European Portuguese (Portugal). */
import type { CurriculumCopy } from "../ui/types"

export const curriculum: CurriculumCopy = {
  tracks: {
    start: {
      title: "Comece aqui",
      summary: "Um projeto na sua máquina e, depois, as primeiras rotas e respostas.",
    },
    build: {
      title: "Construir uma API",
      summary:
        "Dados de entrada validados, contexto partilhado, middleware e erros sobre os quais um cliente pode agir.",
    },
    ship: {
      title: "Pôr em produção",
      summary:
        "Testes que não precisam de servidor, uma descrição da API gerada e um build de produção.",
    },
  },
  lessons: {
    setup: {
      title: "Criar um projeto",
      summary: "Gerar uma aplicação com o Bun, executá-la e chamá-la.",
      objectives: [
        "Gerar um projeto BunnyTS com um único comando",
        "Executá-lo em modo watch e chamá-lo com curl",
        "Saber qual é o ficheiro da aplicação e qual é o do teste",
      ],
      docs: ["Início rápido", "CLI"],
      checkpoints: [
        "`bun create bunnyts my-api --template minimal` terminou e criou uma pasta `my-api`",
        "`bun run dev` está a ser executado num terminal",
        '`curl http://localhost:3000/health` respondeu `{"ok":true}`',
        "`bun test` indicou um teste a passar",
      ],
    },
    "first-route": {
      title: "A primeira rota",
      summary: "Adicionar uma rota com um parâmetro de caminho e lê-lo no handler.",
      objectives: [
        "Registar uma rota com um método de verbo",
        "Ler um parâmetro de caminho a partir de `params`",
        "Responder com JSON usando `ok()`",
      ],
      docs: ["Rotas"],
    },
    responses: {
      title: "Estados e respostas",
      summary: "Responder 200, 204 e 404 com os helpers de resposta.",
      objectives: [
        "Escolher o helper que corresponde ao estado pretendido",
        "Responder a um recurso em falta com um `code` legível por máquina",
        "Distinguir um 404 de recurso em falta de um 405 de método em falta",
      ],
      docs: ["Rotas", "Erros"],
    },
    validation: {
      title: "Validar dados de entrada",
      summary:
        "Descrever um corpo e uma query string com esquemas e deixar o BunnyTS recusar o resto.",
      objectives: [
        "Associar um esquema ao corpo e à query de uma rota",
        "Converter um valor da query string num número no esquema",
        "Reconhecer o 400 com que uma validação falhada responde",
      ],
      docs: ["Validação"],
    },
    middleware: {
      title: "Contexto e middleware",
      summary:
        "Derivar contexto por pedido, alterar uma resposta e interromper um pedido mais cedo.",
      objectives: [
        "Adicionar valores tipados por pedido a `ctx` com `derive()`",
        "Escrever um middleware que altera a resposta depois de `next()`",
        "Escrever um middleware que responde sem chamar `next()`",
      ],
      docs: ["Contexto e middleware", "Ciclo de vida do pedido"],
    },
    errors: {
      title: "Erros sobre os quais os clientes podem agir",
      summary:
        "Lançar um erro com um estado, um código e uma correção; manter tudo o resto privado.",
      objectives: [
        "Lançar um erro com `createError()`",
        "Dar-lhe um `code` estável e um `fix`",
        "Ver que um erro inesperado nunca chega ao cliente",
      ],
      docs: ["Erros"],
    },
    testing: {
      title: "Testar sem servidor",
      summary: "Chamar as rotas dentro do próprio processo a partir de `bun test`.",
      objectives: [
        "Testar uma rota com `app.fetch()` e sem nenhuma porta aberta",
        "Fazer asserções sobre o estado e o corpo JSON",
        "Ver um teste falhar pelo motivo certo",
      ],
      docs: ["Testes", "@bunnyts/testing"],
      checkpoints: [
        "`test/hello.test.ts` existe e importa a aplicação de `../src/app`",
        "`bun test` indica que os novos testes passam",
        "Alterar o estado esperado para 201 fez `bun test` falhar, e repô-lo fê-lo passar",
      ],
    },
    openapi: {
      title: "Descrever a API",
      summary: "Gerar um documento OpenAPI a partir das rotas e dos esquemas já escritos.",
      objectives: [
        "Adicionar um resumo a uma rota com `meta`",
        "Construir os handlers OpenAPI a partir da aplicação",
        "Servir o documento em `/openapi.json`",
      ],
      docs: ["OpenAPI", "@bunnyts/openapi"],
    },
    deploy: {
      title: "Build para produção",
      summary: "Verificar o projeto, compilá-lo e executar o resultado.",
      objectives: [
        "Executar todas as verificações do projeto com um único comando",
        "Compilar a aplicação com `bunny build`",
        "Executar o resultado compilado como um contentor o faria",
      ],
      docs: ["Build e deploy", "Alojamento"],
      checkpoints: [
        "`bunx bunny check` terminou sem erros",
        "`bunx bunny build src/app.ts --bundle --minify` escreveu `dist/app.js` e `dist/route-graph.json`",
        "`bun run dist/app.js` está a ser executado e `curl http://localhost:3000/health` respondeu",
      ],
    },
  },
}
