import { PrismaClient } from "@prisma/client";
import { scryptSync } from "node:crypto";

const PASSWORD_SALT = "quizheroes-dev-salt";
const prisma = new PrismaClient();

const FIXED_CLIENT_TAGS = [
  "Сценарии",
  "Квизы",
  "Мероприятия",
  "Фиджитал",
  "Квесты",
];

function hashPassword(plainPassword) {
  return scryptSync(plainPassword, PASSWORD_SALT, 64).toString("hex");
}

async function ensureFixedClientTags() {
  for (let i = 0; i < FIXED_CLIENT_TAGS.length; i++) {
    const name = FIXED_CLIENT_TAGS[i];
    await prisma.tag.upsert({
      where: { name },
      update: { sortOrder: i + 1 },
      create: { name, sortOrder: i + 1 },
    });
  }
}

async function main() {
  await prisma.user.upsert({
    where: { login: "admin" },
    update: {
      password: hashPassword("1234"),
      role: "admin",
    },
    create: {
      login: "admin",
      password: hashPassword("1234"),
      role: "admin",
    },
  });

  await ensureFixedClientTags();
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });

