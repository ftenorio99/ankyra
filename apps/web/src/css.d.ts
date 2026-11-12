// Declarações dos imports de CSS. O Next as traz no next-env.d.ts, que é gerado
// pelo build e não é versionado; sem elas, o typecheck falha num checkout limpo (CI).
declare module "*.module.css" {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}

declare module "*.css";
