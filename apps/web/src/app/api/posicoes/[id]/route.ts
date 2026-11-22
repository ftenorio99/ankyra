import {
  handleDeletePosition,
  handlePatchPosition,
} from "../../../../server/positions/handlers";
import { positionsDeps } from "../../../../server/positions/deps";

type Context = { params: Promise<{ id: string }> };

/** `PATCH /api/posicoes/:id`: altera valor, preço médio ou classe. */
export async function PATCH(
  request: Request,
  { params }: Context,
): Promise<Response> {
  const { id } = await params;
  return handlePatchPosition(request, id, positionsDeps(request));
}

/** `DELETE /api/posicoes/:id`: remove a posição. */
export async function DELETE(
  request: Request,
  { params }: Context,
): Promise<Response> {
  const { id } = await params;
  return handleDeletePosition(id, positionsDeps(request));
}
