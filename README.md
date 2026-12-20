# AI2Check · 数研 MathFlow

## 教师试用

1. 登录 [教师端](https://mathflow-teaching-0924.luhaonan0427.chatgpt.site/teacher)，在班级管理或作业管理打开「试批改」。可以直接运行内置的极限题，也可以换成自己的题目和一张作答照片。题目和作答会交给模型，平台不保存试批改内容，不会向学生发布或计分。
2. 正式发布前确认班级和成员。已直接入班的学生无需再次申请。每次作业从发布起开放 7 天，参考解答仅教师可见。
3. 学生在 [学生端](https://mathflow-teaching-0924.luhaonan0427.chatgpt.site/student) 登录，首次改密并保存恢复码。可以逐行输入作答或拍照提交。照片请避免包含姓名、学号等个人信息。
4. 教师在「批改工作台」核对分数、首次错误和识别不确定的部分。只有教师确认的分数计入总分。模型暂时不可用时，平台保留已发布的作业和已提交的答案，可以重试或人工审核。

## DeepSeek 本地接入

本地 `.dev.vars` 设置 `AI_PROVIDER=deepseek`、`DEEPSEEK_API_KEY` 和 `DEEPSEEK_MODEL=deepseek-flash`。密钥只在服务端读取，该文件已被 Git 忽略；勿将真实密钥放入示例、源码或浏览器。更换密钥后重启本地服务。也可选择 `AI_PROVIDER=openai` 并填写原有 OpenAI 配置。服务商显式选择后不会自动使用另一家的密钥。

通过 DeepSeek 官方 `https://api.deepseek.com/responses` 接入参考解答、文字/图片批改和订正问答；保留 JSON 结构校验、分数扣分一致性校验和教师审核。当前 `deepseek-flash` 支持图片，`deepseek-v4-pro` 配置只开放文字请求，图片请求会明确拒绝。模型能力以官方当前文档为准：https://api-docs.deepseek.com/guides/responses_api/ 。

2026-10-26 已完成真实小规模文字与图片调用：虚构算式 `2+2=5` 被批为 0/10 并返回页码/行号。该结果仅验证集成，不代表手写识别或复杂数学批改准确率。账户余额不足、密钥失效或网络失败时不会生成假分数。

`node scripts/test-ai.mjs` 使用模拟响应、不消耗 API 额度；`node scripts/test-deepseek-live.mjs` 会向 DeepSeek 发送两次真实请求，仅使用仓库内的虚构算术图片，不含学生数据，会消耗少量 API 额度。

## 2026-10-24 班级与学生名单流程

- 学生入口 `/student`，教师入口 `/teacher`，身份由服务器核验；教师注册后由管理员审核。
- 教师直接创建班级（自动关联课堂，无需先创建课程），获得班级名称与 10 位邀请码。
- 班级卡片的「导入 / 查看学生名单」支持 UTF-8 CSV/TXT 或粘贴，每行 `学号,姓名`，可带表头，每次最多 200 人。学号必须是 6–40 位数字，保留前导零。
- 导入开通学生账号：账号=学号，昵称=姓名，初始密码=学号后六位。首次登录必须设置至少 12 位新密码并保存恢复码。重复导入不会重置密码；姓名冲突或重复学号会中止本批导入。
- 学生输入邀请码申请加入；只有名单中的学生可以申请。教师端每 15 秒刷新加入提示，可查看、审核成员及学生历次作业详情。学生无法自行修改名单姓名和学号。
- 教师发布 Markdown / LaTeX 题目（支持 `$...$`、`$$...$$`、`\(...\)`、`\[...\]`），截止时间由服务器固定为发布时间后 7×24 小时。教师仍可选择允许补交。
- 发布时调用已配置的 AI 独立计算参考解答，仅教师可见、待教师核查。失败或未配置不会阻止发布，详情页可重试。参考解答不自动替代人工评分标准。
- 学生与教师成绩册显示历次作业得分及 SUM；SUM 直接累加教师最终确认的得分，待批改/订正分数不计入。同时保留原有加权百分制阶段成绩及 CSV 导出。

本轮已对本地数据执行一次备份清空，保留账号。备份位于忽略目录 `.sites-runtime/backups/2026-10-24T08-40-22-557Z-clear-teaching`。该操作没有修改线上数据库。照片原对象保留用于恢复，业务引用已清除。

验证：`npm run test:campus`（含模拟 AI 解答）、`npm run test:ai`、`npm run test:merge`、`npm run typecheck`、`npm run build`；本地服务启动后可运行 `npm run test:classroom:http`，该检查自动清理自己创建的数据。旧版 `test:legacy-campus:http` 针对旧入班规则，不适用于名单限定流程。

## 项目入口

两个项目已整合为这一份代码、一个安装目录、一套运行服务与一个统一教学入口。

- `http://localhost:5173/`：独立账号登录、注册及恢复；登录后按服务端身份显示教师、学生或管理员工作台。
- `/teacher`、`/student` 和原课程链接：进入同一套工作台。
- `/welcome`：平台介绍。
- `/demo` 只用于本机旧版示例，线上已停用。

## 合并后的功能

教师创建课程和教学班，分享10位班级码，审核学生入班，再发布题目、评分标准、截止时间、满分、权重及补交规则。教师身份由管理员审核；注册不能自行获得教师或管理员权限。

学生使用独立账号，无需ChatGPT账号。每份作业可提交文字或最多10张照片，每张8MB内；可查看教师反馈、退回订正、再次提交及完整历史。

配置 DeepSeek 或 OpenAI 后，可获得逐题建议分、页码与行号定位、原图错误框、订正提示、辅导问答以及巩固、提高和拓展题。AI 照片输入总大小不超过 16 MB，文字作答也可批改。

全对为满分、全错为零分、其余为部分正确。平时分先按各轮满分归一化，再按权重汇总；未提交、待批改和退回订正不自动记零，阶段均分与批改进度一起显示。支持CSV导出。

## 本地启动

Node.js >=22.13。当前目录依赖和数据库已就绪：

```powershell
node scripts/run-framework.mjs dev
```

新电脑先安装、启动，再在另一终端初始化数据库：

```powershell
npm run install:ci
node scripts/run-framework.mjs dev
# 在另一终端运行
node scripts/setup-local.mjs
```

本机若npm命令路径异常，使用 `node 'C:/Program Files/nodejs/node_modules/npm/bin/npm-cli.js' run install:ci`。

## 账号与模型配置

复制 `.dev.vars.example` 为 `.dev.vars`，配置 `OPENAI_API_KEY`、账户可用且支持图片和结构化输出的 `OPENAI_MODEL`，然后重启。密钥只由服务端读取，该文件已被Git排除。调用路径沿用 [图片输入](https://developers.openai.com/api/docs/guides/images-vision) 和 [结构化输出](https://developers.openai.com/api/docs/guides/structured-outputs) 官方接口。

学生账号由教师通过名单开通。教师可以在教师端申请账号，管理员核实后通过。`ADMIN_EMAIL` 指定网站所有者邮箱。所有者可在登录页通过「网站所有者入口」验证身份并启用管理账号。

原AI2Check账号的课程和成绩已迁移。在登录页展开“网站所有者入口”，先验证原ChatGPT身份，再点“接续已迁移的原账号与课程”。本地教师身份验证地址：`/signin-with-chatgpt?as=teacher&return_to=/`，学生为 `as=student_a`。该模拟身份仅限开发。

源项目已有的独立账号及密码哈希已在本机导入，使用原用户名和密码登录。原登录会话未导入，需重新登录。恢复码仅在注册或恢复时显示一次，服务端不存明文密码和恢复码。

本地库包含开发和验收测试数据，预览中的示例姓名及分数不代表真实学生成绩。

## 数据合并与维护

来源为 `C:/Users/HP/Desktop/自主批改作业/mathflow`，原目录保持原状。相同公共组件去重；账号、班级、审批、提交历史与补交流程接入原AI2Check的AI批改和订正能力。详细清单见 [项目合并报告](docs/项目合并报告.md)。

两套旧数据库存在同名但结构不同的表。新平台使用 `campus_*` 表，原表作为兼容与历史数据保留；`0003`至`0005`是增量迁移。原AI2Check课程、成员、作业、定稿分、AI载荷及订正记录已复制到统一模型，原图通过存储路径映射读取。新操作统一使用 `/api/account`、`/api/campus` 及其子接口。

源项目的本地独立账号、课程、班级、成员、作业、提交及历史、照片也已导入。导入前的数据库备份在忽略的 `.sites-runtime/backups/`；本地数据库、照片、会话、缓存和密钥不会进入Git。

再次导入旧本地项目需先停止本地服务，再运行：

```powershell
node scripts/import-campus-local.mjs 'C:/Users/HP/Desktop/自主批改作业/mathflow'
```

导入只读源目录、先备份目标、遇到同编号且内容不同的记录会停止，不覆盖新改动；会话和限流计数不导入。该脚本针对本地D1/R2，不能用于线上数据库。

## 验证

```powershell
node node_modules/typescript/bin/tsc --noEmit
node scripts/test-campus.mjs
node tests/merge-migration.test.mjs
node scripts/test-ai.mjs
node tests/http-smoke.mjs
node scripts/run-framework.mjs build
```

HTTP测试需要启动本地服务，创建独立的本地测试账号及作业。其余测试使用内存SQLite或合成AI响应，不调用付费模型。原 `scripts/test-workflow.mjs`、`test-security.mjs` 和 `test-pages.mjs` 保留为旧接口/旧界面的回归参考，不是新版页面验收脚本。GitHub检查包含类型检查、账号班级测试、迁移测试、AI契约和生产构建。

## 主要代码

| 功能 | 位置 |
| --- | --- |
| 统一账号及师生工作台 | `app/campus.tsx`、`app/campus.css` |
| 身份、班级、审批与提交历史 | `lib/campus.ts`、`lib/campus-service.ts` |
| 图片批改和评分校验 | `app/grader.ts`、`app/ai/`、`lib/campus-ai.ts` |
| 原图反馈与订正问答 | `app/shared/`、`app/api/campus/tutor/` |
| 统一数据库结构 | `db/campus-schema.ts`、`drizzle/` |
| 原个人试用版 | `app/demo/`、`app/workspace.tsx`、`db/demo-store.ts` |

启动本机服务并配置 DeepSeek 后，可运行 `node tests/pilot-live.mjs`。测试使用虚构师生和合成图片，真实调用解题和图片批改接口，会消耗模型额度。测试结束会清理本次创建的临时账号、作业、班级和照片。合成题验证不能推断手写识别精度或数学证明题的评分准确率。

本机与正式站点使用独立数据库，迁移历史不同。发布时请保留正式仓库中已有的迁移和旧表定义。名单、凭据、作业与成绩不得放入 Git。
