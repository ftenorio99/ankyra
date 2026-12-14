import { apiKeysDeps } from "../../../../server/api-keys/deps";
import { handleRevokeApiKey } from "../../../../server/api-keys/handlers";

type Context = { params: Promise<{ id: string }> };

/** `DELETE /api/chaves/:id`: revoga a chave. */
export async function DELETE(
  request: Request,
  { params }: Context,
): Promise<Response> {
  const { id } = await params;
  return handleRevokeApiKey(id, apiKeysDeps(request));
}
