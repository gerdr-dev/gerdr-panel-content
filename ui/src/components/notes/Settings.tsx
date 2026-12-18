// 页面设置: what a page can do beyond holding text. Three switches any page can have, in place of kinds of page the code
// knew (the person, 2026-12-17: 固定逻辑太多了). Saved as they change, like everything on the page.

import { useRef, useState } from "react";
import clsx from "clsx";
import { AutoTextarea } from "../AutoTextarea";
import { Dialog, inputCls } from "../Dialog";
import { useRun } from "../../lib/data";
import type { InputSettings, NoteMeta } from "../../lib/notes";
import { canView, useViews, viewName } from "../../lib/views";

type Patch = { folder?: boolean; read?: boolean; view?: string | null; input?: InputSettings | null };

export function Settings({ cur, onChange, onClose }: { cur: NoteMeta; onChange: (p: Patch, now?: boolean) => void; onClose: () => void }) {
  // Turned off and on again in the same visit, the box comes back as it was
  const was = useRef<InputSettings>(cur.input ?? {});
  if (cur.input) was.current = cur.input;
  return (
    <Dialog title="页面设置" onClose={onClose} wide>
      <div className="-mx-1 max-h-[70vh] space-y-5 overflow-y-auto px-1">
        <Switch label="文件和对话" hint="这页有自己的文件夹，可以交给 AI、接着聊。关掉只是不显示，文件还在。" on={!!cur.folder} onChange={(on) => onChange({ folder: on }, true)} />
        <Switch label="AI 必读" hint="AI 在这个面板里写或做东西之前，先读这页。下面的子页按需要读。" on={!!cur.read} onChange={(on) => onChange({ read: on }, true)} />
        <Switch
          label="输入框"
          hint="页面顶部出现输入框，写进去的每一条变成这页下面的一个子页，子页自带文件和对话。"
          on={!!cur.input}
          onChange={(on) => onChange({ input: on ? was.current : null }, true)}
        />
        {cur.input && <BoxSettings v={cur.input} onChange={(p, now) => onChange({ input: { ...cur.input, ...p } }, now)} />}
        {canView && <ViewPick value={cur.view} onChange={(view) => onChange({ view }, true)} />}
      </div>
    </Dialog>
  );
}

/**
 * How the page's subpages are shown: the list, or one of the person's own views (user/ui/views/, ui/src/api.ts). The
 * panel ships none: each is made by their agent when they ask (the person, 2026-12-18: 树状图、网格、筛选……我们是做不完的).
 */
function ViewPick({ value, onChange }: { value?: string; onChange: (v: string | null) => void }) {
  const views = useViews();
  return (
    <Field label="子页怎么显示" hint="想要别的样子（树状图、网格、看板、筛选……），在对话里让 AI 做一个，做好就出现在这里">
      <select className={inputCls} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">列表</option>
        {views.map((f) => (
          <option key={f} value={f}>
            {viewName(f)}
          </option>
        ))}
        {value && !views.includes(value) && <option value={value}>{viewName(value)}（找不到了）</option>}
      </select>
    </Field>
  );
}

function BoxSettings({ v, onChange }: { v: InputSettings; onChange: (p: Partial<InputSettings>, now?: boolean) => void }) {
  const { data: agents } = useRun<{ id: string; name: string }[]>("work.agents");
  // As typed: splitting and joining on every key would eat the separator just typed
  const [statuses, setStatuses] = useState((v.statuses ?? []).join("、"));
  return (
    <div className="space-y-3 border-l-2 pl-4">
      <Field label="按钮文字">
        <input className={inputCls} value={v.button ?? ""} placeholder="添加" onChange={(e) => onChange({ button: e.target.value })} />
      </Field>
      <Field label="提示文字">
        <input className={inputCls} value={v.placeholder ?? ""} placeholder="写一句，或者贴一个链接" onChange={(e) => onChange({ placeholder: e.target.value })} />
      </Field>
      <Field label="要 AI 做什么" hint="留空就只建页，不交给 AI">
        <AutoTextarea
          className={clsx(inputCls, "max-h-48 min-h-20 leading-5")}
          value={v.ask ?? ""}
          placeholder="比如：读链接里的文章，写三句话的摘要，加上标签"
          onChange={(e) => onChange({ ask: e.target.value })}
        />
      </Field>
      {v.ask?.trim() && (
        <Field label="交给谁">
          <select className={inputCls} value={v.agent ?? ""} onChange={(e) => onChange({ agent: e.target.value || undefined }, true)}>
            <option value="">默认</option>
            {agents?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
            {v.agent && agents && !agents.some((a) => a.id === v.agent) && <option value={v.agent}>{v.agent}（现在用不了）</option>}
          </select>
        </Field>
      )}
      <Field label="子页的状态" hint="用顿号或逗号隔开，新子页从第一个开始">
        <input
          className={inputCls}
          value={statuses}
          placeholder="比如：想做、在做、做完"
          onChange={(e) => {
            setStatuses(e.target.value);
            const list = e.target.value.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
            onChange({ statuses: [...new Set(list)] });
          }}
        />
      </Field>
      {!!v.statuses?.length && <Check label="在目录里显示状态" on={!!v.showStatus} onChange={(on) => onChange({ showStatus: on }, true)} />}
      <Check label="别处交来的写稿任务放进这页（只能有一页打开）" on={!!v.intake} onChange={(on) => onChange({ intake: on }, true)} />
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 flex items-baseline gap-2 text-[12px]">
        <span className="font-medium">{label}</span>
        {hint && <span className="text-muted-foreground">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function Check({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-[13px]">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function Switch({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{label}</div>
        <p className="mt-0.5 text-[12px] text-muted-foreground">{hint}</p>
      </div>
      <button
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
        className={clsx("mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors", on ? "bg-primary" : "bg-muted-foreground/30")}
      >
        <span className={clsx("size-4 rounded-full bg-background shadow-sm transition-transform", on && "translate-x-4")} />
      </button>
    </div>
  );
}
