/** Extraction du texte lisible d'une zone : ignore ce qui est masqué, décoratif ou marqué data-speak-skip. */
export function extractSpeakable(root: HTMLElement): string[] {
  const out: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  const BLOCK = /^(P|LI|H1|H2|H3|H4|H5|H6|TD|TH|DT|DD|CAPTION|LEGEND|LABEL|BUTTON|A|SPAN|DIV|SUMMARY|FIGCAPTION)$/;
  const skipped = (el: Element) => !!el.closest('[aria-hidden="true"], [hidden], [data-speak-skip], script, style, svg, dialog:not([open]), select, textarea, input');
  const seen = new Set<Element>();
  let node = walker.nextNode() as Element | null;
  while (node) {
    if (BLOCK.test(node.tagName) && !skipped(node)) {
      // On ne lit que les blocs « feuilles » pour éviter les doublons.
      const hasBlockChild = [...node.children].some((c) => BLOCK.test(c.tagName) && c.tagName !== "SPAN" && c.tagName !== "A");
      if (!hasBlockChild && !seen.has(node)) {
        seen.add(node);
        const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
        if (text.length > 1) out.push(/^H[1-6]$/.test(node.tagName) ? `${text}.` : text);
      }
    }
    node = walker.nextNode() as Element | null;
  }
  // Déduplication des lignes consécutives identiques
  return out.filter((t, i) => t !== out[i - 1]);
}

/** Découpe en segments courts (certains navigateurs coupent les longs énoncés). */
export function chunk(lines: string[], max = 220): string[] {
  const chunks: string[] = [];
  for (const line of lines) {
    if (line.length <= max) {
      chunks.push(line);
      continue;
    }
    let cur = "";
    for (const s of line.split(/(?<=[.!?;:])\s+/)) {
      if ((cur + " " + s).trim().length > max && cur) {
        chunks.push(cur);
        cur = s;
      } else cur = (cur + " " + s).trim();
    }
    if (cur) chunks.push(cur);
  }
  return chunks;
}
