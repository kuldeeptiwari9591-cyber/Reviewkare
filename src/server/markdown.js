"use strict";

const entities = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

function decode(value) {
  return String(value).replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, key) => {
    if (key[0] === "#") {
      const code = key[1] === "x" || key[1] === "X"
        ? parseInt(key.slice(2), 16)
        : parseInt(key.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return entities[key.toLowerCase()] ?? match;
  });
}

function absoluteUrl(href, origin) {
  try {
    return new URL(href, origin).href;
  } catch {
    return href;
  }
}

function inline(html, origin) {
  let value = String(html);
  value = value.replace(
    /<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi,
    (_, href, text) => `[${inline(text, origin)}](${absoluteUrl(href, origin)})`,
  );
  value = value.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**");
  value = value.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*");
  value = value.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, "`$1`");
  value = value.replace(/<br\s*\/?>/gi, "\n");
  value = value.replace(/<[^>]+>/g, "");
  return decode(value).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function toMarkdown(html, origin) {
  let value = String(html);
  value = value.replace(/<(script|style|svg|noscript|canvas)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  value = value.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, text) => {
    return `\n\n${"#".repeat(Number(level))} ${inline(text, origin)}\n\n`;
  });
  value = value.replace(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi, (_, text) => {
    return `\n\n### ${inline(text, origin)}\n\n`;
  });
  value = value.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, text) => {
    return `- ${inline(text, origin)}\n`;
  });
  value = value.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, text) => {
    return `\n\n> ${inline(text, origin).replace(/\n/g, "\n> ")}\n\n`;
  });
  value = value.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (_, text) => {
    return `\n\n${inline(text, origin)}\n\n`;
  });
  value = value.replace(/<img\b[^>]*alt="([^"]*)"[^>]*src="([^"]*)"[^>]*>/gi, (_, alt, src) => {
    return `![${decode(alt)}](${absoluteUrl(src, origin)})`;
  });
  value = value.replace(/<img\b[^>]*src="([^"]*)"[^>]*alt="([^"]*)"[^>]*>/gi, (_, src, alt) => {
    return `![${decode(alt)}](${absoluteUrl(src, origin)})`;
  });
  value = value.replace(/<br\s*\/?>/gi, "\n");
  value = value.replace(/<\/(?:div|section|article|header|footer|form|fieldset|details)>/gi, "\n\n");
  value = value.replace(/<[^>]+>/g, "");
  return decode(value)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function render({ origin, pathname, meta, html }) {
  const canonical = origin.replace(/\/$/, "") + (meta.canonicalPath === "/" ? "/" : meta.canonicalPath);
  const markdown = toMarkdown(html, origin);
  const heading = /^#\s/m.test(markdown) ? "" : `# ${meta.title}\n\n`;
  return `${heading}> ${meta.description}\n\nCanonical: ${canonical}\n\n${markdown}\n\n---\n\nSource: ${canonical}\n`;
}

module.exports = { render, toMarkdown };
