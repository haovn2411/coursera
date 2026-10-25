import { CourseDetailView } from '@/components/course-detail';
export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CourseDetailView courseId={id} />;
}
