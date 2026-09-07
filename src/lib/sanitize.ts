import sanitizeHtml from "sanitize-html";

import { STORAGE_BUCKET } from "@/lib/supabase";

// 브라우저가 인라인 style을 직렬화할 때 hex 값을 rgb()/rgba()로 정규화하므로 둘 다 허용해야 한다.
const COLOR_VALUE = [
  /^#[0-9a-f]{3,8}$/i,
  /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/,
  /^rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*[\d.]+\s*\)$/,
  /^inherit$/,
];
const TEXT_ALIGN = [/^(left|center|right)$/];
const FONT_SIZE = [/^\d{1,3}px$/];
// 에디터 폰트 목록(기본/명조체/고정폭)에서 나오는 값만 허용한다.
const FONT_FAMILY = [
  /^serif$/,
  /^var\(--font-geist-mono\),\s*monospace$/,
];

/**
 * `img` src가 자사 Supabase Storage 공개 URL인지 검사한다 (외부 임베드·추적 픽셀 차단).
 * @param src - 원본 HTML의 이미지 src
 */
function isAllowedImageSrc(src: string): boolean {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) return false;
  return src.startsWith(`${supabaseUrl}/storage/v1/object/public/${STORAGE_BUCKET}/images/`);
}

function buildSanitizeOptions(): sanitizeHtml.IOptions {
  return {
    allowedTags: [
      "p",
      "br",
      "span",
      "mark",
      "strong",
      "em",
      "u",
      "s",
      "a",
      "ul",
      "ol",
      "li",
      "h2",
      "h3",
      "blockquote",
      "img",
    ],
    allowedAttributes: {
      a: ["href", "target", "rel"],
      span: ["style"],
      mark: ["style", "data-color"],
      p: ["style"],
      h2: ["style"],
      h3: ["style"],
      img: ["src", "alt", "width", "height"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedStyles: {
      "*": {
        color: COLOR_VALUE,
        "background-color": COLOR_VALUE,
        "text-align": TEXT_ALIGN,
        "font-size": FONT_SIZE,
        "font-family": FONT_FAMILY,
      },
    },
    exclusiveFilter: (frame) =>
      frame.tag === "img" && !isAllowedImageSrc(frame.attribs.src ?? ""),
  };
}

/**
 * 리치 에디터 HTML을 저장 전에 정제한다. 태그·속성·인라인 스타일·스킴 화이트리스트를 적용하고,
 * 자사 Storage 이미지가 아닌 `img`는 제거한다. 신뢰 주체(관리자)가 아니라 노출 대상(전체 방문자) 기준.
 * @param html - 에디터가 만든 원본 HTML
 * @returns 공개 페이지에서 그대로 렌더 가능한 정제된 HTML
 */
export function sanitizeNoticeContent(html: string): string {
  return sanitizeHtml(html, buildSanitizeOptions());
}
