import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { hash } from "bcryptjs";

import { Prisma, PrismaClient } from "../lib/generated/prisma/client";
import { prismaPgOptions } from "../lib/prisma-options";
import { PROPERTIES } from "./seed-data";

type Db = Prisma.TransactionClient;

const BCRYPT_ROUNDS = 12;
const MIN_ADMIN_PASSWORD_LENGTH = 12;
const DEFAULT_ADMIN_EMAIL = "admin@example.com";
const DEFAULT_ADMIN_PASSWORD = "ChangeMe123!";

function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("Falta la variable de entorno DATABASE_URL. Defínela en .env (ver README.md).");
  }
  return url;
}

async function seedAdmin(db: Db): Promise<void> {
  const email = (process.env.ADMIN_EMAIL ?? DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? DEFAULT_ADMIN_PASSWORD;
  const usesDefaultPassword = process.env.ADMIN_PASSWORD === undefined;

  const existing = await db.adminUser.findUnique({ where: { email } });
  if (existing) {
    console.log(`Administrador «${email}» ya existe: se conserva su contraseña.`);
    return;
  }

  if (password.length < MIN_ADMIN_PASSWORD_LENGTH) {
    throw new Error(`ADMIN_PASSWORD debe tener al menos ${MIN_ADMIN_PASSWORD_LENGTH} caracteres.`);
  }

  await db.adminUser.create({
    data: { email, password_hash: await hash(password, BCRYPT_ROUNDS) },
  });

  console.log(`Administrador creado: ${email}`);
  if (usesDefaultPassword) {
    console.warn(`AVISO: se ha usado la contraseña por defecto. Cámbiala ejecutando ADMIN_PASSWORD="tu-nueva-clave" npm run admin:password`);
  }
}

async function seedCatalog(db: Db): Promise<void> {
  for (const property of PROPERTIES) {
    const { rooms, ...fields } = property;

    await db.property.upsert({
      where: { id: property.id },
      create: fields,
      update: fields,
    });

    for (const { is_available, ...room } of rooms) {
      await db.room.upsert({
        where: { id: room.id },
        create: { ...room, property_id: property.id, is_available },
        update: { ...room, property_id: property.id },
      });
    }

    const available = rooms.filter((room) => room.is_available).length;
    console.log(`${property.title}: ${rooms.length} habitaciones (${available} disponibles)`);
  }
}

async function main(): Promise<void> {
  const connectionString = databaseUrl();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }, prismaPgOptions(connectionString)),
  });

  try {
    await prisma.$transaction(async (transaction) => {
      await seedAdmin(transaction);
      await seedCatalog(transaction);
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error("El seed ha fallado:", error instanceof Error ? error.message : error);
  process.exit(1);
});
