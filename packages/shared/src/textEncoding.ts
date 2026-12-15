/**
 * 文本文件编码识别（browser-safe 纯函数，仅用 TextDecoder，无 Node 依赖）。
 *
 * 背景：Windows 上大量历史源码由记事本 / 早期 Visual Studio 保存，默认代码页是 GBK（CP936）。
 * 一律按 UTF-8 解码会让非 UTF-8 字节变成 U+FFFD，中文注释整片变成乱码。
 *
 * 策略：先做严格 UTF-8 校验（`fatal: true`），通过就按 UTF-8；失败再按 GBK 解码。
 * GBK 几乎不会解码失败，所以顺序不能反过来——否则纯 UTF-8 文件会被 GBK 解成另一堆乱码。
 * 两者都失败时退回宽松 UTF-8，保持旧行为（不因编码问题让预览直接报错）。
 *
 * 截断语义：调用方常常只传文件的一个前缀（预览有 size 上限）。前缀的末尾可能正好落在
 * 一个多字节字符中间，这种「不完整」不是编码证据，必须由 {@link DecodeTextFileOptions} 显式告知，
 * 否则会被当成非法 UTF-8 而整篇改判成 GBK。
 *
 * 使用者：services 的文件读取 / git 输出解码，以及 renderer 侧附件预览的文本读取。
 * 单一实现放在 shared，避免两条读取路径各写一份识别逻辑而漂移。
 */

/** 文本预览当前能识别的编码。新增编码时同步 UI 的编码提示。 */
export type TextFileEncoding = "utf-8" | "gbk" | "utf-16le" | "utf-16be";

export interface DecodedTextFile {
  content: string;
  encoding: TextFileEncoding;
}

export interface DecodeTextFileOptions {
  /**
   * 传入的字节只是文件的前缀（读取被 size 上限截断），末尾可能缺字节。
   *
   * 修复原因：之前对大文件一律整块做严格 UTF-8 校验，只要截断点落在中文的 3 字节字符中间，
   * 校验就失败，于是整个前缀按 GBK 解码，预览从「末尾一个字乱码」恶化成「整篇乱码」。
   * 这里把「末尾不完整」当成已知条件，只对剩余部分做严格校验。
   */
  truncatedTail?: boolean;
}

/**
 * BOM 是最确定的信号：记事本另存为“Unicode”会写 UTF-16LE + FF FE，
 * 这类文件按 UTF-8/GBK 解都会乱，必须先按 BOM 分流。
 */
function decodeByBom(bytes: Uint8Array): DecodedTextFile | null {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { content: new TextDecoder("utf-16le").decode(bytes), encoding: "utf-16le" };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { content: new TextDecoder("utf-16be").decode(bytes), encoding: "utf-16be" };
  }
  return null;
}

/**
 * 严格 UTF-8 解码，失败返回 null。
 * 注意不能复用 `new TextDecoder("utf-8")`（非 fatal）：它会把非法字节替换成 U+FFFD，
 * 那样永远“成功”，就再也判断不出文件其实是 GBK。
 *
 * `truncatedTail` 为 true 时改用流式解码：解码器会把末尾不完整的多字节序列留在内部而不抛错，
 * 这里也不再 flush，等于丢掉被截断的那半个字符（它本来就不完整，无法展示）。
 * 中间出现非法字节时流式解码同样会抛错，所以 GBK 判定不受影响。
 */
function decodeStrictUtf8(bytes: Uint8Array, truncatedTail: boolean): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: truncatedTail });
  } catch {
    return null;
  }
}

export function decodeTextFileBytes(
  bytes: Uint8Array,
  options: DecodeTextFileOptions = {},
): DecodedTextFile {
  const byBom = decodeByBom(bytes);
  if (byBom !== null) {
    return byBom;
  }

  const utf8 = decodeStrictUtf8(bytes, options.truncatedTail === true);
  if (utf8 !== null) {
    return { content: utf8, encoding: "utf-8" };
  }

  try {
    // Node / Electron / 浏览器自带 full-icu，TextDecoder 支持 "gbk"（CP936 超集）。
    return { content: new TextDecoder("gbk").decode(bytes), encoding: "gbk" };
  } catch {
    // 运行环境缺少 ICU 数据时不让预览失败，退回宽松 UTF-8（旧行为）。
    return { content: new TextDecoder("utf-8").decode(bytes), encoding: "utf-8" };
  }
}
