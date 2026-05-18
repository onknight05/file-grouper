import * as path from "path";
import * as vscode from "vscode";
import { FileGroup, GroupStore } from "./groupStore";
import { FileNode, GroupNode, GroupTreeProvider } from "./groupTreeProvider";

export function activate(context: vscode.ExtensionContext): void {
  const store = new GroupStore(context.workspaceState);
  const tree = new GroupTreeProvider(store);

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider("fileGrouper.groups", tree),
  );

  const register = (id: string, fn: (...args: any[]) => any) =>
    context.subscriptions.push(vscode.commands.registerCommand(id, fn));

  register("fileGrouper.refresh", () => tree.refresh());

  register("fileGrouper.createGroup", async () => {
    const name = await vscode.window.showInputBox({
      prompt: "New group name",
      placeHolder: "e.g. auth-refactor",
    });
    if (!name) return;
    await store.create(name.trim());
  });

  register("fileGrouper.snapshotOpenTabs", async () => {
    const files = collectOpenTabFiles();
    if (files.length === 0) {
      vscode.window.showInformationMessage("No open file tabs to snapshot.");
      return;
    }
    const name = await vscode.window.showInputBox({
      prompt: `New group name (snapshotting ${files.length} tab${files.length === 1 ? "" : "s"})`,
    });
    if (!name) return;
    await store.create(name.trim(), files);
    vscode.window.showInformationMessage(
      `Saved ${files.length} file${files.length === 1 ? "" : "s"} to "${name}".`,
    );
  });

  register("fileGrouper.renameGroup", async (node?: GroupNode) => {
    const group = await pickGroup(store, node, "Rename which group?");
    if (!group) return;
    const name = await vscode.window.showInputBox({
      prompt: "New name",
      value: group.name,
    });
    if (!name || name.trim() === group.name) return;
    await store.rename(group.id, name.trim());
  });

  register("fileGrouper.deleteGroup", async (node?: GroupNode) => {
    const group = await pickGroup(store, node, "Delete which group?");
    if (!group) return;
    const confirm = await vscode.window.showWarningMessage(
      `Delete group "${group.name}"?`,
      { modal: true },
      "Delete",
    );
    if (confirm !== "Delete") return;
    await store.delete(group.id);
  });

  register("fileGrouper.resumeGroup", async (node?: GroupNode) => {
    const group = await pickGroup(store, node, "Resume which group?");
    if (!group) return;
    if (group.files.length === 0) {
      vscode.window.showInformationMessage(`"${group.name}" has no files.`);
      return;
    }
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    for (const file of group.files) {
      const uri = toAbsoluteUri(file);
      try {
        const doc = await vscode.workspace.openTextDocument(uri);
        await vscode.window.showTextDocument(doc, { preview: false });
      } catch (err) {
        vscode.window.showWarningMessage(
          `Could not open ${file}: ${(err as Error).message}`,
        );
      }
    }
  });

  register("fileGrouper.addCurrentFile", async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showInformationMessage("No active editor.");
      return;
    }
    const group = await pickOrCreateGroup(store, "Add to which group?");
    if (!group) return;
    await store.addFile(group.id, toRelativePath(editor.document.uri));
  });

  register(
    "fileGrouper.addFileToGroup",
    async (uri?: vscode.Uri, uris?: vscode.Uri[]) => {
      const targets = uris && uris.length > 0 ? uris : uri ? [uri] : [];
      const fallback = vscode.window.activeTextEditor?.document.uri;
      const list = targets.length > 0 ? targets : fallback ? [fallback] : [];
      if (list.length === 0) {
        vscode.window.showInformationMessage("No file to add.");
        return;
      }
      const group = await pickOrCreateGroup(store, "Add to which group?");
      if (!group) return;
      for (const u of list) {
        await store.addFile(group.id, toRelativePath(u));
      }
    },
  );

  register("fileGrouper.removeFileFromGroup", async (node?: FileNode) => {
    if (!node) return;
    await store.removeFile(node.groupId, node.file);
  });

  register("fileGrouper.moveFileUp", async (node?: FileNode) => {
    if (!node) return;
    await store.moveFile(node.groupId, node.file, -1);
  });

  register("fileGrouper.moveFileDown", async (node?: FileNode) => {
    if (!node) return;
    await store.moveFile(node.groupId, node.file, 1);
  });
}

export function deactivate(): void {}

function collectOpenTabFiles(): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      const input = tab.input as { uri?: vscode.Uri } | undefined;
      const uri = input?.uri;
      if (!uri || uri.scheme !== "file") continue;
      const rel = toRelativePath(uri);
      if (seen.has(rel)) continue;
      seen.add(rel);
      result.push(rel);
    }
  }
  return result;
}

async function pickGroup(
  store: GroupStore,
  node: GroupNode | undefined,
  placeHolder: string,
): Promise<FileGroup | undefined> {
  if (node?.group) return node.group;
  const groups = store.list();
  if (groups.length === 0) {
    vscode.window.showInformationMessage("No groups yet.");
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(
    groups.map((g) => ({ label: g.name, description: `${g.files.length} files`, group: g })),
    { placeHolder },
  );
  return picked?.group;
}

async function pickOrCreateGroup(
  store: GroupStore,
  placeHolder: string,
): Promise<FileGroup | undefined> {
  const groups = store.list();
  const createLabel = "$(add) New group…";
  const picked = await vscode.window.showQuickPick(
    [
      { label: createLabel, group: undefined as FileGroup | undefined },
      ...groups.map((g) => ({
        label: g.name,
        description: `${g.files.length} files`,
        group: g as FileGroup | undefined,
      })),
    ],
    { placeHolder },
  );
  if (!picked) return undefined;
  if (picked.label === createLabel) {
    const name = await vscode.window.showInputBox({ prompt: "New group name" });
    if (!name) return undefined;
    return store.create(name.trim());
  }
  return picked.group;
}

function toRelativePath(uri: vscode.Uri): string {
  const root = vscode.workspace.workspaceFolders?.[0];
  if (root && uri.fsPath.startsWith(root.uri.fsPath + path.sep)) {
    return path.relative(root.uri.fsPath, uri.fsPath);
  }
  return uri.fsPath;
}

function toAbsoluteUri(file: string): vscode.Uri {
  const root = vscode.workspace.workspaceFolders?.[0];
  if (root && !path.isAbsolute(file)) {
    return vscode.Uri.joinPath(root.uri, file);
  }
  return vscode.Uri.file(file);
}
