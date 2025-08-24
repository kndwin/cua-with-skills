import { drizzleSilk } from "@gqloom/drizzle";
import { pgTable, text, uuid, timestamp } from "drizzle-orm/pg-core";

export const session = drizzleSilk(
  pgTable("session", {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").default("").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdateFn(() => new Date())
      .notNull(),
  }),
);
