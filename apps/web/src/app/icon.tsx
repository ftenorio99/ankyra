import { ImageResponse } from "next/og";
import { IconMark } from "./icon-mark";

const ICONS = {
  "192": { size: 192, inset: 0 },
  "512": { size: 512, inset: 0 },
  // Zona segura de 80% do maskable: 10% de margem de cada lado.
  maskable: { size: 512, inset: 0.1 },
} as const;

type IconId = keyof typeof ICONS;

export function generateImageMetadata() {
  return (Object.keys(ICONS) as IconId[]).map((id) => ({
    id,
    contentType: "image/png",
    size: { width: ICONS[id].size, height: ICONS[id].size },
  }));
}

export default async function Icon({ id }: { id: Promise<string> }) {
  const icon = ICONS[(await id) as IconId] ?? ICONS["192"];
  return new ImageResponse(<IconMark size={icon.size} inset={icon.inset} />, {
    width: icon.size,
    height: icon.size,
  });
}
