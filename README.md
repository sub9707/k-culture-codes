# 2026 파주 K-컬처 페스티벌 공식 홈페이지 (핵심 코드)

> 축제 안내 페이지와, 기관 담당자가 공지와 팝업을 관리하는 관리자 페이지

<p align="center">
  <img src="screenshots/01-main.webp" width="820" alt="메인 화면">
</p>

<p align="center">
  <a href="https://kculturepaju.com">kculturepaju.com</a>
  &nbsp;|&nbsp;
  <a href="https://subdevpi.mywire.org/portfolio/2026-파주-K-컬처-페스티벌">상세 설명</a>
</p>

<br>

## 1. 개요

| 항목 | 내용 |
|---|---|
| 기간 | 2026.07 ~ 08 (약 1개월), 행사 9월 12일 |
| 주최, 주관 | 경기도, 경기도평생교육진흥원<br>경기미래교육 파주캠퍼스 |
| 참여 | 개발 1명 |
| 담당 | 프론트엔드, 백엔드, 배포 |

### 기술 스택

| 구분 | 기술 |
|---|---|
| 프론트엔드 | Next.js 16, React 19, TypeScript, TipTap |
| 백엔드, 배포 | Cloudflare Workers, D1, Supabase Storage |

### 이 저장소에 대해

> 원본은 외주 프로젝트라 조직 계정에 비공개로 있습니다.

- 로그인, 데이터 읽기와 쓰기, 보안 처리 쪽 파일만 골라 원본과 같은 경로로 옮겨 두었습니다.
- 화면(페이지, 컴포넌트, CSS, 정적 데이터)은 빠져 있어 이 저장소만으로는 실행되지 않습니다.
- 코드는 원본 그대로이고 주석만 읽기 쉽게 다듬었습니다.

<br>

## 2. 화면

<table>
  <tr>
    <td align="center" width="60%"><img src="screenshots/02-stage.webp" width="440"><br><br><b>무대 프로그램</b><br>출연진 카드, 장르 라벨과 공연 구분 배지</td>
    <td align="center" width="40%"><img src="screenshots/03-experience.webp" width="250"><br><br><b>체험 프로그램</b><br>32개 프로그램 이름 검색, 정렬</td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="screenshots/04-directions.webp" width="700"><br><br><b>오시는 길</b><br>출발지별 버스, 지하철 경로와 지도 앱 연결, 셔틀버스 안내</td>
  </tr>
</table>

<br>

## 3. 주요 기능

**행사 안내**
- 메인, 무대 프로그램, 체험 프로그램, 오시는 길

**공지사항**
- 관리자가 TipTap 에디터로 작성
- 이미지와 첨부파일 업로드

**팝업**
- 관리자가 노출 기간을 정해 메인에 띄움
- 방문자는 "7일간 보지 않기"로 닫음

**관리자**
- 공지와 팝업 관리, GA4 방문 통계

<br>

## 4. 구성

<p align="center">
  <img src="screenshots/architecture.webp" width="820" alt="시스템 구성">
</p>

```
src/
├── app/
│   ├── admin/(protected)/layout.tsx       관리자 페이지 공통 세션 확인
│   └── api/admin/
│       ├── auth/login/route.ts            로그인, 세션 쿠키 발급
│       └── notices/route.ts               공지 저장 (본문 필터링 후 저장)
├── lib/
│   ├── auth.ts                            비밀번호 해싱, 세션 서명과 검증, requireAdmin()
│   ├── d1.ts                              D1 REST API 호출
│   └── sanitize.ts                        공지 HTML 허용 목록 필터
└── constants/media.ts                     업로드 용량, 개수, 허용 확장자
```

운영은 Cloudflare Workers, 기관 담당자 확인용 개발 브랜치는 홈서버(라즈베리파이, `next start` + PM2)에 같은 코드로 올렸습니다.

<br>

## 5. 기술 선택

**Cloudflare Workers**<br>
이전 프로젝트는 Vercel Pro(월 20달러 정액)로 운영했는데, 사전 신청 기간과 행사 당일 말고는 방문이 거의 없는 사이트라 쓴 만큼만 비용을 내는 Workers를 골랐습니다. 행사 기간 한 달만 유료 플랜으로 올리고 이후 무료 플랜으로 내렸습니다.

**Web Crypto (PBKDF2, HMAC)**<br>
Workers와 라즈베리파이(Node.js) 양쪽에서 같은 코드가 돌아야 해서, 한쪽에서만 동작하는 `bcrypt` 대신 두 곳 모두에 있는 표준 암호화 API를 썼습니다.

**D1 REST API**<br>
Workers 전용 연결 방식은 라즈베리파이에서 쓸 수 없어서, 두 환경에서 똑같이 동작하는 REST API로 접근했습니다.

<br>

## 6. 구현하며 고려한 점

### 6-1. Workers 배포 오류

**상황**<br>
Next.js 16의 `proxy.ts`(구 `middleware.ts`)는 항상 Node.js 런타임으로 도는데, 당시 Cloudflare 어댑터(`@opennextjs/cloudflare` 1.20.2)가 이를 지원하지 않아 보호된 경로마다 오류가 났습니다.

**처리**<br>
`proxy.ts`를 없애고, 관리자 레이아웃과 API에서 세션을 직접 확인하게 바꿨습니다. 비밀번호 해싱(PBKDF2)은 로그인할 때 한 번만 하고, 요청마다 하는 세션 확인은 HMAC 서명 검증으로 가볍게 처리했습니다.

**단점**<br>
새 페이지나 API를 추가할 때 세션 확인을 빠뜨리지 않도록 신경 써야 합니다.

자세한 과정은 블로그에 정리했습니다. [Cloudflare Workers, K-컬처 페스티벌 배포기](https://subdevpi.mywire.org/posts/DevOps/Cloudflare-Workers-%E2%80%94-K-%EC%BB%AC%EC%B2%98-%ED%8E%98%EC%8A%A4%ED%8B%B0%EB%B2%8C-%EB%B0%B0%ED%8F%AC%EA%B8%B0)

<br>

### 6-2. 공지 본문 필터링

**상황**<br>
공지는 관리자가 쓴 HTML을 방문자 화면에 그대로 그립니다. 다른 곳에서 복사해 붙인 내용에 스크립트가 섞이면 모든 방문자의 브라우저에서 실행될 수 있습니다.

**처리**<br>
저장할 때 허용한 태그, 속성, 인라인 스타일만 남기고 나머지는 지웠습니다. 링크는 `http`, `https`, `mailto`만 허용하고(`javascript:` 차단), 이미지 주소는 사용 중인 저장소 도메인만 받습니다.

<br>

### 6-3. 검색 노출과 이미지 경량화

- 11개 페이지에 제목, 설명, 대표 주소(canonical), 공유 미리보기(Open Graph)를 빠짐없이 넣기 위해 공통 값은 상수로 모으고, 페이지에서는 제목, 설명, 경로만 넘기는 함수를 만들었습니다.
- 메인에는 행사 날짜와 장소가 검색 결과에 보이도록 JSON-LD를 넣었고, sitemap은 요청 시점에 공지 목록까지 읽어 만들었습니다.
- 메인 배경과 패턴 이미지를 압축해 11.9MB에서 1.7MB로 줄였습니다.

<br>

## 7. 결과

- 2026.08 배포 후 행사(9월 12일)까지 운영했습니다.
- 메인 이미지 용량 11.9MB에서 1.7MB로 감소
- Search Console 구조화 데이터 검사에서 필수 항목 오류 0건

<br>

## 8. 실행 방법

이 저장소는 핵심 파일만 옮긴 것이라 단독으로 실행되지 않습니다. 코드를 읽는 순서는 `src/lib/auth.ts` → `src/app/api/admin/auth/login/route.ts` → `src/app/admin/(protected)/layout.tsx` → `src/lib/sanitize.ts`를 추천합니다.
