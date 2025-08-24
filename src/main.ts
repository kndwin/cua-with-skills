import {
  HttpMiddleware,
  HttpRouter,
  HttpServer,
  PlatformConfigProvider,
} from "@effect/platform";
import { Effect, Layer } from "effect";
import { BunFileSystem, BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { HealthService } from "@/platform/health-check/service";
import { GraphqlServer } from "./platform/graphql/server";

const DotEnvConfigProvider = PlatformConfigProvider.fromDotEnv(".env").pipe(
  Effect.map(Layer.setConfigProvider),
  Layer.unwrapEffect,
  Layer.provide(BunFileSystem.layer),
);

const router = HttpRouter.empty.pipe(
  HttpRouter.get(
    "/health-check",
    Effect.gen(function* () {
      const health = yield* HealthService;
      return yield* health.handler;
    }),
  ),
  HttpRouter.post(
    "/graphql",
    Effect.gen(function* () {
      const server = yield* GraphqlServer;
      return yield* server.handler;
    }),
  ),
  HttpRouter.get(
    "/graphql",
    Effect.gen(function* () {
      const server = yield* GraphqlServer;
      return yield* server.graphiqlHandler;
    }),
  ),
);

const app = router.pipe(
  HttpServer.serve(HttpMiddleware.logger),
  HttpServer.withLogAddress,
  Layer.provide(DotEnvConfigProvider),
);

const ServerLive = BunHttpServer.layer({ port: 3000 });
const AppLive = Layer.merge(
  ServerLive,
  Layer.merge(HealthService.Default, GraphqlServer.Default),
);

BunRuntime.runMain(Layer.launch(app.pipe(Layer.provide(AppLive))));
