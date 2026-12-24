// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PositionDto } from "../../../../server/contracts/positions";
import { PositionsEditor } from "./positions-editor";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }),
}));

const ID_BOVA = "00000000-0000-4000-8000-000000000001";
const ID_CDB = "00000000-0000-4000-8000-000000000002";
const UPDATED = "2026-11-22T15:00:00.000Z";

function position(overrides: Partial<PositionDto>): PositionDto {
  return {
    id: ID_BOVA,
    code: "BOVA11",
    description: "",
    assetClass: "IBOV",
    mapping: "automatic",
    valueCents: 100_000,
    averagePriceCents: null,
    quantity: null,
    quantitySource: null,
    averagePriceSource: null,
    origin: "manual",
    updatedAt: UPDATED,
    ...overrides,
  };
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const rows = () => screen.getAllByRole("group");
const firstOption = (select: HTMLElement) =>
  within(select).getAllByRole("option")[0];

describe("PositionsEditor: classe sugerida pelo código (CA15, RN-13)", () => {
  it("BOVA11 mostra Pela regra: IBOV e CDB Banco Y mostra Pela regra: sem classe", async () => {
    const user = userEvent.setup();
    render(<PositionsEditor initialPositions={[]} />);
    const code = screen.getByLabelText("Código");
    const select = screen.getByLabelText("Classe");
    expect(firstOption(select)).toHaveTextContent("Pela regra: sem classe");
    await user.type(code, "BOVA11");
    expect(firstOption(select)).toHaveTextContent("Pela regra: IBOV");
    expect(select).toHaveValue("rule");
    await user.clear(code);
    await user.type(code, "CDB Banco Y");
    expect(firstOption(select)).toHaveTextContent("Pela regra: sem classe");
  });

  it("posição gravada manual abre com a classe escolhida; manual sem classe abre em Fora da estratégia", () => {
    render(
      <PositionsEditor
        initialPositions={[
          position({ mapping: "manual", assetClass: "CDI" }),
          position({
            id: ID_CDB,
            code: "CDB Banco Y",
            mapping: "manual",
            assetClass: null,
          }),
        ]}
      />,
    );
    const [bova, cdb] = screen.getAllByLabelText("Classe");
    expect(bova).toHaveValue("CDI");
    expect(cdb).toHaveValue("outside");
  });

  it("posição gravada pela regra abre com Pela regra selecionado e oferece as seis classes e Fora da estratégia", () => {
    render(<PositionsEditor initialPositions={[position({})]} />);
    const select = screen.getByLabelText("Classe");
    expect(select).toHaveValue("rule");
    expect(
      within(select)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      "Pela regra: IBOV",
      "CDI",
      "IMAB5",
      "IBOV",
      "IMAB5P",
      "IRFM",
      "GLOBAL",
      "Fora da estratégia",
    ]);
  });
});

describe("PositionsEditor: salvar (CA16)", () => {
  it("com código vazio e valor abc não chama a API, mostra as frases e foca o primeiro campo inválido", async () => {
    const user = userEvent.setup();
    render(<PositionsEditor initialPositions={[]} />);
    await user.type(screen.getByLabelText("Valor"), "abc");
    await user.click(screen.getByRole("button", { name: "Salvar posições" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText("Informe o código.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Valor inválido. Use números, com vírgula para os centavos.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Código")).toHaveFocus();
    expect(screen.getByLabelText("Valor")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("recusa código repetido e preço médio zero sem chamar a API", async () => {
    const user = userEvent.setup();
    render(<PositionsEditor initialPositions={[]} />);
    await user.click(screen.getByRole("button", { name: "Adicionar posição" }));
    const codes = screen.getAllByLabelText("Código");
    const values = screen.getAllByLabelText("Valor");
    await user.type(codes[0]!, "BOVA11");
    await user.type(codes[1]!, " bova11 ");
    await user.type(values[0]!, "10");
    await user.type(values[1]!, "10");
    await user.type(screen.getAllByLabelText("Preço médio")[0]!, "0");
    await user.click(screen.getByRole("button", { name: "Salvar posições" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getAllByText("Código repetido na lista.")).toHaveLength(2);
    expect(
      screen.getByText("Preço médio inválido. Use números maiores que zero."),
    ).toBeInTheDocument();
  });

  it("remover uma linha duplicada limpa o erro de repetição e preserva os outros erros (CA2)", async () => {
    const user = userEvent.setup();
    render(<PositionsEditor initialPositions={[]} />);
    await user.click(screen.getByRole("button", { name: "Adicionar posição" }));
    const codes = screen.getAllByLabelText("Código");
    const values = screen.getAllByLabelText("Valor");
    await user.type(codes[0]!, "BOVA11");
    await user.type(codes[1]!, "BOVA11");
    await user.type(values[0]!, "abc");
    await user.click(screen.getByRole("button", { name: "Salvar posições" }));
    expect(screen.getAllByText("Código repetido na lista.")).toHaveLength(2);

    await user.click(
      within(rows()[1]!).getByRole("button", { name: "Remover" }),
    );
    expect(
      screen.queryByText("Código repetido na lista."),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Valor inválido. Use números, com vírgula para os centavos.",
      ),
    ).toBeInTheDocument();
  });

  it("editar o código de uma linha duplicada limpa o aviso das duas (CA2)", async () => {
    const user = userEvent.setup();
    render(<PositionsEditor initialPositions={[]} />);
    await user.click(screen.getByRole("button", { name: "Adicionar posição" }));
    const codes = screen.getAllByLabelText("Código");
    const values = screen.getAllByLabelText("Valor");
    await user.type(codes[0]!, "BOVA11");
    await user.type(codes[1]!, "BOVA11");
    await user.type(values[0]!, "10");
    await user.type(values[1]!, "10");
    await user.click(screen.getByRole("button", { name: "Salvar posições" }));
    expect(screen.getAllByText("Código repetido na lista.")).toHaveLength(2);

    await user.clear(codes[0]!);
    await user.type(codes[0]!, "PETR4");
    expect(
      screen.queryByText("Código repetido na lista."),
    ).not.toBeInTheDocument();
  });

  it("com dados válidos envia um único PUT com o conjunto e mostra Posições salvas.", async () => {
    const user = userEvent.setup();
    const saved = [
      position({}),
      position({
        id: ID_CDB,
        code: "CDB Banco Y",
        assetClass: null,
        mapping: "pending",
        valueCents: 50_000,
      }),
    ];
    fetchMock.mockResolvedValue(
      Response.json({ positions: saved, updatedAt: UPDATED }),
    );
    render(<PositionsEditor initialPositions={[]} />);
    await user.click(screen.getByRole("button", { name: "Adicionar posição" }));
    const codes = screen.getAllByLabelText("Código");
    const values = screen.getAllByLabelText("Valor");
    await user.type(codes[0]!, "BOVA11");
    await user.type(values[0]!, "1.000,00");
    await user.type(codes[1]!, "CDB Banco Y");
    await user.type(values[1]!, "500");
    await user.selectOptions(screen.getAllByLabelText("Classe")[1]!, "outside");
    await user.click(screen.getByRole("button", { name: "Salvar posições" }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/posicoes");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({
      positions: [
        {
          code: "BOVA11",
          valueCents: 100_000,
          averagePriceCents: null,
          quantity: null,
          mapping: "automatic",
        },
        {
          code: "CDB Banco Y",
          valueCents: 50_000,
          averagePriceCents: null,
          quantity: null,
          mapping: "manual",
          assetClass: null,
        },
      ],
    });
    expect(await screen.findByText("Posições salvas.")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("na falha mostra a mensagem da API e mantém o que foi digitado", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      Response.json(
        {
          erro: {
            codigo: "banco-indisponivel",
            mensagem: "Não foi possível salvar agora. Tente de novo.",
          },
        },
        { status: 503 },
      ),
    );
    render(<PositionsEditor initialPositions={[]} />);
    await user.type(screen.getByLabelText("Código"), "BOVA11");
    await user.type(screen.getByLabelText("Valor"), "10");
    await user.click(screen.getByRole("button", { name: "Salvar posições" }));
    expect(
      await screen.findByText("Não foi possível salvar agora. Tente de novo."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Código")).toHaveValue("BOVA11");
  });

  it("desabilita Salvar posições com a lista vazia", async () => {
    const user = userEvent.setup();
    render(<PositionsEditor initialPositions={[]} />);
    await user.click(screen.getByRole("button", { name: "Remover" }));
    expect(screen.queryAllByRole("group")).toHaveLength(0);
    expect(
      screen.getByRole("button", { name: "Salvar posições" }),
    ).toBeDisabled();
  });
});

describe("PositionsEditor: remover (CA17)", () => {
  it("linha não gravada sai sem confirmação", async () => {
    const user = userEvent.setup();
    render(<PositionsEditor initialPositions={[position({})]} />);
    await user.click(screen.getByRole("button", { name: "Adicionar posição" }));
    expect(rows()).toHaveLength(2);
    await user.click(
      within(rows()[1]!).getByRole("button", { name: "Remover" }),
    );
    expect(rows()).toHaveLength(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("linha gravada pede confirmação; Cancelar não chama DELETE e Remover chama, mantendo as edições das outras linhas", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    render(
      <PositionsEditor
        initialPositions={[
          position({}),
          position({
            id: ID_CDB,
            code: "CDB Banco Y",
            assetClass: null,
            mapping: "pending",
          }),
        ]}
      />,
    );
    const cdbValue = within(rows()[1]!).getByLabelText("Valor");
    await user.clear(cdbValue);
    await user.type(cdbValue, "777,00");

    await user.click(
      within(rows()[0]!).getByRole("button", { name: "Remover" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent(
      "Remover BOVA11? A posição sai da carteira.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(2);

    await user.click(
      within(rows()[0]!).getByRole("button", { name: "Remover" }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Remover",
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(`/api/posicoes/${ID_BOVA}`, {
      method: "DELETE",
    });
    expect(await screen.findAllByRole("group")).toHaveLength(1);
    expect(within(rows()[0]!).getByLabelText("Valor")).toHaveValue("777,00");
  });

  it("falha do DELETE mantém a linha e mostra a mensagem da API", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      Response.json(
        {
          erro: {
            codigo: "posicao-inexistente",
            mensagem: "Posição não encontrada.",
          },
        },
        { status: 404 },
      ),
    );
    render(<PositionsEditor initialPositions={[position({})]} />);
    await user.click(screen.getByRole("button", { name: "Remover" }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Remover",
      }),
    );
    expect(
      await screen.findByText("Posição não encontrada."),
    ).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
  });
});

describe("PositionsEditor: Fora da estratégia (CA18, RF-12)", () => {
  it("Mapear põe o foco no select de classe da posição", async () => {
    const user = userEvent.setup();
    render(
      <PositionsEditor
        initialPositions={[
          position({}),
          position({
            id: ID_CDB,
            code: "CDB Banco Y",
            assetClass: null,
            mapping: "pending",
          }),
        ]}
      />,
    );
    await user.click(screen.getByRole("link", { name: /CDB Banco Y: Mapear/ }));
    expect(within(rows()[1]!).getByLabelText("Classe")).toHaveFocus();
  });
});

describe("PositionsEditor: quantidade (CA14)", () => {
  async function saveWithQuantity(text: string) {
    const user = userEvent.setup();
    render(<PositionsEditor initialPositions={[]} />);
    await user.type(screen.getByLabelText("Código"), "BOVA11");
    await user.type(screen.getByLabelText("Valor"), "10");
    if (text !== "") {
      await user.type(screen.getByLabelText("Quantidade"), text);
    }
    await user.click(screen.getByRole("button", { name: "Salvar posições" }));
  }

  it.each([
    ["1.500", 1_500],
    ["1500", 1_500],
    ["1.000.000.000.000", 1_000_000_000_000],
    ["", null],
  ])("com %j envia quantity %s", async (text, quantity) => {
    fetchMock.mockResolvedValue(
      Response.json({
        positions: [position({ quantity })],
        updatedAt: UPDATED,
      }),
    );
    await saveWithQuantity(text);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String(init?.body)).positions[0].quantity).toBe(quantity);
    expect(await screen.findByText("Posições salvas.")).toBeInTheDocument();
  });

  it.each(["1,5", "0", "-1", "abc", "15.00", "1.000.000.000.001"])(
    "com %j mostra a frase do campo sem chamar a API",
    async (text) => {
      await saveWithQuantity(text);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(
        screen.getByText(
          "Quantidade inválida. Use um número inteiro maior que zero.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Quantidade")).toHaveFocus();
    },
  );

  it("abre a quantidade gravada com ponto de milhar", () => {
    render(
      <PositionsEditor initialPositions={[position({ quantity: 1_500 })]} />,
    );
    expect(screen.getByLabelText("Quantidade")).toHaveValue("1.500");
  });

  it("exibe origem e procedência por campo em posições Open Finance (SPEC-86 CA7)", () => {
    render(
      <PositionsEditor
        initialPositions={[
          position({
            origin: "open_finance",
            quantity: 10,
            quantitySource: "institution",
            averagePriceCents: null,
            averagePriceSource: null,
          }),
          position({
            id: ID_CDB,
            code: "IVVB11",
            origin: "open_finance",
            quantity: 5,
            quantitySource: "institution",
            averagePriceCents: 30_000,
            averagePriceSource: "manual",
          }),
        ]}
      />,
    );
    expect(screen.getAllByText("Origem: Open Finance")).toHaveLength(2);
    expect(screen.getAllByText("Da instituição")).toHaveLength(2);
    expect(screen.getByText("Informado por você")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Sem preço médio na instituição — informe para estimar imposto",
      ),
    ).toBeInTheDocument();
  });
});
