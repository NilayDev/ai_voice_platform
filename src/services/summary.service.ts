export interface SummaryInput {
  fromNumber: string;
  toNumber: string;
  direction: string;
  callStatus: string;
  durationSeconds?: number | null;
  transcript?: string | null;
}

export class SummaryService {
  generate(input: SummaryInput): string {
    const duration = input.durationSeconds ?? 0;
    const transcriptSnippet = input.transcript?.trim()
      ? input.transcript.trim().slice(0, 200)
      : 'No transcript provided.';

    const aiLine = input.transcript?.trim()
      ? `The caller discussed: "${transcriptSnippet.slice(0, 120)}${transcriptSnippet.length > 120 ? '…' : ''}".`
      : 'AI summary: standard inbound inquiry with no transcript.';

    return (
      `Caller ${input.fromNumber} completed a ${duration}s ${input.direction} call to ${input.toNumber} ` +
      `(status: ${input.callStatus}). ${aiLine}`
    );
  }
}
