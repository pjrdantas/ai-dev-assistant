import type { Requirement } from '../experimental/decision-core/types.js';

export function decomposeChatRequirements(prompt: string): readonly Requirement[] {
  const numbered = /^(\d+)[.)][ \t]+/u;
  const bullet = /^[-*•][ \t]+/u;
  const spans = prompt.trim().split(/\r?\n[ \t]*\r?\n+/u).flatMap((block) => {
    const lines = block.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
    return lines.length > 1 && lines.every((line) => numbered.test(line) || bullet.test(line)) ? lines : [block.trim()];
  }).filter(Boolean);
  const opaque = spans.length > 32 || /\x60{3}|~{3}|(?:^|\n)[ \t]+(?:[-*•]|\d+[.)])[ \t]/u.test(prompt) ;
  const literal = opaque ? [prompt] : spans;
  const labels = literal.map((text) => numbered.exec(text)?.[1]);
  let cursor = 0;
  return literal.map((text, index) => {
    const start = prompt.indexOf(text, cursor);
    const end = start + text.length;
    cursor = end;
    const body = text.replace(numbered, '').replace(bullet, '');
    const restriction = /^(?:não|nao|nunca|sem|do not|never|without|proibid[oa])\b/iu.test(body);
    const references = [...body.matchAll(/\b(?:depende d[oe]|após|apos|depends on|after)\s+(?:o\s+|the\s+)?(?:requisito|requirement|item)\s+(\d+)\b/giu)];
    const targets = references.map((reference) => labels.flatMap((label, position) => label === reference[1] ? [position] : []));
    const dependencies = [...new Set(targets.filter((positions) => positions.length === 1).map((positions) => positions[0]!))];
    const lastReference = references.at(-1);
    const objective = references.length === 1 && lastReference?.index !== undefined
      && /^[.!?]?$/u.test(body.slice(lastReference.index + lastReference[0].length).trim())
      ? body.slice(0, lastReference.index).trimEnd()
      : body;
    const conditional = /(?:^|[\s,;])(?:se|caso|unless|if|provided that)\s/iu.test(body);
    const embeddedRestriction = /(?:^|[\s,;])(?:não|nao|nunca|sem|never|without|do not)\s/iu.test(body);
    const uncertain = conditional || targets.some((positions) => positions.length !== 1)
      || (embeddedRestriction && !restriction) || opaque;
    return {
      id: 'chat:req:' + (index + 1), text, sourceSpan: { start, end }, objective,
      polarity: restriction ? 'RESTRICTED' : 'POSITIVE',
      declaredJavaVersions: [...new Set([...body.matchAll(/\bjava\s+(\d{1,3})\b/giu)].map((match) => Number(match[1])))],
      priority: 'MUST', kind: 'ATOMIC', reuseAllowed: !restriction,
      ...(dependencies.length ? { dependencies: dependencies.map((position) => ({ id: 'chat:req:' + (position + 1), kind: 'REQUIRED' as const })) } : {}),
      ...(uncertain ? { condition: 'UNKNOWN' as const } : {}),
    };
  });
}

