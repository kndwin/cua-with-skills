import { Drizzle } from "@/platform/drizzle/client";
import { session } from "@/platform/drizzle/schema/tables/session";
import { mutation, resolver } from "@gqloom/core";
import { drizzleResolverFactory } from "@gqloom/drizzle";
import { Data, Effect } from "effect";
import { z } from "zod";

export class SessionQueryError extends Data.TaggedError("SessionQueryError")<{
  readonly cause: unknown;
}> {}
export class SessionMutationError extends Data.TaggedError(
  "SessionMutationError",
)<{
  readonly cause: unknown;
}> {}

export class SessionResolver extends Effect.Service<SessionResolver>()(
  "SessionResolver",
  {
    effect: Effect.gen(function* () {
      const drizzle = yield* Drizzle;
      return {
        getSilkResolver: () =>
          Effect.gen(function* () {
            const factory = drizzleResolverFactory(drizzle, session);
            return resolver.of(session, {
              session: factory.selectSingleQuery(),
              sessions: factory.selectArrayQuery(),
            });
          }).pipe(Effect.catchAll((cause) => new SessionQueryError({ cause }))),
        getMutationResolver: () =>
          Effect.gen(function* () {
            return resolver({
              createSession: mutation
                .input(
                  z.object({
                    name: z.string(),
                  }),
                )
                .output(session.$nullable())
                .resolve(async (input) => {
                  const result = await drizzle
                    .insert(session)
                    .values({
                      name: input.name,
                    })
                    .returning();
                  return result.at(0);
                }),
            });
          }).pipe(
            Effect.catchAll((cause) => new SessionMutationError({ cause })),
          ),
      };
    }),
    dependencies: [Drizzle.Default],
  },
) {}
