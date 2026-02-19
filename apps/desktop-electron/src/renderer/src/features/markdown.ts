import { marked } from "marked";
import DOMPurify from "dompurify";

export function renderSafeMarkdown(input: string): string {
  const raw = marked.parse(input.replace(/\n/g, "  \n"), { breaks: true }) as string;
  return DOMPurify.sanitize(raw, {
    ALLOWED_TAGS: ["p", "strong", "em", "ul", "ol", "li", "br", "code"],
    ALLOWED_ATTR: []
  });
}

