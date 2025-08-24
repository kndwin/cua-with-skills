import * as PgDrizzle from "@effect/sql-drizzle/Pg";
import * as Pg from "@effect/sql-pg";
import { Cause, Config, Console, Effect, Layer } from "effect";
import { session } from "./schema/tables/session";

const PgLive = Pg.PgClient.layerConfig({
  password: Config.redacted("POSTGRES_PASSWORD"),
  username: Config.string("POSTGRES_USERNAME"),
  database: Config.string("POSTGRES_DATABASE"),
  host: Config.string("POSTGRES_HOST"),
  port: Config.integer("POSTGRES_PORT"),
}).pipe(Layer.tapErrorCause((cause) => Console.log(Cause.pretty(cause))));

export class Drizzle extends Effect.Service<Drizzle>()("Drizzle", {
  effect: PgDrizzle.make({ schema: { session } }),
  dependencies: [PgLive],
}) {}
