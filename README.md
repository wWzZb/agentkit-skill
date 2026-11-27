# AgentKit Skill

从具体业务需求搭建可运行的 Agent。Skill 带一套可替换的系统上下文和工具模板、一个对话界面，以及用固定后台数据验证工具调用和回复的回归评测。

支持单 Agent / ReAct、Manager、Handoff、Group Chat 和 Graph / Workflow。五种模式共用模型循环、工具执行和运行记录。

## 安装

```sh
npx skills add wWzZb/agentkit-skill
```

在 Codex 中输入 `$agentkit-skill`，再描述要接入的业务。Skill 会先推荐架构，确认业务流程和工具方案后再搭建。

## 试跑模板

需要 Node.js 22 或更新版本。

```sh
node scripts/scaffold.mjs ./agent-demo
cd agent-demo
node server.mjs
```

打开 [本地对话页面](http://127.0.0.1:8787)，输入「帮我查一下订单 A100」。默认使用离线示例。接真实业务时，按 [架构说明](references/architecture.md) 配置系统上下文、工具和模型。验证方式见 [对话回归评测](references/evaluation.md)。

## 开发规则

提示词优先。改了回答、工具使用规则或对话流程，就补对应的回归用例。需要运行时补丁时，先说明为什么提示词无法解决，再确认改动方案。[完整规则](references/development-rules.md)
