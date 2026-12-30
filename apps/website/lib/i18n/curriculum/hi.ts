/** The Learning Center's tracks and lessons in Hindi, translated from `lib/learn/curriculum.ts`. */
import type { CurriculumCopy } from "../ui/types"

export const curriculum: CurriculumCopy = {
  tracks: {
    start: {
      title: "यहाँ से शुरू करें",
      summary: "आपकी मशीन पर एक project, फिर आपके पहले routes और responses।",
    },
    build: {
      title: "एक API बनाएँ",
      summary:
        "Validate किया हुआ input, साझा context, middleware, और ऐसे errors जिन पर client कुछ कर सके।",
    },
    ship: {
      title: "इसे ship करें",
      summary:
        "ऐसे tests जिन्हें server नहीं चाहिए, generate किया हुआ API विवरण, और एक production build।",
    },
  },
  lessons: {
    setup: {
      title: "एक project बनाएँ",
      summary: "Bun से एक app scaffold करें, उसे चलाएँ और उसे call करें।",
      objectives: [
        "एक command से BunnyTS project scaffold करना",
        "उसे watch mode में चलाना और curl से call करना",
        "यह जानना कि कौन-सी file app है और कौन-सी उसका test",
      ],
      docs: ["झटपट शुरुआत", "CLI"],
      checkpoints: [
        "`bun create bunnyts my-api --template minimal` पूरा हुआ और उसने एक `my-api` folder बनाया",
        "`bun run dev` एक terminal में चल रहा है",
        '`curl http://localhost:3000/health` ने जवाब में `{"ok":true}` दिया',
        "`bun test` ने एक test पास होने की रिपोर्ट दी",
      ],
    },
    "first-route": {
      title: "आपका पहला route",
      summary: "Path parameter वाला एक route जोड़ें और उसे handler में पढ़ें।",
      objectives: [
        "Verb method से एक route register करना",
        "`params` से path parameter पढ़ना",
        "`ok()` से JSON में जवाब देना",
      ],
      docs: ["Routing"],
    },
    responses: {
      title: "Statuses और responses",
      summary: "Response helpers से 200, 204 और 404 में जवाब दें।",
      objectives: [
        "वह helper चुनना जो आपके मनचाहे status से मेल खाता हो",
        "ग़ायब resource का जवाब machine-readable `code` के साथ देना",
        "ग़ायब resource के 404 और ग़ायब method के 405 में फ़र्क करना",
      ],
      docs: ["Routing", "Errors"],
    },
    validation: {
      title: "Input validate करें",
      summary: "Schemas से body और query string का वर्णन करें, और बाकी को BunnyTS को ठुकराने दें।",
      objectives: [
        "किसी route की body और query से schema जोड़ना",
        "Schema में ही query string की value को number में बदलना",
        "उस 400 को पहचानना जो validation फ़ेल होने पर जवाब में आता है",
      ],
      docs: ["Validation"],
    },
    middleware: {
      title: "Context और middleware",
      summary: "हर request का context derive करें, response बदलें, और request को पहले ही रोक दें।",
      objectives: [
        "`derive()` से `ctx` में हर request की typed values जोड़ना",
        "ऐसा middleware लिखना जो `next()` के बाद response बदलता है",
        "ऐसा middleware लिखना जो `next()` को call किए बिना जवाब देता है",
      ],
      docs: ["Context और middleware", "Request lifecycle"],
    },
    errors: {
      title: "ऐसे errors जिन पर client कुछ कर सके",
      summary: "Status, code और fix वाला error throw करें; बाकी सब कुछ private रखें।",
      objectives: [
        "`createError()` से error throw करना",
        "उसे एक स्थिर `code` और एक `fix` देना",
        "यह देखना कि कोई अनपेक्षित error कभी client तक नहीं पहुँचता",
      ],
      docs: ["Errors"],
    },
    testing: {
      title: "Server के बिना test करें",
      summary: "`bun test` से अपने routes को in-process call करें।",
      objectives: [
        "बिना कोई port खोले `app.fetch()` से route को test करना",
        "Status और JSON body पर assert करना",
        "किसी test को सही वजह से फ़ेल होते देखना",
      ],
      docs: ["Testing", "@bunnyts/testing"],
      checkpoints: [
        "`test/hello.test.ts` मौजूद है और app को `../src/app` से import करती है",
        "`bun test` नए tests को पास बताता है",
        "अपेक्षित status को 201 करने पर `bun test` फ़ेल हुआ, और उसे वापस बदलने पर पास हुआ",
      ],
    },
    openapi: {
      title: "अपने API का वर्णन करें",
      summary:
        "जो routes और schemas आप पहले ही लिख चुके हैं, उनसे एक OpenAPI document generate करें।",
      objectives: [
        "`meta` से route में summary जोड़ना",
        "App से OpenAPI handlers बनाना",
        "Document को `/openapi.json` पर serve करना",
      ],
      docs: ["OpenAPI", "@bunnyts/openapi"],
    },
    deploy: {
      title: "Production के लिए build करें",
      summary: "Project को जाँचें, उसे compile करें, और नतीजे को चलाएँ।",
      objectives: [
        "एक command से project की सभी जाँचें चलाना",
        "`bunny build` से app compile करना",
        "Compile हुए output को वैसे चलाना जैसे कोई container चलाता",
      ],
      docs: ["Build और deploy", "Hosting"],
      checkpoints: [
        "`bunx bunny check` बिना errors के exit हुआ",
        "`bunx bunny build src/app.ts --bundle --minify` ने `dist/app.js` और `dist/route-graph.json` लिखीं",
        "`bun run dist/app.js` चल रहा है और `curl http://localhost:3000/health` ने जवाब दिया",
      ],
    },
  },
}
