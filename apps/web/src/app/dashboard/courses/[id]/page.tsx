import { EditorRoute } from '@/components/course-editor';
export default async function CourseEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditorRoute courseId={id} />;
}
