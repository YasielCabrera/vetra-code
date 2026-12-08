import { useLinkedEnvironments } from "~/state/peerLinks";
import { threadContextRecord } from "@t3tools/shared/composerContextReferences";
import { useAtomValue } from "@effect/atom-react";
import { matchComposerThreadItems } from "@t3tools/client-runtime/composerThreadItems";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  resolveEnvironmentMachineKind,
  type EnvironmentId,
  type ModelSelection,
  type ProjectId,
  type ThreadId,
} from "@t3tools/contracts";
import { createModelSelection } from "@t3tools/shared/model";
import { formatComposerContextReference } from "@t3tools/shared/composerContextReferences";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { T, useGT } from "gt-react";
import { FolderIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ComponentProps } from "react";

import { ComposerHandleContext } from "../../composerHandleContext";
import {
  collapseExpandedComposerCursor,
  composerSubmissionIntentForKey,
  detectComposerTrigger,
  isPathSuggestionCurrent,
  replaceTextRange,
} from "../../composer-logic";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { useTheme } from "../../hooks/useTheme";
import { useSoftwareKeyboardOpen } from "../../hooks/useSoftwareKeyboardOpen";
import { reviewCommentFromRecord } from "../../lib/composerContextRecords";
import { useThreadShells } from "../../state/entities";
import { useComposerPathSearch } from "../../state/queries";
import { useEnvironments } from "../../state/environments";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { useEnvironmentTickets } from "../../state/tickets";
import { readPastedComposerClipboard } from "../composerInlineTokenPaste";
import {
  ComposerPromptEditorTiptap as ComposerPromptEditor,
  type ComposerPromptEditorHandle,
} from "../ComposerPromptEditorTiptap";
import { EnvironmentMachineIcon } from "../EnvironmentMachineIcon";
import { type ComposerDraftContextRecord } from "../composerContextPresentation";
import {
  ComposerCommandMenu,
  type ComposerCommandItem,
  composerSuggestionOptionId,
} from "../chat/ComposerCommandMenu";
import { ComposerControlIcon, ComposerSelectControl } from "../chat/ComposerControl";
import { ComposerSurface, composerMainSurfaceClassName } from "../chat/ComposerSurface";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { TraitsPicker } from "../chat/TraitsPicker";
import { useComposerTriggerState } from "../chat/useComposerTriggerState";
import { shouldHandleComposerAttachmentPaste } from "../chat/composerAttachmentFiles";
import { Select, SelectItem, SelectPopup, SelectValue } from "../ui/select";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { matchComposerTicketItems } from "./composerTicketItems";
import {
  mergeTicketPromptRecords,
  prepareTicketDraftPaste,
  type TicketPromptRecord,
} from "./createTicketDraft.logic";
import { ticketContextRecord } from "./ticketContextRecord";
import { collectInlineContextIds } from "../../lib/composerContextReferences";

type ModelPickerProps = ComponentProps<typeof ProviderModelPicker>;

interface TicketDraftComposerProps {
  readonly environmentId: EnvironmentId;
  readonly onEnvironmentChange?: (environmentId: EnvironmentId) => void;
  readonly projects: ReadonlyArray<EnvironmentProject>;
  readonly project: EnvironmentProject | null;
  readonly onProjectChange: (projectId: ProjectId) => void;
  readonly sourceThreadId: ThreadId | null;
  readonly prompt: string;
  readonly onPromptChange: (prompt: string) => void;
  readonly promptRecords: ReadonlyArray<TicketPromptRecord>;
  readonly onPromptRecordsChange: (records: ReadonlyArray<TicketPromptRecord>) => void;
  readonly captureRecords: ReadonlyMap<string, ComposerDraftContextRecord>;
  readonly modelSelection: ModelSelection | null;
  readonly onModelChange: (selection: ModelSelection) => void;
  readonly instanceEntries: ModelPickerProps["instanceEntries"];
  readonly modelOptionsByInstance: ModelPickerProps["modelOptionsByInstance"];
  readonly disabled: boolean;
  readonly onSubmit: () => void;
}

/** A controlled composer: its lifetime is the dialog, with no real-thread draft or send machinery. */
export function TicketDraftComposer(props: TicketDraftComposerProps) {
  const gt = useGT();
  const settings = useEnvironmentSettings(props.environmentId);
  const linkedEnvironments = useLinkedEnvironments(props.environmentId);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const { resolvedTheme } = useTheme();
  const isSoftwareKeyboardOpen = useSoftwareKeyboardOpen();
  const { environments } = useEnvironments();
  const environment = environments.find((entry) => entry.environmentId === props.environmentId);
  const shells = useThreadShells();
  const [now] = useState(() => Date.now());
  const editorRef = useRef<ComposerPromptEditorHandle | null>(null);
  const promptRecordsRef = useRef(props.promptRecords);
  // oxlint-disable-next-line t3code/react-effect-budget -- The paste handler reads the latest prompt records through its mounted editor callback.
  useEffect(() => {
    promptRecordsRef.current = props.promptRecords;
  }, [props.promptRecords]);
  const [cursor, setCursor] = useState(() =>
    collapseExpandedComposerCursor(props.prompt, props.prompt.length),
  );
  const { trigger, setTrigger, dismissTrigger } = useComposerTriggerState(() => null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const listId = useId();
  const pathCwd = props.project?.workspaceRoot ?? null;
  const paths = useComposerPathSearch({
    environmentId: props.environmentId,
    cwd: trigger?.kind === "path" ? pathCwd : null,
    query: trigger?.kind === "path" ? trigger.query : null,
  });
  const tickets = useEnvironmentTickets(
    trigger?.kind === "pull-request" ? props.environmentId : null,
  );
  const promptContextRecords = (() => {
    const referenced = new Set(collectInlineContextIds(props.prompt));
    const records = new Map<string, ComposerDraftContextRecord>();
    for (const [contextId, record] of props.captureRecords) {
      if (referenced.has(contextId)) records.set(contextId, record);
    }
    for (const record of props.promptRecords) {
      if (!referenced.has(record.contextId)) continue;
      switch (record.kind) {
        case "review-comment":
          records.set(record.contextId, {
            kind: "review-comment",
            record: reviewCommentFromRecord(record),
          });
          break;
        case "thread":
          records.set(record.contextId, { kind: "thread", record });
          break;
        case "ticket":
          records.set(record.contextId, { kind: "ticket", record });
          break;
      }
    }
    return records;
  })();
  const items = (() => {
    if (trigger?.kind === "path") {
      return [
        ...matchComposerThreadItems({
          shells,
          linkedEnvironments,
          environmentId: props.environmentId,
          excludeThreadId: props.sourceThreadId,
          now,
          query: trigger.query,
        }),
        ...paths.entries.map((entry) => ({
          id: `path:${entry.kind}:${entry.path}`,
          type: "path" as const,
          path: entry.path,
          pathKind: entry.kind,
          searchTarget: paths.searchedTarget,
          label: entry.path.split("/").at(-1) ?? entry.path,
          description: entry.path.slice(0, Math.max(0, entry.path.lastIndexOf("/"))),
        })),
      ];
    }
    // No plans here: a plan chip tells the agent to implement the plan, and the analyzer only
    // drafts a ticket.
    return trigger?.kind === "pull-request"
      ? matchComposerTicketItems({
          tickets,
          environmentId: props.environmentId,
          projectId: props.project?.id ?? null,
          query: trigger.query,
        }).filter((item) => item.type === "ticket")
      : [];
  })();
  const activeItem = items.find((item) => item.id === highlightedId) ?? items[0] ?? null;
  const activeInstance = props.instanceEntries.find(
    (entry) => entry.instanceId === props.modelSelection?.instanceId,
  );

  // oxlint-disable-next-line t3code/react-effect-budget -- Focus the editor after the dialog mounts.
  useEffect(() => {
    const frame = requestAnimationFrame(() => editorRef.current?.focusAtEnd());
    return () => cancelAnimationFrame(frame);
  }, []);

  const selectItem = (item: ComposerCommandItem) => {
    const snapshot = editorRef.current?.readSnapshot();
    if (!snapshot || !trigger) return;
    let record: TicketPromptRecord | null = null;
    let replacement: string;
    if (item.type === "path") {
      if (!isPathSuggestionCurrent(item.searchTarget, trigger, props.environmentId, pathCwd))
        return;
      replacement = serializeComposerFileLink(item.path);
    } else if (item.type === "thread") {
      record = threadContextRecord(item.thread, item.label);
      replacement = formatComposerContextReference(record);
    } else if (item.type === "ticket") {
      record = ticketContextRecord({ environmentId: props.environmentId, ticket: item.ticket });
      replacement = formatComposerContextReference(record);
    } else return;
    const next = replaceTextRange(
      snapshot.value,
      trigger.rangeStart,
      trigger.rangeEnd,
      `${replacement} `,
    );
    if (record) {
      const nextRecords = mergeTicketPromptRecords(promptRecordsRef.current, [record]);
      promptRecordsRef.current = nextRecords;
      props.onPromptRecordsChange(nextRecords);
    }
    props.onPromptChange(next.text);
    setCursor(collapseExpandedComposerCursor(next.text, next.cursor));
    setTrigger(null);
    setHighlightedId(null);
    requestAnimationFrame(() =>
      editorRef.current?.focusAt(collapseExpandedComposerCursor(next.text, next.cursor)),
    );
  };

  const rememberPromptRecords = (records: ReadonlyArray<TicketPromptRecord>) => {
    if (records.length === 0) return;
    const nextRecords = mergeTicketPromptRecords(promptRecordsRef.current, records);
    promptRecordsRef.current = nextRecords;
    props.onPromptRecordsChange(nextRecords);
  };

  const insertPromptText = (text: string, records: ReadonlyArray<TicketPromptRecord>) => {
    const snapshot = editorRef.current?.readSnapshot();
    const selection = editorRef.current?.readSelectionRange();
    rememberPromptRecords(records);
    if (!snapshot || !selection) {
      props.onPromptChange(`${props.prompt}${text}`);
      return;
    }
    const next = replaceTextRange(snapshot.value, selection.start, selection.end, text);
    props.onPromptChange(next.text);
    const nextCursor = collapseExpandedComposerCursor(next.text, next.cursor);
    setCursor(nextCursor);
    requestAnimationFrame(() => editorRef.current?.focusAt(nextCursor));
  };

  const reportOmittedPaste = (input: { readonly attachment: boolean; readonly other: boolean }) => {
    if (!input.attachment && !input.other) return;
    toastManager.add({
      type: "error",
      title: input.attachment
        ? gt`Files can't be attached here`
        : gt`Some pasted context was left out`,
      description: input.attachment
        ? gt`Ticket drafts can't include files. Add them on the ticket after it's created.`
        : gt`Only threads, tickets, and review comments from this environment can be pasted.`,
    });
  };

  return (
    <ComposerHandleContext value={null}>
      <ComposerSurface.Shell>
        <ComposerSurface.Host>
          <div data-chat-composer-main-surface="true" className={composerMainSurfaceClassName()}>
            <div
              className="relative px-3 py-3 sm:px-4"
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes("Files")) event.preventDefault();
              }}
              onDrop={(event) => {
                if (event.dataTransfer.files.length === 0) return;
                event.preventDefault();
                reportOmittedPaste({ attachment: true, other: false });
              }}
            >
              <ComposerPromptEditor
                editorRef={editorRef}
                value={props.prompt}
                cursor={cursor}
                richTextEnabled={settings.composerRichTextEnabled}
                contextRecords={promptContextRecords}
                skills={[]}
                disabled={props.disabled}
                ariaLabel={gt`What should the ticket cover?`}
                placeholder={gt`Describe the ticket, @tag files or threads, #T-123 for tickets`}
                className="min-h-24 max-h-60"
                suggestionListId={listId}
                activeSuggestionId={
                  trigger && activeItem
                    ? composerSuggestionOptionId(listId, activeItem.id)
                    : undefined
                }
                onChange={(value, nextCursor, expandedCursor) => {
                  props.onPromptChange(value);
                  setCursor(nextCursor);
                  const nextTrigger = detectComposerTrigger(value, expandedCursor);
                  setTrigger(
                    nextTrigger?.kind === "path" || nextTrigger?.kind === "pull-request"
                      ? nextTrigger
                      : null,
                  );
                  setHighlightedId(null);
                }}
                onCommandKeyDown={(key, event) => {
                  if (trigger && key === "Escape") {
                    dismissTrigger(trigger);
                    return true;
                  }
                  if (trigger && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
                    if ((key === "Enter" || key === "Tab") && activeItem) {
                      selectItem(activeItem);
                      return true;
                    }
                    if ((key === "ArrowDown" || key === "ArrowUp") && items.length > 0) {
                      const index = items.findIndex((item) => item.id === activeItem?.id);
                      const offset = key === "ArrowDown" ? 1 : -1;
                      const next = items[(index + offset + items.length) % items.length];
                      setHighlightedId(next?.id ?? null);
                      return true;
                    }
                  }
                  if (
                    composerSubmissionIntentForKey({
                      event,
                      keybindings,
                      context: {},
                      isSoftwareKeyboardOpen,
                      isDraftThread: false,
                      sendShortcut: settings.sendShortcut,
                      prompt: props.prompt,
                    })
                  ) {
                    if (!props.disabled) props.onSubmit();
                    return true;
                  }
                  return false;
                }}
                onCitationSubmitAndSend={() => {
                  if (props.disabled) return false;
                  props.onSubmit();
                  return true;
                }}
                importContextFragment={(fragment) => {
                  const prepared = prepareTicketDraftPaste({
                    text: "",
                    records: fragment.records,
                    environmentId: props.environmentId,
                  });
                  rememberPromptRecords(prepared.records);
                  return prepared.rewrittenIds;
                }}
                onPaste={(event) => {
                  const files = Array.from(event.clipboardData.files);
                  const plainText = event.clipboardData.getData("text/plain");
                  const { context: fragment } = readPastedComposerClipboard(event.clipboardData);
                  const filePaste =
                    files.length > 0 && shouldHandleComposerAttachmentPaste({ files, plainText });
                  const prepared = prepareTicketDraftPaste({
                    text: plainText,
                    records: fragment?.records ?? [],
                    environmentId: props.environmentId,
                  });
                  const omit = filePaste || prepared.droppedAttachment || prepared.droppedOther;
                  if (!omit) return;
                  event.preventDefault();
                  event.stopPropagation();
                  reportOmittedPaste({
                    attachment: filePaste || prepared.droppedAttachment,
                    other: prepared.droppedOther,
                  });
                  if (prepared.text.length > 0) insertPromptText(prepared.text, prepared.records);
                }}
              />
              {trigger ? (
                <div
                  className="my-2 max-h-48 overflow-auto"
                  data-chat-composer-floating-layer="true"
                >
                  <ComposerCommandMenu
                    listId={listId}
                    items={items}
                    resolvedTheme={resolvedTheme}
                    triggerKind={trigger.kind}
                    isLoading={trigger.kind === "path" && paths.isPending}
                    emptyStateText={
                      trigger.kind === "path"
                        ? (paths.error ?? gt`No matching files or threads`)
                        : gt`Type a ticket reference or title`
                    }
                    activeItemId={activeItem?.id ?? null}
                    onHighlightedItemChange={setHighlightedId}
                    onSelect={selectItem}
                  />
                </div>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-1">
                {props.modelSelection ? (
                  <>
                    <ProviderModelPicker
                      environmentId={props.environmentId}
                      activeInstanceId={props.modelSelection.instanceId}
                      model={props.modelSelection.model}
                      lockedProvider={null}
                      instanceEntries={props.instanceEntries}
                      modelOptionsByInstance={props.modelOptionsByInstance}
                      disabled={props.disabled}
                      onInstanceModelChange={(instanceId, model) =>
                        props.onModelChange(createModelSelection(instanceId, model))
                      }
                    />
                    {activeInstance ? (
                      <TraitsPicker
                        provider={activeInstance.driverKind}
                        models={activeInstance.models}
                        model={props.modelSelection.model}
                        modelOptions={props.modelSelection.options ?? []}
                        allowPromptInjectedEffort={false}
                        onModelOptionsChange={(options) => {
                          if (props.modelSelection)
                            props.onModelChange(
                              createModelSelection(
                                props.modelSelection.instanceId,
                                props.modelSelection.model,
                                options,
                              ),
                            );
                        }}
                      />
                    ) : null}
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    <T>No model is available.</T>
                  </span>
                )}
                <Select
                  items={props.projects.map((project) => ({
                    value: project.id,
                    label: project.title,
                  }))}
                  value={props.project?.id ?? null}
                  disabled={props.disabled}
                  onValueChange={(value) => {
                    const project = props.projects.find((entry) => entry.id === value);
                    if (project) props.onProjectChange(project.id);
                  }}
                >
                  <ComposerSelectControl aria-label={gt`Project`}>
                    <ComposerControlIcon icon={FolderIcon} />
                    <SelectValue placeholder={gt`Choose a project`} />
                  </ComposerSelectControl>
                  <SelectPopup>
                    {props.projects.map((project) => (
                      <SelectItem key={project.id} value={project.id}>
                        {project.title}
                      </SelectItem>
                    ))}
                  </SelectPopup>
                </Select>
                {props.onEnvironmentChange ? (
                  <Select
                    items={environments.map((entry) => ({
                      value: entry.environmentId,
                      label: entry.label,
                    }))}
                    value={props.environmentId}
                    disabled={props.disabled}
                    onValueChange={(value) => {
                      const next = environments.find((entry) => entry.environmentId === value);
                      if (next) props.onEnvironmentChange?.(next.environmentId);
                    }}
                  >
                    <ComposerSelectControl size="xs" aria-label={gt`Run on`}>
                      <SelectValue />
                    </ComposerSelectControl>
                    <SelectPopup>
                      {environments.map((entry) => (
                        <SelectItem key={entry.environmentId} value={entry.environmentId}>
                          {entry.label}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                ) : (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <span className="inline-flex items-center gap-1 px-1.75 text-xs text-muted-foreground" />
                      }
                    >
                      <EnvironmentMachineIcon
                        kind={resolveEnvironmentMachineKind(environment?.serverConfig ?? null)}
                        className="size-3"
                      />
                      {environment?.label ?? gt`Source environment`}
                    </TooltipTrigger>
                    <TooltipPopup>
                      <T>Captured context belongs to this environment.</T>
                    </TooltipPopup>
                  </Tooltip>
                )}
              </div>
            </div>
          </div>
        </ComposerSurface.Host>
      </ComposerSurface.Shell>
    </ComposerHandleContext>
  );
}
