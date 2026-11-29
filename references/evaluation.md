# 对话评测

评测独立运行，使用固定后台数据验证业务对话。用 `tool_sequence` 精确检查业务工具的调用顺序。

- 先覆盖正常流程、缺必要信息、未查到结果、工具失败；业务存在越权、未确认写入或审批时，把这些边界也写为用例。
- 每条用例包含 `id`、`title`、`purpose`、`user_input`、`backend`、`expected` 和 `review_focus`。后台固定返回放在 `backend.tool_results`，按工具名、完整调用参数匹配。夹具未命中直接使用例失败。用可选的 `history` 放前序用户与助手消息，`user_input` 是这次要验证的新一轮输入。
- `expected.tool_sequence` 检查业务工具实际尝试顺序，编排控制调用单列为编排事件。用 `required_backend_calls`、`forbidden_backend_calls`、`required_backend_arguments`、`public_contains`、`public_excludes`、`public_forbidden_phrases` 和 `forbid_write` 写能自动判断的要求。回复只检查必要事实和禁用内容，人工关注点放到 `review_focus`。
- 用例变化时同步更新目录、跑法和目录完整性测试。模拟测试用可复现的模型响应验证公共链路。接入新业务时按项目替换夹具和模拟模型，保留运行时测试或按新项目分离测试。
- 至少运行结构、硬规则与离线执行样例；若环境禁止本地端口，HTTP 适配器测试需在有本地监听权限的环境运行。
- 实跑时设置模型服务基址、模型名和供应商所需的 API Key，再按模式与用例运行。实跑后阅读输出中的工具路径、最终回复和人工关注点。
