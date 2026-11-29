/**
 * Keeps construction of a tool result intentionally generic so it can be tested
 * without loading the VS Code host module in Node's test runner.
 */
export function createJsonTextToolResult<TTextPart, TResult>(
  value: object,
  createTextPart: (text: string) => TTextPart,
  createResult: (content: readonly TTextPart[]) => TResult,
): TResult {
  return createResult([createTextPart(JSON.stringify(value, null, 2))]);
}
