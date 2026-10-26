import { WatchCourse } from '@/components/course-detail';
export default async function WatchPage({
  params,
}: {
  params: Promise<{ id: string; videoId: string }>;
}) {
  const { id, videoId } = await params;
  return <WatchCourse courseId={id} videoId={videoId} />;
}
