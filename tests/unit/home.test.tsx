import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import HomePage from "@/app/page";

it("apresenta a plataforma e seu estado de desenvolvimento", () => {
  render(<HomePage />);

  const main = within(screen.getByRole("main"));
  const headings = main.getAllByRole("heading", { level: 1 });
  expect(headings).toHaveLength(1);
  expect(headings[0]).toHaveAccessibleName("Se Connect");
  expect(main.getByText("Conecte-se. Compartilhe. Colabore.")).toBeVisible();
  expect(main.getByText(/reuniões em tempo real pelo navegador/)).toBeVisible();
  expect(main.getByText("Em desenvolvimento")).toBeVisible();
});
