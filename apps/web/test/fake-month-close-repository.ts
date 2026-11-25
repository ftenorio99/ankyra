import type {
  MonthClose,
  MonthCloseValues,
} from "../src/server/contracts/month-close";
import {
  MonthCloseConflictError,
  type MonthCloseRepository,
} from "../src/server/plan/month-close-repository";

type Stored = { userId: string; close: MonthClose };

/**
 * Repositório de fechamentos em memória, com as mesmas regras do banco: no
 * máximo um ativo por usuário e competência, e reabertura como única alteração.
 */
export function fakeMonthCloseRepository(initial: Stored[] = []) {
  const stored: Stored[] = [...initial];
  let sequence = 0;
  const repository: MonthCloseRepository = {
    async findActive(userId, competence) {
      const found = stored.find(
        (item) =>
          item.userId === userId &&
          item.close.competence === competence &&
          item.close.reopenedAt === null,
      );
      return found?.close ?? null;
    },
    async list(userId) {
      return stored
        .filter((item) => item.userId === userId)
        .map((item) => item.close)
        .sort(
          (a, b) =>
            b.competence.localeCompare(a.competence) ||
            b.concludedAt.localeCompare(a.concludedAt),
        );
    },
    async listActiveValues(userId, from) {
      return stored
        .filter(
          (item) =>
            item.userId === userId &&
            item.close.reopenedAt === null &&
            item.close.competence >= from,
        )
        .map(({ close }) => ({
          competence: close.competence,
          valueBeforeCents: close.valueBeforeCents,
          contributionCents: close.contributionCents,
        }))
        .sort((a, b) => a.competence.localeCompare(b.competence));
    },
    async insert(userId, values: MonthCloseValues) {
      if (await repository.findActive(userId, values.competence)) {
        throw new MonthCloseConflictError();
      }
      sequence += 1;
      const close: MonthClose = {
        ...values,
        id: `close-${sequence}`,
        concludedAt: values.concludedAt.toISOString(),
        reopenedAt: null,
      };
      stored.push({ userId, close });
      return close;
    },
    async reopen(userId, id, now) {
      const found = stored.find(
        (item) =>
          item.userId === userId &&
          item.close.id === id &&
          item.close.reopenedAt === null,
      );
      if (!found) return null;
      found.close.reopenedAt = now.toISOString();
      return found.close;
    },
  };
  return { repository, stored };
}
