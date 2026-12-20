export function cleanReplacementPlan(value = "") {
  const source = String(value || "").replace(/\r\n?/g, "\n");
  const fenced = source.match(/```(?:markdown|md)?[ \t]*\n([\s\S]*?)\n[ \t]*```/i);
  const lines = (fenced?.[1] || source).split("\n");
  const start = lines.findIndex(line => /^#\s/.test(line));
  return lines.slice(start < 0 ? 0 : start + 1).map(line => line
    .replace(/^\s*```.*$/, "")
    .replace(/^#{1,6}\s+/, "")
    .replace(/^(\s*)[-*+]\s+/, "$1• ")
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, "$1$2"))
    .filter(line => !/^\s*(?:aqu[ií] tienes|borrador\b|fecha:|hora:|duraci[oó]n:|docente de reemplazo:)/i.test(line))
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
