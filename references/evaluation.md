# 对话评测

评测独立运行，使用固定后台数据验证业务对话。用例放在 `eval/cases.json`，目录和跑法见 `eval/catalog.md`，执行入口是 `eval/run.mjs`。用 `tool_sequence` 精确检查业务工具的调用顺序。

- 先覆盖正常流程、缺必要信息、未查到结果、工具失败；业务存在越权、未确认写入或审批时，把这些边界也写为用例。
- 每条包含 `id`、`title`、`purpose`、`user_input`、`backend`、`expected` 和 `review_focus`。后台固定返回放在 `backend.tool_results`，按工具名、完整调用参数匹配。夹具未命中直接使 Case 失败。用可选的 `history` 放前序用户与助手消息，`user_input` 是这次要验证的新一轮输入。
- `expected.tool_sequence` 检查业务工具实际尝试顺序，编排控制调用单列为编排事件。用 `required_backend_calls`、`forbidden_backend_calls`、`required_backend_arguments`、`public_contains`、`public_excludes`、`public_forbidden_phrases` 和 `forbid_write` 写能自动判断的要求。回复只检查必要事实和禁用内容，人工关注点放到 `review_focus`。
- 改 Case 同步 `eval/cases.json`、`eval/catalog.md`（编号、标题、范围和跑法）及需要调整的目录和硬规则测试。模拟测试用可复现的模型响应验证公共链路。接入新业务时替换现成的订单夹具和模拟模型，保留对模板本身的运行时测试或按新项目分离测试。
- `node --test eval/*.test.mjs` 跑结构、硬规则与离线执行样例。若环境禁止本地端口，HTTP adapter 测试需在有本地监听权限的环境运行。
- 设置 `AGENT_MODEL_BASE_URL`（兼容 Chat Completions 的服务基址，例如包含 `/v1`）、`AGENT_MODEL` 和供应商所需的 `AGENT_MODEL_API_KEY`，再运行 `node eval/run.mjs --mode single --case C01`。模式名也可用 `manager`、`handoff`、`group-chat`、`graph`。省略 `--case` 跑全部用例。脚本固定使用模拟后端；实跑后阅读输出中的工具路径、最终回复和人工关注点。
