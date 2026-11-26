import "dotenv/config";
import { defineConfig } from "prisma/config";
import { conexionPostgres } from "./src/postgres.js";

const { DATABASE_URL } = process.env;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: DATABASE_URL ? conexionPostgres(DATABASE_URL) : undefined,
  },
});
