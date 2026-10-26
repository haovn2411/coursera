export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fields: Record<string, string[]> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string' && !headers.has('Content-Type'))
    headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const fields: Record<string, string[]> = {};
    if (body.errors && typeof body.errors === 'object') {
      for (const [name, messages] of Object.entries(body.errors)) {
        fields[name] = (Array.isArray(messages) ? messages : [messages]).filter(
          (item): item is string => typeof item === 'string',
        );
      }
    }
    const message = Array.isArray(body.message)
      ? body.message.join(' · ')
      : typeof body.message === 'string'
        ? body.message
        : `Yêu cầu thất bại (${response.status}). Vui lòng thử lại.`;
    throw new ApiError(response.status, message, fields);
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    if (error.status === 404) return 'Không tìm thấy nội dung hoặc bạn không có quyền truy cập.';
    return error.message;
  }
  return 'Không thể kết nối máy chủ. Kiểm tra mạng và thử lại.';
}

export function safeReturnTo(value?: string | null): string {
  const fallback = '/dashboard';
  if (!value || !value.startsWith('/')) return fallback;
  let decoded = value;
  try {
    // Reject encoded protocol-relative paths, backslashes and browser-normalized controls too.
    for (let i = 0; i < 6; i++) {
      if (
        !decoded.startsWith('/') ||
        decoded.startsWith('//') ||
        /[\\\u0000- \u007f]/.test(decoded)
      )
        return fallback;
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
    const url = new URL(decoded, 'https://internal.invalid');
    if (
      url.origin !== 'https://internal.invalid' ||
      /^\/(api|login|register)(\/|$)/.test(url.pathname)
    )
      return fallback;
    return value;
  } catch {
    return fallback;
  }
}
