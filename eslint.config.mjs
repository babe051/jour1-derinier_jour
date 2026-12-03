import next from "eslint-config-next";

const config = [
  ...next,
  { ignores: [".next/**", "node_modules/**", "functions/lib/**", ".emulator-cache/**", "next-env.d.ts"] },
];
export default config;
