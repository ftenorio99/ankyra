import { lessonsDeps } from "../../../../../server/lessons/deps";
import { handlePostLessonRead } from "../../../../../server/lessons/handlers";

/** `POST /api/aprender/:licao/lida`: marca ou desmarca a lição como lida. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ licao: string }> },
): Promise<Response> {
  const { licao } = await params;
  return handlePostLessonRead(request, licao, lessonsDeps(request));
}
