const CF_API_BASE = "https://api.cloudflare.com/client/v4";
const REQUEST_TIMEOUT_MS = 10_000;

type D1QueryResult<T> = {
  results: T[];
  success: boolean;
  meta: {
    changes: number;
    last_row_id: number;
    rows_written: number;
    rows_read: number;
  };
};

type D1ApiResponse<T> = {
  success: boolean;
  errors: { code: number; message: string }[];
  result: D1QueryResult<T>[];
};

function getConfig() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const databaseId = process.env.CLOUDFLARE_D1_DATABASE_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!accountId || !databaseId || !apiToken) {
    throw new Error(
      "D1 환경변수가 설정되지 않았습니다: CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_D1_DATABASE_ID, CLOUDFLARE_API_TOKEN",
    );
  }

  return { accountId, databaseId, apiToken };
}

// Cloudflare와 라즈베리파이는 독립된 두 인스턴스라, 한쪽의 revalidatePath가 다른 쪽 캐시를
// 지우지 못한다. 조회에 시간 기반 재검증을 얹어 stale 캐시가 한쪽에 영구 고착되는 걸 막는다.
const READ_REVALIDATE_SECONDS = 60;

/**
 * Cloudflare D1에 REST API로 SQL을 실행한다 (Workers 네이티브 바인딩 대신 — Node 환경 어디서든 동작).
 * @param sql - 플레이스홀더(`?`) 포함 SQL. INSERT/UPDATE는 `RETURNING`으로 결과 행을 받는다.
 * @param params - 플레이스홀더 바인딩 값
 * @param options.noStore - 캐시 없이 항상 최신 실행 (쓰기 쿼리·로그인 조회 등). 미지정 시 60초 재검증.
 * @returns 결과 행 배열 (없으면 빈 배열)
 * @throws 환경변수 누락 / 요청 타임아웃 / D1 오류 응답
 */
export async function d1Query<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
  options: { noStore?: boolean } = {},
): Promise<T[]> {
  const { accountId, databaseId, apiToken } = getConfig();

  let res: Response;
  try {
    res = await fetch(
      `${CF_API_BASE}/accounts/${accountId}/d1/database/${databaseId}/query`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sql, params }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ...(options.noStore
          ? { cache: "no-store" as const }
          : { next: { revalidate: READ_REVALIDATE_SECONDS } }),
      },
    );
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(
        `D1 요청이 ${REQUEST_TIMEOUT_MS / 1000}초 안에 응답하지 않았습니다 (네트워크 확인 필요).`,
      );
    }
    throw error;
  }

  const json = (await res.json()) as D1ApiResponse<T>;

  if (!res.ok || !json.success) {
    const message =
      json.errors?.map((e) => e.message).join(", ") ?? res.statusText;
    throw new Error(`D1 쿼리 실패: ${message}`);
  }

  return json.result[0]?.results ?? [];
}
