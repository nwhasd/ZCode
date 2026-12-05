/**
 * 文本文件编码识别。
 *
 * 背景：Windows 上大量历史源码由记事本 / 早期 Visual Studio 保存，默认代码页是 GBK（CP936）。
 * 之前 `readTextFile` 一律按 UTF-8 解码，非 UTF-8 字节会变成 U+FFFD，中文注释整片变成乱码。
 *
 * 策略：先做严格 UTF-8 校验（`fatal: true`），通过就按 UTF-8；失败再按 GBK 解码。
 * GBK 几乎不会解码失败，所以顺序不能反过来——否则纯 UTF-8 文件会被 GBK 解成另一堆乱码。
 * 两者都失败时退回宽松 UTF-8，保持旧行为（不因编码问题让预览直接报错）。
 */

/** 预览层当前能识别的编码。新增编码时同步 UI 的编码提示。 */
export type TextFileEncoding = "utf-8" | "gbk" | "utf-16le" | "utf-16be";

export interface DecodedTextFile {
  content: string;
  encoding: TextFileEncoding;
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
 */
function decodeStrictUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function decodeTextFileBytes(bytes: Uint8Array): DecodedTextFile {
  const byBom = decodeByBom(bytes);
  if (byBom !== null) {
    return byBom;
  }

  const utf8 = decodeStrictUtf8(bytes);
  if (utf8 !== null) {
    return { content: utf8, encoding: "utf-8" };
  }

  try {
    // Node / Electron 自带 full-icu，TextDecoder 支持 "gbk"（CP936 超集）。
    return { content: new TextDecoder("gbk").decode(bytes), encoding: "gbk" };
  } catch {
    // 运行环境缺少 ICU 数据时不让预览失败，退回宽松 UTF-8（旧行为）。
    return { content: new TextDecoder("utf-8").decode(bytes), encoding: "utf-8" };
  }
}
