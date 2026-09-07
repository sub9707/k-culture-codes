import { createClient } from "@supabase/supabase-js";

const STORAGE_BUCKET = "notice-media";

function getConfig() {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "환경변수 누락: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY",
    );
  }

  return { url, serviceRoleKey };
}

function getSupabaseAdmin() {
  const { url, serviceRoleKey } = getConfig();
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false },
  });
}

/**
 * 서비스 롤 키로 Storage 버킷에 파일을 올린다 (덮어쓰기 없음). 서버 전용.
 * @param path - 버킷 내부 경로 (예: `images/<uuid>.png`)
 * @returns 업로드된 객체의 공개 URL
 */
export async function uploadToStorage(
  path: string,
  file: File,
): Promise<string> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });

  if (error) {
    throw new Error(`파일 업로드 실패: ${error.message}`);
  }

  const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/**
 * Storage 객체를 삭제한다. 공지 삭제·수정 시 첨부 정리에 사용.
 * @param path - 버킷 내부 경로
 */
export async function deleteFromStorage(path: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.storage.from(STORAGE_BUCKET).remove([path]);

  if (error) {
    throw new Error(`파일 삭제 실패: ${error.message}`);
  }
}

/**
 * 공개 URL에서 버킷 내부 경로만 되돌린다 (`deleteFromStorage` 입력용).
 * @param publicUrl - `getPublicUrl`이 준 URL
 * @returns 버킷 경로, 이 버킷 URL이 아니면 `null`
 */
export function storagePathFromPublicUrl(publicUrl: string): string | null {
  const marker = `/storage/v1/object/public/${STORAGE_BUCKET}/`;
  const index = publicUrl.indexOf(marker);
  if (index === -1) return null;
  return decodeURIComponent(publicUrl.slice(index + marker.length));
}

export { STORAGE_BUCKET };
