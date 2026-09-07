import { redirect } from "next/navigation";

import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { getAdminSession } from "@/lib/auth";

// 전역 미들웨어 게이트가 없으므로, 보호 페이지의 세션 검사를 이 레이아웃에서 직접 한다.
export default async function AdminProtectedLayout({
  children,
}: LayoutProps<"/admin">) {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  return (
    <div className="flex min-h-screen">
      <AdminSidebar />
      <main className="flex-1 overflow-y-auto p-6 sm:p-8">{children}</main>
    </div>
  );
}
