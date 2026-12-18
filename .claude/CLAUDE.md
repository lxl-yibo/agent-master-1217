# 扩展记忆

参见根目录 `../CLAUDE.md` 与 `../AGENTS.md` 获取完整项目记忆。
此文件存放项目特定的补充上下文（当前学习进度、常用命令别名、项目级工作流等）。

## 项目级工作流：`rongchuang-review-commit-push`

当用户在对话中输入命令 **`rongchuang-review-commit-push`** 时，按以下三步依次执行，全部完成后汇报结果。

### 第 1 步：双智能体并行审核产物

对本次会话中生成/修改的全部产物（代码、文档、UI 原型、脚本等）进行审核。

- 使用 Agent 工具在**同一条消息中并行启动两个子智能体**：
  1. `AI-Review-Agent`（`.claude/agents/ai-review-agent.md`），提示词：**"你帮我审查一遍。"**
  2. `My-Review-Agent`（`.claude/agents/my-review-agent.md`），提示词：**"我自己审查一遍。"**
- 启动时附带待审查产物清单（文件路径 + 变更范围/本次任务说明），确保两者审查同一批产物。
- 等待两个审查结果：任一智能体发现问题时，先修复问题并**重新执行双智能体并行审核**，直到两者均审查通过。
- 审核通过前，不得执行 git 提交与推送。

### 第 2 步：提交到本地 git 仓库

- 先用 `git status` 确认待提交产物，**不要把密钥、本地配置文件（如 `.env`、`settings.local.json`）等误提交**。
- 提交的 commit message **必须由用户指定**：若用户在命令中未附带 commit message，先向用户确认 commit message 再提交。
- 将审核通过的产物提交到本地仓库，使用用户指定的 commit message（按项目规范使用单行中文摘要，并遵循系统要求的 attribution 行）。

### 第 3 步：推送到远程 GitHub 仓库

- 本地提交完成后，推送到 GitHub 远程仓库：`git push github master`（当前远程 `github` 对应 `https://github.com/lxl-yibo/agent-master-1217.git`，若当前分支不同则推送当前分支）。
- 推送失败时报告错误原因，不要使用强推等破坏性操作绕过。
- 推送成功后向用户汇报：审核结论、commit hash 与消息、推送结果。
