export type PublicUser = { id: string; name: string; email: string };
export type Video = { id: string; title: string; position: number; status: 'PENDING' | 'READY' };
export type CourseSummary = {
  id: string;
  title: string;
  description: string;
  status: 'DRAFT' | 'PUBLISHED';
  owner: { id: string; name: string };
  _count: { videos: number };
};
export type Course = CourseSummary & { videos: Video[] };
export type Page<T> = { items: T[]; total: number; page: number; limit: number };
export type DashboardSummary = {
  courseCount: number;
  publishedCourseCount: number;
  videoCount: number;
};
export type UploadIntent = {
  videoId: string;
  upload: { url: string; fields: Record<string, string>; expiresIn: number };
};
