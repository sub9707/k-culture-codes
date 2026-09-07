# 파주 K-컬처 페스티벌 — 핵심 코드 발췌

공공 축제 홈페이지 + 비개발자용 관리자 패널. Next.js 16 App Router 기반이며,
**운영 인스턴스(Cloudflare Workers, OpenNext 어댑터)와 개발·검수용 인스턴스
(라즈베리파이, Node.js + PM2)에서 같은 코드가 그대로 돌아야 한다**는 제약이 설계
전반을 규정했다. 이 레포는 그 제약과 직접 맞닿은 서버·인프라 코드만 추린 것이다.

## 이 레포에 대해

- 원본은 조직 소유 비공개 레포다. 포트폴리오로서 읽을 가치가 있다고 판단한 파일만 경로를 유지한 채 옮겼다.
- 페이지·컴포넌트·스타일·정적 데이터 등 UI 계층은 제외했다. 런타임 제약, 인증, 데이터 접근, 콘텐츠 보안에 관한 파일만 남겼다.
- 로직은 원본 그대로이며, IDE 호버 힌트로 바로 읽히도록 주석만 함수 요약 + 파라미터 수준으로 정리했다.
- 빌드용이 아니다.

## 기술 스택

- Next.js 16.3 (App Router, Server Components, Route Handlers), React 19
- 배포: `@opennextjs/cloudflare` → Cloudflare Workers / `next start` → 라즈베리파이(PM2)
- 데이터: Cloudflare D1 (REST API), Supabase Storage (미디어)
- 인증: 직접 구현한 HMAC 서명 세션 쿠키 (외부 auth 라이브러리 없음)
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
| [`src/app/api/admin/auth/login/route.ts`](src/app/api/admin/auth/login/route.ts) | 로그인 라우트. D1 조회는 `noStore`, 비밀번호 검증 후 HMAC 세션 토큰 발급, `x-forwarded-proto` 기반 `secure` 쿠키 판단. |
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
| [`src/lib/supabase.ts`](src/lib/supabase.ts) | 서비스 롤 키 서버 전용. 위 `img` src 허용 판정의 기준이 되는 버킷 경로 규칙과, 공개 URL ↔ 버킷 경로 역변환(첨부 정리용). |

지원 파일: [`src/constants/media.ts`](src/constants/media.ts) (크기·개수·확장자 제한), [`src/types/notice.ts`](src/types/notice.ts) (도메인 타입).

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
