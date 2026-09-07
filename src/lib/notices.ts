import { cache } from "react";

import { MAX_ATTACHMENTS_PER_NOTICE } from "@/constants/media";
import { d1Query } from "@/lib/d1";
import type { Notice, NoticeAttachment } from "@/types/notice";

export type AttachmentInput = { file_name: string; file_url: string; file_size: number };

/**
 * 요청 본문의 `attachments`를 타입 가드로 걸러 개수 상한까지 자른다. 공지 생성·수정에서 공유.
 * @param body - 파싱된 요청 JSON (형태 불명)
 * @returns 유효한 첨부 입력만 담은 배열 (최대 `MAX_ATTACHMENTS_PER_NOTICE`개)
 */
export function parseAttachments(body: unknown): AttachmentInput[] {
  const raw = (body as { attachments?: unknown })?.attachments;
  if (!Array.isArray(raw)) return [];

  return raw
    .filter(
      (a): a is AttachmentInput =>
        typeof a === "object" &&
        a !== null &&
        typeof (a as AttachmentInput).file_name === "string" &&
        typeof (a as AttachmentInput).file_url === "string" &&
        typeof (a as AttachmentInput).file_size === "number",
    )
    .slice(0, MAX_ATTACHMENTS_PER_NOTICE);
}

/**
 * 공지사항 목록을 첨부와 함께 조회한다.
 * D1 장애·환경변수 누락 시 빈 배열로 폴백해 페이지 렌더가 죽지 않게 한다.
 * @returns 최신순(고정글 우선) 공지 배열
 */
export async function getNotices(): Promise<Notice[]> {
  try {
    const [notices, attachments] = await Promise.all([
      d1Query<Omit<Notice, "attachments">>(
        "SELECT id, title, content, is_pinned, created_at, updated_at FROM notices ORDER BY is_pinned DESC, created_at DESC",
      ),
      d1Query<NoticeAttachment>(
        "SELECT id, notice_id, file_name, file_url, file_size, created_at FROM notice_attachments ORDER BY created_at ASC",
      ),
    ]);

    return notices.map((notice) => ({
      ...notice,
      attachments: attachments.filter((a) => a.notice_id === notice.id),
    }));
  } catch (error) {
    console.error("공지사항 조회 실패:", error);
    return [];
  }
}

// d1Query는 POST라 Next의 fetch 메모이제이션(GET 전용)이 안 걸린다. React cache()로 감싸
// generateMetadata와 페이지 컴포넌트가 같은 요청에서 중복 조회하지 않게 한다.
/**
 * 공지사항 상세를 첨부와 함께 조회한다.
 * @param id - 공지 ID
 * @returns 공지, 없거나 조회 실패 시 `null` (호출부에서 `notFound()` 처리)
 */
export const getNoticeById = cache(async (id: number): Promise<Notice | null> => {
  try {
    const [notices, attachments] = await Promise.all([
      d1Query<Omit<Notice, "attachments">>(
        "SELECT id, title, content, is_pinned, created_at, updated_at FROM notices WHERE id = ?",
        [id],
      ),
      d1Query<NoticeAttachment>(
        "SELECT id, notice_id, file_name, file_url, file_size, created_at FROM notice_attachments WHERE notice_id = ? ORDER BY created_at ASC",
        [id],
      ),
    ]);

    const notice = notices[0];
    if (!notice) return null;

    return { ...notice, attachments };
  } catch (error) {
    console.error("공지사항 상세 조회 실패:", error);
    return null;
  }
});
