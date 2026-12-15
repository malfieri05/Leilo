import { salesNavGroup, showWipNav, visiblePrimaryNav, wipNav, workspaceNav, type NavItem } from "@/lib/nav";
import { pageMetaFor } from "@/lib/page-meta";

export type AskTab = {
  href: string;
  label: string;
  purpose: string;
};

export function askNavItems(): NavItem[] {
  return [
    salesNavGroup,
    ...salesNavGroup.children,
    ...visiblePrimaryNav(),
    ...(showWipNav() ? wipNav : []),
    ...workspaceNav,
  ];
}

export function askCatalog(): AskTab[] {
  return askNavItems().map((item) => {
    const meta = pageMetaFor(item.href);
    return {
      href: item.href,
      label: item.label,
      purpose: meta.description || item.hint,
    };
  });
}

export type AskTextPart = { kind: "text"; text: string } | { kind: "link"; href: string };

/** Turn catalog paths in a reply into links. Longest path wins so /sales/kehe is not also /sales. */
export function splitAskText(text: string): AskTextPart[] {
  const hrefs = askCatalog()
    .map((tab) => tab.href)
    .sort((a, b) => b.length - a.length);
  const parts: AskTextPart[] = [];
  let index = 0;
  while (index < text.length) {
    const href = hrefs.find((candidate) => hrefAt(text, index, candidate));
    if (href) {
      parts.push({ kind: "link", href });
      index += href.length;
      continue;
    }
    const next = text.indexOf("/", index + 1);
    const end = next === -1 ? text.length : next;
    const chunk = text.slice(index, end);
    const last = parts.at(-1);
    if (last?.kind === "text") last.text += chunk;
    else parts.push({ kind: "text", text: chunk });
    index = end;
  }
  return parts;
}

function hrefAt(text: string, index: number, href: string) {
  if (!text.startsWith(href, index)) return false;
  const before = index === 0 ? "" : text[index - 1];
  if (before && /[A-Za-z0-9]/.test(before)) return false;
  const after = text[index + href.length];
  return after === undefined || /[\s).,;:!?'"]/.test(after);
}
