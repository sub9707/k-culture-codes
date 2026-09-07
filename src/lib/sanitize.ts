import sanitizeHtml from "sanitize-html";

import { STORAGE_BUCKET } from "@/lib/supabase";

// 브라우저가 인라인 style을 직렬화할 때 hex 값을 rgb()/rgba()로 정규화하므로 둘 다 허용해야 함.
const COLOR_VALUE = [
  /^#[0-9a-f]{3,8}$/i,
  /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/,
  /^rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*[\d.]+\s*\)$/,
  /^inherit$/,
];
const TEXT_ALIGN = [/^(left|center|right)$/];
const FONT_SIZE = [/^\d{1,3}px$/];
// 에디터 폰트 목록(기본/명조체/고정폭)에서 나오는 값만 허용함.
const FONT_FAMILY = [
  /^serif$/,
  /^var\(--font-geist-mono\),\s*monospace$/,
];

/** `img` src가 Supabase Storage 공개 URL인지 검사 (외부 임베드, 추적 픽셀 차단 용도). */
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
 * 저장 전 공지 HTML 정제를 거친다. 태그/속성/스타일/스킴 화이트리스트, Storage 이미지가 아닌 `img`는 제거한다.
 * 공개 페이지에서 `dangerouslySetInnerHTML`로 렌더되므로 저장 시점에 끝내둠.
 */
export function sanitizeNoticeContent(html: string): string {
  return sanitizeHtml(html, buildSanitizeOptions());
}
