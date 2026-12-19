import { decodeHtml } from "./format";
import { fetchText } from "./http";
import { formatNewsTime } from "./kst";
import type { NewsItem } from "./types";

function tag(block: string, name: string): string {
  const cdata = block.match(new RegExp(`<${name}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${name}>`, "i"));
  if (cdata?.[1]) return cdata[1].trim();
  const plain = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return plain?.[1]?.trim() ?? "";
}

function attr(block: string, name: string, attrName: string): string {
  const match = block.match(new RegExp(`<${name}[^>]*${attrName}="([^"]+)"`, "i"));
  return match?.[1] ?? "";
}

export async function fetchGoogleNews(query: string, limit = 12): Promise<NewsItem[]> {
  const url =
    "https://news.google.com/rss/search?q=" +
    encodeURIComponent(query) +
    "&hl=ko&gl=KR&ceid=KR:ko";
  const xml = await fetchText(url, { timeoutMs: 10000 });
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, limit);
  const now = Date.now();
  return items.map((match, index) => {
    const block = match[1];
    const rawTitle = decodeHtml(tag(block, "title"));
    const source = decodeHtml(tag(block, "source")) || "Google 뉴스";
    const title = rawTitle.replace(new RegExp(`\\s+-\\s+${source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "");
    const href = tag(block, "link") || attr(block, "link", "href");
    const pub = tag(block, "pubDate");
    const publishedAt = pub ? new Date(pub).toISOString() : new Date().toISOString();
    return {
      id: `${index}-${href || title}`,
      title: title || rawTitle,
      source,
      publishedAt,
      publishedLabel: formatNewsTime(publishedAt, now),
      href,
    };
  });
}
