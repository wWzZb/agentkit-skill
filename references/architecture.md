# 选型和模板

模板使用 Node.js 22 或更新版本，不需要安装 npm 依赖。在生成的项目目录运行 `node server.mjs` 就能预览离线示例。

| 模式 | 什么场景选它 | 谁收尾 | 模板 |
|---|---|---|---|
| 单 Agent / ReAct | 一个人配几把工具就能处理，先用它验证业务 | Agent 给出最终回复 | `modes/single.mjs` |
| Manager | 主助手必须统一答复，子任务可交给不同专家 | 主管收回结果后答复 | `modes/manager.mjs` |
| Handoff / Swarm | 任务转给下一位专家后，由专家接管本次答复 | 当前负责的 Agent 答复 | `modes/handoff.mjs` |
| Group Chat | 下一步要看多人讨论，主持人要在共享记录上选发言者 | 主持人提交最后结论，发言数达到上限后只能收尾，预算到期也会停止 | `modes/group-chat.mjs` |
| Graph / Workflow | 合法步骤和分支能事先画出来，流程可能返工 | 走到无后继的终点，达到访问或运行上限时停止 | `modes/graph.mjs` |

公共模块按 Pi 的思路定义为自己的三个文件。参考 [Pi 的 Agent Loop 源码](https://github.com/earendil-works/pi/blob/a470b121bf683b4c2b9fc0b3a7c807de7e0cfe9c/packages/agent/src/agent-loop.ts)。它的循环将工具返回放回对话后继续请求；本 Skill 自己定义 `AgentLoop`、`ToolExecutor` 和 `AgentStats`，不把这些类名写成 Pi 的 API。

- `AgentLoop` 负责模型、消息和工具结果的往返。没有工具调用就输出回答。一个运行共享模型调用与工具调用次数上限，以及取消信号和运行时限。
- `ToolExecutor` 负责注册、参数校验和工具执行。参考 [DeepSeek Harness 的工具执行管道](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/tool-execution-pipeline.md) 设置前置拦截 `beforeTool`、后置观察 `afterTool` 和可选私有 `auditTool`。前置只能拦截，后置拿快照以避免回写。工具参数和原始返回只给可信审计；前端日志只含调用标识、工具名、状态及耗时等元数据。
- `AgentStats` 负责运行计数、模型报告的用量和有序事件。未报告用量的模型调用不会计入 `reportedCalls`。公共事件可以写 JSONL；它们用于追踪执行，不用于会话持久化和重放。

接新业务时修改 `business/context.mjs` 与 `business/tools.mjs`。前者声明系统提示词、角色和模式的结构配置，例如允许的交接目标或图节点；后者声明工具和真实后端适配器。Graph 由程序执行允许的边，多个后继时由模型在预声明目标中选择。若业务分支必须由确定性权限或审批规则控制，由业务服务负责，按开发规则先说明边界。Manager 的工作上下文独立，Handoff 只传原任务和交接摘要，Group Chat 共享讨论结果，Graph 传递前序输出。模板先串行执行调用，避免在默认模板里引入并发写入。

`runtime/model.mjs` 提供 Chat Completions 工具调用适配器，换模型供应商属于工程配置。工具适配器需响应 `AbortSignal`，程序停止等待不代表后台已撤销操作。会话持久化、登录、权限、审批和真实写入由要接入的项目提供。示例服务器只用于本地验证，不是鉴权后的线上服务。
