import type { Part, PartInput, PartPatch, TagColors } from '@stock/shared';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (handler: () => void) => {
  onUnauthorized = handler;
};

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const response = await fetch(url, {
    method,
    headers: body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : undefined,
    body: body === undefined || isForm ? body : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError(0, 'Serveur injoignable');
  });
  if (response.status === 204 || response.status === 202) return undefined as T;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && url !== '/api/session') onUnauthorized();
    throw new ApiError(response.status, payload.error ?? `Erreur HTTP ${response.status}`);
  }
  return payload as T;
}

export interface Build {
  commit: string;
  commitDate: string;
}

export interface Version {
  app: string;
  data: number;
  commit: string | null;
  commitDate: string | null;
  canUpdate: boolean;
}

export const api = {
  parts: () => call<Part[]>('GET', '/api/parts'),
  categories: () => call<{ categories: string[] }>('GET', '/api/categories'),
  version: () => call<Version>('GET', '/api/version'),
  latestVersion: () => call<Build | null>('GET', '/api/version/latest'),
  updateApp: () => call<void>('POST', '/api/update'),
  settings: () => call<{ tagColors: TagColors }>('GET', '/api/settings'),
  saveSettings: (tagColors: TagColors) => call<{ tagColors: TagColors }>('PUT', '/api/settings', { tagColors }),
  create: (input: PartInput) => call<Part>('POST', '/api/parts', input),
  update: (id: string, patch: PartPatch) => call<Part>('PATCH', `/api/parts/${id}`, patch),
  setQuantity: (id: string, quantity: number) => call<Part>('PATCH', `/api/parts/${id}/stock`, { quantity }),
  remove: (id: string) => call<void>('DELETE', `/api/parts/${id}`),
  login: (token: string) => call<void>('POST', '/api/session', { token }),
  upload: (file: File) => {
    const form = new FormData();
    form.append('image', file);
    return call<{ url: string }>('POST', '/api/images', form);
  },
};
