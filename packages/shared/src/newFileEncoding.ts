/**
 * 新建文件的默认编码。
 *
 * 只作用于「目标文件不存在、需要创建」的场景：覆盖或编辑已有文件时，Write / Edit /
 * ApplyPatch 一律沿用读到的原编码，不因为这里的配置改变已有文件的编码。
 */
export const NEW_FILE_ENCODINGS = ["utf8", "gbk"] as const;

export type NewFileEncoding = (typeof NEW_FILE_ENCODINGS)[number];

export const DEFAULT_NEW_FILE_ENCODING: NewFileEncoding = "utf8";

export function isNewFileEncoding(value: unknown): value is NewFileEncoding {
  return typeof value === "string" && (NEW_FILE_ENCODINGS as readonly string[]).includes(value);
}

/** 设置项缺失或非法时回落到默认值，避免坏配置让写文件直接失败。 */
export function normalizeNewFileEncoding(value: unknown): NewFileEncoding {
  return isNewFileEncoding(value) ? value : DEFAULT_NEW_FILE_ENCODING;
}

/** 新建文件写盘用的编码。 */
export function newFileEncodingWriteOptions(value: unknown): { encoding: NewFileEncoding } {
  return { encoding: normalizeNewFileEncoding(value) };
}

/**
 * `<workspace>/.zcode/settings.json` 的结构。
 * 写回时保留未知字段，避免其他工具写入的同文件配置被覆盖。
 */
export interface WorkspaceSettingsFile {
  newFileEncoding?: NewFileEncoding;
}

/**
 * 全局设置文件相对 home 的路径段（`{home}/.zcode/v2/setting.json`）。
 * 必须与 `packages/services/src/setting/settingService.ts` 的读写路径一致：两处共用这一份定义，
 * 避免 App 保存的设置与 Agent 读取的设置落在不同文件上（会表现为"设置已保存但不生效"）。
 */
export const GLOBAL_SETTINGS_PATH_SEGMENTS = [".zcode", "v2", "setting.json"] as const;

/** 工作区设置文件相对工作区根目录的路径段（`<workspace>/.zcode/settings.json`）。 */
export const WORKSPACE_SETTINGS_PATH_SEGMENTS = [".zcode", "settings.json"] as const;

/**
 * home 解析：只认 `HOME` / `USERPROFILE`，最后才回落到调用方给的 fallback。
 *
 * 与 `packages/services/src/paths.ts` 的 `resolveAgentUserInstructionsHomeDir` 和
 * CLI adapter 的 `resolveUserHomeDir` 保持完全一致。不能直接用 `os.homedir()` 代替：
 * App 进程与 Agent 子进程的环境可能不同，一旦两边的 home 不一致，设置就会分叉。
 */
export function resolveZcodeHomeDir(
  env: { HOME?: string; USERPROFILE?: string },
  fallback: string,
): string {
  const envHome = env.HOME?.trim() || env.USERPROFILE?.trim();
  return envHome && envHome.length > 0 ? envHome : fallback;
}
