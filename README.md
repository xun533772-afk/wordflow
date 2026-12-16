# 词间 Word Moments V2.1.0 升级指南

适用于已经使用 Supabase 和 GitHub Pages 的词间 V2.0.x。首次切换需要更新数据库和 GitHub 设置，以后向仓库默认分支提交网站改动即可自动构建。原有网址、账号和学习记录可以沿用。

## 1　先保留一份备份

在旧版中打开设置，点击「导出备份」。如果电脑和手机分别有未同步的数据，在两端各备份一次。留好旧版本标签或仓库提交记录。无需清理浏览器数据，无需删除主屏幕图标。

## 2　在原 Supabase 项目执行一次升级

1. 登录 Supabase，打开词间现用的项目。在 Table Editor 中确认 `public.wordflow_snapshots` 存在，有 `user_id`、`revision` 和 `data`，并已开启 RLS。现有客户端使用 `wordflow_put_snapshot` 保存数据。若原项目使用了其他表或函数，先核对差异再执行。
2. 进入 SQL Editor，点击 New query。打开本包 `supabase/upgrade.sql`，复制完整内容，粘贴后点 Run。脚本在事务中运行。如果报错，保留错误信息，检查所选项目和旧表结构。不要重新初始化原数据库。
3. 回到 Table Editor，查看 `wm21_profiles`、`wm21_word_progress`、`wm21_practice_logs`、`wm21_notes` 和 `wm21_word_of_the_day`。前四张表由原有快照事务维护，登录用户只能查询自己的数据。每日一词只含公开内容，按 `day`、`word`、`meaning` 填写即可，留空时应用会选用本地词库。
4. 旧版已存的进度、随记和偏好会自动投影到新表。旧版只有按天汇总的活动会继续保留在快照和日历中，逐条练习流水从新版开始记录。无需手动把同一份历史导入多次。
5. 在项目的 Connect 或 Settings → API Keys 找到 Project URL 和以 `sb_publishable_` 开头的 Publishable Key。只使用原项目的公开客户端参数。管理密钥、数据库密码不能用于此应用。

## 3　配置 GitHub Pages

1. 打开当前 `github.io` 网址对应的原仓库。记下 Settings → Pages 里原先的发布位置，确认 `index.html` 在仓库根目录还是子目录。保留现有仓库名、域名和 Supabase 登录回跳地址。
2. 打开 Settings → Secrets and variables → Actions → Secrets，点 New repository secret 新建下表两项。数值不用加引号。

| 名称 | 填写内容 |
| --- | --- |
| `SUPABASE_URL` | 原项目的 Project URL |
| `SUPABASE_PUBLISHABLE_KEY` | 原项目的 Publishable Key |

3. 如果原网站放在仓库根目录，无需设置目录变量。如果网站在子目录，在同一页面的 Variables 中新增 `WORDMOMENTS_DIR`，填相对仓库根目录的路径。例如网站在 `docs/index.html` 时填 `docs`。不要填写网址或分支名。
4. 在 Settings → Pages → Build and deployment 中将 Source 选为 GitHub Actions。仓库已有其他 Pages 发布工作流时，保留一个负责发布的工作流，避免来回覆盖。
5. 解压 GitHub 自动部署包。将其中的网站文件、`tools` 等更新到原仓库的**实际网站目录**，让新版 `index.html` 替换旧文件。不要把整个版本外层文件夹再套进去。`.github/workflows/pages.yml` 必须放在**仓库根目录下的 `.github/workflows/`**，即使网站在子目录也是如此。不要直接把 ZIP 当网站上传。
6. 如果使用 GitHub 网页上传时看不到 `.github`，在仓库根目录点 Add file → Create new file，文件名填 `.github/workflows/pages.yml`，粘贴包内同名文件全文。建议先提交网站文件，再提交工作流。不要上传本地 `.env`、旧版已填值的 `cloud-config.js` 或个人备份 JSON。
7. 将变更提交或合并到当前仓库的默认分支。工作流会识别默认分支，不限定分支名。如果默认分支与原来发布分支不同，请确保默认分支也包含上述网站目录。打开 Actions → Word Moments Pages，查看构建及部署是否绿色通过。以后可用 Run workflow 在默认分支手动重试。

构建只发布网站所需的 26 个文件。源码中的 `cloud-config.js` 默认留空，构建时生成网页运行所需的公开配置。直接双击源码或仍使用原来的分支直出方式会进入游客模式。公开客户端参数会出现在已部署网页里，用户数据由 Supabase Auth 与 RLS 隔离。

## 4　用原网址验收

- 打开原网站，在「我的 → 外观、沉浸模式与版本更新」确认 V2.1.0。iPhone 从主屏幕打开后联网回到首页，若有未完成输入请先保存。也可点击「检查更新」。
- 手机登录原账号，先确认旧数据。首次发现游客记录会询问是否合并，确认后游客原件仍在本机。新增随记，确认显示已同步，再用电脑登录同一账号查看。另一个账号只能看到自己的记录。
- 拼错一个词，进入「复习」，显示释义后选择评分，检查到期数和下次安排。跟读需要浏览器麦克风权限。若无法识别，可点「录音回放与自评」。
- 首次在线访问成功、缓存完成后再切断网络。离线学习会保留在本设备，恢复联网后自动重试。设备端语音包与浏览器识别服务会影响发音和识别。
- 上线有问题时可用旧标签恢复静态文件和先前的 Pages 发布设置。先备份新版数据，不要清空快照。如果新增投影触发器影响旧版保存，可在原项目执行 `drop trigger if exists wm21_after_write on public.wordflow_snapshots;` 暂停投影，保留新表数据，排查后重新执行升级脚本恢复投影。

## 实现和核对依据

本项目沿用原生 HTML、CSS、JavaScript 和现有 Supabase SDK。`tools/build.mjs` 按文件清单构建，不需要安装前端依赖。若要在本机验证构建，可将 `.env.example` 复制成 `.env` 并填入公开参数，在网站目录用 Node 24 执行 `node --env-file=.env tools/build.mjs`，静态文件会输出到 `dist/`。请勿将本地构建输出提交至源码仓库。

- [GitHub Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [Supabase 行级安全](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [语音识别](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) 与 [录音接口](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder)
- [Free Dictionary API](https://github.com/meetDeveloper/freeDictionaryAPI) 与 [英美音标数据及许可](https://github.com/open-dict-data/ipa-dict)
