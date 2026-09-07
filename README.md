# 파주 K-컬처 페스티벌 — 핵심 코드 발췌

공공 축제 홈페이지 + 비개발자용 관리자 패널. Next.js 16 App Router 기반이며,
**운영 인스턴스(Cloudflare Workers, OpenNext 어댑터)와 개발·검수용 인스턴스
(라즈베리파이, Node.js + PM2)에서 같은 코드가 그대로 돌아야 한다**는 제약이 설계
전반을 규정했다. 이 레포는 그 제약과 직접 맞닿은 파일만 원본 그대로 추린 것이다.

## 이 레포에 대해

- 원본은 조직 소유 비공개 레포라, 읽을 가치가 있다고 판단한 파일만 경로를 유지한 채 복사했다.
- 빌드용이 아니다. `app/` 페이지, UI 프리미티브, 정적 데이터, 에셋은 제외했다.
- 모든 파일은 원본과 동일하며 발췌용 주석을 덧붙이지 않았다. 설계 의도는 각 파일 상단 주석에 이미 적혀 있다.

## 기술 스택

- Next.js 16.3 (App Router, Server Components, Route Handlers), React 19
- 배포: `@opennextjs/cloudflare` → Cloudflare Workers / `next start` → 라즈베리파이(PM2)
- 데이터: Cloudflare D1 (REST API), Supabase Storage (미디어)
- 인증: 직접 구현한 HMAC 서명 세션 쿠키 (외부 auth 라이브러리 없음)
- 스타일: Tailwind CSS v4 (`@theme` 토큰), 에디터: Tiptap
- 통계: GA4 Data API (서비스 계정 JWT 직접 서명)

---

## 코드 구성

### 1. 두 런타임에서 같은 코드로

두 실행 환경의 공통 분모는 Web 표준 API뿐이다. Node 전용 모듈(`node:crypto`),
네이티브 바인딩(bcrypt, D1 Workers 바인딩), 런타임 종속 라이브러리를 쓰면 한쪽이
깨진다. 그래서 암호화가 필요한 지점은 전부 `crypto.subtle`(Web Crypto)만으로 직접 구현했다.

| 파일 | 내용 |
| --- | --- |
| [`src/lib/auth.ts`](src/lib/auth.ts) | PBKDF2 비밀번호 해싱, HMAC-SHA256 서명 세션 토큰, 상수 시간 비교. 느린 PBKDF2는 로그인 시 1회, 매 요청 세션 검증은 HMAC 확인으로 분리. |
| [`src/lib/ga4.ts`](src/lib/ga4.ts) | GA4 Data API용 서비스 계정 JWT(RS256)를 `crypto.subtle`로 직접 서명. `jsonwebtoken`·`google-auth-library` 미사용. GA4가 방문자 0인 날 행을 생략하는 문제를 KST 날짜 목록으로 메워 그래프 공백을 없앰. |
| [`src/instrumentation.ts`](src/instrumentation.ts) | Node 런타임에서 IPv4 우선 조회를 강제해 D1 REST 호출이 IPv6 경로에서 멈추는 현상을 방지. |

### 2. 전역 게이트 없는 인증

Next.js 16에서 proxy(구 middleware)가 Node.js 런타임에서만 동작하도록 바뀌었는데
`@opennextjs/cloudflare`가 이를 아직 지원하지 않아, 전역 게이트를 두면 보호 경로
요청마다 500이 났다. 전역 게이트를 포기하고 각 진입점에서 세션 검사를 직접 호출한다.
새 보호 라우트를 추가할 때마다 호출을 빠뜨리지 않아야 하는 부담은 감수했다.

| 파일 | 내용 |
| --- | --- |
| [`src/app/admin/(protected)/layout.tsx`](src/app/admin/(protected)/layout.tsx) | 보호 페이지 레이아웃에서 `getAdminSession()` 호출, 실패 시 로그인으로 리다이렉트. |
| [`src/app/api/admin/auth/login/route.ts`](src/app/api/admin/auth/login/route.ts) | 로그인 라우트. D1 조회는 `noStore`, 비밀번호 검증, `x-forwarded-proto` 기반 `secure` 쿠키 판단. |
| `requireAdmin()` (in [`src/lib/auth.ts`](src/lib/auth.ts)) | API 라우트용 가드. 미인증 시 그대로 반환 가능한 401 `NextResponse`를 돌려줌. |

### 3. D1 REST 접근과 이중 인스턴스 캐시

D1을 네이티브 바인딩이 아니라 REST API로 호출한다(두 호스트 동일 동작). 두 인스턴스는
완전히 독립적이라 한쪽의 `revalidatePath`가 다른 쪽 캐시를 지우지 못한다. 그래서 조회는
Next fetch 캐시에 시간 기반 재검증(60초)을 얹고, 캐시되면 안 되는 쿼리만 `noStore`로 뺀다.

| 파일 | 내용 |
| --- | --- |
| [`src/lib/d1.ts`](src/lib/d1.ts) | REST 래퍼. 타임아웃(`AbortSignal.timeout`), `noStore`/시간 재검증 분기, 에러 정규화. |
| [`src/lib/notices.ts`](src/lib/notices.ts) | 조회 실패·환경변수 누락 시 빈 배열/`null`로 안전 폴백해 렌더가 죽지 않게 함. POST 쿼리는 Next의 GET 메모이제이션이 안 걸려 `React.cache()`로 `generateMetadata`↔페이지 중복 호출 제거. |

### 4. 콘텐츠 정제 (저장형 XSS)

공지 본문은 공개 페이지에서 `dangerouslySetInnerHTML`로 렌더링되므로 저장 시점에
정제가 끝나 있어야 한다. 관리자만 쓰는 에디터라도, 외부에서 붙여넣은 스크립트나 추적
픽셀이 섞이면 전체 방문자에게 실행된다. 신뢰 주체(관리자)가 아니라 노출 대상(전체
방문자) 기준으로 화이트리스트를 잡았다.

| 파일 | 내용 |
| --- | --- |
| [`src/lib/sanitize.ts`](src/lib/sanitize.ts) | 태그·속성·인라인 스타일 화이트리스트, 허용 스킴을 http/https/mailto로 제한(`javascript:` 차단), `img` src는 자사 Supabase Storage 경로만 `exclusiveFilter`로 통과. |
| [`src/app/api/admin/notices/route.ts`](src/app/api/admin/notices/route.ts) | 쓰기 시 `sanitizeNoticeContent()` 적용, `RETURNING`으로 삽입 행 회수, 공개/관리자 경로 양쪽 `revalidatePath`. |

### 5. 클라이언트 이미지 처리

업로드 대역폭과 저장 용량을 줄이려 브라우저에서 먼저 처리한다. 서버 라우트는 MIME·크기
재검증과 Storage 업로드만 담당한다.

| 파일 | 내용 |
| --- | --- |
| [`src/lib/image-resize.ts`](src/lib/image-resize.ts) | 캔버스로 긴 변 기준 축소(GIF는 애니메이션 보존 위해 스킵), 투명 여백 자동 트림(alpha 스캔으로 콘텐츠 경계 검출). |
| [`src/lib/media-validation.ts`](src/lib/media-validation.ts) · [`src/lib/upload-client.ts`](src/lib/upload-client.ts) | 선택 직후 검증, FormData 업로드 공용 헬퍼(에디터·팝업 다이얼로그 공유). |
| [`src/lib/supabase.ts`](src/lib/supabase.ts) | 서비스 롤 키는 서버 전용. 업로드/삭제, public URL ↔ 버킷 경로 변환. |
| [`src/constants/media.ts`](src/constants/media.ts) | 크기·개수·확장자 제한을 한 곳에 모음. |

### 6. 세부 UX

| 파일 | 내용 |
| --- | --- |
| [`src/components/experience-program-list.tsx`](src/components/experience-program-list.tsx) | SSG 페이지에서 사전신청 오픈 카운트다운을 hydration mismatch 없이 처리 — 항상 "닫힘"으로 첫 렌더 후 mount 시 실제 시각으로 보정, 오픈 시각에 `setTimeout` 한 번으로 자동 활성화. 검색·정렬·필터는 클라이언트 상태. |
| [`src/features/notice-popup/lib/popup-dismissal.ts`](src/features/notice-popup/lib/popup-dismissal.ts) | 팝업 ID별 "N일간 보지 않기"를 localStorage에 독립 기록, 접근 불가 환경은 조용히 폴백. |
| [`src/lib/utils.ts`](src/lib/utils.ts) | `Intl.DateTimeFormat` parts로 KST 안내 문구 조립, 스킴 누락 URL 보정. |
| [`src/app/api/admin/notice-popups/[id]/reorder/route.ts`](src/app/api/admin/notice-popups/[id]/reorder/route.ts) | 인접 항목 priority 교환으로 순서 변경, 경계 밖 요청은 no-op 처리. |

### 디자인 토큰

| 파일 | 내용 |
| --- | --- |
| [`src/app/globals.css`](src/app/globals.css) | 고령 방문자를 고려해 Tailwind 기본 타입 스케일을 한 단계씩 키운 `--text-*` 재정의, 브랜드 색·반경 토큰, 에디터/공지 공용 `.tiptap-content` 스타일, 사인 곡선을 촘촘히 샘플링해 등속으로 재생하는 장식 애니메이션. |

---

## 직접 구현한 것 / 쓰지 않은 것

| 쓰지 않음 | 대체 |
| --- | --- |
| bcrypt (네이티브 바인딩) | Web Crypto PBKDF2 |
| `node:crypto` | Web Crypto HMAC / RSASSA-PKCS1-v1_5 |
| `jsonwebtoken`, `google-auth-library` | `crypto.subtle`로 JWT 직접 서명 |
| D1 Workers 바인딩 | D1 REST API |
| next-auth 등 auth 라이브러리 | HMAC 서명 세션 쿠키 직접 구현 |
| proxy.ts 전역 게이트 | 진입점별 세션 검사 직접 호출 |

## 알려진 한계

- 본문에 인라인 삽입된 이미지는 공지 삭제·수정 시 Storage에서 회수되지 않는다(첨부파일은 회수됨).
- JS의 문자 단위 XOR 비교는 엔진 레벨에서 완전한 상수 시간을 보장하진 않는다 — 통상적 최선 수준.
- 전역 게이트가 없어 새 보호 라우트마다 세션 검사 호출을 수동으로 추가해야 한다.
