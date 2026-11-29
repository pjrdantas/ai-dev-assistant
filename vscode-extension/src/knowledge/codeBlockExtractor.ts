export interface CodeBlock {
  readonly content: string;
  readonly language?: string;
}

/**
 * Splits Markdown responses into independent code units for technical checks.
 * A fenced response is never merged with prose or with another fence.
 */
export function extractCodeBlocks(value: string): readonly CodeBlock[] {
  const blocks: CodeBlock[] = [];
  const fence = /^[ \t]{0,3}```([^\r\n`]*)\r?\n([\s\S]*?)^[ \t]{0,3}```[ \t]*(?:\r?\n|$)/gm;
  let match: RegExpExecArray | null;
  while ((match = fence.exec(value)) !== null) {
    const info = match[1]?.trim();
    const language = info === undefined || info === '' ? undefined : info.split(/\s+/u)[0]?.toLocaleLowerCase('en-US');
    blocks.push({ content: match[2] ?? '', ...(language === undefined ? {} : { language }) });
  }
  return blocks.length > 0 ? blocks : [{ content: value }];
}
