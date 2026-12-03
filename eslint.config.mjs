import next from "eslint-config-next";

export default [
  ...next,
  { ignores: [".next/**", "node_modules/**", "functions/lib/**", ".emulator-cache/**", "next-env.d.ts"] },
];
