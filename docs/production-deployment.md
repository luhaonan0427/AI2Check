# 公网部署记录

当前为 Sites 第 5 版，保留原有公开访问范围。班级数据仍需登录并通过身份校验。

- 主页：https://mathflow-teaching-0924.luhaonan0427.chatgpt.site
- 学生端：主页后加 `/student`
- 教师端：主页后加 `/teacher`
- 托管项目：`appgprj_6ab4af26401c8191adaaa1765c062b09`
- 部署版本：`appgprj_6ab4af26401c8191adaaa1765c062b09~appgver_f0e03660302881919878f325398f4055`
- 源码提交：`2352d7029546d7b8aba59ae8e7377fc7c33cec7a`
- GitHub 正式部署分支：`codex/production-deploy`
- 本机托管源码目录：`.sites-runtime/hosted-source/.sites-checkout`（忽略目录，源码已在云端仓库和上述 GitHub 分支保存）。

## 数据与权限

正式数据库原有的是未加前缀的 accounts/classes/courses 等表，与本地 main 的历史迁移不同。因此保留托管仓库已应用的 0000、0001_funny_speed、0002_nappy_lady_vermin；新增 0003_loose_paladin，仅创建 campus_ 系列表，没有删除或覆盖旧表。

不要直接把 main 分支的 drizzle 目录覆盖到正式部署分支。正式 Drizzle 配置同时读取 db/hosted-legacy-schema.ts 和 db/campus-schema.ts。原账号在密码校验通过后按需接续到新版；原账号表保留。

生产 LOCAL_DEMO=false；旧演示 API 和 /demo 由 middleware 停用。管理员邮箱为网站所有者的真实邮箱，AI 配置通过 Sites 运行时 secret 保存，未放入源码或部署归档。

所有者首次进入：展开「网站所有者入口」，使用本人 ChatGPT 身份验证，返回后点击「已验证，进入管理」。学生、教师使用平台独立账号；新增教师仍需管理员审核。

## 验证范围与访问限制

第 4 版用于一次性初始化。导入事务只接受与部署时授权摘要完全匹配的内容，不覆盖已有账户。第 5 版已移除临时导入接口和配置，Sites 返回 succeeded，运行时配置 revision=4。后续发布保留 D1 内的数据，无需再次导入。教师通过常规名单导入开通其他班级，不会自动审批新成员。

本机通过类型检查、生产构建、班级与权限测试、迁移测试、模拟 AI 故障恢复测试。使用虚构师生和合成图片完成了教师发布、生成解答、学生提交、DeepSeek 批改、教师核分、学生查看成绩及记录的真实接口测试，测试数据已清理。

通过当前电脑已配置的代理，线上两个入口及脚本返回 200，匿名访问班级接口返回 401。线上已验证教师登录、名单与入班状态、DeepSeek 图片和多行文字试批改。试批改不产生班级作业或成绩。这些测试没有把真实学生数据发送给模型。

这台电脑的直连请求仍被 Cloudflare 返回 403，内置浏览器自动检查超时。正式使用前需在学生的实际网络确认可达性。不能用关闭登录鉴权的方式解决网络问题。
