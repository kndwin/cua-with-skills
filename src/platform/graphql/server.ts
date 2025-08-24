// platform/graphql/server.ts
import { HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { Data, Effect } from "effect";
import { weave } from "@gqloom/core";
import { DrizzleWeaver } from "@gqloom/drizzle";
import { ZodWeaver } from "@gqloom/zod";
import { SessionResolver } from "@/modules/session/gql";
import { createYoga } from "graphql-yoga";

// ============= Error Types =============
export class GraphQLExecutionError extends Data.TaggedError(
  "GraphQLExecutionError",
)<{
  readonly cause: unknown;
}> {}

export class StreamingNotSupportedError extends Data.TaggedError(
  "StreamingNotSupportedError",
)<{}> {}

// ============= Schema Service =============
export class GraphQLSchemaService extends Effect.Service<GraphQLSchemaService>()(
  "GraphQLSchemaService",
  {
    effect: Effect.gen(function* () {
      const sessionResolver = yield* SessionResolver;

      const silkResolvers = yield* Effect.all([
        sessionResolver.getSilkResolver(),
      ]);

      const mutationResolvers = yield* Effect.all([
        sessionResolver.getMutationResolver(),
      ]);

      const schema = weave(
        DrizzleWeaver,
        ZodWeaver,
        ...silkResolvers,
        ...mutationResolvers,
      );

      return { schema };
    }),
    dependencies: [SessionResolver.Default],
  },
) {}

// ============= POST Handler Service =============
export class GraphQLPostHandler extends Effect.Service<GraphQLPostHandler>()(
  "GraphQLPostHandler",
  {
    effect: Effect.gen(function* () {
      const { schema } = yield* GraphQLSchemaService;
      const yoga = createYoga({
        schema,
        graphiql: false,
      });

      const handle = Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;

        // Convert the Effect HTTP request to a format Yoga can understand
        const body = yield* request.json;

        // Create a minimal Request object for Yoga
        const yogaRequest = new Request(request.originalUrl, {
          method: request.method,
          headers: request.headers,
          body: JSON.stringify(body),
        });

        // Execute the GraphQL request
        const response = yield* Effect.tryPromise({
          try: async () => await yoga.fetch(yogaRequest),
          catch: (cause) => new GraphQLExecutionError({ cause }),
        });

        // Get the response body
        const responseBody = yield* Effect.tryPromise({
          try: async () => await response.json(),
          catch: (cause) => new GraphQLExecutionError({ cause }),
        });

        // Return an Effect HTTP response
        return yield* HttpServerResponse.json(responseBody, {
          status: response.status,
          headers: {
            "content-type": "application/json",
          },
        });
      }).pipe(
        Effect.catchTag("GraphQLExecutionError", (error) =>
          Effect.gen(function* () {
            yield* Effect.logError("GraphQL execution error:", error.cause);
            return yield* HttpServerResponse.json(
              { errors: [{ message: "GraphQL execution failed" }] },
              { status: 500 },
            );
          }),
        ),
        Effect.catchAll((error) =>
          Effect.gen(function* () {
            yield* Effect.logError("Unexpected error:", error);
            return yield* HttpServerResponse.json(
              { errors: [{ message: "Internal server error" }] },
              { status: 500 },
            );
          }),
        ),
      );

      return { handle };
    }),
    dependencies: [GraphQLSchemaService.Default],
  },
) {}

// ============= GET Handler Service (GraphiQL) =============
export class GraphQLGetHandler extends Effect.Service<GraphQLGetHandler>()(
  "GraphQLGetHandler",
  {
    effect: Effect.gen(function* () {
      const { schema } = yield* GraphQLSchemaService;

      const yogaWithGraphiql = createYoga({
        schema,
        graphiql: true,
      });

      const handle = Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;

        const yogaRequest = new Request(request.originalUrl, {
          method: "GET",
          headers: request.headers,
        });

        const response = yield* Effect.tryPromise({
          try: async () => await yogaWithGraphiql.fetch(yogaRequest),
          catch: (error) => new GraphQLExecutionError({ cause: error }),
        });

        const responseBody = yield* Effect.tryPromise({
          try: async () => await response.text(),
          catch: (error) => new GraphQLExecutionError({ cause: error }),
        });

        return yield* HttpServerResponse.text(responseBody, {
          status: response.status,
          headers: {
            "content-type": "text/html; charset=utf-8",
          },
        });
      }).pipe(
        Effect.catchTag("GraphQLExecutionError", (error) =>
          Effect.gen(function* () {
            yield* Effect.logError("GraphQL execution error:", error.cause);
            return yield* HttpServerResponse.text(
              "GraphQL interface unavailable",
              { status: 500 },
            );
          }),
        ),
        Effect.catchAll((error) =>
          Effect.gen(function* () {
            yield* Effect.logError("Unexpected error:", error);
            return yield* HttpServerResponse.text("Internal server error", {
              status: 500,
            });
          }),
        ),
      );

      return { handle };
    }),
    dependencies: [GraphQLSchemaService.Default],
  },
) {}

// ============= Main GraphQL Server Service =============
export class GraphqlServer extends Effect.Service<GraphqlServer>()(
  "GraphqlServer",
  {
    effect: Effect.gen(function* () {
      const postHandler = yield* GraphQLPostHandler;
      const getHandler = yield* GraphQLGetHandler;

      return {
        handler: postHandler.handle,
        graphiqlHandler: getHandler.handle,
      };
    }),
    dependencies: [GraphQLPostHandler.Default, GraphQLGetHandler.Default],
  },
) {}
