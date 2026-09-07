# 파주 K-컬처 페스티벌 핵심 코드

![alt text](OG-image.jpg)

2026년 9월 12일에 열리는 파주 K-컬처 페스티벌 공식 홈페이지입니다.

축제 안내 페이지와, 공공기관 담당자가 공지·콘텐츠를 관리하는 관리자 페이지로 이뤄져 있습니다.

Next.js 16으로 제작하였습니다.

<br>

## 레포 설명

- **원본은 진행 중인 외주 프로젝트라 조직(Organization) 계정에 private으로 있습니다.**

따라서 핵심 로직 코드만 골라 같은 경로 구조로 해당 레포에 옮겨 두었습니다.

- 화면(페이지·컴포넌트·CSS·정적 데이터)은 제외하고 두 배포 환경에 맞춘 사항들, 로그인, 데이터 읽기·쓰기, 보안 처리 쪽 파일만 남겼습니다.

- 코드는 원본 그대로이며, 주석만 읽기 쉽게 다듬었습니다.

<br>

## 기술 스택

- Next.js 16.3 (App Router, 서버 컴포넌트, Route Handler), React 19

- 배포: 클라우드는 `@opennextjs/cloudflare`로 Cloudflare Workers, 검수용은 라즈베리파이에서 `next start` + PM2

- 데이터: Cloudflare D1(SQLite), 이미지·첨부는 Supabase Storage

- admin 로그인: 외부 라이브러리 없이 직접 만든 서명된 세션 쿠키

<br>

---

<br>

### 1. 같은 코드를 개발 환경 두 곳(PM2, Cloudflare Workers) 동시에 동작하도록 목표를 잡았습니다.

운영용 클라우드(Cloudflare Workers)와 검수용 라즈베리파이(Node.js)에 **똑같은 코드**를 올려서 돌립니다.

두 곳 다 되는 기능만 써야했기에, 한쪽에서만 동작하는 라이브러리(예: `bcrypt`) 대신 브라우저에도 들어 있는 표준 암호화 기능(Web Crypto)으로 구현했습니다.

<br>

| 파일 | 용도 |
| --- | --- |
| [`src/lib/auth.ts`](src/lib/auth.ts) | 비밀번호 해싱(PBKDF2), 세션 토큰 서명·검증(HMAC), 타이밍 공격을 막는 문자열 비교. 무거운 해싱은 로그인할 때 한 번만 하고, 매 요청 검증은 가벼운 서명 확인으로 끝냄 |

<br>

---

<br>

### 2. 로그인 검사를 페이지마다 수행

한 곳에서 로그인 여부를 몰아서 걸러내는 파일이 `proxy.ts`(구 `middleware.ts`)입니다.

그러나 Next.js 16에서 `proxy.ts`가 Node.js 런타임에서만 돌도록 바뀌었고, 현재 배포 어댑터
(`@opennextjs/cloudflare`)가 아직 이를 지원하지 않아 보호된 경로마다 에러가 났습니다.

> 관련된 과정은 블로그에 따로 정리했습니다 → [Cloudflare Workers — K-컬처 페스티벌 배포기](https://subdevpi.mywire.org/posts/DevOps/Cloudflare-Workers-%E2%80%94-K-%EC%BB%AC%EC%B2%98-%ED%8E%98%EC%8A%A4%ED%8B%B0%EB%B2%8C-%EB%B0%B0%ED%8F%AC%EA%B8%B0)

그래서 `proxy.ts` 방식을 포기하고(Vercel docs에서도 middleware나 proxy에서 인증 게이트로 활용하는 것을 지양하라는 권고지침이 있습니다), 로그인이 필요한 진입점에서 세션 검사를 직접 호출했습니다.

새 페이지를 추가할 때 검사를 빠뜨리지 않도록 신경써야 하는 단점이 있습니다.

<br>

| 파일 | 하는 일 |
| --- | --- |
| [`src/app/admin/(protected)/layout.tsx`](src/app/admin/(protected)/layout.tsx) | 관리자 페이지 공통 레이아웃에서 세션을 확인하고, 없으면 로그인 화면으로 보낸다. |
| [`src/app/api/admin/auth/login/route.ts`](src/app/api/admin/auth/login/route.ts) | 로그인 처리. 비밀번호를 확인하고 세션 토큰을 만들어 `httpOnly` 쿠키로 심는다. |
| `requireAdmin()` (in [`src/lib/auth.ts`](src/lib/auth.ts)) | API용 로그인 가드. 로그인 안 됐으면 그대로 돌려보내면 되는 401 응답을 반환한다. |

<br>

---

<br>

### 3. 저장 전 공지 본문 정제

공지 글은 관리자가 WYSIWYG 에디터를 통해 서식 있는 HTML로 쓰고, 방문자 화면에는 그 HTML이 그대로 그려집니다.

관리자만 쓰는 에디터라도 다른 곳에서 복사해 붙이면 악성 스크립트나 추적용 이미지가
섞일 수 있고, 글을 보는 모든 방문자 브라우저에서 실행될 위험이 있습니다.

따라서 저장 시점에 허용한 태그, 속성만 남기고 나머지는 전부 지우게 정제하는 과정을 추가했습니다.

<br>

| 파일 | 하는 일 |
| --- | --- |
| [`src/lib/sanitize.ts`](src/lib/sanitize.ts) | 허용 태그, 속성, 스타일 목록을 정해 그 외에는 제거. 링크는 `http`/`https`/`mailto`만 허용(`javascript:` 차단), 이미지는 해당 저장소 주소일 때만 통과. |
| [`src/app/api/admin/notices/route.ts`](src/app/api/admin/notices/route.ts) | 공지 저장 시 본문을 청소해 넣고, 공개 페이지와 관리자 목록 캐시를 갱신한다. |

<br>

지원 파일: [`src/constants/media.ts`](src/constants/media.ts) (이미지·첨부 용량과 개수, 허용 확장자), [`src/types/notice.ts`](src/types/notice.ts) (공지 데이터 타입).
