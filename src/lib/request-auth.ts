import { cookies } from "next/headers";
import { verifySessionToken } from "./session";
import { prisma } from "./prisma";

export async function sessionUser() {
  const session = verifySessionToken((await cookies()).get("session")?.value);
  return session
    ? prisma.user.findUnique({
        where: { id: session.userId },
        select: { id: true, login: true, role: true },
      })
    : null;
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const expected = process.env.APP_URL
    ? new URL(process.env.APP_URL).origin
    : new URL(request.url).origin;
  return origin === expected;
}
