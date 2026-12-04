"use client";

import dynamic from "next/dynamic";
import { PrimaryButton, SecondaryButton } from "../../../components";

/**
 * Widget de conexão da Pluggy. Em produção carrega o `react-pluggy-connect` de
 * forma dinâmica (só no cliente). Em teste (`NEXT_PUBLIC_FAKE_CONNECT=1`),
 * renderiza um duplo controlado para exercitar `onSuccess`/`onError`/`onClose`
 * sem depender do provedor.
 */

type WidgetProps = {
  connectToken: string;
  itemId?: string;
  environment: "sandbox" | "production";
  onSuccess: (data: { item: { id: string } }) => void;
  onError: (error: { message: string }) => void;
  onClose: () => void;
};

const PluggyConnect = dynamic(
  () => import("react-pluggy-connect").then((mod) => mod.PluggyConnect),
  { ssr: false },
);

/**
 * Repassa os callbacks e, na reconexão, o item a atualizar. `includeSandbox`
 * segue o ambiente: em sandbox, os conectores de teste aparecem na lista.
 */
function RealConnect({ itemId, environment, ...props }: WidgetProps) {
  return (
    <PluggyConnect
      {...props}
      includeSandbox={environment === "sandbox"}
      {...(itemId ? { updateItem: itemId } : {})}
    />
  );
}

function FakeConnect({ onSuccess, onError, onClose }: WidgetProps) {
  return (
    <div data-testid="fake-connect">
      <PrimaryButton
        type="button"
        onClick={() => onSuccess({ item: { id: "fake-item-id" } })}
      >
        Simular sucesso
      </PrimaryButton>
      <SecondaryButton
        type="button"
        onClick={() => onError({ message: "erro simulado" })}
      >
        Simular erro
      </SecondaryButton>
      <SecondaryButton type="button" onClick={onClose}>
        Fechar
      </SecondaryButton>
    </div>
  );
}

export function ConnectWidget(props: WidgetProps) {
  if (process.env.NEXT_PUBLIC_FAKE_CONNECT === "1") {
    return <FakeConnect {...props} />;
  }
  return <RealConnect {...props} />;
}
