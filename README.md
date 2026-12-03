# 电子选举管理与投票系统（EMVS）

**Election Management and Voting System** · COMP 3500SEF Group 48 · 2026

面向香港公共选举的网页系统。选民可以用智方便或身份证号码加密码登入，完成登记核对、投票，并在核对自己身份后查阅自己的选择；审核人员处理改名、住址、参选、社区近况和微投票文字的申请；系统管理员配置选举、确认参选人、公布结果，并查阅只增不改的操作记录。系统覆盖行政长官选举、立法会选举、区议会选举，以及区议员就民生议题发起的社区民意微投票。

## 功能概览

- **账户与身份**：一般账户注册与登入、智方便扫码、首次浏览器验证码、忘记密码、连续错误锁定；系统管理员独立入口。
- **选民服务**：登记核对（电话、电邮、住址）、个人资料与证明文件、住址与改名审核、「我的选择」。
- **选举**：场次与投票规则配置、参选申请与三级审核、确认参选人、投票与人机验证、合计与结果公布、指定与排除名单。
- **发布**：公告、社区近况、区议员与公职人员发起的微投票；发布内容经审核后才公开。
- **治理与私隐**：三级审核、退回理由、二次确认、只增不改的操作记录、选票只插入与校验链、管理员看不到个别账户的选择。
- **界面**：繁体中文与英文，响应式版面，键盘操作与无障碍说明。

## 技术栈

| 层 | 选择 |
|---|---|
| 语言 | TypeScript |
| 运行时 | Node.js 24 |
| 网页 | React、Vite、React Router、react-i18next |
| 接口 | Express，REST JSON，前缀 `/api/v1` |
| 数据库 | MySQL 8.4、InnoDB、utf8mb4、手写 SQL 迁移 |
| 会话 | express-session，httpOnly cookie，会话存 MySQL |
| 部署 | Docker Compose：web（nginx）、api、db |

## 目录结构

```text
.
├── emvs/                 系统本体
│   ├── client/           网页（含演示用操作台 console/）
│   ├── server/           接口、业务规则、数据库迁移
│   ├── shared/           前后端共用类型与地区资料
│   └── docs/             内层系统说明
├── docs/                 需求、设计、实现、测试、过程与会话记录
├── report/               英文课程报告
├── ppt/                  网页版演示稿
├── tools/                本机控制台、测试脚本、演示数据脚本
├── compose.yaml          三容器交付
└── start.cmd             本机开发入口
```

## 快速开始

### 交付模式

需要 Docker Desktop。在仓库根目录执行：

```bash
docker compose up -d --build
```

等 `emvs-db`、`emvs-api`、`emvs-web` 三个容器健康后，打开 <http://localhost:8080>。首次启动会自动建表、建立默认管理员并收紧选票表的数据库权限。环境变量见 `.env.example`，真正的 `.env` 不提交。

### 本机开发

需要 Node.js 24 与 Docker Desktop。双击 `start.cmd`，它会准备 `.env` 并打开本机控制台 <http://127.0.0.1:5199>；在控制台里按需启动 MySQL、接口（4000）、网页（5173）和隧道，也可以一键全部启动。

也可以手动运行：

```bash
docker compose up -d db
cd emvs
npm install
npm run dev:server
npm run dev:client
```

然后打开 <http://localhost:5173>。控制台属于独立的工具层，删掉 `start.cmd`、`tools/launcher/` 与 `tools/bin/` 后系统仍可运行。

## 测试

仓库带有 56 条自动验收：46 条发布测试、8 条用户测试和 2 条自检。测试通过真实浏览器操作界面，并用操作台准备账户与场次数据。

```bash
# 先让网页（5173）与接口（4000）运行，并启动带调试端口的 Chrome（--remote-debugging-port=9222）
node tools/test/run.mjs              # 全部
node tools/test/run.mjs --file 30    # 只跑某一组
```

测试覆盖范围、逐条步骤与最近一次结果见 [`docs/testing.md`](docs/testing.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [`docs/requirements.md`](docs/requirements.md) | 功能与非功能需求、伦理约束、待讨论事项 |
| [`docs/design.md`](docs/design.md) | 上下文、外部服务、架构、数据归属 |
| [`docs/implementation.md`](docs/implementation.md) | 技术选型、目录、接口、已实现行为、部署 |
| [`docs/testing.md`](docs/testing.md) | 测试范围、逐条步骤、结果 |
| [`docs/process.md`](docs/process.md) | 开发过程、课程交付、分工 |
| [`docs/sessions.md`](docs/sessions.md) | 每次实质对话的阶段记录 |
| [`docs/evolution.md`](docs/evolution.md) | 需求变更与章程演化 |
| [`docs/glossary.md`](docs/glossary.md) | 术语 |
| [`docs/simulation-contract.md`](docs/simulation-contract.md) | 两层口径与虚拟接入约定 |
| [`docs/tester-guide.md`](docs/tester-guide.md) | 给试用同学的逐步操作指南 |
| [`docs/demo-runbook.md`](docs/demo-runbook.md) | 20 分钟演示路线与讲稿 |
| [`emvs/docs/system-charter.md`](emvs/docs/system-charter.md) | 内层系统说明（正式口径） |
| [`report/project-report.md`](report/project-report.md) | 英文课程报告 |

演示稿：[`ppt/index.html`](ppt/index.html)（网页版，可切中英）与 [`EMVS-presentation-GROUP48.pptx`](EMVS-presentation-GROUP48.pptx)（静态版，15 页）。

## 开发过程

开发从 2026-10-23 开始，按「需求 → 设计 → 实现 → 测试」推进。10 月至 11 月的逐阶段记录在 [`docs/sessions.md`](docs/sessions.md)（S-01 起），需求编号与决定在 [`docs/requirements.md`](docs/requirements.md) 与 [`docs/evolution.md`](docs/evolution.md)；代码在 2026-12-02 首次整理提交，之后按功能与修复分批提交。Git 历史没有回填日期，早期过程以会话记录与文档日期为准。

## 维护

仓库的文档分工、编号规则与改动约定见 [`AGENTS.md`](AGENTS.md)。课程报告不超过 1000 词。
