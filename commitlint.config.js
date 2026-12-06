// Release notes need a fully Chinese version, so every commit carries one
// Chinese summary line in its body. The conventional English header stays the
// source for the English version and the commit subject.
const bodyHasChineseSummary = ({ body }) => [
  typeof body === "string" && /^\s*中文[：:]\s*\S/m.test(body),
  "提交正文需要包含一行“中文：<一句话中文说明>”，用于生成中文发布说明",
];

export default {
  extends: ["@commitlint/config-conventional"],
  plugins: [
    {
      rules: {
        "body-has-chinese-summary": bodyHasChineseSummary,
      },
    },
  ],
  rules: {
    "body-has-chinese-summary": [2, "always"],
  },
};
