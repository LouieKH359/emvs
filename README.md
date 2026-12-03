# 选举管理与投票系统

仓库根目录是**外层**：课程材料、承建工作文档、模拟接入约定、作业报告。

[`emvs/`](emvs/) 是**内层**：系统本体。界面和正式文书按已经接入政府服务来写。目录名取自系统英文名 Election Management and Voting System，与课程题目一致。

| 路径 | 用途 |
|---|---|
| `AGENTS.md` | 文档怎么维护、什么不能自行补写 |
| `docs/inbox.md` | 随手记下的原文；整理后清空 |
| `docs/simulation-contract.md` | 两层口径、虚拟接入、内层禁止出现的说法 |
| `docs/glossary.md` | 术语 |
| `docs/requirements.md` | 需求、伦理约束、讨论清单 |
| `docs/process.md` | 开发过程、课程交付、分工 |
| `docs/sessions.md` | 每次实质对话的阶段记录 |
| `docs/design.md` | 上下文、外部服务、信息归属 |
| `docs/implementation.md` | 目录、技术选型、已实现行为 |
| `docs/testing.md` | 测试范围与结果 |
| `docs/tester-guide.md` | 给帮忙测试的同学看的试用操作指南（繁體中文） |
| `docs/evolution.md` | 以果写因、需求变更、日后维护 |
| `ppt/index.html` | 网页版演示稿（繁體中文，可切 English） |
| `EMVS-presentation-GROUP48.pptx` | 静态版演示稿（15 页，繁體中文） |
| `report/project-report.md` | 不超过 1000 词的英文报告；未要求前不写 |
| `emvs/docs/system-charter.md` | 内层系统说明 |

`course/` 里是课程原文，已经摘进 `docs/process.md`。开发时不打开。技术基线、目录和部署见 `docs/implementation.md`。

本机启动：安装 Node.js 24 和 Docker Desktop 后，双击仓库根目录的 `start.cmd`。它只准备 `.env` 并打开本机控制台 `http://127.0.0.1:5199`，由你在页面上按需要启动 MySQL、接口、网页和 Cloudflare 隧道，也可以一键全部启动。网站地址是 `http://localhost:5173`。控制台只监听本机回环地址，说明见 `docs/implementation.md` 的「本机控制台与公网入口」。

控制台和隧道是独立的工具层（TL-08），不属于系统本体。删掉 `start.cmd`、`tools/launcher/`、`tools/bin/` 和 `tools/launcher/local.env` 之后，系统照样能跑：先 `docker compose up -d db`，再在 `emvs/` 下分别开两个终端跑 `npm.cmd run dev:server` 和 `npm.cmd run dev:client`，然后打开 `http://localhost:5173`。

交付运行：装好 Docker Desktop 后，在仓库根目录执行 `docker compose up -d --build`，等三个容器健康后打开 `http://localhost:8080`。网页由 nginx 提供，`/api` 转到接口容器，数据库只在容器网段与 `127.0.0.1:3306` 可用。首次启动会自动建表、建立默认管理员并收紧选票权限，做法见 `docs/implementation.md` 的「部署」。

个人 logbook 不放进本仓库。课程规定它是个人作业。

新的决定或草稿写进 `docs/inbox.md`，然后说明「整理 inbox」。
