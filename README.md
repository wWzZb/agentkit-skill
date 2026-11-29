# AgentKit Skill

从具体业务需求搭建可运行的 Agent。Skill 提供架构选型、系统上下文与 Tool 设计、对话回归评测和开发规则的指导。

支持单 Agent / ReAct、Manager、Handoff、Group Chat 和 Graph / Workflow 五种模式。

## 安装

```sh
npx skills add wWzZb/agentkit-skill
```

在 Codex 中输入 `$agentkit-skill`，再描述要接入的业务。Skill 会先推荐架构，确认业务流程和工具方案后再搭建。

## 开发规则

提示词优先。改了回答、工具使用规则或对话流程，就补对应的回归用例。需要运行时补丁时，先说明为什么提示词无法解决，再确认改动方案。[完整规则](references/development-rules.md)
