import { redirect } from "next/navigation";

import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { getAdminSession } from "@/lib/auth";

// 전역 게이트가 없어서 보호 페이지 세션 검사는 이 레이아웃에서 직접 함.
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
