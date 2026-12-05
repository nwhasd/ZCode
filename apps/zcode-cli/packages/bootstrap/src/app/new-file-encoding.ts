import { appendFileSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_NEW_FILE_ENCODING,
  GLOBAL_SETTINGS_PATH_SEGMENTS,
  WORKSPACE_SETTINGS_PATH_SEGMENTS,
  isNewFileEncoding,
  resolveZcodeHomeDir,
  type NewFileEncoding,
} from "@zcode/shared";

/**
 * 全局设置文件（与 services 的 settingService 同一路径）。
 *
 * 路径段与 home 解析都来自 `@zcode/shared`，与 settingService / paths.ts 共用一份定义；
 * 不能在本文件里另写 `homedir()` 或 `.zcode/v2/setting.json`，否则 App 写、Agent 读会分叉。
 * 调用时求值：`HOME`/`USERPROFILE` 可能在进程启动后才被赋值。
 */
export function resolveGlobalSettingsFile(env: NodeJS.ProcessEnv = process.env): string {
  return join(resolveZcodeHomeDir(env, homedir()), ...GLOBAL_SETTINGS_PATH_SEGMENTS);
}

/** 工作区级设置文件：跟随项目走，可覆盖全局的新建文件编码。 */
export const WORKSPACE_SETTINGS_RELATIVE_PATH = join(...WORKSPACE_SETTINGS_PATH_SEGMENTS);

interface CachedSetting {
  mtimeMs: number;
  value: NewFileEncoding | undefined;
}

/**
 * 新建文件编码解析器：工作区设置 > 全局设置 > UTF-8。
 *
 * 为什么用同步 IO：编码在 ToolExecutionContext 构造时同步求值（每次工具调用一次），
 * 而 handler 本身是异步的。这里用 statSync + mtime 缓存把开销压到一次 stat；
 * 文件不存在（含远程 workspace 的不可读路径）直接跳过，按下一层兜底。
 */
export function createNewFileEncodingResolver(
  options: { globalSettingsFile?: string } = {},
): (workspaceRoot: string) => NewFileEncoding {
  const globalFile = options.globalSettingsFile ?? resolveGlobalSettingsFile();
  const cache = new Map<string, CachedSetting>();

  const readEncodingAt = (filePath: string): NewFileEncoding | undefined => {
    let mtimeMs: number;
    try {
      const info = statSync(filePath);
      if (!info.isFile()) {
        cache.delete(filePath);
        return undefined;
      }
      mtimeMs = info.mtimeMs;
    } catch {
      cache.delete(filePath);
      return undefined;
    }

    const cached = cache.get(filePath);
    if (cached && cached.mtimeMs === mtimeMs) {
      return cached.value;
    }

    let value: NewFileEncoding | undefined;
    try {
      const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
      const raw =
        parsed && typeof parsed === "object"
          ? (parsed as { newFileEncoding?: unknown }).newFileEncoding
          : undefined;
      // 非法值按「未配置」处理，继续向下一层兜底，而不是让写文件失败。
      value = isNewFileEncoding(raw) ? raw : undefined;
    } catch {
      value = undefined;
    }

    cache.set(filePath, { mtimeMs, value });
    return value;
  };

  return (workspaceRoot: string): NewFileEncoding => {
    const workspaceValue = workspaceRoot
      ? readEncodingAt(join(workspaceRoot, WORKSPACE_SETTINGS_RELATIVE_PATH))
      : undefined;
    if (workspaceValue !== undefined) {
      debugLog(workspaceRoot, workspaceValue, workspaceValue);
      return workspaceValue;
    }
    const globalValue = readEncodingAt(globalFile);
    const result = globalValue ?? DEFAULT_NEW_FILE_ENCODING;
    debugLog(workspaceRoot, workspaceValue, result);
    return result;
  };
}

/** 排障开关：设为 1 时把每次解析结果追加到 `~/.zcode/v2/encoding-debug.log`。默认关闭。 */
const DEBUG_ENV = "ZCODE_DEBUG_NEW_FILE_ENCODING";

/** 记录解析结果，只在 ZCODE_DEBUG_NEW_FILE_ENCODING=1 时写文件。 */
function debugLog(workspaceRoot: string, workspaceValue: string | undefined, result: string): void {
  if (process.env[DEBUG_ENV] !== "1") return;
  try {
    appendFileSync(
      join(homedir(), ".zcode", "v2", "encoding-debug.log"),
      `${new Date().toISOString()} root=${JSON.stringify(workspaceRoot)} ws=${workspaceValue ?? "-"} result=${result}\n`,
    );
  } catch {
    // 诊断日志失败不影响主流程
  }
}
