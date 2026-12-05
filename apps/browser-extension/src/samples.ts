import type { Problem, ProblemSamples, SampleCase } from '@atcoder-extension/protocol';

// Chrome serializes this function to run in the problem document's isolated world.
export function collectSamples(problem: Problem, countLimit: number, bytesLimit: number): ProblemSamples | undefined {
  const path = `/contests/${problem.contestId}/tasks/${problem.taskId}`;
  if (location.origin !== 'https://atcoder.jp' || (location.pathname !== path && location.pathname !== `${path}/`)) return;
  const statement = document.querySelector<HTMLElement>('#task-statement');
  if (!statement) return;

  const limits = statement.previousElementSibling?.textContent ?? '';
  const time = /(?:Time Limit|実行時間制限)\s*[:：]\s*(\d+(?:\.\d+)?)\s*(ms|sec)\b/i.exec(limits);
  const memory = /(?:Memory Limit|メモリ制限)\s*[:：]\s*(\d+(?:\.\d+)?)\s*(MiB|GiB|KiB|MB|GB|KB)\b/i.exec(limits);
  const bytesPerUnit: Record<string, number> = {
    kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3, kb: 1000, mb: 1000 ** 2, gb: 1000 ** 3,
  };
  const result: ProblemSamples = {
    timeMs: time ? Math.round(Number(time[1]) * (time[2].toLowerCase() === 'sec' ? 1000 : 1)) : undefined,
    memoryMiB: memory ? Math.round(Number(memory[1]) * bytesPerUnit[memory[2].toLowerCase()]) / 1024 ** 2 : undefined,
  };

  const translations = [...statement.querySelectorAll<HTMLElement>('span.lang > :is(.lang-ja, .lang-en)')];
  const blocks = translations.length ? [
    ...translations.filter((block) => block.getClientRects().length),
    ...translations.filter((block) => !block.getClientRects().length),
  ] : [statement];
  const encoder = new TextEncoder();
  for (const block of blocks) {
    const cases = readBlock(block);
    if (cases) return { ...result, cases };
  }
  return result;

  function readBlock(block: HTMLElement): SampleCase[] | undefined {
    const pairs = new Map<number, Partial<SampleCase>>();
    let bytes = 0;
    for (const heading of block.querySelectorAll('h3')) {
      // AtCoder adds a copy button to the heading and another just before the pre.
      const headingText = heading.cloneNode(true) as Element;
      headingText.querySelectorAll('.btn-copy').forEach((button) => button.remove());
      const label = /^(入力例|出力例|Sample\s+Input|Sample\s+Output)\s*(\d+)$/i.exec(headingText.textContent?.trim() ?? '');
      if (!label) continue;
      const number = Number(label[2]);
      const field = /入力例|input/i.test(label[1]) ? 'input' : 'output';
      let next = heading.nextElementSibling;
      if (next?.matches('.div-btn-copy')) next = next.nextElementSibling;
      const pre = next?.matches('pre') ? next : next?.querySelector('pre');
      const pair = pairs.get(number) ?? {};
      if (!pre || !Number.isSafeInteger(number) || number < 1 || pair[field] !== undefined) return;
      const copy = pre.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('br').forEach((lineBreak) => lineBreak.replaceWith('\n'));
      const sample = copy.textContent ?? '';
      if (sample.length > bytesLimit - bytes) return;
      bytes += encoder.encode(sample).length;
      pair[field] = sample;
      pairs.set(number, pair);
      if (pairs.size > countLimit || bytes > bytesLimit) return;
    }
    if (!pairs.size) return;
    const cases: SampleCase[] = [];
    for (const [number, pair] of pairs) {
      if (pair.input === undefined || pair.output === undefined) return;
      cases.push({ number, input: pair.input, output: pair.output });
    }
    return cases.sort((left, right) => left.number - right.number);
  }
}
