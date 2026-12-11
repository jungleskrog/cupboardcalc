// Writes docs/19-cooking-map.md from map/*.json, for reading and review. Run: node tools/map-doc.mjs
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const KINDS = [["principle", "Principles"], ["base", "Flavour bases"], ["technique", "Techniques"], ["template", "Templates"], ["ratio", "Ratios"]];
const entries = readdirSync("app/map").filter(f => f.endsWith(".json")).flatMap(f => JSON.parse(readFileSync(`app/map/${f}`, "utf8")));
const byId = new Map(entries.map(e => [e.id, e]));
let md = `# 19: The cooking map\n\n> Generated from \`app/map/*.json\` by \`node tools/map-doc.mjs\`: edit the JSON, not this file. ${entries.length} entries.\n\n`;
md += "The map is CupboardCalc's syllabus (docs/02 §1, docs/18 §1). Each entry is one idea; *comes after* lists the ideas it builds on.\n\n";
md += KINDS.map(([k, label]) => `- [${label}](#${label.toLowerCase().replace(/ /g, "-")}) (${entries.filter(e => e.kind === k).length})`).join("\n") + "\n";
for (const [k, label] of KINDS) {
  md += `\n## ${label}\n`;
  for (const e of entries.filter(x => x.kind === k)) {
    md += `\n### ${e.name}\n\n\`${e.id}\`${e.cuisines?.length ? ` · ${e.cuisines.join(", ")}` : ""}${e.needs.length ? ` · comes after: ${e.needs.map(n => byId.get(n)?.name || n).join(", ")}` : ""}\n\n${e.summary}\n`;
    if (e.slots) md += `\n**Slots:** ${e.slots.join(" · ")}\n`;
    if (e.taste) md += `\n**Taste:** ${e.taste}\n`;
    md += `\n${e.cards.map(c => `- **Q:** ${c.q}  \n  **A:** ${c.a}`).join("\n")}\n`;
  }
}
writeFileSync("docs/19-cooking-map.md", md);
console.log(`docs/19-cooking-map.md: ${entries.length} entries`);
