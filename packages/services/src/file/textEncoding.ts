/**
 * 向后兼容的转发层：文本编码识别的实现已下沉到 `@zcode/shared`，供 renderer 附件预览与
 * 本模块的文件 / git 输出解码共用同一份逻辑，避免两条读取路径各写一份而漂移。
 * 服务内部仍从 `./textEncoding.js` 导入，调用路径不变。
 */
export { decodeTextFileBytes } from "@zcode/shared";
