import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  createSessionToken,
  SESSION_COOKIE_MAX_AGE,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";
import { d1Query } from "@/lib/d1";

type AdminRow = { id: number; username: string; password_hash: string };

// 아이디/비밀번호 확인 후 HMAC 세션 토큰을 httpOnly 쿠키로 내려줌.
export async function POST(request: Request) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "ADMIN_SESSION_SECRET 미설정" },
      { status: 500 },
    );
  }

  const { username, password } = (await request.json().catch(() => ({}))) ?? {};
  if (!username || !password) {
    return NextResponse.json(
      { error: "아이디와 비밀번호를 입력하세요." },
      { status: 400 },
    );
  }

  let admin: AdminRow | undefined;
  try {
    const rows = await d1Query<AdminRow>(
      "SELECT id, username, password_hash FROM admins WHERE username = ?",
      [username],
      { noStore: true },
    );
    admin = rows[0];
  } catch (error) {
    console.error("login: admins 조회 실패", error);
    return NextResponse.json(
      { error: "잠시 후 다시 시도해주세요." },
      { status: 500 },
    );
  }

  if (!admin || !(await verifyPassword(password, admin.password_hash))) {
    return NextResponse.json(
      { error: "아이디 또는 비밀번호가 올바르지 않습니다." },
      { status: 401 },
    );
  }

  const token = await createSessionToken(
    { sub: admin.id, username: admin.username },
    secret,
  );

  const forwardedProto = request.headers.get("x-forwarded-proto");
  const isHttps = forwardedProto
    ? forwardedProto === "https"
    : new URL(request.url).protocol === "https:";

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE,
  });

  return NextResponse.json({ success: true });
}
