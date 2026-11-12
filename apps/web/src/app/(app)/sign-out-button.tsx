"use client";

import { useRouter } from "next/navigation";
import { SecondaryButton } from "../../components";
import { authClient } from "../auth-client";

export function SignOutButton() {
  const router = useRouter();
  return (
    <SecondaryButton
      onClick={async () => {
        await authClient.signOut();
        router.replace("/entrar");
        router.refresh();
      }}
    >
      Sair
    </SecondaryButton>
  );
}
