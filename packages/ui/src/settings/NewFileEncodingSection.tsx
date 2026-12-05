import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_NEW_FILE_ENCODING, isNewFileEncoding, type NewFileEncoding } from "@zcode/shared";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select.js";
import { toast } from "@/components/ui/toast.js";
import { useSettings } from "@/hooks/useSettingService.js";
import {
  useBaseWorkspaceServices,
  useWorkspaceServicesResolution,
} from "@/hooks/useWorkspaceServices.js";
import { useZCodeIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { SettingsGroupCard, SettingsRow } from "@/settings/SettingsPageParts.js";

const ENCODING_OPTIONS: NewFileEncoding[] = ["utf8", "gbk"];
/** 工作区下拉里代表「不覆盖，跟随全局」的哨兵值。 */
const INHERIT_GLOBAL = "__inherit__";

const TRIGGER_CLASS =
  "h-9 w-full rounded-[8px] px-3 text-ui-base leading-5 tracking-[-0.18px] hover:bg-input/80 data-[state=open]:border-input-border-hover data-[state=open]:bg-input/80";
const CONTENT_CLASS =
  "max-h-[320px] overflow-y-auto rounded-[10px] border border-border-tertiary bg-popover p-1";

/**
 * 「新建文件的默认编码」设置。
 *
 * 语义边界（与 Write / Edit / ApplyPatch 的实现一致）：
 * - 只影响**新建**文件；编辑或覆盖已有文件时永远沿用该文件的原编码。
 * - 工作区配置写进 `<workspace>/.zcode/settings.json`，优先级高于全局设置。
 */
export function NewFileEncodingSection({
  workspacePath,
  workspaceIdentity,
}: {
  workspacePath?: string | null;
  workspaceIdentity?: string;
}) {
  const { intl } = useZCodeIntl();
  const { settings, update } = useSettings({ services: useBaseWorkspaceServices() });
  const [savingGlobal, setSavingGlobal] = useState(false);

  const globalEncoding = settings?.newFileEncoding ?? DEFAULT_NEW_FILE_ENCODING;

  const handleGlobalChange = async (value: string) => {
    if (!isNewFileEncoding(value)) return;
    setSavingGlobal(true);
    try {
      await update({ newFileEncoding: value });
    } catch (error) {
      logger.warn("[settings] 更新全局新建文件编码失败", { error: String(error) });
      toast(intl.formatMessage({ id: "settings.newFileEncoding.saveFailed" }));
    } finally {
      setSavingGlobal(false);
    }
  };

  return (
    <div className="space-y-4">
      <SettingsGroupCard>
        <SettingsRow
          searchId="settings.newFileEncoding.globalLabel"
          label={intl.formatMessage({ id: "settings.newFileEncoding.globalLabel" })}
          description={intl.formatMessage({ id: "settings.newFileEncoding.globalDescription" })}
          control={
            <Select
              value={globalEncoding}
              onValueChange={(value) => void handleGlobalChange(value)}
              disabled={savingGlobal || !settings}
            >
              <SelectTrigger className={TRIGGER_CLASS}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                position="popper"
                align="start"
                side="bottom"
                sideOffset={4}
                className={CONTENT_CLASS}
              >
                {ENCODING_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {intl.formatMessage({ id: `settings.newFileEncoding.option.${option}` })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        />
        <WorkspaceEncodingRow
          workspacePath={workspacePath}
          workspaceIdentity={workspaceIdentity}
          globalEncoding={globalEncoding}
        />
      </SettingsGroupCard>
    </div>
  );
}

function WorkspaceEncodingRow({
  workspacePath,
  workspaceIdentity,
  globalEncoding,
}: {
  workspacePath?: string | null;
  workspaceIdentity?: string;
  globalEncoding: NewFileEncoding;
}) {
  const { intl } = useZCodeIntl();
  const resolution = useWorkspaceServicesResolution(
    workspacePath ?? undefined,
    undefined,
    workspaceIdentity,
  );
  const services = resolution.services;
  const rpcReady = resolution.rpcReady;

  const [workspaceValue, setWorkspaceValue] = useState<NewFileEncoding | null>(null);
  const [saving, setSaving] = useState(false);
  const loadVersionRef = useRef(0);

  const load = useCallback(async () => {
    if (!workspacePath || !rpcReady) return;
    const version = loadVersionRef.current + 1;
    loadVersionRef.current = version;
    try {
      const result = await services.fileService.readWorkspaceSettings({ rootPath: workspacePath });
      if (loadVersionRef.current !== version) return;
      setWorkspaceValue(isNewFileEncoding(result.newFileEncoding) ? result.newFileEncoding : null);
    } catch (error) {
      if (loadVersionRef.current !== version) return;
      logger.warn("[settings] 读取工作区编码设置失败", { error: String(error) });
    }
  }, [rpcReady, services, workspacePath]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleChange = async (value: string) => {
    if (!workspacePath) return;
    setSaving(true);
    try {
      await services.fileService.writeWorkspaceSettings({
        rootPath: workspacePath,
        settings: {
          newFileEncoding: value === INHERIT_GLOBAL ? undefined : (value as NewFileEncoding),
        },
      });
      setWorkspaceValue(value === INHERIT_GLOBAL ? null : (value as NewFileEncoding));
    } catch (error) {
      logger.warn("[settings] 写入工作区编码设置失败", { error: String(error) });
      toast(intl.formatMessage({ id: "settings.newFileEncoding.saveFailed" }));
    } finally {
      setSaving(false);
    }
  };

  if (!workspacePath) {
    return (
      <SettingsRow
        searchId="settings.newFileEncoding.workspaceLabel"
        label={intl.formatMessage({ id: "settings.newFileEncoding.workspaceLabel" })}
        description={intl.formatMessage({ id: "settings.newFileEncoding.noWorkspace" })}
        control={<span className="text-ui-sm text-text-tertiary">—</span>}
      />
    );
  }

  return (
    <SettingsRow
      searchId="settings.newFileEncoding.workspaceLabel"
      label={intl.formatMessage({ id: "settings.newFileEncoding.workspaceLabel" })}
      description={intl.formatMessage(
        { id: "settings.newFileEncoding.workspaceDescription" },
        {
          encoding: intl.formatMessage({ id: `settings.newFileEncoding.option.${globalEncoding}` }),
        },
      )}
      control={
        <Select
          value={workspaceValue ?? INHERIT_GLOBAL}
          onValueChange={(value) => void handleChange(value)}
          disabled={saving || !rpcReady}
        >
          <SelectTrigger className={TRIGGER_CLASS}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent
            position="popper"
            align="start"
            side="bottom"
            sideOffset={4}
            className={CONTENT_CLASS}
          >
            <SelectItem value={INHERIT_GLOBAL}>
              {intl.formatMessage({ id: "settings.newFileEncoding.workspaceInherit" })}
            </SelectItem>
            {ENCODING_OPTIONS.map((option) => (
              <SelectItem key={option} value={option}>
                {intl.formatMessage({ id: `settings.newFileEncoding.option.${option}` })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  );
}
