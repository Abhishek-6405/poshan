<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Meal photo providers

`pnpm dev` builds shared workspace dependencies before launching the servers.
On a cold launch, wait for `Poshan API listening on http://localhost:3000`
before logging in; the web server can become ready while Nest is compiling.
The API watch command preserves its complete startup output for diagnosis.
Watch builds use `tsconfig.dev.json` and the ignored `.dev` directory, with
their own incremental cache. Production builds keep using `dist`, so a build
cannot delete modules underneath the running development API.

Optional provider initialization and Ollama warm-up failures only produce safe
warnings and disable the affected feature; they do not block auth or health.
Warnings identify configuration key names without revealing values. Invalid
`AI_PROVIDER` selection leaves photo recognition unavailable rather than
silently switching providers. Test-only production safety guards remain enforced.

Server warnings for failed recognition include only allow-listed diagnostic
metadata: provider, configured model, HTTP status, provider error type and a
reason category such as billing/credits, authentication, model availability or
network. Keys, headers, image data and raw provider messages are not logged.
User-facing errors remain friendly. A rejected request does not consume a daily
scan. Existing historical usage is not reset when diagnosing a failure.

Photo recognition supports `AI_PROVIDER=anthropic` (the default),
`AI_PROVIDER=ollama` and `AI_PROVIDER=gemini`. Existing Anthropic configuration and text logging are
unchanged. Calories and macros always come from database matches, not the model.

For Google recognition, select `AI_PROVIDER=gemini` and set `GEMINI_API_KEY`
in the root environment file. `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`
when unset; replace the example placeholder with that model or another supported
image-capable model. Google's [model catalog](https://ai.google.dev/gemini-api/docs/models)
lists this stable model as a fast, cost-effective option with image input and
structured output support. Restart the API after changing providers.

Gemini uses the official `@google/genai` SDK, the same Indian-food prompt as the
local provider, and photos resized to at most 768 pixels (JPEG quality 80).
Strict JSON-schema output contains only names, portions, units and confidence;
Zod rejects extra fields, including model-generated nutrition. Invalid output
gets one retry within a shared 180-second deadline. SDK automatic retries and
continuations are disabled. Authentication, quota/rate-limit, missing-model and
network failures log only safe server-side categories and never consume a daily
scan. Cancelling a request does not guarantee a provider-side billing refund.

For local recognition, start the Ollama Windows app, run
`ollama pull qwen3-vl:8b`, and set `OLLAMA_BASE_URL=http://localhost:11434` and
`OLLAMA_MODEL=qwen3-vl:8b` in the root environment file. Use `qwen3-vl:4b` on
smaller machines. Restart the API after changing providers. Integrated graphics
may use CPU inference, and a cold model can exceed the scan timeout.

The local provider resizes photos to at most 768 pixels (JPEG quality 80), disables reasoning
with `think: false` on every request, and validates structured names, portions,
and confidence with Zod. Requests use `num_ctx=4096`, `num_predict=400`, and
`OLLAMA_KEEP_ALIVE` (default `30m`). A selected local provider warms in the
background at API startup; offline warm-up only logs a warning. Invalid output
gets one retry within the same 180-second deadline. Anthropic is unchanged.

`POST /ai/meal-photo` returns HTTP 202 with a `scanId` and queued status. Poll
`GET /ai/scan/:scanId` every two seconds for `queued`, `finding_dishes`,
`matching_foods`, `calculating`, `done`, or `failed`. Completed jobs include the
existing photo result. `DELETE /ai/scan/:scanId` cancels a scan. Status and
cancellation are owner-only. Photos stay in memory and are zeroed after success,
failure, timeout, or cancellation; no uploaded photo is written to disk. Only
successful results consume the daily allowance. Retry resends the compressed
photo retained in browser memory without asking the user to choose it again.

Jobs are bounded, single-process, and serialized for CPU inference. Result
metadata expires after ten minutes; restarting the API loses in-progress jobs.
No database migration is needed. Multi-instance deployment needs a shared job
coordinator before scaling this queue. Consent and nutrition matching stay intact.

To compare models manually, run `pnpm --dir apps/api exec tsx
src/modules/ai/benchmark-photo.ts <meal.jpg>`. This opt-in command warms each model
and prints its timing and validated items for the same image, without editing
the configured model. It must not run as part of automated tests.

Run `pnpm test`, `pnpm typecheck`, `pnpm build`, and `pnpm e2e` from the root.
Provider unit tests mock HTTP; browser tests use `POSHAN_AI_TEST_MOCK=1` with
`NODE_ENV=test` and never send photos to real recognition services.

## Project setup

```bash
$ pnpm install
```

## Compile and run the project

```bash
# development
$ pnpm run start

# watch mode
$ pnpm run start:dev

# production mode
$ pnpm run start:prod
```

## Run tests

```bash
# unit tests
$ pnpm run test

# e2e tests
$ pnpm run test:e2e

# test coverage
$ pnpm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ pnpm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
