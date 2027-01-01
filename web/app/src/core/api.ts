// One place for every request. The sign-in cookie goes along by itself, and scripts never see it.
export class Failed extends Error {
  status: number;
  code: string;
  fields: { field?: string; message: string }[];
  current: any;
  constructor(status: number, body?: any) {
    super(body?.title || 'No connection');
    this.status = status; // 0 means the API was never reached
    this.code = body?.code || 'offline';
    this.fields = body?.fields || [];
    this.current = body?.current;
  }
  // Worth sending again later, unchanged.
  get later() { return this.status === 0 || this.status === 429 || this.status >= 500; }
}

export async function call(method: string, path: string, body?: unknown, wait = 20000): Promise<any> {
  let answer: Response, data: any = null;
  try {
    answer = await fetch(path, {
      method, signal: AbortSignal.timeout(wait),
      ...(body instanceof FormData ? { body } : body instanceof Blob ? { headers: { 'Content-Type': body.type }, body } : body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    });
    if (answer.headers.get('Content-Type')?.includes('json')) data = await answer.json();
  } catch {
    throw new Failed(0);
  }
  if (!answer.ok) throw new Failed(answer.status, data || { title: 'Something went wrong. Try again soon.', code: 'server_error' });
  return data;
}

// What to tell someone when a thing they tapped didn't work.
export const why = (error: any): string => error instanceof Failed
  ? error.status === 0 ? 'No connection. Try again when you are online.' : error.fields[0]?.message || error.message
  : 'Something went wrong. Try again.';
