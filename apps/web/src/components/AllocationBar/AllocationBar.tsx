import styles from "./AllocationBar.module.css";

const SCALE_MAX = 50;
const percent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

function position(value: number): string {
  return `${Math.min(value / SCALE_MAX, 1) * 100}%`;
}

/** Barra de alocação com escala fixa de 0 a 50% (DESIGN.md) e equivalente em texto. */
export function AllocationBar({
  label,
  current,
  target,
}: {
  label: string;
  current: number;
  target: number;
}) {
  if (!Number.isFinite(current) || current < 0) {
    throw new RangeError(
      `AllocationBar: current precisa ser um percentual não negativo (recebido ${current})`,
    );
  }
  if (!Number.isFinite(target) || target < 0 || target > 100) {
    throw new RangeError(
      `AllocationBar: target precisa estar entre 0 e 100 (recebido ${target})`,
    );
  }
  const text = `${label}: atual ${percent.format(current)}%, alvo ${percent.format(target)}%`;
  return (
    <div className={styles.bar} role="img" aria-label={text}>
      <div className={styles.fill} style={{ width: position(current) }} />
      <div className={styles.target} style={{ left: position(target) }} />
    </div>
  );
}
