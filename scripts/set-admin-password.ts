import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { hash } from "bcryptjs";

import { PrismaClient } from "../lib/generated/prisma/client";
import { prismaPgOptions } from "../lib/prisma-options";

const BCRYPT_ROUNDS = 12;
const MIN_PASSWORD_LENGTH = 12;

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Falta la variable de entorno ${name}.`);
    process.exit(1);
  }
  return value;
}

function databaseUrl(): string {
  const value = process.env.DATABASE_URL;
  if (!value) {
    console.error("Falta la variable de entorno DATABASE_URL. Defínela en .env (ver README.md).");
    process.exit(1);
  }
  return value;
}

async function main(): Promise<void> {
  const email = requiredEnv("ADMIN_EMAIL").trim().toLowerCase();
  const password = requiredEnv("ADMIN_PASSWORD");

  if (password.length < MIN_PASSWORD_LENGTH) {
    console.error(`La nueva contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
    process.exit(1);
  }

  const connectionString = databaseUrl();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }, prismaPgOptions(connectionString)),
  });

  try {
    const result = await prisma.adminUser.updateMany({
      where: { email },
      data: { password_hash: await hash(password, BCRYPT_ROUNDS) },
    });

    if (result.count === 0) {
      console.error(`No existe un administrador con el email «${email}". Comprueba ADMIN_EMAIL en .env.`);
      process.exit(1);
    }

    console.log(`Contraseña actualizada para «${email}". Las sesiones abiertas siguen siendo válidas hasta que caduquen.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("No se ha podido cambiar la contraseña:", error instanceof Error ? error.message : error);
  process.exit(1);
});
