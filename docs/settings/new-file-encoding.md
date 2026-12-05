# 新建文件编码设置

## 背景

Windows 上大量历史项目由记事本 / 早期 Visual Studio 保存，默认代码页是 GBK。ZCode 新建文件此前固定写 UTF-8，
在需要 GBK 的项目里不合适。

## 产品规则

- 两个可选值：`UTF-8`、`GBK`，默认 `UTF-8`。
- **只影响新建文件**。覆盖或编辑已有文件时，永远沿用该文件读到的原编码与行尾——这条是硬约束，
  不能因为设置变化把 GBK 文件改写成 UTF-8。
- 两级配置，优先级：工作区 > 全局 > 默认值。
  - 全局：`~/.zcode/v2/setting.json` 的 `newFileEncoding`
  - 工作区：`<workspace>/.zcode/settings.json` 的 `newFileEncoding`；缺失或非法值表示"跟随全局"

## 生效范围

三个写文件的工具，只在「目标文件不存在」的分支使用该配置：

| 工具 | 新建分支 | 编码来源 |
| --- | --- | --- |
| `Write` | `originalFile === null` | 设置值 |
| `Edit` | `old_string === ""` 且文件不存在（`input.read === undefined`） | 设置值 |
| `ApplyPatch` | `*** Add File:` | 设置值 |

其余分支（Write 覆盖、Edit 改已有文件、ApplyPatch 的 Update/Move）使用读到的 `read.encoding`。

## 接口

- 类型与工具函数：`packages/shared/src/newFileEncoding.ts`
  - `NewFileEncoding = "utf8" | "gbk"`
  - `newFileEncodingWriteOptions(value)` → `{ encoding: "utf8" | "gbk" }`
- 配置解析：`apps/zcode-cli/packages/bootstrap/src/app/new-file-encoding.ts`
  - `createNewFileEncodingResolver()`：同步读文件 + mtime 缓存，注入 `AgentRuntimeDeps.resolveNewFileEncoding`
- 工作区设置读写：`IFileService.readWorkspaceSettings` / `writeWorkspaceSettings`
  - 写入时保留文件中其他未知字段

## 验收场景

1. 全局设为 GBK → Agent 新建 `a.cpp`，字节为 GBK。
2. 全局 UTF-8、工作区 GBK → 该工作区新建文件是 GBK。
3. 工作区填非法值（如 `big5`）→ 回落全局值，不报错。
4. 已有 GBK 文件被 Edit / Write 覆盖 → 仍为 GBK，不转 UTF-8。
5. 已有 UTF-8 无 BOM 文件被编辑 → 仍无 BOM。
