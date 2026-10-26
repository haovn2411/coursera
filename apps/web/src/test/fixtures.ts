export const owner = { id: 'owner-1', name: 'Linh', email: 'linh@example.com' };
export const course = {
  id: 'course-1',
  title: 'Nhập môn TypeScript',
  description: 'Từ nền tảng đến thực hành.',
  status: 'DRAFT' as const,
  owner: { id: owner.id, name: owner.name },
  _count: { videos: 2 },
  videos: [
    { id: 'video-1', title: 'Bắt đầu', position: 0, status: 'READY' as const },
    { id: 'video-2', title: 'Thực hành', position: 1, status: 'READY' as const },
  ],
};
export const page = { items: [course], total: 1, page: 1, limit: 12 };
export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
