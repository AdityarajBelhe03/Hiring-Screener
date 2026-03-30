import js from "@eslint/js"

export default [
  {
    ignores: [".next/**", "node_modules/**", "**/.next/**"],
  },
  js.configs.recommended,
  {
    rules: {
      "no-unused-vars": "warn",
      "no-undef": "warn",
    },
  },
]
