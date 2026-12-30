/** The Learning Center's track and lesson copy in Simplified Chinese (zh-cn), translated from `lib/learn/curriculum.ts`. */
import type { CurriculumCopy } from "../ui/types"

export const curriculum: CurriculumCopy = {
  tracks: {
    start: {
      title: "从这里开始",
      summary: "先在你的机器上建一个项目，再写出最初的路由和响应。",
    },
    build: {
      title: "构建 API",
      summary: "经过校验的输入、共享的上下文、中间件，以及客户端能据此处理的错误。",
    },
    ship: {
      title: "交付上线",
      summary: "不需要服务器的测试、自动生成的 API 描述，以及生产构建。",
    },
  },
  lessons: {
    setup: {
      title: "创建项目",
      summary: "用 Bun 搭建一个应用，运行它，并调用它。",
      objectives: [
        "用一条命令搭建 BunnyTS 项目",
        "以监听模式运行它，并用 curl 调用",
        "分清哪个文件是应用，哪个是它的测试",
      ],
      docs: ["快速开始", "CLI"],
      checkpoints: [
        "`bun create bunnyts my-api --template minimal` 已执行完毕，并创建了 `my-api` 目录",
        "`bun run dev` 正在一个终端中运行",
        '`curl http://localhost:3000/health` 返回了 `{"ok":true}`',
        "`bun test` 报告有一个测试通过",
      ],
    },
    "first-route": {
      title: "你的第一个路由",
      summary: "添加一个带路径参数的路由，并在处理函数中读取它。",
      objectives: [
        "用 HTTP 方法对应的函数注册路由",
        "从 `params` 中读取路径参数",
        "用 `ok()` 返回 JSON",
      ],
      docs: ["路由"],
    },
    responses: {
      title: "状态码与响应",
      summary: "用响应辅助函数返回 200、204 和 404。",
      objectives: [
        "选用与目标状态码对应的辅助函数",
        "资源不存在时，返回机器可读的 `code`",
        "区分资源不存在的 404 和方法不存在的 405",
      ],
      docs: ["路由", "错误"],
    },
    validation: {
      title: "校验输入",
      summary: "用 schema 描述请求体和查询字符串，其余的交给 BunnyTS 拒绝。",
      objectives: [
        "为路由的请求体和查询参数附加 schema",
        "在 schema 中把查询字符串的值转换为数字",
        "认出校验失败时返回的 400",
      ],
      docs: ["校验"],
    },
    middleware: {
      title: "上下文与中间件",
      summary: "派生每个请求独有的上下文，修改响应，并提前终止请求。",
      objectives: [
        "用 `derive()` 向 `ctx` 添加带类型的、每个请求独有的值",
        "编写一个在 `next()` 之后修改响应的中间件",
        "编写一个不调用 `next()` 就直接响应的中间件",
      ],
      docs: ["上下文与中间件", "请求生命周期"],
    },
    errors: {
      title: "客户端能据此处理的错误",
      summary: "抛出带有状态码、错误码和修复建议的错误；其余信息一律不外泄。",
      objectives: [
        "用 `createError()` 抛出错误",
        "为它提供稳定的 `code` 和 `fix`",
        "确认意料之外的错误绝不会到达客户端",
      ],
      docs: ["错误"],
    },
    testing: {
      title: "不启动服务器也能测试",
      summary: "在 `bun test` 中以进程内的方式调用你的路由。",
      objectives: [
        "用 `app.fetch()` 测试路由，无需打开端口",
        "对状态码和 JSON 响应体做断言",
        "看到测试因正确的原因而失败",
      ],
      docs: ["测试", "@bunnyts/testing"],
      checkpoints: [
        "`test/hello.test.ts` 已存在，并从 `../src/app` 导入了应用",
        "`bun test` 报告新增的测试通过",
        "把期望的状态码改成 201 后 `bun test` 失败，改回去后又通过",
      ],
    },
    openapi: {
      title: "描述你的 API",
      summary: "根据你已经写好的路由和 schema 生成 OpenAPI 文档。",
      objectives: [
        "用 `meta` 为路由添加摘要",
        "基于应用构建 OpenAPI 处理函数",
        "在 `/openapi.json` 提供该文档",
      ],
      docs: ["OpenAPI", "@bunnyts/openapi"],
    },
    deploy: {
      title: "为生产环境构建",
      summary: "检查项目，编译它，然后运行编译结果。",
      objectives: [
        "用一条命令运行项目的全部检查",
        "用 `bunny build` 编译应用",
        "像容器那样运行编译产物",
      ],
      docs: ["构建与部署", "托管"],
      checkpoints: [
        "`bunx bunny check` 退出时没有报错",
        "`bunx bunny build src/app.ts --bundle --minify` 生成了 `dist/app.js` 和 `dist/route-graph.json`",
        "`bun run dist/app.js` 正在运行，并且 `curl http://localhost:3000/health` 有响应",
      ],
    },
  },
}
