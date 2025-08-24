import { defineConfig } from "drizzle-kit";

export default defineConfig({
  out: "./src/platform/drizzle/migrations",
  schema: ["./src/platform/drizzle/schema/tables/session.ts"],
  dialect: "postgresql",
  dbCredentials: {
    password: "postgres",
    host: "localhost",
    port: 5444,
    user: "postgres",
    database: "default",
    ssl: false,
  },
});
