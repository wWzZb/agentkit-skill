# AgentKit Skill

从具体业务需求搭建可运行的 Agent。Skill 带一套可替换的系统上下文和工具模板、一个对话界面，以及用固定后台数据验证工具调用和回复的回归评测。

支持单 Agent / ReAct、Manager、Handoff、Group Chat 和 Graph / Workflow。五种模式共用模型循环、工具执行和运行记录。

## 安装

```sh
npx skills add wWzZb/agentkit-skill
```

在 Codex 中输入 `$agentkit-skill`，再描述要接入的业务。Skill 会先推荐架构，确认业务流程和工具方案后再搭建。

## 开发规则

提示词优先。改了回答、工具使用规则或对话流程，就补对应的回归用例。需要运行时补丁时，先说明为什么提示词无法解决，再确认改动方案。[完整规则](references/development-rules.md)
