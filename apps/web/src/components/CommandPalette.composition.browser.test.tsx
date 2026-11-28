import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import "../index.css";
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { EnvironmentId } from "@t3tools/contracts";
import type { ThreadSearchScope } from "@t3tools/client-runtime/state/thread-search";
import { act, render } from "../../test/render";
import { CommandPalette } from "./CommandPalette";
import { ConfirmDialogHost } from "./ConfirmDialogHost";
import { openCommandPalette } from "../commandPaletteBus";
import { primaryServerKeybindingsAtom } from "../state/server";
import { makeThreadProjectionFixture } from "../test-fixtures";

const fixture = vi.hoisted(() => ({
  supportsArchiveSearch: false,
  unarchiveThread: vi.fn(async () => ({ _tag: "Success" as const, value: undefined })),
}));

function setup(supportsArchiveSearch = false) {
  fixture.supportsArchiveSearch = supportsArchiveSearch;
  fixture.unarchiveThread.mockClear();
}

vi.mock("../hooks/useThreadActions", async (original) => ({
  ...(await original<typeof import("../hooks/useThreadActions")>()),
  useUnarchiveThread: () => fixture.unarchiveThread,
}));

vi.mock("@effect/atom-react", async (original) => ({
  ...(await original<typeof import("@effect/atom-react")>()),
  useAtomValue: (atom: unknown) =>
    atom === primaryServerKeybindingsAtom ? DEFAULT_RESOLVED_KEYBINDINGS : [],
}));
vi.mock("../hooks/useTheme", () => ({
  useRenderedAppearance: () => "light",
  useTheme: () => ({ theme: "t3-chat", resolvedTheme: "light", appearanceMode: "light" }),
}));
vi.mock("../hooks/useCustomThemes", () => ({ useCustomThemes: () => [] }));
vi.mock("../hooks/useEnvironmentTheme", () => ({ useEnvironmentThemeDefinitions: () => [] }));
vi.mock("../hooks/useSettings", async (original) => ({
  ...(await original<typeof import("../hooks/useSettings")>()),
  useClientSettings: () => DEFAULT_CLIENT_SETTINGS,
}));
vi.mock("../hooks/useScratchProject", () => ({
  useScratchProject: () => ({ scratchEnvironmentId: () => null }),
}));
vi.mock("../hooks/useNewProject", () => ({ useNewProject: () => async () => undefined }));
vi.mock("../hooks/useHandleNewThread", () => ({
  useHandleNewThread: () => ({
    activeDraftThread: null,
    activeThread: null,
    defaultProjectRef: null,
    handleNewThread: async () => undefined,
  }),
  useNewThreadHandler: () => async () => undefined,
}));
vi.mock("../hooks/useOpenPanelPullRequestUrl", () => ({ useOpenPanelPullRequestUrl: () => null }));
vi.mock("../connection/useDesktopLocalBootstraps", () => ({ useDesktopLocalBootstraps: () => [] }));
vi.mock("../state/use-atom-command", () => ({
  useAtomCommand: () => async () => ({ _tag: "Success", value: undefined }),
}));
vi.mock("../state/use-atom-query-runner", () => ({
  useAtomQueryRunner: () => async () => ({ _tag: "Success", value: undefined }),
}));
vi.mock("../state/pullRequests", async (original) => ({
  ...(await original<typeof import("../state/pullRequests")>()),
  useSharedPullRequestSummary: () => null,
}));
vi.mock("../state/environments", async (original) => ({
  ...(await original<typeof import("../state/environments")>()),
  useEnvironments: () => ({
    environments: [
      {
        environmentId: "local",
        label: "Local",
        connection: { phase: "connected" },
        entry: { target: { _tag: "PrimaryConnectionTarget" } },
        serverConfig: {
          environment: {
            platform: { os: "linux" },
            capabilities: {
              projectCloneTracking: true,
              threadSearchArchives: fixture.supportsArchiveSearch,
            },
          },
          settings: { addProjectBaseDirectory: "/workspace/" },
        },
      },
      {
        environmentId: "remote",
        label: "Build host",
        connection: { phase: "disconnected" },
        entry: { target: { _tag: "RemoteConnectionTarget" } },
        serverConfig: null,
      },
    ],
  }),
  usePrimaryEnvironmentId: () => "local",
  useEnvironmentProviders: () => new Map(),
}));
vi.mock("../state/entities", async (original) => ({
  ...(await original<typeof import("../state/entities")>()),
  useProjects: () => [],
  useThreadShells: () => [],
  useServerConfigs: () => new Map(),
  waitForProject: async () => undefined,
  openRestoredThread: (_: unknown, open: () => Promise<void>) => open(),
}));
vi.mock("../state/queries", async (original) => ({
  ...(await original<typeof import("../state/queries")>()),
  useThreadSearch: (_environmentIds: unknown, query: string, scope: ThreadSearchScope) => {
    const localId = EnvironmentId.make("local");
    const { thread } = makeThreadProjectionFixture();
    return {
      matches: [],
      query,
      isPending: false,
      failedEnvironmentIds: [],
      archivedRows:
        query === "Old migration" && scope.archivedEnvironmentIds?.includes(localId)
          ? [
              {
                environmentId: localId,
                thread: {
                  ...thread,
                  title: "Old migration",
                  archivedAt: thread.createdAt,
                  latestRunId: null,
                  activeRunId: null,
                  status: "idle",
                  pendingRuntimeRequest: null,
                  latestVisibleMessage: null,
                  latestUserMessageAt: null,
                  hasActionableProposedPlan: false,
                  itemCount: 0,
                  visibleItemCount: 0,
                },
              },
            ]
          : [],
      retry: () => {},
    };
  },
}));
vi.mock("../state/session", async (original) => ({
  ...(await original<typeof import("../state/session")>()),
  useEnvironmentScope: () => true,
  readEnvironmentScope: () => true,
}));
vi.mock("../state/filesystem", async (original) => ({
  ...(await original<typeof import("../state/filesystem")>()),
  useFilesystemReadAccess: () => ({ canReadFiles: true, isPending: false, error: null }),
}));
vi.mock("../state/query", async (original) => ({
  ...(await original<typeof import("../state/query")>()),
  useEnvironmentQuery: () => ({ data: undefined, isLoading: false }),
}));
vi.mock("./settings/useAvailableSettingsSearchItems", () => ({
  useAvailableSettingsSearchItems: () => [],
}));

// The real palette and Base UI input must agree that confirming composition is typing.
describe.each(["repository", "folder", "destination"] as const)("add-project %s", (step) => {
  it.each([
    { isComposing: true, keyCode: 13 },
    { isComposing: false, keyCode: 229 },
  ])("keeps Enter in the input during composition: %j", async (composition) => {
    setup();
    await using _screen = await render(<CommandPalette>{null}</CommandPalette>);
    await act(() => openCommandPalette({ open: "add-project" }));
    await page.getByText(step === "folder" ? "Local folder" : "Git URL", { exact: true }).click();
    const input = () => page.getByRole("combobox");
    if (step === "destination") {
      await input().fill("https://example.com/team/project.git");
      await userEvent.keyboard("{Enter}");
    }
    const value = step === "repository" ? "https://example.com/team/計画.git" : "/workspace/計画";
    await input().fill(value);
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      ...composition,
    });
    await act(() => input().element().dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
    await expect.element(input()).toHaveValue(value);
    if (step === "repository") {
      await userEvent.keyboard("{Enter}");
      await expect.element(input()).toHaveValue("/workspace/計画");
    } else {
      await userEvent.keyboard("{Enter}");
      await expect.element(page.getByRole("combobox")).not.toBeInTheDocument();
    }
  });
});

it("narrows search coverage and reports an unavailable archive search", async () => {
  setup();
  await using _screen = await render(<CommandPalette>{null}</CommandPalette>);
  await act(() => openCommandPalette());
  const query = page.getByRole("combobox").first();
  await query.fill("billing");
  await expect.element(page.getByText("Offline · Build host")).toBeVisible();
  await page.getByRole("combobox", { name: "Search environments" }).click();
  await page.getByRole("option", { name: "Local" }).click();
  await expect.element(page.getByText("Offline · Build host")).not.toBeInTheDocument();
  await page.getByRole("checkbox", { name: "Include archived" }).click();
  await expect.element(page.getByText("Archive search unavailable · Local")).toBeVisible();
  await expect.element(query).toHaveValue("billing");
  await query.fill(">billing");
  await expect
    .element(page.getByRole("checkbox", { name: "Include archived" }))
    .not.toBeInTheDocument();
});

it.each(["Cancel", "Confirm"] as const)(
  "handles %s when opening an archived result",
  async (action) => {
    setup(true);
    await using screen = await render(
      <>
        <CommandPalette>{null}</CommandPalette>
        <ConfirmDialogHost />
      </>,
    );
    await act(() => openCommandPalette());
    await page.getByRole("combobox").first().fill("Old migration");
    await page.getByRole("checkbox", { name: "Include archived" }).click();
    await page.getByRole("option", { name: /Old migration/ }).click();
    await page.getByRole("button", { name: action, exact: true }).click();
    await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
    if (action === "Cancel") {
      expect(fixture.unarchiveThread).not.toHaveBeenCalled();
      expect(screen.router?.state.location.pathname).toBe("/");
      return;
    }
    await vi.waitFor(() =>
      expect(screen.router?.state.location.pathname).toBe("/local/thread-test"),
    );
    expect(fixture.unarchiveThread).toHaveBeenCalledExactlyOnceWith({
      environmentId: "local",
      threadId: "thread-test",
    });
  },
);
