// The preview wallet is a throwaway EIP-1193 signer injected into the browser preview, so people
// and agents (through the `preview_wallet_*` MCP tools) can exercise dapp flows.
import { useAtomValue } from "@effect/atom-react";
import { T, useGT, Var } from "gt-react";
import { DEFAULT_SERVER_SETTINGS, type EnvironmentId } from "@t3tools/contracts";
import {
  DEFAULT_WEB3_NETWORKS,
  nextChainSelectionAfterCatalogChange,
  nextChainSelectionAfterCustomNetworkEdit,
  replaceCustomNetwork,
  setBuiltInNetworkEnabled,
} from "@t3tools/web3/networks";
import type {
  Web3Account,
  Web3ApprovalMode,
  Web3CustomNetwork,
  Web3WalletAccountConfigureInput,
} from "@t3tools/web3/schema";
import {
  CheckIcon,
  CopyIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "../../hooks/useSettings";
import { ensureLocalApi } from "../../localApi";
import { useEnvironment } from "../../state/environments";
import {
  previewWalletEnvironment,
  previewWalletFailureMessage,
  usePreviewWalletStatus,
} from "../../state/previewWallet";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { NetworkIcon } from "../web3/NetworkIcon";
import { AccountIdenticon } from "./AccountIdenticon";
import { AccountLabelEditor } from "./AccountLabelEditor";
import {
  SettingResetButton,
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import {
  APPROVAL_MODE_OPTIONS,
  describeWalletChain,
  parseCustomNetworkDraft,
  removeAccountConfirmationMessage,
  removeCustomNetworkConfirmationMessage,
  shortenAddress,
} from "./web3Settings.logic";

const DEFAULTS = DEFAULT_SERVER_SETTINGS.web3Wallet;

function TestWalletWarning({ environmentLabel }: { readonly environmentLabel: string | null }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning-foreground">
      <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <p>
        {environmentLabel === null ? (
          <T>
            This is a <strong>test wallet</strong>. Its keys sit unencrypted on this environment,
            every preview tab there signs with them, and agents can use, create, or delete wallets
            without notice. Never import a mnemonic or private key that holds real funds.
          </T>
        ) : (
          <T>
            This is a <strong>test wallet</strong>. Its keys sit unencrypted on{" "}
            <Var>{environmentLabel}</Var>, every preview tab there signs with them, and agents can
            use, create, or delete wallets without notice. Never import a mnemonic or private key
            that holds real funds.
          </T>
        )}
      </p>
    </div>
  );
}

function CopyableAddress({ address }: { readonly address: string }) {
  const gt = useGT();
  const { copyToClipboard, isCopied } = useCopyToClipboard({ timeout: 1_500 });

  return (
    <Button
      variant="ghost"
      size="compact"
      onClick={() => copyToClipboard(address, undefined)}
      aria-label={gt`Copy ${{ label: address }}`}
    >
      <span className="font-mono">{shortenAddress(address)}</span>
      {isCopied ? (
        <CheckIcon className="size-3" aria-hidden />
      ) : (
        <CopyIcon className="size-3" aria-hidden />
      )}
    </Button>
  );
}

function CustomNetworkDialog({
  open,
  editing,
  customNetworks,
  onOpenChange,
  onSubmit,
}: {
  readonly open: boolean;
  readonly editing: Web3CustomNetwork | null;
  readonly customNetworks: readonly Web3CustomNetwork[];
  readonly onOpenChange: (open: boolean) => void;
  readonly onSubmit: (network: Web3CustomNetwork) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup>
        <CustomNetworkDialogBody
          editing={editing}
          customNetworks={customNetworks}
          onOpenChange={onOpenChange}
          onSubmit={onSubmit}
        />
      </DialogPopup>
    </Dialog>
  );
}

/** Mounted each time the dialog opens, so the form starts from the network being edited. */
function CustomNetworkDialogBody({
  editing,
  customNetworks,
  onOpenChange,
  onSubmit,
}: {
  readonly editing: Web3CustomNetwork | null;
  readonly customNetworks: readonly Web3CustomNetwork[];
  readonly onOpenChange: (open: boolean) => void;
  readonly onSubmit: (network: Web3CustomNetwork) => void;
}) {
  const [name, setName] = useState(editing?.name ?? "");
  const [chainId, setChainId] = useState(editing ? String(editing.chainId) : "");
  const [rpcUrl, setRpcUrl] = useState(editing?.rpcUrl ?? "");
  const [currencySymbol, setCurrencySymbol] = useState(editing?.nativeCurrency.symbol ?? "ETH");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const parsed = parseCustomNetworkDraft(
      { name, chainId, rpcUrl, currencySymbol },
      customNetworks,
      editing?.chainId ?? null,
    );
    if (!parsed.valid) {
      setError(parsed.error);
      return;
    }
    onSubmit(parsed.network);
    onOpenChange(false);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {editing ? <T>Edit custom network</T> : <T>Add custom network</T>}
        </DialogTitle>
        <DialogDescription>
          {editing ? (
            <T>Update the name, RPC URL, chain ID, or currency for this network.</T>
          ) : (
            <T>Use this for a local node or any chain that is not in the built-in list.</T>
          )}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <form
          id="web3-custom-network-form"
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="flex w-full flex-col gap-1.5">
            <Label htmlFor="web3-custom-network-name">
              <T>Network name</T>
            </Label>
            <Input
              id="web3-custom-network-name"
              value={name}
              // oxlint-disable-next-line t3code/no-untranslated-copy -- Anvil is Foundry's local node, a product name
              placeholder="Anvil"
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="flex w-full flex-col gap-1.5">
            <Label htmlFor="web3-custom-network-rpc">
              <T>RPC URL</T>
            </Label>
            <Input
              id="web3-custom-network-rpc"
              value={rpcUrl}
              placeholder="http://127.0.0.1:8545"
              autoComplete="off"
              onChange={(event) => setRpcUrl(event.target.value)}
            />
          </div>
          <div className="flex w-full flex-col gap-1.5">
            <Label htmlFor="web3-custom-network-chain-id">
              <T>Chain ID</T>
            </Label>
            <Input
              id="web3-custom-network-chain-id"
              value={chainId}
              inputMode="numeric"
              placeholder="31337"
              autoComplete="off"
              onChange={(event) => setChainId(event.target.value)}
            />
          </div>
          <div className="flex w-full flex-col gap-1.5">
            <Label htmlFor="web3-custom-network-symbol">
              <T>Currency symbol</T>
            </Label>
            <Input
              id="web3-custom-network-symbol"
              value={currencySymbol}
              placeholder="ETH"
              autoComplete="off"
              onChange={(event) => setCurrencySymbol(event.target.value)}
            />
          </div>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </form>
      </DialogPanel>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
          <T>Cancel</T>
        </Button>
        <Button type="submit" form="web3-custom-network-form">
          {editing ? <T>Save</T> : <T>Add network</T>}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Settings > Web3 for one environment: its server holds the wallet and its preferences. */
export function Web3SettingsPanel({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const wallet = useEnvironmentSettings(environmentId, (settings) => settings.web3Wallet);
  const updateSettings = useUpdateEnvironmentSettings(environmentId);
  const status = usePreviewWalletStatus(environmentId);
  const environmentLabel = useEnvironment(environmentId)?.label ?? null;
  const canConfigure = useAtomValue(
    previewWalletEnvironment.configure.permissionAtom(environmentId),
  );
  const configure = useAtomCommand(previewWalletEnvironment.configure, { reportFailure: false });
  const [networkDialog, setNetworkDialog] = useState<Web3CustomNetwork | "add" | null>(null);
  const accountsDisabled = !canConfigure || !wallet.enabled;

  const runWalletConfigure = async (
    input: Web3WalletAccountConfigureInput,
    failedTitle: string,
  ) => {
    const failure = previewWalletFailureMessage(await configure({ environmentId, input }));
    if (failure !== null) {
      toastManager.add({ type: "error", title: failedTitle, description: failure });
    }
  };

  const generateAccount = () =>
    runWalletConfigure({ generateAccount: true }, gt`Could not add an account`);

  const clearOrigins = () =>
    runWalletConfigure({ clearConnectedOrigins: true }, gt`Could not forget connected sites`);

  const selectAccount = (address: string) =>
    runWalletConfigure({ selectedAddress: address }, gt`Could not switch the active account`);

  const renameAccount = (address: string, nextLabel: string) =>
    runWalletConfigure(
      { accountLabel: { address, label: nextLabel } },
      gt`Could not rename the account`,
    );

  const removeAccount = async (account: Web3Account) => {
    const confirmed = await ensureLocalApi().dialogs.confirm(
      removeAccountConfirmationMessage(account),
      { variant: "destructive" },
    );
    if (!confirmed) return;
    await runWalletConfigure({ removeAccount: account.address }, gt`Could not remove the account`);
  };

  const toggleBuiltInNetwork = (chainId: number, enabled: boolean) => {
    const disabledBuiltInChainIds = setBuiltInNetworkEnabled({
      chainId,
      enabled,
      disabledBuiltInChainIds: wallet.disabledBuiltInChainIds,
    });
    updateSettings({
      web3Wallet: enabled
        ? { disabledBuiltInChainIds }
        : {
            disabledBuiltInChainIds,
            ...nextChainSelectionAfterCatalogChange({
              chainId: wallet.chainId,
              rpcUrl: wallet.rpcUrl,
              removedOrDisabledChainId: chainId,
              disabledBuiltInChainIds,
              customNetworks: wallet.customNetworks,
            }),
          },
    });
  };

  const addCustomNetwork = (network: Web3CustomNetwork) => {
    updateSettings({
      web3Wallet: {
        customNetworks: [...wallet.customNetworks, network],
        chainId: network.chainId,
        rpcUrl: network.rpcUrl,
      },
    });
  };

  const editCustomNetwork = (previous: Web3CustomNetwork, next: Web3CustomNetwork) => {
    updateSettings({
      web3Wallet: {
        customNetworks: replaceCustomNetwork(wallet.customNetworks, previous.chainId, next),
        ...nextChainSelectionAfterCustomNetworkEdit({
          chainId: wallet.chainId,
          rpcUrl: wallet.rpcUrl,
          previousChainId: previous.chainId,
          next,
        }),
      },
    });
  };

  const removeCustomNetwork = async (network: Web3CustomNetwork) => {
    const confirmed = await ensureLocalApi().dialogs.confirm(
      removeCustomNetworkConfirmationMessage(network),
      { variant: "destructive" },
    );
    if (!confirmed) return;
    const customNetworks = wallet.customNetworks.filter(
      (entry) => entry.chainId !== network.chainId,
    );
    updateSettings({
      web3Wallet: {
        customNetworks,
        ...nextChainSelectionAfterCatalogChange({
          chainId: wallet.chainId,
          rpcUrl: wallet.rpcUrl,
          removedOrDisabledChainId: network.chainId,
          disabledBuiltInChainIds: wallet.disabledBuiltInChainIds,
          customNetworks,
        }),
      },
    });
  };

  const chainSummary = describeWalletChain(status);

  return (
    <SettingsPageContainer>
      <SettingsSection id="web3-wallet" title={searchableSetting("web3-wallet-enabled").title}>
        <div className="px-1 pb-2">
          <TestWalletWarning environmentLabel={environmentLabel} />
        </div>

        <SettingsRow
          {...searchableSetting("web3-wallet-enabled")}
          description={gt`Inject a MetaMask-compatible wallet into the browser preview. Restart the server after enabling so agents can use it.`}
          resetAction={
            wallet.enabled !== DEFAULTS.enabled ? (
              <SettingResetButton
                ariaLabel={gt`Reset the preview wallet`}
                onClick={() => updateSettings({ web3Wallet: { enabled: DEFAULTS.enabled } })}
              />
            ) : null
          }
          control={
            <Switch
              checked={wallet.enabled}
              onCheckedChange={(checked) =>
                updateSettings({ web3Wallet: { enabled: Boolean(checked) } })
              }
              aria-label={gt`Enable the preview wallet`}
            />
          }
        />

        <SettingsRow
          {...searchableSetting("web3-wallet-approval-mode")}
          description={gt`Who confirms signatures and transactions.`}
          resetAction={
            wallet.approvalMode !== DEFAULTS.approvalMode ? (
              <SettingResetButton
                ariaLabel={gt`Reset wallet approvals`}
                onClick={() =>
                  updateSettings({ web3Wallet: { approvalMode: DEFAULTS.approvalMode } })
                }
              />
            ) : null
          }
          control={
            <Select
              value={wallet.approvalMode}
              onValueChange={(value) =>
                updateSettings({ web3Wallet: { approvalMode: value as Web3ApprovalMode } })
              }
            >
              <SelectTrigger
                className="w-full sm:w-52"
                aria-label={gt`Wallet approval mode`}
                disabled={!wallet.enabled}
              >
                <SelectValue>
                  {APPROVAL_MODE_OPTIONS.find((option) => option.value === wallet.approvalMode)
                    ?.label ?? wallet.approvalMode}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup align="end" alignItemWithTrigger={false}>
                {APPROVAL_MODE_OPTIONS.map((option) => (
                  <SelectItem hideIndicator key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          }
        />

        <SettingsRow
          {...searchableSetting("web3-wallet-auto-connect")}
          description={gt`Skip the connect prompt on localhost. Remote sites still need approval once.`}
          resetAction={
            wallet.autoConnectLoopback !== DEFAULTS.autoConnectLoopback ? (
              <SettingResetButton
                ariaLabel={gt`Reset localhost auto-connect`}
                onClick={() =>
                  updateSettings({
                    web3Wallet: { autoConnectLoopback: DEFAULTS.autoConnectLoopback },
                  })
                }
              />
            ) : null
          }
          control={
            <Switch
              checked={wallet.autoConnectLoopback}
              onCheckedChange={(checked) =>
                updateSettings({ web3Wallet: { autoConnectLoopback: Boolean(checked) } })
              }
              disabled={!wallet.enabled}
              aria-label={gt`Auto-connect localhost origins`}
            />
          }
        />
      </SettingsSection>

      <SettingsSection id="web3-accounts" title={gt`Accounts`}>
        <SettingsRow
          {...searchableSetting("web3-wallet-accounts")}
          description={gt`Generated when the wallet is first enabled. Click a name to rename it. The active account is returned first.`}
          control={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void generateAccount()}
              disabled={accountsDisabled}
            >
              <PlusIcon className="size-3.5" aria-hidden />
              <T>Add account</T>
            </Button>
          }
        />

        {status && status.accounts.length > 0 ? (
          <div className="flex flex-col gap-1 px-1 pb-2">
            {status.accounts.map((account: Web3Account) => {
              const active = account.address === status.selectedAddress;
              return (
                <div
                  key={account.address}
                  className="flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-accent/50"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <AccountIdenticon address={account.address} size={20} />
                    <AccountLabelEditor
                      address={account.address}
                      label={account.label}
                      disabled={accountsDisabled}
                      className="text-xs font-medium"
                      onCommit={(address, nextLabel) => void renameAccount(address, nextLabel)}
                    />
                    {account.source === "imported" ? (
                      <span className="rounded bg-muted px-1 text-3xs text-muted-foreground">
                        <T context="wallet account that was imported, not generated">imported</T>
                      </span>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <CopyableAddress address={account.address} />
                    <div className="flex w-28 shrink-0 items-center justify-end">
                      {active ? (
                        <span className="inline-flex h-7 items-center px-2 text-xs font-medium text-muted-foreground">
                          <T context="the wallet account in use">Active</T>
                        </span>
                      ) : (
                        <Button
                          variant="ghost"
                          size="compact"
                          disabled={accountsDisabled}
                          onClick={() => void selectAccount(account.address)}
                        >
                          <T>Make active</T>
                        </Button>
                      )}
                    </div>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            variant="ghost-destructive"
                            size="icon-xs"
                            aria-label={gt`Remove ${{ name: account.label }}`}
                            disabled={accountsDisabled}
                            onClick={() => void removeAccount(account)}
                          />
                        }
                      >
                        <Trash2Icon />
                      </TooltipTrigger>
                      <TooltipPopup>
                        <T>Remove account</T>
                      </TooltipPopup>
                    </Tooltip>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        <SettingsRow
          title={gt`Connected sites`}
          description={
            status && status.connectedOrigins.length > 0
              ? gt`Granted account access to ${{ origins: status.connectedOrigins.join(", ") }}.`
              : gt`No connected sites yet.`
          }
          control={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void clearOrigins()}
              disabled={!canConfigure || !status || status.connectedOrigins.length === 0}
            >
              <T>Forget all</T>
            </Button>
          }
        />
      </SettingsSection>

      <SettingsSection
        id="web3-network"
        title={gt({ context: "blockchain network settings section" })`Network`}
      >
        <SettingsRow
          {...searchableSetting("web3-wallet-chain")}
          description={gt`Enabled networks appear in the preview wallet picker and can be selected by dapps.`}
          status={chainSummary || undefined}
          resetAction={
            wallet.disabledBuiltInChainIds.length > 0 ? (
              <SettingResetButton
                ariaLabel={gt`Reset built-in networks`}
                onClick={() => updateSettings({ web3Wallet: { disabledBuiltInChainIds: [] } })}
              />
            ) : null
          }
        />

        <div className="flex flex-col gap-1 px-1 pb-2">
          {DEFAULT_WEB3_NETWORKS.map((network) => {
            const enabled = !wallet.disabledBuiltInChainIds.includes(network.chainId);
            const active = status?.chain?.chainId === network.chainId;
            return (
              <div
                key={network.chainId}
                className="flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-accent/50"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <NetworkIcon chainId={network.chainId} />
                  <span className="truncate text-xs font-medium">{network.name}</span>
                  <span className="font-mono text-3xs text-muted-foreground">
                    {network.chainId}
                  </span>
                  {active ? (
                    <span className="px-1 text-3xs font-medium text-muted-foreground">
                      <T context="the network the wallet is on">Active</T>
                    </span>
                  ) : null}
                </div>
                <Switch
                  checked={enabled}
                  onCheckedChange={(checked) =>
                    toggleBuiltInNetwork(network.chainId, Boolean(checked))
                  }
                  disabled={!wallet.enabled}
                  aria-label={
                    enabled
                      ? gt`Disable ${{ name: network.name }}`
                      : gt`Enable ${{ name: network.name }}`
                  }
                />
              </div>
            );
          })}
        </div>

        <SettingsRow
          {...searchableSetting("web3-wallet-custom-networks")}
          description={
            wallet.customNetworks.length > 0
              ? gt`Add a local node or any EVM chain the built-in list does not cover.`
              : gt`No custom networks yet. Add a local node or any EVM chain the built-in list does not cover.`
          }
          control={
            <Button
              variant="outline"
              size="sm"
              onClick={() => setNetworkDialog("add")}
              disabled={!wallet.enabled}
            >
              <PlusIcon className="size-3.5" aria-hidden />
              <T>Add custom network</T>
            </Button>
          }
        />

        {wallet.customNetworks.length > 0 ? (
          <div className="flex flex-col gap-1 px-1 pb-2">
            {wallet.customNetworks.map((network) => {
              const active = status?.chain?.chainId === network.chainId;
              return (
                <div
                  key={network.chainId}
                  className="flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-accent/50"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <NetworkIcon chainId={network.chainId} />
                    <span className="truncate text-xs font-medium">{network.name}</span>
                    <span className="font-mono text-3xs text-muted-foreground">
                      {network.chainId}
                    </span>
                    {active ? (
                      <span className="px-1 text-3xs font-medium text-muted-foreground">
                        <T context="the network the wallet is on">Active</T>
                      </span>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            variant="ghost-muted"
                            size="icon-xs"
                            aria-label={gt`Edit ${{ name: network.name }}`}
                            disabled={!wallet.enabled}
                            onClick={() => setNetworkDialog(network)}
                          />
                        }
                      >
                        <PencilIcon />
                      </TooltipTrigger>
                      <TooltipPopup>
                        <T>Edit network</T>
                      </TooltipPopup>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            variant="ghost-destructive"
                            size="icon-xs"
                            aria-label={gt`Remove ${{ name: network.name }}`}
                            disabled={!wallet.enabled}
                            onClick={() => void removeCustomNetwork(network)}
                          />
                        }
                      >
                        <Trash2Icon />
                      </TooltipTrigger>
                      <TooltipPopup>
                        <T>Remove network</T>
                      </TooltipPopup>
                    </Tooltip>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </SettingsSection>

      <CustomNetworkDialog
        open={networkDialog !== null}
        editing={networkDialog === "add" || networkDialog === null ? null : networkDialog}
        customNetworks={wallet.customNetworks}
        onOpenChange={(open) => {
          if (!open) setNetworkDialog(null);
        }}
        onSubmit={(network) => {
          if (networkDialog === "add" || networkDialog === null) addCustomNetwork(network);
          else editCustomNetwork(networkDialog, network);
        }}
      />
    </SettingsPageContainer>
  );
}
