import { HttpServerResponse } from "@effect/platform";
import { Effect } from "effect";

export class HealthService extends Effect.Service<HealthService>()(
  "HealthService",
  {
    effect: Effect.gen(function* () {
      return {
        handler: Effect.gen(function* () {
          return yield* HttpServerResponse.json({ ok: true });
        }),
      };
    }),
    dependencies: [],
  },
) {}
