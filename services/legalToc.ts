/**
 * Table of contents of a legal document (Paul's instructions of 16 December 2026, points 16 and 38): every heading
 * that starts with a section number ("5. Exigences…") gets a stable anchor, `section-5`. The text itself is not changed.
 */
export type LegalSection = { id: string; number: number; label: string };

const decode = (text: string) => text
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, '’');

export function legalSections(html: string): { html: string; sections: LegalSection[] } {
  const sections: LegalSection[] = [];
  const seen = new Set<number>();
  const result = html.replace(/<(h[1-4])((?:\s[^>]*)?)>([\s\S]*?)<\/\1>/gi, (whole, tag: string, attributes: string, inner: string) => {
    const label = decode(inner.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
    const match = /^(\d{1,3})\s*[.)]\s*\S/.exec(label);
    if (!match) return whole;
    const number = Number(match[1]);
    if (seen.has(number)) return whole;
    seen.add(number);
    const id = `section-${number}`;
    sections.push({ id, number, label });
    const cleaned = attributes.replace(/\sid\s*=\s*("[^"]*"|'[^']*'|\S+)/i, '');
    return `<${tag}${cleaned} id="${id}" tabindex="-1">${inner}</${tag}>`;
  });
  return { html: result, sections };
}
