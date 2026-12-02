export type CodeChannel = "phone" | "email";

export type ShownCode = {
  channel: CodeChannel;
  code: string;
};

let codes: ShownCode[] = [];
const listeners = new Set<() => void>();

export function publishCode(channel: CodeChannel, code: string): void {
  codes = [...codes.filter((item) => item.channel !== channel), { channel, code }];
  for (const listener of listeners) listener();
}

export function currentCodes(): ShownCode[] {
  return codes;
}

export function subscribeCodes(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
